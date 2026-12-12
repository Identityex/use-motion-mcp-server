// Motion reference data
// The read-only lists a caller needs to fill in other tools: statuses, people
// and schedules.

import type { MotionApi } from '../../services/motion/api/motion-api.js';
import type { MotionPerson, MotionScheduleInfo, MotionStatusInfo } from '../../services/motion/api/types.js';

export interface MotionReference {
  readonly statuses: (workspaceId?: string) => Promise<MotionStatusInfo[]>;
  readonly users: (filters: { workspaceId?: string; teamId?: string }) => Promise<MotionPerson[]>;
  readonly me: () => Promise<MotionPerson>;
  readonly schedules: () => Promise<MotionScheduleInfo[]>;
}

export function createMotionReference(deps: { readonly api: MotionApi }): MotionReference {
  const { api } = deps;
  return {
    statuses: workspaceId => api.statuses.list(workspaceId),
    users: filters => api.users.list(filters),
    me: () => api.users.me(),
    schedules: () => api.schedules.list(),
  };
}
