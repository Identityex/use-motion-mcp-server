import axios, { AxiosInstance } from 'axios';
import {
  MotionWorkspace,
  MotionProject,
  MotionTask,
  MotionUser,
  MotionComment,
  CreateProjectRequest,
  CreateTaskRequest,
  CreateCommentRequest,
  UpdateTaskRequest,
} from '../../types/motion-api.js';
import { createDomainLogger } from '../utils/logger.js';
import { createRateLimitTracker } from './rate-limiter.js';
import { collectMotionList } from './list-response.js';

// Initialize rate limit tracker
const rateLimitTracker = createRateLimitTracker();

export interface MotionTaskListFilters {
  readonly assigneeId?: string;
  readonly includeAllStatuses?: boolean;
}

export type MotionHttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface MotionRequest {
  readonly method: MotionHttpMethod;
  /** A path under /v1 (such as /tasks), or a full beta path starting with /beta/. */
  readonly path: string;
  readonly params?: Record<string, string | number | boolean | undefined>;
  readonly body?: unknown;
  /** A short name for logs. */
  readonly label: string;
}

export interface MotionClientConfig {
  apiKey: string;
  baseUrl?: string;
  isTeamAccount?: boolean;
  timeout?: number;
}

export interface MotionClient {
  // Workspace operations
  getWorkspaces(): Promise<MotionWorkspace[]>;
  
  // Project operations
  getProjects(workspaceId?: string): Promise<MotionProject[]>;
  getProject(projectId: string): Promise<MotionProject>;
  createProject(data: CreateProjectRequest): Promise<MotionProject>;
  updateProject(projectId: string, data: Partial<CreateProjectRequest>): Promise<MotionProject>;
  deleteProject(projectId: string): Promise<void>;
  
  // Task operations
  getTasks(workspaceId?: string, projectId?: string, filters?: MotionTaskListFilters): Promise<MotionTask[]>;
  createTask(data: CreateTaskRequest): Promise<MotionTask>;
  updateTask(taskId: string, data: UpdateTaskRequest): Promise<MotionTask>;
  deleteTask(taskId: string): Promise<void>;
  getTask(taskId: string): Promise<MotionTask>;
  moveTask(taskId: string, projectId: string | null): Promise<MotionTask>;
  moveTaskToWorkspace(taskId: string, workspaceId: string): Promise<MotionTask>;
  
  // User operations
  getUsers(workspaceId?: string): Promise<MotionUser[]>;
  getCurrentUser(): Promise<MotionUser>;
  
  // Comment operations
  createComment(params: {
    content: string;
    taskId?: string;
    projectId?: string;
  }): Promise<MotionComment>;
  
  /**
   * Sends one request through the rate-limit queue. Reads are retried on any
   * failure; writes only when Motion answers 429 or a 5xx, so a create is never
   * sent twice after it may have succeeded.
   */
  send<T>(request: MotionRequest): Promise<T>;

  // Queue management
  getQueueStatus(): Promise<{ waiting: number; pending: number }>;
  waitForQueue(): Promise<void>;
}

