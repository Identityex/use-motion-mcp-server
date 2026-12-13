// Motion Service
// Simplified service that directly uses the Motion API client

import { createMotionClient, MotionClient } from './motion/client.js';
import { reportingCreatedTasks, TaskCreatedListener } from './task-watch/own-task-ledger.js';
import { logger } from './utils/logger.js';
import { pageOfTasks, taskStatusCategory } from './motion/task-list.js';
import {
  MotionProject,
  MotionTask,
  MotionWorkspace,
  MotionUser,
  MotionComment,
  CreateProjectRequest,
  CreateTaskRequest,
  UpdateTaskRequest as MCPUpdateTaskRequest,
} from '../types/motion-api.js';
import { UpdateTaskRequest as MotionUpdateTaskRequest } from '../types/motion.js';

export interface MotionServiceConfig {
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly workspaceId?: string;
  readonly isTeamAccount?: boolean;
  /** Called with each task id this server creates (used by the new task watch). */
  readonly onTaskCreated?: TaskCreatedListener;
}

export interface MotionService {
  /** The rate-limited Motion client, shared so every caller uses one queue. */
  readonly client: MotionClient;

  // Workspace operations
  listWorkspaces(): Promise<MotionWorkspace[]>;
  
  // Project operations
  listProjects(params?: {
    workspaceId?: string;
    projectId?: string;
    limit?: number;
    cursor?: string;
  }): Promise<MotionProject[]>;
  
  listProjectsWithPagination(params?: {
    workspaceId?: string;
    limit?: number;
    cursor?: string;
  }): Promise<{ projects: MotionProject[]; nextCursor?: string }>;
  
  createProject(params: CreateProjectRequest): Promise<MotionProject>;
  
  // Task operations
  listTasks(params?: {
    workspaceId?: string;
    projectId?: string;
    taskId?: string;
    assigneeId?: string;
    status?: string;
    limit?: number;
    cursor?: string;
  }): Promise<MotionTask[]>;
  
  listTasksWithPagination(params?: {
    workspaceId?: string;
    projectId?: string;
    assigneeId?: string;
    status?: string;
    limit?: number;
    cursor?: string;
  }): Promise<{ tasks: MotionTask[]; nextCursor?: string }>;
  
  createTask(params: CreateTaskRequest): Promise<MotionTask>;
  updateTask(params: MCPUpdateTaskRequest): Promise<MotionTask>;
  deleteTask(taskId: string): Promise<void>;
  moveTask(taskId: string, projectId: string | null): Promise<MotionTask>;
  
  // User operations
  getCurrentUser(): Promise<MotionUser>;
  listUsers(workspaceId?: string): Promise<MotionUser[]>;
  
  // Comment operations
  listComments(params: { taskId?: string; projectId?: string }): Promise<MotionComment[]>;
  createComment(params: {
    content: string;
    taskId?: string;
    projectId?: string;
  }): Promise<MotionComment>;
  
  // Queue management
  getQueueStatus(): Promise<{ waiting: number; pending: number }>;
  waitForQueue(): Promise<void>;
}

