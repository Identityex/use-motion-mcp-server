// Generated model: UpdateTaskRequest
// This file is auto-generated. Do not edit manually.




export interface UpdateTaskRequest {
  taskId: string;
  name?: string;
  projectId?: string;
  description?: string;
  priority?: 'ASAP' | 'HIGH' | 'MEDIUM' | 'LOW' | 'URGENT';
  status?: string;
  dueDate?: string;
  duration?: number | 'NONE' | 'REMINDER';
  labels?: Array<string>;
  assigneeId?: string;
  autoScheduled?: { startDate?: string; deadlineType?: 'HARD' | 'SOFT' | 'NONE'; schedule?: string } | null;
}
