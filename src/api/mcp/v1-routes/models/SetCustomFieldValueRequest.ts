// Generated model: SetCustomFieldValueRequest
// This file is auto-generated. Do not edit manually.




export interface SetCustomFieldValueRequest {
  target: 'task' | 'project';
  targetId: string;
  customFieldId: string;
  type: 'text' | 'url' | 'date' | 'person' | 'multiPerson' | 'phone' | 'select' | 'multiSelect' | 'number' | 'email' | 'checkbox' | 'relatedTo';
  value?: any;
}
