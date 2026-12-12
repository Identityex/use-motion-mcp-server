// Generated MCP Controller: RecurringTaskController
// This file is auto-generated. Do not edit manually.

import { MCPToolResponse } from '../models';

/**
 * RecurringTaskController - MCP Controller Interface
 */
export interface RecurringTaskController {
  /**
   * List recurring tasks
   * 
   */
  listRecurringTasks: (req: {
    workspaceId?: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Create a recurring task
   * 
   */
  createRecurringTask: (req: {
    name: string;
    frequency: string;
    workspaceId?: string;
    assigneeId?: string;
    description?: string;
    priority?: 'HIGH' | 'MEDIUM';
    duration?: number | 'REMINDER';
    deadlineType?: 'HARD' | 'SOFT';
    startingOn?: string;
    idealTime?: string;
    schedule?: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Delete a recurring task
   * 
   */
  deleteRecurringTask: (req: {
    recurringTaskId: string;
  }) => Promise<MCPToolResponse>;
}

/**
 * MCP tool names for RecurringTask
 */
export const RecurringTaskToolNames = {
  listRecurringTasks: 'motion_recurring_task_list',
  createRecurringTask: 'motion_recurring_task_create',
  deleteRecurringTask: 'motion_recurring_task_delete',
} as const;