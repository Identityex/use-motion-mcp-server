// Reference Controller
// MCP tool handlers for the read-only lists other tools need: statuses,
// people and schedules.

import type { MotionReference } from '../../../app/reference/motion-reference.js';
import { ReferenceController } from '../v1-routes/routes/ReferenceControllerRoutes.js';
import { answer } from './tool-response.js';

export function createReferenceController(deps: {
  readonly app: { readonly motionReference: MotionReference };
}): ReferenceController {
  const { motionReference } = deps.app;

  return {
    listStatuses: ({ workspaceId }) =>
      answer('list statuses', async () => {
        const statuses = await motionReference.statuses(workspaceId);
        return { statuses, count: statuses.length };
      }),

    listUsers: filters =>
      answer('list users', async () => {
        const users = await motionReference.users(filters);
        return { users, count: users.length };
      }),

    getCurrentUser: () => answer('read the account owner', () => motionReference.me()),

    listSchedules: () =>
      answer('list schedules', async () => {
        const schedules = await motionReference.schedules();
        return { schedules, count: schedules.length };
      }),
  };
}
