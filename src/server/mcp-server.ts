// MCP server definition: tool listing and tool dispatch to the domain controllers.
// Shared by the stdio and HTTP transports. The HTTP transport builds a fresh
// Server per request (stateless mode), so this must stay cheap to call.

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
    CallToolRequestSchema,
    ErrorCode,
    ListToolsRequestSchema,
    McpError,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { MCPToolResponse } from '../api/mcp/v1-routes/models/index.js';
import { MCPTools } from '../api/mcp/v1-routes/tools.js';
import { createRequestLogger } from '../services/utils/logger.js';
import * as schemas from '../services/validation/request-schemas.js';
import { Dependencies } from '../setup/dependencies.js';

export const SERVER_INFO = {
  name: 'motion-mcp-server',
  version: '1.0.0',
} as const;

export function createMcpServer(dependencies: Dependencies): Server {
  const server = new Server(SERVER_INFO, {
    capabilities: {
      tools: {},
    },
  });
  registerHandlers(server, dependencies);
  return server;
}

function registerHandlers(server: Server, dependencies: Dependencies): void {
  // List tools handler
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: MCPTools, // Use generated tools from OpenAPI
    };
  });

  // Call tool handler
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    
    // Generate request ID for tracking
    const requestId = `${Date.now()}-${Math.random().toString(36).substring(7)}`;
    const reqLogger = createRequestLogger(name, requestId);
    
    reqLogger.info('Tool request received', {
      args: args ? Object.keys(args) : [],
    });

    try {
      const tool = toolRegistry(dependencies)[name];
      if (!tool) {
        throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
      }
      const response = await tool.run(validateToolArguments(tool.schema, args || {}));
      
      reqLogger.info('Tool request completed', {
        hasError: response.isError || false,
      });
      
      // MCP SDK expects content directly, not wrapped in MCPToolResponse
      return {
        content: response.content,
        isError: response.isError,
      };
    } catch (error) {
      reqLogger.error('Tool request failed', {
        error: error instanceof Error ? {
          name: error.name,
          message: error.message,
        } : String(error),
      });
      
      if (error instanceof McpError) {
        throw error;
      }
      
      return {
        content: [{
          type: 'text',
          text: `Error: ${error instanceof Error ? error.message : String(error)}`,
        }],
        isError: true,
      };
    }
  });
}

interface RegisteredTool {
  readonly schema: z.ZodSchema;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly run: (args: any) => Promise<MCPToolResponse>;
}

/**
 * Every tool the server offers: how its arguments are checked and which
 * controller answers it. MCPTools (generated from the schemas) describes the
 * same tools to clients; a test keeps the two lists in step.
 */
