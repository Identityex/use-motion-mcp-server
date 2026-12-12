// Generated MCP Controller: CommentController
// This file is auto-generated. Do not edit manually.

import { MCPToolResponse } from '../models';

/**
 * CommentController - MCP Controller Interface
 */
export interface CommentController {
  /**
   * List comments on a task
   * 
   */
  listComments: (req: {
    taskId: string;
  }) => Promise<MCPToolResponse>;
  /**
   * Comment on a task
   * 
   */
  createComment: (req: {
    taskId: string;
    content: string;
  }) => Promise<MCPToolResponse>;
}

/**
 * MCP tool names for Comment
 */
export const CommentToolNames = {
  listComments: 'motion_comment_list',
  createComment: 'motion_comment_create',
} as const;