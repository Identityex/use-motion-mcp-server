// Generated MCP Controller: CustomFieldController
// This file is auto-generated. Do not edit manually.

import { MCPToolResponse } from '../models';

/**
 * CustomFieldController - MCP Controller Interface
 */
export interface CustomFieldController {
  /**
   * List custom fields
   * 
   */
  listCustomFields: (req: {
    workspaceId: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Create a custom field
   * 
   */
  createCustomField: (req: {
    workspaceId: string;
    name: string;
    type: 'text' | 'url' | 'date' | 'person' | 'multiPerson' | 'phone' | 'select' | 'multiSelect' | 'number' | 'email' | 'checkbox' | 'relatedTo';
    format?: 'plain' | 'formatted' | 'percent';
    toggle?: boolean;
    options?: Array<{ id?: string; value: string; color?: string }>;
  }) => Promise<MCPToolResponse>;
  /**
   * Delete a custom field
   * 
   */
  deleteCustomField: (req: {
    workspaceId: string;
    customFieldId: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Set a custom field value
   * 
   */
  setCustomFieldValue: (req: {
    target: 'task' | 'project';
    targetId: string;
    customFieldId: string;
    type: 'text' | 'url' | 'date' | 'person' | 'multiPerson' | 'phone' | 'select' | 'multiSelect' | 'number' | 'email' | 'checkbox' | 'relatedTo';
    value?: any;
  }) => Promise<MCPToolResponse>;
  /**
   * Remove a custom field value
   * 
   */
  removeCustomFieldValue: (req: {
    target: 'task' | 'project';
    targetId: string;
    valueId: string;
  }) => Promise<MCPToolResponse>;
}

/**
 * MCP tool names for CustomField
 */
export const CustomFieldToolNames = {
  listCustomFields: 'motion_custom_field_list',
  createCustomField: 'motion_custom_field_create',
  deleteCustomField: 'motion_custom_field_delete',
  setCustomFieldValue: 'motion_custom_field_set_value',
  removeCustomFieldValue: 'motion_custom_field_remove_value',
} as const;