// Generated MCP Controller: ProjectController
// This file is auto-generated. Do not edit manually.

import { MCPToolResponse } from '../models';

/**
 * ProjectController - MCP Controller Interface
 */
export interface ProjectController {
  /**
   * List projects
   * 
   */
  listProjects: (req: {
    workspaceId?: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Create a project
   * 
   */
  createProject: (req: {
    name: string;
    workspaceId?: string;
    description?: string;
    dueDate?: string;
    priority?: 'ASAP' | 'HIGH' | 'MEDIUM' | 'LOW' | 'URGENT';
    labels?: Array<string>;
    projectDefinitionId?: string;
    stages?: Array<{ stageDefinitionId: string; dueDate: string; variableInstances?: Array<{ variableName: string; value: string }> }>;
  }) => Promise<MCPToolResponse>;
  /**
   * Bind project to local storage
   */
  bindProject: (req: {
    projectId: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Sync project with Motion
   */
  syncProject: (req: {
    projectId: string;
    force?: boolean;
  }) => Promise<MCPToolResponse>;
  /**
   * Get a project
   * 
   */
  getProject: (req: {
    projectId: string;
  }) => Promise<MCPToolResponse>;
}

/**
 * MCP tool names for Project
 */
export const ProjectToolNames = {
  listProjects: 'motion_project_list',
  createProject: 'motion_project_create',
  bindProject: 'motion_project_bind',
  syncProject: 'motion_project_sync',
  getProject: 'motion_project_get',
} as const;