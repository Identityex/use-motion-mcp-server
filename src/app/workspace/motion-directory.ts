// Motion directory
// Looks up the workspaces, projects and people that task and project writes
// need, so callers can name a project and leave the rest to the server.

import type { MotionApi } from '../../services/motion/api/motion-api.js';
import type { MotionWorkspaceInfo } from '../../services/motion/api/types.js';

export interface MotionDirectory {
  readonly workspace: (workspaceId: string) => Promise<MotionWorkspaceInfo>;
  /** The workspace to use: the one named, else the project's, else the default one. */
  readonly resolveWorkspaceId: (choice: { workspaceId?: string; projectId?: string | null }) => Promise<string>;
  readonly currentUserId: () => Promise<string>;
}

export function createMotionDirectory(deps: {
  readonly api: MotionApi;
  readonly defaultWorkspaceId?: string;
}): MotionDirectory {
  // The account's own id never changes while the server runs.
  let currentUser: Promise<string> | undefined;

  const workspace = async (workspaceId: string) => {
    const workspaces = await deps.api.workspaces.list();
    const found = workspaces.find(candidate => candidate.id === workspaceId);
    if (!found) {
      const names = workspaces.map(candidate => `${candidate.name} (${candidate.id})`).join(', ');
      throw new Error(`No workspace with id ${workspaceId}. Workspaces: ${names}`);
    }
    return found;
  };

  return {
    workspace,

    resolveWorkspaceId: async ({ workspaceId, projectId }) => {
      if (workspaceId) return workspaceId;
      if (projectId) return (await deps.api.projects.get(projectId)).workspaceId;
      if (deps.defaultWorkspaceId) return deps.defaultWorkspaceId;
      throw new Error('Name a projectId or workspaceId: no default workspace is set on this server');
    },

    currentUserId: () => {
      currentUser ??= deps.api.users.me().then(user => user.id);
      currentUser.catch(() => (currentUser = undefined));
      return currentUser;
    },
  };
}
