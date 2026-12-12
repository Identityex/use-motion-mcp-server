// Task Queries
// Searches the task copies this server saved locally. Reading tasks from Motion
// is in motion-tasks.ts.

import { MotionTask } from '../../api/mcp/v1-routes/models/index.js';
import { StorageService } from '../../services/storage/storage-service.js';

export interface SearchTasksRequest {
  readonly query: string;
  readonly projectId?: string;
  readonly status?: 'TODO' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
}

export interface TaskQueries {
  readonly searchTasks: (req: SearchTasksRequest) => Promise<MotionTask[]>;
}

export function createTaskQueries(deps: {
  readonly services: {
    readonly storageService: StorageService;
  };
}): TaskQueries {
  return {
    searchTasks: req =>
      deps.services.storageService.searchTasks({
        query: req.query,
        projectId: req.projectId,
        status: req.status,
      }),
  };
}