export function toolRegistry(dependencies: Dependencies): Record<string, RegisteredTool> {
  const c = dependencies.controllers;
  return {
    // Projects
    motion_project_list: { schema: schemas.listProjectsRequestSchema, run: a => c.projectController.listProjects(a) },
    motion_project_get: { schema: schemas.getProjectRequestSchema, run: a => c.projectController.getProject(a) },
    motion_project_create: { schema: schemas.createProjectRequestSchema, run: a => c.projectController.createProject(a) },
    motion_project_bind: { schema: schemas.bindProjectRequestSchema, run: a => c.projectController.bindProject(a) },
    motion_project_sync: { schema: schemas.syncProjectRequestSchema, run: a => c.projectController.syncProject(a) },

    // Tasks
    motion_task_list: { schema: schemas.listTasksRequestSchema, run: a => c.taskController.listTasks(a) },
    motion_task_get: { schema: schemas.taskIdRequestSchema, run: a => c.taskController.getTask(a) },
    motion_task_create: { schema: schemas.createTaskRequestSchema, run: a => c.taskController.createTask(a) },
    motion_task_update: { schema: schemas.updateTaskRequestSchema, run: a => c.taskController.updateTask(a) },
    motion_task_complete: { schema: schemas.completeTaskRequestSchema, run: a => c.taskController.completeTask(a) },
    motion_task_move: { schema: schemas.moveTaskRequestSchema, run: a => c.taskController.moveTask(a) },
    motion_task_delete: { schema: schemas.taskIdRequestSchema, run: a => c.taskController.deleteTask(a) },
    motion_task_unassign: { schema: schemas.taskIdRequestSchema, run: a => c.taskController.unassignTask(a) },
    motion_task_batch_create: { schema: schemas.batchCreateTasksRequestSchema, run: a => c.taskController.batchCreateTasks(a) },
    motion_task_search: { schema: schemas.searchTasksRequestSchema, run: a => c.taskController.searchTasks(a) },
    motion_task_enrich: { schema: schemas.enrichTaskRequestSchema, run: a => c.taskController.enrichTask(a) },
    motion_task_analyze: { schema: schemas.analyzeTaskRequestSchema, run: a => c.taskController.analyzeTask(a) },

    // Recurring tasks
    motion_recurring_task_list: { schema: schemas.workspaceIdRequestSchema, run: a => c.recurringTaskController.listRecurringTasks(a) },
    motion_recurring_task_create: { schema: schemas.createRecurringTaskRequestSchema, run: a => c.recurringTaskController.createRecurringTask(a) },
    motion_recurring_task_delete: { schema: schemas.deleteRecurringTaskRequestSchema, run: a => c.recurringTaskController.deleteRecurringTask(a) },

    // Comments
    motion_comment_list: { schema: schemas.taskIdRequestSchema, run: a => c.commentController.listComments(a) },
    motion_comment_create: { schema: schemas.createCommentRequestSchema, run: a => c.commentController.createComment(a) },

    // Custom fields
    motion_custom_field_list: { schema: schemas.requiredWorkspaceIdRequestSchema, run: a => c.customFieldController.listCustomFields(a) },
    motion_custom_field_create: { schema: schemas.createCustomFieldRequestSchema, run: a => c.customFieldController.createCustomField(a) },
    motion_custom_field_delete: { schema: schemas.deleteCustomFieldRequestSchema, run: a => c.customFieldController.deleteCustomField(a) },
    motion_custom_field_set_value: { schema: schemas.setCustomFieldValueRequestSchema, run: a => c.customFieldController.setCustomFieldValue(a) },
    motion_custom_field_remove_value: { schema: schemas.removeCustomFieldValueRequestSchema, run: a => c.customFieldController.removeCustomFieldValue(a) },

    // Reference data
    motion_status_list: { schema: schemas.workspaceIdRequestSchema, run: a => c.referenceController.listStatuses(a) },
    motion_user_list: { schema: schemas.listUsersRequestSchema, run: a => c.referenceController.listUsers(a) },
    motion_user_me: { schema: schemas.emptyRequestSchema, run: a => c.referenceController.getCurrentUser(a) },
    motion_schedule_list: { schema: schemas.emptyRequestSchema, run: a => c.referenceController.listSchedules(a) },

    // Workflow
    motion_workflow_plan: { schema: schemas.planWorkflowRequestSchema, run: a => c.workflowController.planWorkflow(a) },

    // Sync
    motion_sync_all: { schema: schemas.syncAllRequestSchema, run: a => c.syncController.syncAll(a) },
    motion_sync_check: { schema: schemas.checkSyncRequestSchema, run: a => c.syncController.checkSync(a) },

    // Context
    motion_context_save: { schema: schemas.saveContextRequestSchema, run: a => c.contextController.saveContext(a) },
    motion_context_load: { schema: schemas.loadContextRequestSchema, run: a => c.contextController.loadContext(a) },

    // Docs
    motion_docs_create: { schema: schemas.createDocsRequestSchema, run: a => c.docsController.createDocs(a) },
    motion_docs_update: { schema: schemas.updateDocsRequestSchema, run: a => c.docsController.updateDocs(a) },
    motion_status_report: { schema: schemas.statusReportRequestSchema, run: a => c.docsController.generateStatusReport(a) },

    // Workspaces
    motion_workspace_list: { schema: schemas.listWorkspacesRequestSchema, run: a => c.workspaceController.listWorkspaces(a) },
    motion_workspace_set_default: { schema: schemas.setDefaultWorkspaceRequestSchema, run: a => c.workspaceController.setDefaultWorkspace(a) },
    motion_workspace_get_settings: { schema: schemas.getWorkspaceSettingsRequestSchema, run: a => c.workspaceController.getWorkspaceSettings(a) },
    motion_workspace_update_settings: { schema: schemas.updateWorkspaceSettingsRequestSchema, run: a => c.workspaceController.updateWorkspaceSettings(a) },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function validateToolArguments(schema: z.ZodSchema, args: unknown): any {
  const result = schema.safeParse(args);
  if (!result.success) {
    const errors = result.error.errors.map(e => `${e.path.join('.')}: ${e.message}`).join(', ');
    throw new McpError(ErrorCode.InvalidParams, `Invalid parameters: ${errors}`);
  }
  return result.data;
}
