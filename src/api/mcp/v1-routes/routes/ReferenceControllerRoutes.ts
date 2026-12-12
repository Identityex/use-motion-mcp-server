// Generated MCP Controller: ReferenceController
// This file is auto-generated. Do not edit manually.

import { MCPToolResponse } from '../models';

/**
 * ReferenceController - MCP Controller Interface
 */
export interface ReferenceController {
  /**
   * List task statuses
   * 
   */
  listStatuses: (req: {
    workspaceId?: string;
  }) => Promise<MCPToolResponse>;
  /**
   * List users
   * 
   */
  listUsers: (req: {
    workspaceId?: string;
    teamId?: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Get the account owner
   * 
   */
  getCurrentUser: (req: {
  }) => Promise<MCPToolResponse>;
  /**
   * List schedules
   * 
   */
  listSchedules: (req: {
  }) => Promise<MCPToolResponse>;
}

/**
 * MCP tool names for Reference
 */
export const ReferenceToolNames = {
  listStatuses: 'motion_status_list',
  listUsers: 'motion_user_list',
  getCurrentUser: 'motion_user_me',
  listSchedules: 'motion_schedule_list',
} as const;