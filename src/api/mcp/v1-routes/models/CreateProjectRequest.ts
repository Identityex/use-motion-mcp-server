// Generated model: CreateProjectRequest
// This file is auto-generated. Do not edit manually.




export interface CreateProjectRequest {
  name: string;
  workspaceId?: string;
  description?: string;
  dueDate?: string;
  priority?: 'ASAP' | 'HIGH' | 'MEDIUM' | 'LOW' | 'URGENT';
  labels?: Array<string>;
  projectDefinitionId?: string;
  stages?: Array<{ stageDefinitionId: string; dueDate: string; variableInstances?: Array<{ variableName: string; value: string }> }>;
}
