// Generated model: CreateRecurringTaskRequest
// This file is auto-generated. Do not edit manually.




export interface CreateRecurringTaskRequest {
  name: string;
  frequency: string;
  workspaceId?: string;
  assigneeId?: string;
  description?: string;
  priority?: 'HIGH' | 'MEDIUM';
  duration?: number | 'REMINDER';
  deadlineType?: 'HARD' | 'SOFT';
  startingOn?: string;
  idealTime?: string;
  schedule?: string;
}
