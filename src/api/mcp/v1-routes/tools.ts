// Generated MCP Tools Configuration
// This file is auto-generated. Do not edit manually.

import { Tool } from '@modelcontextprotocol/sdk/types.js';

/**
 * All MCP tools defined in the OpenAPI schemas
 */
export const MCPTools: Tool[] = [
  {
    name: 'motion_project_list',
    description: 'List all projects with pagination',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        workspaceId: {
          type: 'string',
          description: ''
        },
        limit: {
          type: 'integer',
          description: '',
          minimum: 1,
          maximum: 100,
          default: 50
        },
        cursor: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_project_create',
    description: 'Create a new project',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        name: {
          type: 'string',
          description: ''
        },
        description: {
          type: 'string',
          description: ''
        },
        workspaceId: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_project_bind',
    description: 'Bind project to local storage',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        projectId: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_project_sync',
    description: 'Sync project with Motion',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        projectId: {
          type: 'string',
          description: ''
        },
        force: {
          type: 'boolean',
          description: '',
          default: false
        }
      }
    }
  },
  {
    name: 'motion_task_create',
    description: 'Create a new task',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        name: {
          type: 'string',
          description: ''
        },
        description: {
          type: 'string',
          description: ''
        },
        priority: {
          type: 'string',
          description: '',
          enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT']
        },
        enrich: {
          type: 'boolean',
          description: '',
          default: false
        },
        projectId: {
          type: 'string',
          description: ''
        },
        duration: {
          type: 'integer',
          description: '',
          minimum: 0
        },
        dueDate: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_task_batch_create',
    description: 'Create multiple tasks from goals',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        goal: {
          type: 'string',
          description: ''
        },
        projectId: {
          type: 'string',
          description: ''
        },
        maxTasks: {
          type: 'integer',
          description: '',
          minimum: 1,
          maximum: 20,
          default: 5
        },
        context: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_task_list',
    description: 'List and filter tasks',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        projectId: {
          type: 'string',
          description: ''
        },
        status: {
          type: 'string',
          description: '',
          enum: ['TODO', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']
        },
        priority: {
          type: 'string',
          description: '',
          enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT']
        },
        limit: {
          type: 'integer',
          description: '',
          minimum: 1,
          maximum: 100,
          default: 50
        },
        cursor: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_task_search',
    description: 'Search tasks in local storage',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        query: {
          type: 'string',
          description: ''
        },
        projectId: {
          type: 'string',
          description: ''
        },
        status: {
          type: 'string',
          description: '',
          enum: ['TODO', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']
        }
      }
    }
  },
  {
    name: 'motion_task_update',
    description: 'Update task properties',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        taskId: {
          type: 'string',
          description: ''
        },
        name: {
          type: 'string',
          description: ''
        },
        description: {
          type: 'string',
          description: ''
        },
        status: {
          type: 'string',
          description: '',
          enum: ['TODO', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']
        },
        priority: {
          type: 'string',
          description: '',
          enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT']
        },
        duration: {
          type: 'integer',
          description: '',
          minimum: 0
        },
        dueDate: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_task_complete',
    description: 'Mark tasks as completed',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        taskId: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_task_move',
    description: 'Move task to different project',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        taskId: {
          type: 'string',
          description: ''
        },
        targetProjectId: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_task_enrich',
    description: 'AI-enhance task descriptions',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        taskId: {
          type: 'string',
          description: ''
        },
        context: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_task_analyze',
    description: 'Analyze task complexity',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        taskId: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_workflow_plan',
    description: 'Generate comprehensive plans',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        goal: {
          type: 'string',
          description: ''
        },
        projectId: {
          type: 'string',
          description: ''
        },
        context: {
          type: 'string',
          description: ''
        },
        constraints: {
          type: 'object',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_sync_all',
    description: 'Sync all bound projects',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        force: {
          type: 'boolean',
          description: '',
          default: false
        }
      }
    }
  },
  {
    name: 'motion_sync_check',
    description: 'Check sync status',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        projectId: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_context_save',
    description: 'Save project context for AI',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        projectId: {
          type: 'string',
          description: ''
        },
        context: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_context_load',
    description: 'Load project context',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        projectId: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_docs_create',
    description: 'Generate project documentation',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        projectId: {
          type: 'string',
          description: ''
        },
        type: {
          type: 'string',
          description: '',
          enum: ['readme', 'architecture', 'api', 'user-guide']
        },
        template: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_docs_update',
    description: 'Update existing docs',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        projectId: {
          type: 'string',
          description: ''
        },
        docId: {
          type: 'string',
          description: ''
        },
        content: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_status_report',
    description: 'Generate status reports',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        projectId: {
          type: 'string',
          description: ''
        },
        format: {
          type: 'string',
          description: '',
          enum: ['markdown', 'json', 'summary'],
          default: 'markdown'
        },
        includeMetrics: {
          type: 'boolean',
          description: '',
          default: true
        }
      }
    }
  },
  {
    name: 'motion_workspace_list',
    description: 'List all workspaces',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        limit: {
          type: 'integer',
          description: '',
          minimum: 1,
          maximum: 100,
          default: 50
        },
        cursor: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_workspace_set_default',
    description: 'Set default workspace',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        workspaceId: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_workspace_get_settings',
    description: 'Get workspace settings',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        workspaceId: {
          type: 'string',
          description: ''
        }
      }
    }
  },
  {
    name: 'motion_workspace_update_settings',
    description: 'Update workspace settings',
    inputSchema: {
      type: 'object',
      required: [],
      properties: {
        workspaceId: {
          type: 'string',
          description: ''
        },
        settings: {
          type: 'object',
          description: ''
        }
      }
    }
  },
];