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
    
    const controllers = dependencies.controllers;
    
    // Generate request ID for tracking
    const requestId = `${Date.now()}-${Math.random().toString(36).substring(7)}`;
    const reqLogger = createRequestLogger(name, requestId);
    
    reqLogger.info('Tool request received', {
      args: args ? Object.keys(args) : [],
    });

    try {
      let response: MCPToolResponse;
      
      // Validate and parse arguments based on tool name
      const validatedArgs = validateToolArguments(name, args || {});
      
      // Map tool names to controller methods with validated arguments
      const toolMap: Record<string, () => Promise<MCPToolResponse>> = {
        // Project tools
        'motion_project_list': () => controllers.projectController.listProjects(validatedArgs),
        'motion_project_create': () => controllers.projectController.createProject(validatedArgs),
        'motion_project_bind': () => controllers.projectController.bindProject(validatedArgs),
        'motion_project_sync': () => controllers.projectController.syncProject(validatedArgs),
        
        // Task tools
        'motion_task_create': () => controllers.taskController.createTask(validatedArgs),
        'motion_task_batch_create': () => controllers.taskController.batchCreateTasks(validatedArgs),
        'motion_task_list': () => controllers.taskController.listTasks(validatedArgs),
        'motion_task_search': () => controllers.taskController.searchTasks(validatedArgs),
        'motion_task_update': () => controllers.taskController.updateTask(validatedArgs),
        'motion_task_complete': () => controllers.taskController.completeTask(validatedArgs),
        'motion_task_move': () => controllers.taskController.moveTask(validatedArgs),
        'motion_task_enrich': () => controllers.taskController.enrichTask(validatedArgs),
        'motion_task_analyze': () => controllers.taskController.analyzeTask(validatedArgs),
        
        // Workflow tools
        'motion_workflow_plan': () => controllers.workflowController.planWorkflow(validatedArgs),
        
        // Sync tools
        'motion_sync_all': () => controllers.syncController.syncAll(validatedArgs),
        'motion_sync_check': () => controllers.syncController.checkSync(validatedArgs),
        
        // Context tools
        'motion_context_save': () => controllers.contextController.saveContext(validatedArgs),
        'motion_context_load': () => controllers.contextController.loadContext(validatedArgs),
        
        // Docs tools
        'motion_docs_create': () => controllers.docsController.createDocs(validatedArgs),
        'motion_docs_update': () => controllers.docsController.updateDocs(validatedArgs),
        'motion_status_report': () => controllers.docsController.generateStatusReport(validatedArgs),
        
        // Workspace tools
        'motion_workspace_list': () => controllers.workspaceController.listWorkspaces(validatedArgs),
        'motion_workspace_set_default': () => controllers.workspaceController.setDefaultWorkspace(validatedArgs),
        'motion_workspace_get_settings': () => controllers.workspaceController.getWorkspaceSettings(validatedArgs),
        'motion_workspace_update_settings': () => controllers.workspaceController.updateWorkspaceSettings(validatedArgs),
      };
      
      const handler = toolMap[name];
      if (!handler) {
        throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
      }
      
      response = await handler();
      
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function validateToolArguments(toolName: string, args: unknown): any {
  try {
    // Map tool names to their validation schemas
    const schemaMap: Record<string, z.ZodSchema> = {
      // Project tools
      'motion_project_list': schemas.listProjectsRequestSchema,
      'motion_project_create': schemas.createProjectRequestSchema,
      'motion_project_bind': schemas.bindProjectRequestSchema,
      'motion_project_sync': schemas.syncProjectRequestSchema,
      
      // Task tools
      'motion_task_create': schemas.createTaskRequestSchema,
      'motion_task_batch_create': schemas.batchCreateTasksRequestSchema,
      'motion_task_list': schemas.listTasksRequestSchema,
      'motion_task_search': schemas.searchTasksRequestSchema,
      'motion_task_update': schemas.updateTaskRequestSchema,
      'motion_task_complete': schemas.completeTaskRequestSchema,
      'motion_task_move': schemas.moveTaskRequestSchema,
      'motion_task_enrich': schemas.enrichTaskRequestSchema,
      'motion_task_analyze': schemas.analyzeTaskRequestSchema,
      
      // Workflow tools
      'motion_workflow_plan': schemas.planWorkflowRequestSchema,
      
      // Sync tools
      'motion_sync_all': schemas.syncAllRequestSchema,
      'motion_sync_check': schemas.checkSyncRequestSchema,
      
      // Context tools
      'motion_context_save': schemas.saveContextRequestSchema,
      'motion_context_load': schemas.loadContextRequestSchema,
      
      // Docs tools
      'motion_docs_create': schemas.createDocsRequestSchema,
      'motion_docs_update': schemas.updateDocsRequestSchema,
      'motion_status_report': schemas.statusReportRequestSchema,
      
      // Workspace tools
      'motion_workspace_list': schemas.listWorkspacesRequestSchema,
      'motion_workspace_set_default': schemas.setDefaultWorkspaceRequestSchema,
      'motion_workspace_get_settings': schemas.getWorkspaceSettingsRequestSchema,
      'motion_workspace_update_settings': schemas.updateWorkspaceSettingsRequestSchema,
    };
    
    const schema = schemaMap[toolName];
    if (!schema) {
      throw new McpError(ErrorCode.InvalidRequest, `No validation schema for tool: ${toolName}`);
    }
    
    // Parse and validate the arguments
    const result = schema.safeParse(args);
    if (!result.success) {
      const errors = result.error.errors.map(e => `${e.path.join('.')}: ${e.message}`).join(', ');
      throw new McpError(ErrorCode.InvalidParams, `Invalid parameters: ${errors}`);
    }
    
    return result.data;
  } catch (error) {
    if (error instanceof McpError) {
      throw error;
    }
    throw new McpError(ErrorCode.InvalidParams, `Validation error: ${error instanceof Error ? error.message : String(error)}`);
  }
}
