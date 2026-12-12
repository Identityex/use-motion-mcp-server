// Generated MCP Controller: WorkspaceController
// This file is auto-generated. Do not edit manually.

import { MCPToolResponse } from '../models';

/**
 * WorkspaceController - MCP Controller Interface
 */
export interface WorkspaceController {
  /**
   * List all workspaces
   */
  listWorkspaces: (req: {
    limit?: number;
    cursor?: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Set default workspace
   */
  setDefaultWorkspace: (req: {
    workspaceId: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Get workspace settings
   */
  getWorkspaceSettings: (req: {
    workspaceId?: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Update workspace settings
   */
  updateWorkspaceSettings: (req: {
    workspaceId: string;
    settings?: { defaultProjectId?: string; defaultPriority?: 'ASAP' | 'HIGH' | 'MEDIUM' | 'LOW' | 'URGENT'; defaultDuration?: number; aiProvider?: 'openai' | 'anthropic' | 'mock' };
  }) => Promise<MCPToolResponse>;
}

/**
 * MCP tool names for Workspace
 */
export const WorkspaceToolNames = {
  listWorkspaces: 'motion_workspace_list',
  setDefaultWorkspace: 'motion_workspace_set_default',
  getWorkspaceSettings: 'motion_workspace_get_settings',
  updateWorkspaceSettings: 'motion_workspace_update_settings',
} as const;