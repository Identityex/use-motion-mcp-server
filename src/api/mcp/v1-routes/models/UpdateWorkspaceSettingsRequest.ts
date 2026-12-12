// Generated model: UpdateWorkspaceSettingsRequest
// This file is auto-generated. Do not edit manually.




export interface UpdateWorkspaceSettingsRequest {
  workspaceId: string;
  settings?: { defaultProjectId?: string; defaultPriority?: 'ASAP' | 'HIGH' | 'MEDIUM' | 'LOW' | 'URGENT'; defaultDuration?: number; aiProvider?: 'openai' | 'anthropic' | 'mock' };
}
