// Generated MCP Controller: TaskController
// This file is auto-generated. Do not edit manually.

import { MCPToolResponse } from '../models';

/**
 * TaskController - MCP Controller Interface
 */
export interface TaskController {
  /**
   * Create a task
   * 
   */
  createTask: (req: {
    name: string;
    projectId?: string;
    workspaceId?: string;
    description?: string;
    priority?: 'ASAP' | 'HIGH' | 'MEDIUM' | 'LOW' | 'URGENT';
    status?: string;
    dueDate?: string;
    duration?: number | 'NONE' | 'REMINDER';
    labels?: Array<string>;
    assigneeId?: string;
    autoScheduled?: { startDate?: string; deadlineType?: 'HARD' | 'SOFT' | 'NONE'; schedule?: string } | null;
    unassigned?: boolean;
    enrich?: boolean;
  }) => Promise<MCPToolResponse>;
  /**
   * Create several tasks from a goal
   * 
   */
  batchCreateTasks: (req: {
    goal: string;
    projectId: string;
    maxTasks?: number;
    context?: string;
  }) => Promise<MCPToolResponse>;
  /**
   * List and filter tasks
   * 
   */
  listTasks: (req: {
    workspaceId?: string;
    projectId?: string;
    assigneeId?: string;
    label?: string;
    name?: string;
    status?: string;
    priority?: 'ASAP' | 'HIGH' | 'MEDIUM' | 'LOW' | 'URGENT';
    limit?: number;
    cursor?: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Search locally saved tasks
   * 
   */
  searchTasks: (req: {
    query: string;
    projectId?: string;
    status?: 'TODO' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  }) => Promise<MCPToolResponse>;
  /**
   * Update a task
   * 
   */
  updateTask: (req: {
    taskId: string;
    name?: string;
    projectId?: string;
    description?: string;
    priority?: 'ASAP' | 'HIGH' | 'MEDIUM' | 'LOW' | 'URGENT';
    status?: string;
    dueDate?: string;
    duration?: number | 'NONE' | 'REMINDER';
    labels?: Array<string>;
    assigneeId?: string;
    autoScheduled?: { startDate?: string; deadlineType?: 'HARD' | 'SOFT' | 'NONE'; schedule?: string } | null;
  }) => Promise<MCPToolResponse>;
  /**
   * Complete a task
   * 
   */
  completeTask: (req: {
    taskId: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Move a task
   * 
   */
  moveTask: (req: {
    taskId: string;
    targetProjectId?: string;
    targetWorkspaceId?: string;
    assigneeId?: string;
  }) => Promise<MCPToolResponse>;
  /**
   * AI-enhance task descriptions
   */
  enrichTask: (req: {
    taskId: string;
    context?: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Analyze task complexity
   */
  analyzeTask: (req: {
    taskId: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Get a task
   * 
   */
  getTask: (req: {
    taskId: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Delete a task
   * 
   */
  deleteTask: (req: {
    taskId: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Unassign a task
   * 
   */
  unassignTask: (req: {
    taskId: string;
  }) => Promise<MCPToolResponse>;
}

/**
 * MCP tool names for Task
 */
export const TaskToolNames = {
  createTask: 'motion_task_create',
  batchCreateTasks: 'motion_task_batch_create',
  listTasks: 'motion_task_list',
  searchTasks: 'motion_task_search',
  updateTask: 'motion_task_update',
  completeTask: 'motion_task_complete',
  moveTask: 'motion_task_move',
  enrichTask: 'motion_task_enrich',
  analyzeTask: 'motion_task_analyze',
  getTask: 'motion_task_get',
  deleteTask: 'motion_task_delete',
  unassignTask: 'motion_task_unassign',
} as const;