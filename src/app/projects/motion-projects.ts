// Motion projects
// Motion's API can list, read and create projects. It can't rename, archive or
// delete them; that happens in the Motion app.

import type { MotionApi } from '../../services/motion/api/motion-api.js';
import type { MotionProjectInfo, MotionStageInput } from '../../services/motion/api/types.js';
import { type PriorityInput, toMotionPriority } from '../tasks/task-shapes.js';
import { withoutUndefined } from '../tasks/motion-tasks.js';
import type { MotionDirectory } from '../workspace/motion-directory.js';

export interface CreateMotionProject {
  readonly name: string;
  readonly workspaceId?: string;
  readonly description?: string;
  readonly dueDate?: string;
  readonly priority?: PriorityInput;
  readonly labels?: readonly string[];
  readonly projectDefinitionId?: string;
  readonly stages?: readonly MotionStageInput[];
}

export interface MotionProjects {
  /** One workspace's projects, or every workspace's when none is named. */
  readonly list: (workspaceId?: string) => Promise<MotionProjectInfo[]>;
  readonly get: (projectId: string) => Promise<MotionProjectInfo>;
  readonly create: (request: CreateMotionProject) => Promise<MotionProjectInfo>;
}

export function createMotionProjects(deps: {
  readonly api: MotionApi;
  readonly directory: MotionDirectory;
}): MotionProjects {
  const { api, directory } = deps;
  return {
    list: async workspaceId => {
      if (workspaceId) return api.projects.list(workspaceId);
      const workspaces = await api.workspaces.list();
      const perWorkspace = [];
      for (const workspace of workspaces) {
        perWorkspace.push(await api.projects.list(workspace.id));
      }
      return perWorkspace.flat();
    },

    get: projectId => api.projects.get(projectId),

    create: async request =>
      api.projects.create({
        name: request.name,
        workspaceId: await directory.resolveWorkspaceId({ workspaceId: request.workspaceId }),
        ...withoutUndefined({
          description: request.description,
          dueDate: request.dueDate,
          priority: toMotionPriority(request.priority),
          labels: request.labels,
          projectDefinitionId: request.projectDefinitionId,
          stages: request.stages,
        }),
      }),
  };
}
