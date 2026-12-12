// Project Controller
// MCP tool handlers for projects: Motion reads and creates, plus binding a
// project to this server's local copies.

import type { MotionProjects } from '../../../app/projects/motion-projects.js';
import type { ProjectCommands } from '../../../app/projects/project-commands.js';
import { describeProject } from '../../../app/tasks/task-shapes.js';
import { ProjectController } from '../v1-routes/routes/ProjectControllerRoutes.js';
import { answer } from './tool-response.js';

export function createProjectController(deps: {
  readonly app: {
    readonly motionProjects: MotionProjects;
    readonly projectCommands: ProjectCommands;
  };
}): ProjectController {
  const { motionProjects, projectCommands } = deps.app;

  return {
    listProjects: ({ workspaceId }) =>
      answer('list projects', async () => {
        const projects = await motionProjects.list(workspaceId);
        return { projects: projects.map(describeProject), count: projects.length };
      }),

    getProject: ({ projectId }) =>
      answer('get the project', async () => describeProject(await motionProjects.get(projectId))),

    createProject: request =>
      answer('create the project', async () => describeProject(await motionProjects.create(request))),

    bindProject: request => answer('bind the project', () => projectCommands.bindProject(request)),

    syncProject: request => answer('sync the project', () => projectCommands.syncProject(request)),
  };
}