// Factory function for dependency injection (FRP pattern)
export async function createMotionService(config: MotionServiceConfig): Promise<MotionService> {
  const baseClient = await createMotionClient({
    apiKey: config.apiKey,
    baseUrl: config.baseUrl,
    isTeamAccount: config.isTeamAccount,
  });
  // Every caller shares this client, so wrapping it here covers every way a task is created.
  const client = config.onTaskCreated
    ? reportingCreatedTasks(baseClient, config.onTaskCreated, error =>
        logger.warn('Could not record a task created by this server', {
          error: error instanceof Error ? error.message : String(error),
        })
      )
    : baseClient;
  
  const defaultWorkspaceId = config.workspaceId;

  // A project already names its workspace, so the default workspace only applies
  // when the caller asks for neither; otherwise a project from another workspace
  // would come back empty.
  const workspaceForTaskQuery = (params?: { workspaceId?: string; projectId?: string }) =>
    params?.workspaceId || (params?.projectId ? undefined : defaultWorkspaceId);

  const listTasksPage = async (params?: {
    workspaceId?: string;
    projectId?: string;
    taskId?: string;
    assigneeId?: string;
    status?: string;
    limit?: number;
    cursor?: string;
  }): Promise<{ tasks: MotionTask[]; nextCursor?: string }> => {
    const everyTask = await client.getTasks(workspaceForTaskQuery(params), params?.projectId, {
      assigneeId: params?.assigneeId,
      includeAllStatuses: true,
    });
    const tasksInStatus = params?.status
      ? everyTask.filter((task) => taskStatusCategory(task) === params.status)
      : everyTask;
    if (params?.taskId) {
      return { tasks: tasksInStatus };
    }
    return pageOfTasks(tasksInStatus, params?.limit, params?.cursor);
  };
  
  return {
    client,

    // Workspace operations
    async listWorkspaces(): Promise<MotionWorkspace[]> {
      return client.getWorkspaces();
    },

    // Project operations
    async listProjects(params?: {
      workspaceId?: string;
      projectId?: string;
      limit?: number;
      cursor?: string;
    }): Promise<MotionProject[]> {
      // If looking for a specific project by ID, filter after fetching
      const projects = await client.getProjects(
        params?.workspaceId || defaultWorkspaceId
      );
      
      if (params?.projectId) {
        return projects.filter((p: any) => p.id === params.projectId);
      }
      
      return projects;
    },

    async listProjectsWithPagination(params?: {
      workspaceId?: string;
      limit?: number;
      cursor?: string;
    }): Promise<{ projects: MotionProject[]; nextCursor?: string }> {
      const projects = await client.getProjects(
        params?.workspaceId || defaultWorkspaceId
      );
      
      return {
        projects: projects,
        nextCursor: undefined, // Simple client doesn't support pagination
      };
    },

    async createProject(params: CreateProjectRequest): Promise<MotionProject> {
      return client.createProject({
        ...params,
        workspaceId: params.workspaceId || defaultWorkspaceId,
      });
    },

    // Task operations
    async listTasks(params?: {
      workspaceId?: string;
      projectId?: string;
      taskId?: string;
      assigneeId?: string;
      status?: string;
      limit?: number;
      cursor?: string;
    }): Promise<MotionTask[]> {
      const { tasks } = await listTasksPage(params);
      return params?.taskId ? tasks.filter((task) => task.id === params.taskId) : tasks;
    },

    async listTasksWithPagination(params?: {
      workspaceId?: string;
      projectId?: string;
      assigneeId?: string;
      status?: string;
      limit?: number;
      cursor?: string;
    }): Promise<{ tasks: MotionTask[]; nextCursor?: string }> {
      return listTasksPage(params);
    },

    async createTask(params: CreateTaskRequest): Promise<MotionTask> {
      // Motion requires the workspace on every new task. A task in a project
      // belongs to that project's workspace.
      // "enrich" is this server's own option, not a Motion field.
      const fields = Object.fromEntries(
        Object.entries(params).filter(([field]) => field !== 'enrich')
      ) as CreateTaskRequest;
      const workspaceId =
        (fields as { workspaceId?: string }).workspaceId ||
        (fields.projectId ? (await client.getProject(fields.projectId)).workspaceId : defaultWorkspaceId);
      if (!workspaceId) {
        throw new Error('A new task needs a project or a workspace: none was given and no default workspace is set');
      }
      return client.createTask({ ...fields, workspaceId } as CreateTaskRequest);
    },

    async updateTask(params: MCPUpdateTaskRequest): Promise<MotionTask> {
      const { taskId, ...updates } = params;
      return client.updateTask(taskId, updates as any);
    },

    async deleteTask(taskId: string): Promise<void> {
      return client.deleteTask(taskId);
    },

    async moveTask(taskId: string, projectId: string | null): Promise<MotionTask> {
      // A project in another workspace needs the task moved to that workspace first.
      if (projectId) {
        const [task, project] = await Promise.all([client.getTask(taskId), client.getProject(projectId)]);
        // Motion answers with a workspace object; the generated type only knows workspaceId.
        const taskWorkspaceId = (task as { workspace?: { id?: string } }).workspace?.id ?? task.workspaceId;
        if (taskWorkspaceId && project.workspaceId && taskWorkspaceId !== project.workspaceId) {
          await client.moveTaskToWorkspace(taskId, project.workspaceId);
        }
      }
      return client.moveTask(taskId, projectId);
    },

    // User operations
    async getCurrentUser(): Promise<MotionUser> {
      return client.getCurrentUser();
    },

    async listUsers(workspaceId?: string): Promise<MotionUser[]> {
      return client.getUsers(workspaceId || defaultWorkspaceId);
    },

    // Comment operations
    async listComments(_params: { taskId?: string; projectId?: string }): Promise<MotionComment[]> {
      // Comments listing not implemented in simple client
      return [];
    },

    async createComment(params: {
      content: string;
      taskId?: string;
      projectId?: string;
    }): Promise<MotionComment> {
      return client.createComment(params);
    },

    // Queue management
    async getQueueStatus(): Promise<{ waiting: number; pending: number }> {
      return client.getQueueStatus();
    },

    async waitForQueue(): Promise<void> {
      return client.waitForQueue();
    },
  };
}