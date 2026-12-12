// Generated model: CreateCustomFieldRequest
// This file is auto-generated. Do not edit manually.




export interface CreateCustomFieldRequest {
  workspaceId: string;
  name: string;
  type: 'text' | 'url' | 'date' | 'person' | 'multiPerson' | 'phone' | 'select' | 'multiSelect' | 'number' | 'email' | 'checkbox' | 'relatedTo';
  format?: 'plain' | 'formatted' | 'percent';
  toggle?: boolean;
  options?: Array<{ id?: string; value: string; color?: string }>;
}
