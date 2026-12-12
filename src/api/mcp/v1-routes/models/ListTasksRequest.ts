// Generated model: ListTasksRequest
// This file is auto-generated. Do not edit manually.




export interface ListTasksRequest {
  workspaceId?: string;
  projectId?: string;
  assigneeId?: string;
  label?: string;
  name?: string;
  status?: string;
  priority?: 'ASAP' | 'HIGH' | 'MEDIUM' | 'LOW' | 'URGENT';
  limit?: number;
  cursor?: string;
}