// Factory function to create MotionClient (FRP pattern)
export async function createMotionClient(config: MotionClientConfig): Promise<MotionClient> {
  // Dynamic imports for ESM modules
  const [{ default: PQueue }, { default: pRetry, AbortError }] = await Promise.all([
    import('p-queue'),
    import('p-retry')
  ]);
  
  const isTeamAccount = config.isTeamAccount ?? false;
  const logger = createDomainLogger('motion-client');
  
  logger.info('Initializing Motion client', {
    isTeamAccount: isTeamAccount,
    baseUrl: config.baseUrl ?? 'https://api.usemotion.com/v1',
  });
  
  const http = axios.create({
    baseURL: config.baseUrl ?? 'https://api.usemotion.com/v1',
    timeout: config.timeout ?? 30000,
    headers: {
      'X-API-Key': config.apiKey,
      'Content-Type': 'application/json',
    },
  });

  const requestsPerMinute = isTeamAccount ? 120 : 12;
  const intervalMs = 60000 / requestsPerMinute;

  const queue = new PQueue({
    interval: intervalMs,
    intervalCap: 1,
    concurrency: 1,
  });

  // Setup interceptors
  http.interceptors.request.use(
    (config) => {
      logger.debug('Motion API request', {
        method: config.method,
        url: config.url,
        params: config.params,
        // Don't log request body as it might contain sensitive data
        hasBody: !!config.data,
      });
      return config;
    },
    (error) => {
      logger.error('Motion API request error', { error: error.message });
      return Promise.reject(error);
    }
  );

  // Response interceptor for error handling and logging
  http.interceptors.response.use(
    (response) => {
      logger.debug('Motion API response', {
        method: response.config.method,
        url: response.config.url,
        status: response.status,
        // Don't log response data as it might contain sensitive information
      });
      
      // Track rate limit headers
      if (response.headers) {
        const endpoint = response.config.url || '';
        rateLimitTracker.updateFromHeaders(endpoint, response.headers as any);
      }
      
      return response;
    },
    (error) => {
      // Enhanced error logging
      const errorInfo = {
        status: error.response?.status,
        message: error.message,
        url: error.config?.url,
        method: error.config?.method,
      };
      
      if (error.response?.status === 429) {
        logger.warn('Rate limit exceeded', errorInfo);
        // Track rate limit for better handling
        if (error.response.headers) {
          const endpoint = error.config?.url || '';
          rateLimitTracker.updateFromHeaders(endpoint, error.response.headers as any);
        }
      } else {
        logger.error('Motion API response error', errorInfo);
      }
      
      return Promise.reject(error);
    }
  );

  // Every page goes through the rate-limit queue and is retried on failure.
  async function getOne<T>(path: string, label: string, params: Record<string, string> = {}): Promise<T> {
    return (await queue.add(async () => {
      const response = await pRetry(() => http.get<T>(path, { params }), {
        retries: 3,
        factor: 2,
        onFailedAttempt: (error: any) => {
          logger.warn(`${label} attempt failed`, {
            attempt: error.attemptNumber,
            retriesLeft: error.retriesLeft,
            error: error.message,
            status: error.response?.status,
          });
        },
      });
      return response.data;
    }))!;
  }

  // Motion's beta endpoints (custom fields) sit beside /v1, not under it.
  const apiRoot = (config.baseUrl ?? 'https://api.usemotion.com/v1').replace(/\/v1\/?$/, '');

  const isRetryableWrite = (status?: number) => status === 429 || (status !== undefined && status >= 500);

  async function send<T>(request: MotionRequest): Promise<T> {
    const url = request.path.startsWith('/beta/') ? `${apiRoot}${request.path}` : request.path;
    const params = Object.fromEntries(
      Object.entries(request.params ?? {}).filter(([, value]) => value !== undefined)
    );
    const isRead = request.method === 'GET';
    return (await queue.add(async () => {
      const response = await pRetry(
        async () => {
          try {
            return await http.request<T>({ method: request.method, url, params, data: request.body });
          } catch (error: any) {
            if (!isRead && !isRetryableWrite(error.response?.status)) {
              throw new AbortError(describeMotionError(error));
            }
            throw error;
          }
        },
        {
          retries: isRead ? 3 : 2,
          factor: 2,
          onFailedAttempt: (error: any) => {
            logger.warn(`${request.label} attempt failed`, {
              attempt: error.attemptNumber,
              retriesLeft: error.retriesLeft,
              error: error.message,
            });
          },
        }
      ).catch((error: any) => {
        throw new Error(`${request.label}: ${describeMotionError(error)}`);
      });
      return response.data;
    }))!;
  }

  async function sendTaskChange(
    label: string,
    send: () => Promise<{ data: MotionTask }>
  ): Promise<MotionTask> {
    return (await queue.add(async () => {
      const response = await pRetry(send, {
        retries: 2,
        factor: 2,
        onFailedAttempt: (error: any) => {
          logger.warn(`${label} attempt failed`, {
            attempt: error.attemptNumber,
            retriesLeft: error.retriesLeft,
            error: error.message,
          });
        },
      });
      return response.data;
    }))!;
  }

  function listAll<T>(path: string, itemsKey: string, params: Record<string, string>, label: string): Promise<T[]> {
    return collectMotionList<T>(
      cursor => getOne<unknown>(path, label, cursor ? { ...params, cursor } : params),
      itemsKey
    );
  }

  // Return the interface implementation
  return {
    send,

    // Workspace operations
    async getWorkspaces(): Promise<MotionWorkspace[]> {
      return listAll<MotionWorkspace>('/workspaces', 'workspaces', {}, 'getWorkspaces');
    },

    // Project operations
    async getProjects(workspaceId?: string): Promise<MotionProject[]> {
      // Motion answers 400 to /projects without a workspace, so with none given
      // the projects of every workspace are listed.
      if (workspaceId) {
        return listAll<MotionProject>('/projects', 'projects', { workspaceId }, 'getProjects');
      }
      const workspaces = await listAll<MotionWorkspace>('/workspaces', 'workspaces', {}, 'getWorkspaces');
      const projects: MotionProject[] = [];
      for (const workspace of workspaces) {
        projects.push(
          ...(await listAll<MotionProject>('/projects', 'projects', { workspaceId: workspace.id }, 'getProjects'))
        );
      }
      return projects;
    },

    async getProject(projectId: string): Promise<MotionProject> {
      return getOne<MotionProject>(`/projects/${encodeURIComponent(projectId)}`, 'getProject');
    },

    async createProject(data: CreateProjectRequest): Promise<MotionProject> {
      return (await queue.add(async () => {
        const response = await pRetry(
          () => http.post<MotionProject>('/projects', data),
          {
            retries: 2,
            factor: 2,
            onFailedAttempt: (error: any) => {
              logger.warn('createProject attempt failed', {
                attempt: error.attemptNumber,
                retriesLeft: error.retriesLeft,
                error: error.message,
              });
            },
          }
        );
        return response.data;
      }))!;
    },

    async updateProject(projectId: string, data: Partial<CreateProjectRequest>): Promise<MotionProject> {
      return (await queue.add(async () => {
        const response = await pRetry(
          () => http.patch<MotionProject>(`/projects/${projectId}`, data),
          {
            retries: 2,
            factor: 2,
            onFailedAttempt: (error: any) => {
              logger.warn('updateProject attempt failed', {
                attempt: error.attemptNumber,
                retriesLeft: error.retriesLeft,
                error: error.message,
              });
            },
          }
        );
        return response.data;
      }))!;
    },

    async deleteProject(projectId: string): Promise<void> {
      await queue.add(async () => {
        await pRetry(
          () => http.delete(`/projects/${projectId}`),
          {
            retries: 2,
            factor: 2,
            onFailedAttempt: (error: any) => {
              logger.warn('deleteProject attempt failed', {
                attempt: error.attemptNumber,
                retriesLeft: error.retriesLeft,
                error: error.message,
              });
            },
          }
        );
      });
    },

    // Task operations
    async getTasks(
      workspaceId?: string,
      projectId?: string,
      filters: MotionTaskListFilters = {}
    ): Promise<MotionTask[]> {
      const params: Record<string, string> = {};
      if (workspaceId) params.workspaceId = workspaceId;
      if (projectId) params.projectId = projectId;
      if (filters.assigneeId) params.assigneeId = filters.assigneeId;
      // Without this, Motion only returns tasks in each workspace's default status
      // (usually "Todo"), which hides Backlog, In Progress, Blocked and finished work.
      if (filters.includeAllStatuses) params.includeAllStatuses = 'true';
      return listAll<MotionTask>('/tasks', 'tasks', params, 'getTasks');
    },

    async createTask(data: CreateTaskRequest): Promise<MotionTask> {
      return (await queue.add(async () => {
        const response = await pRetry(
          () => http.post<MotionTask>('/tasks', data),
          {
            retries: 2,
            factor: 2,
            onFailedAttempt: (error: any) => {
              logger.warn('createTask attempt failed', {
                attempt: error.attemptNumber,
                retriesLeft: error.retriesLeft,
                error: error.message,
              });
            },
          }
        );
        return response.data;
      }))!;
    },

    async updateTask(taskId: string, data: UpdateTaskRequest): Promise<MotionTask> {
      return (await queue.add(async () => {
        const response = await pRetry(
          () => http.patch<MotionTask>(`/tasks/${taskId}`, data),
          {
            retries: 2,
            factor: 2,
            onFailedAttempt: (error: any) => {
              logger.warn('updateTask attempt failed', {
                attempt: error.attemptNumber,
                retriesLeft: error.retriesLeft,
                error: error.message,
              });
            },
          }
        );
        return response.data;
      }))!;
    },

    async deleteTask(taskId: string): Promise<void> {
      await queue.add(async () => {
        await pRetry(
          () => http.delete(`/tasks/${taskId}`),
          {
            retries: 2,
            factor: 2,
            onFailedAttempt: (error: any) => {
              logger.warn('deleteTask attempt failed', {
                attempt: error.attemptNumber,
                retriesLeft: error.retriesLeft,
                error: error.message,
              });
            },
          }
        );
      });
    },

    async getTask(taskId: string): Promise<MotionTask> {
      return getOne<MotionTask>(`/tasks/${encodeURIComponent(taskId)}`, 'getTask');
    },

    // Motion sets a task's project through the ordinary task update; its /move
    // endpoint only moves a task to another workspace.
    async moveTask(taskId: string, projectId: string | null): Promise<MotionTask> {
      return sendTaskChange('moveTask', () =>
        http.patch<MotionTask>(`/tasks/${encodeURIComponent(taskId)}`, { projectId })
      );
    },

    async moveTaskToWorkspace(taskId: string, workspaceId: string): Promise<MotionTask> {
      return sendTaskChange('moveTaskToWorkspace', () =>
        http.patch<MotionTask>(`/tasks/${encodeURIComponent(taskId)}/move`, { workspaceId })
      );
    },

    // User operations
    async getUsers(workspaceId?: string): Promise<MotionUser[]> {
      return listAll<MotionUser>('/users', 'users', workspaceId ? { workspaceId } : {}, 'getUsers');
    },

    async getCurrentUser(): Promise<MotionUser> {
      return getOne<MotionUser>('/users/me', 'getCurrentUser');
    },

    // Comment operations
    async createComment(params: {
      content: string;
      taskId?: string;
      projectId?: string;
    }): Promise<MotionComment> {
      return (await queue.add(async () => {
        const response = await pRetry(
          () => http.post<MotionComment>('/comments', params),
          {
            retries: 2,
            factor: 2,
            onFailedAttempt: (error: any) => {
              logger.warn('createComment attempt failed', {
                attempt: error.attemptNumber,
                retriesLeft: error.retriesLeft,
                error: error.message,
              });
            },
          }
        );
        return response.data;
      }))!;
    },

    // Queue management
    async getQueueStatus(): Promise<{ waiting: number; pending: number }> {
      return {
        waiting: queue.size,
        pending: queue.pending,
      };
    },

    async waitForQueue(): Promise<void> {
      await queue.onEmpty();
    },
  };
}
/** Motion's own error message when it gave one, otherwise the HTTP error. */
export function describeMotionError(error: any): string {
  const status = error?.response?.status;
  const body = error?.response?.data;
  const detail =
    (typeof body === 'string' && body) ||
    body?.message ||
    body?.error ||
    (body ? JSON.stringify(body) : undefined) ||
    error?.message ||
    String(error);
  const text = Array.isArray(detail) ? detail.join('; ') : String(detail);
  return status ? `Motion answered ${status}: ${text}` : text;
}
