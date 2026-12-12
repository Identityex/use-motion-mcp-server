// Generated MCP Tools Configuration
// This file is auto-generated. Do not edit manually.

import { Tool } from '@modelcontextprotocol/sdk/types.js';

/**
 * All MCP tools defined in the OpenAPI schemas
 */
export const MCPTools: Tool[] = [
  {
    name: 'motion_project_list',
    description: "List projects. Lists Motion projects with their workspace, status and dates. Motion's API can't rename, archive or delete projects.",
    inputSchema: {
      "type": "object",
      "properties": {
        "workspaceId": {
          "type": "string",
          "description": "Only this workspace's projects. Leave out to list every workspace's projects."
        }
      }
    },
  },
  {
    name: 'motion_project_create',
    description: "Create a project. Creates a Motion project, optionally from a project template.",
    inputSchema: {
      "type": "object",
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1
        },
        "workspaceId": {
          "type": "string",
          "description": "Workspace for the project. Leave out to use the server's default workspace."
        },
        "description": {
          "type": "string",
          "description": "Project description. Motion accepts HTML."
        },
        "dueDate": {
          "type": "string",
          "description": "Due date, ISO 8601 (for example 2027-01-31)."
        },
        "priority": {
          "type": "string",
          "description": "Motion priority. URGENT is accepted as another name for ASAP.",
          "enum": [
            "ASAP",
            "HIGH",
            "MEDIUM",
            "LOW",
            "URGENT"
          ]
        },
        "labels": {
          "type": "array",
          "description": "Label names to add.",
          "items": {
            "type": "string"
          }
        },
        "projectDefinitionId": {
          "type": "string",
          "description": "A Motion project template's id. Needs stages."
        },
        "stages": {
          "type": "array",
          "description": "Required with projectDefinitionId: one entry per template stage, in order.",
          "items": {
            "type": "object",
            "properties": {
              "stageDefinitionId": {
                "type": "string"
              },
              "dueDate": {
                "type": "string",
                "description": "ISO 8601 date."
              },
              "variableInstances": {
                "type": "array",
                "items": {
                  "type": "object",
                  "properties": {
                    "variableName": {
                      "type": "string"
                    },
                    "value": {
                      "type": "string"
                    }
                  },
                  "required": [
                    "variableName",
                    "value"
                  ]
                }
              }
            },
            "required": [
              "stageDefinitionId",
              "dueDate"
            ]
          }
        }
      },
      "required": [
        "name"
      ]
    },
  },
  {
    name: 'motion_project_bind',
    description: "Bind project to local storage",
    inputSchema: {
      "type": "object",
      "properties": {
        "projectId": {
          "type": "string"
        }
      },
      "required": [
        "projectId"
      ]
    },
  },
  {
    name: 'motion_project_sync',
    description: "Sync project with Motion",
    inputSchema: {
      "type": "object",
      "properties": {
        "projectId": {
          "type": "string"
        },
        "force": {
          "type": "boolean",
          "default": false
        }
      },
      "required": [
        "projectId"
      ]
    },
  },
  {
    name: 'motion_project_get',
    description: "Get a project. Reads one Motion project in full, including custom field values.",
    inputSchema: {
      "type": "object",
      "properties": {
        "projectId": {
          "type": "string"
        }
      },
      "required": [
        "projectId"
      ]
    },
  },
  {
    name: 'motion_task_create',
    description: "Create a task. Creates a Motion task in a project or workspace. Assigned to the account owner unless unassigned or assigneeId is given.",
    inputSchema: {
      "type": "object",
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1
        },
        "projectId": {
          "type": "string",
          "description": "Project for the task. Its workspace is used."
        },
        "workspaceId": {
          "type": "string",
          "description": "Workspace for a task with no project. Leave out to use the project's, or the server's default workspace."
        },
        "description": {
          "type": "string",
          "description": "Task description in GitHub-flavoured Markdown. Motion stores it as HTML."
        },
        "priority": {
          "type": "string",
          "description": "Motion priority. URGENT is accepted as another name for ASAP.",
          "enum": [
            "ASAP",
            "HIGH",
            "MEDIUM",
            "LOW",
            "URGENT"
          ]
        },
        "status": {
          "type": "string",
          "description": "TODO, IN_PROGRESS, COMPLETED or CANCELLED, or one of the workspace's own status names (see motion_status_list)."
        },
        "dueDate": {
          "type": "string",
          "description": "Due date and time, ISO 8601. Motion needs it for auto-scheduled tasks."
        },
        "duration": {
          "description": "Minutes, or NONE, or REMINDER.",
          "oneOf": [
            {
              "type": "integer",
              "minimum": 1
            },
            {
              "type": "string",
              "enum": [
                "NONE",
                "REMINDER"
              ]
            }
          ]
        },
        "labels": {
          "type": "array",
          "description": "Label names. On update this replaces the task's labels.",
          "items": {
            "type": "string"
          }
        },
        "assigneeId": {
          "type": "string",
          "description": "User id (see motion_user_list)."
        },
        "autoScheduled": {
          "type": [
            "object",
            "null"
          ],
          "description": "Turns on Motion's auto-scheduling for the task; null turns it off. The task's status must allow auto-scheduling.",
          "properties": {
            "startDate": {
              "type": "string",
              "description": "ISO 8601 date the task can start."
            },
            "deadlineType": {
              "type": "string",
              "enum": [
                "HARD",
                "SOFT",
                "NONE"
              ],
              "default": "SOFT"
            },
            "schedule": {
              "type": "string",
              "description": "Schedule name, such as Work Hours (see motion_schedule_list)."
            }
          }
        },
        "unassigned": {
          "type": "boolean",
          "description": "Leave the task unassigned. By default it is assigned to the account owner.",
          "default": false
        },
        "enrich": {
          "type": "boolean",
          "description": "Have the server's AI expand the description first.",
          "default": false
        }
      },
      "required": [
        "name"
      ]
    },
  },
  {
    name: 'motion_task_batch_create',
    description: "Create several tasks from a goal. Has the server's AI break a goal into tasks and creates them in a project.",
    inputSchema: {
      "type": "object",
      "properties": {
        "goal": {
          "type": "string",
          "minLength": 1
        },
        "projectId": {
          "type": "string"
        },
        "maxTasks": {
          "type": "integer",
          "default": 5,
          "minimum": 1,
          "maximum": 20
        },
        "context": {
          "type": "string"
        }
      },
      "required": [
        "goal",
        "projectId"
      ]
    },
  },
  {
    name: 'motion_task_list',
    description: "List and filter tasks. Lists Motion tasks in every status, newest first as Motion returns them, in a short form. Use motion_task_get for one task in full.",
    inputSchema: {
      "type": "object",
      "properties": {
        "workspaceId": {
          "type": "string"
        },
        "projectId": {
          "type": "string"
        },
        "assigneeId": {
          "type": "string"
        },
        "label": {
          "type": "string",
          "description": "Only tasks with this label."
        },
        "name": {
          "type": "string",
          "description": "Only tasks whose name contains this, ignoring case."
        },
        "status": {
          "type": "string",
          "description": "TODO (also Backlog, Blocked, On Hold), IN_PROGRESS, COMPLETED or CANCELLED, or an exact status name. Leave out for every status."
        },
        "priority": {
          "type": "string",
          "description": "Motion priority. URGENT is accepted as another name for ASAP.",
          "enum": [
            "ASAP",
            "HIGH",
            "MEDIUM",
            "LOW",
            "URGENT"
          ]
        },
        "limit": {
          "type": "integer",
          "default": 50,
          "minimum": 1,
          "maximum": 100
        },
        "cursor": {
          "type": "string",
          "description": "nextCursor from the previous page."
        }
      }
    },
  },
  {
    name: 'motion_task_search',
    description: "Search locally saved tasks. Searches task copies this server saved locally, not Motion itself. Use motion_task_list with name to search Motion.",
    inputSchema: {
      "type": "object",
      "properties": {
        "query": {
          "type": "string",
          "minLength": 1
        },
        "projectId": {
          "type": "string"
        },
        "status": {
          "type": "string",
          "enum": [
            "TODO",
            "IN_PROGRESS",
            "COMPLETED",
            "CANCELLED"
          ]
        }
      },
      "required": [
        "query"
      ]
    },
  },
  {
    name: 'motion_task_update',
    description: "Update a task. Changes a Motion task. Only the fields given change; projectId can name a project in another workspace.",
    inputSchema: {
      "type": "object",
      "properties": {
        "taskId": {
          "type": "string"
        },
        "name": {
          "type": "string"
        },
        "projectId": {
          "type": [
            "string",
            "null"
          ],
          "description": "Project to put the task in, in any workspace; null takes it out of its project."
        },
        "description": {
          "type": "string",
          "description": "Task description in GitHub-flavoured Markdown. Motion stores it as HTML."
        },
        "priority": {
          "type": "string",
          "description": "Motion priority. URGENT is accepted as another name for ASAP.",
          "enum": [
            "ASAP",
            "HIGH",
            "MEDIUM",
            "LOW",
            "URGENT"
          ]
        },
        "status": {
          "type": "string",
          "description": "TODO, IN_PROGRESS, COMPLETED or CANCELLED, or one of the workspace's own status names (see motion_status_list)."
        },
        "dueDate": {
          "type": "string",
          "description": "Due date and time, ISO 8601. Motion needs it for auto-scheduled tasks."
        },
        "duration": {
          "description": "Minutes, or NONE, or REMINDER.",
          "oneOf": [
            {
              "type": "integer",
              "minimum": 1
            },
            {
              "type": "string",
              "enum": [
                "NONE",
                "REMINDER"
              ]
            }
          ]
        },
        "labels": {
          "type": "array",
          "description": "Label names. On update this replaces the task's labels.",
          "items": {
            "type": "string"
          }
        },
        "assigneeId": {
          "type": "string",
          "description": "User id (see motion_user_list)."
        },
        "autoScheduled": {
          "type": [
            "object",
            "null"
          ],
          "description": "Turns on Motion's auto-scheduling for the task; null turns it off. The task's status must allow auto-scheduling.",
          "properties": {
            "startDate": {
              "type": "string",
              "description": "ISO 8601 date the task can start."
            },
            "deadlineType": {
              "type": "string",
              "enum": [
                "HARD",
                "SOFT",
                "NONE"
              ],
              "default": "SOFT"
            },
            "schedule": {
              "type": "string",
              "description": "Schedule name, such as Work Hours (see motion_schedule_list)."
            }
          }
        }
      },
      "required": [
        "taskId"
      ]
    },
  },
  {
    name: 'motion_task_complete',
    description: "Complete a task. Sets a task to its workspace's completed status.",
    inputSchema: {
      "type": "object",
      "properties": {
        "taskId": {
          "type": "string"
        }
      },
      "required": [
        "taskId"
      ]
    },
  },
  {
    name: 'motion_task_move',
    description: "Move a task. Moves a task into a project or another workspace.",
    inputSchema: {
      "type": "object",
      "properties": {
        "taskId": {
          "type": "string"
        },
        "targetProjectId": {
          "type": [
            "string",
            "null"
          ],
          "description": "Project to move the task into, in any workspace; null takes it out of its project."
        },
        "targetWorkspaceId": {
          "type": "string",
          "description": "Workspace to move the task to, when not moving it into a project."
        },
        "assigneeId": {
          "type": "string",
          "description": "New assignee when the task moves to another workspace."
        }
      },
      "required": [
        "taskId"
      ]
    },
  },
  {
    name: 'motion_task_enrich',
    description: "AI-enhance task descriptions",
    inputSchema: {
      "type": "object",
      "properties": {
        "taskId": {
          "type": "string"
        },
        "context": {
          "type": "string"
        }
      },
      "required": [
        "taskId"
      ]
    },
  },
  {
    name: 'motion_task_analyze',
    description: "Analyze task complexity",
    inputSchema: {
      "type": "object",
      "properties": {
        "taskId": {
          "type": "string"
        }
      },
      "required": [
        "taskId"
      ]
    },
  },
  {
    name: 'motion_task_get',
    description: "Get a task. Reads one Motion task in full: description, schedule chunks, assignees and custom field values.",
    inputSchema: {
      "type": "object",
      "properties": {
        "taskId": {
          "type": "string"
        }
      },
      "required": [
        "taskId"
      ]
    },
  },
  {
    name: 'motion_task_delete',
    description: "Delete a task. Deletes a Motion task for good. It cannot be undone.",
    inputSchema: {
      "type": "object",
      "properties": {
        "taskId": {
          "type": "string"
        }
      },
      "required": [
        "taskId"
      ]
    },
  },
  {
    name: 'motion_task_unassign',
    description: "Unassign a task. Removes the assignee from a Motion task.",
    inputSchema: {
      "type": "object",
      "properties": {
        "taskId": {
          "type": "string"
        }
      },
      "required": [
        "taskId"
      ]
    },
  },
  {
    name: 'motion_workflow_plan',
    description: "Generate comprehensive plans",
    inputSchema: {
      "type": "object",
      "properties": {
        "goal": {
          "type": "string",
          "minLength": 1
        },
        "projectId": {
          "type": "string"
        },
        "context": {
          "type": "string"
        },
        "constraints": {
          "type": "object",
          "additionalProperties": true
        }
      },
      "required": [
        "goal",
        "projectId"
      ]
    },
  },
  {
    name: 'motion_sync_all',
    description: "Sync all bound projects",
    inputSchema: {
      "type": "object",
      "properties": {
        "force": {
          "type": "boolean",
          "default": false
        }
      }
    },
  },
  {
    name: 'motion_sync_check',
    description: "Check sync status",
    inputSchema: {
      "type": "object",
      "properties": {
        "projectId": {
          "type": "string"
        }
      }
    },
  },
  {
    name: 'motion_context_save',
    description: "Save project context for AI",
    inputSchema: {
      "type": "object",
      "properties": {
        "projectId": {
          "type": "string"
        },
        "context": {
          "type": "string"
        }
      },
      "required": [
        "projectId",
        "context"
      ]
    },
  },
  {
    name: 'motion_context_load',
    description: "Load project context",
    inputSchema: {
      "type": "object",
      "properties": {
        "projectId": {
          "type": "string"
        }
      },
      "required": [
        "projectId"
      ]
    },
  },
  {
    name: 'motion_docs_create',
    description: "Generate project documentation",
    inputSchema: {
      "type": "object",
      "properties": {
        "projectId": {
          "type": "string"
        },
        "type": {
          "type": "string",
          "enum": [
            "readme",
            "architecture",
            "api",
            "user-guide"
          ]
        },
        "template": {
          "type": "string"
        }
      },
      "required": [
        "projectId",
        "type"
      ]
    },
  },
  {
    name: 'motion_docs_update',
    description: "Update existing docs",
    inputSchema: {
      "type": "object",
      "properties": {
        "projectId": {
          "type": "string"
        },
        "docId": {
          "type": "string"
        },
        "content": {
          "type": "string"
        }
      },
      "required": [
        "projectId",
        "docId",
        "content"
      ]
    },
  },
  {
    name: 'motion_status_report',
    description: "Generate status reports",
    inputSchema: {
      "type": "object",
      "properties": {
        "projectId": {
          "type": "string"
        },
        "format": {
          "type": "string",
          "enum": [
            "markdown",
            "json",
            "summary"
          ],
          "default": "markdown"
        },
        "includeMetrics": {
          "type": "boolean",
          "default": true
        }
      },
      "required": [
        "projectId"
      ]
    },
  },
  {
    name: 'motion_workspace_list',
    description: "List all workspaces",
    inputSchema: {
      "type": "object",
      "properties": {
        "limit": {
          "type": "integer",
          "default": 50,
          "minimum": 1,
          "maximum": 100
        },
        "cursor": {
          "type": "string"
        }
      }
    },
  },
  {
    name: 'motion_workspace_set_default',
    description: "Set default workspace",
    inputSchema: {
      "type": "object",
      "properties": {
        "workspaceId": {
          "type": "string"
        }
      },
      "required": [
        "workspaceId"
      ]
    },
  },
  {
    name: 'motion_workspace_get_settings',
    description: "Get workspace settings",
    inputSchema: {
      "type": "object",
      "properties": {
        "workspaceId": {
          "type": "string"
        }
      }
    },
  },
  {
    name: 'motion_workspace_update_settings',
    description: "Update workspace settings",
    inputSchema: {
      "type": "object",
      "properties": {
        "workspaceId": {
          "type": "string"
        },
        "settings": {
          "type": "object",
          "properties": {
            "defaultProjectId": {
              "type": "string"
            },
            "defaultPriority": {
              "type": "string",
              "description": "Motion priority. URGENT is accepted as another name for ASAP.",
              "enum": [
                "ASAP",
                "HIGH",
                "MEDIUM",
                "LOW",
                "URGENT"
              ]
            },
            "defaultDuration": {
              "type": "integer",
              "minimum": 15
            },
            "aiProvider": {
              "type": "string",
              "enum": [
                "openai",
                "anthropic",
                "mock"
              ]
            }
          }
        }
      },
      "required": [
        "workspaceId"
      ]
    },
  },
  {
    name: 'motion_recurring_task_list',
    description: "List recurring tasks. Lists Motion's recurring task series.",
    inputSchema: {
      "type": "object",
      "properties": {
        "workspaceId": {
          "type": "string",
          "description": "Leave out for every workspace."
        }
      }
    },
  },
  {
    name: 'motion_recurring_task_create',
    description: "Create a recurring task. Creates a repeating Motion task. Motion's API can't add a recurring task to a project or change one after it's made.",
    inputSchema: {
      "type": "object",
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1
        },
        "frequency": {
          "type": "string",
          "description": "Motion frequency, such as daily_every_week_day, weekly_specific_days_[MO, TH], biweekly_first_week_any_week_day, monthly_1, monthly_first_MO, monthly_last_day_of_month or quarterly_first_day. Day codes: MO TU WE TH FR SA SU."
        },
        "workspaceId": {
          "type": "string",
          "description": "Leave out to use the server's default workspace."
        },
        "assigneeId": {
          "type": "string",
          "description": "Defaults to the account owner."
        },
        "description": {
          "type": "string"
        },
        "priority": {
          "type": "string",
          "enum": [
            "HIGH",
            "MEDIUM"
          ],
          "default": "MEDIUM"
        },
        "duration": {
          "description": "Minutes, or REMINDER.",
          "oneOf": [
            {
              "type": "integer",
              "minimum": 1
            },
            {
              "type": "string",
              "enum": [
                "REMINDER"
              ]
            }
          ]
        },
        "deadlineType": {
          "type": "string",
          "enum": [
            "HARD",
            "SOFT"
          ],
          "default": "SOFT"
        },
        "startingOn": {
          "type": "string",
          "description": "ISO 8601 date of the first occurrence."
        },
        "idealTime": {
          "type": "string",
          "description": "Preferred time of day, HH:mm."
        },
        "schedule": {
          "type": "string",
          "description": "Schedule name, default Work Hours."
        }
      },
      "required": [
        "name",
        "frequency"
      ]
    },
  },
  {
    name: 'motion_recurring_task_delete',
    description: "Delete a recurring task. Deletes a recurring task series for good.",
    inputSchema: {
      "type": "object",
      "properties": {
        "recurringTaskId": {
          "type": "string",
          "description": "The recurring task's id (a task's parentRecurringTaskId)."
        }
      },
      "required": [
        "recurringTaskId"
      ]
    },
  },
  {
    name: 'motion_comment_list',
    description: "List comments on a task. Lists the comments on a Motion task, oldest first.",
    inputSchema: {
      "type": "object",
      "properties": {
        "taskId": {
          "type": "string"
        }
      },
      "required": [
        "taskId"
      ]
    },
  },
  {
    name: 'motion_comment_create',
    description: "Comment on a task. Adds a comment to a Motion task as the account owner.",
    inputSchema: {
      "type": "object",
      "properties": {
        "taskId": {
          "type": "string"
        },
        "content": {
          "type": "string",
          "description": "GitHub-flavoured Markdown.",
          "minLength": 1
        }
      },
      "required": [
        "taskId",
        "content"
      ]
    },
  },
  {
    name: 'motion_custom_field_list',
    description: "List custom fields. Lists a workspace's custom fields (Motion beta API).",
    inputSchema: {
      "type": "object",
      "properties": {
        "workspaceId": {
          "type": "string"
        }
      },
      "required": [
        "workspaceId"
      ]
    },
  },
  {
    name: 'motion_custom_field_create',
    description: "Create a custom field. Adds a custom field to a workspace (Motion beta API).",
    inputSchema: {
      "type": "object",
      "properties": {
        "workspaceId": {
          "type": "string"
        },
        "name": {
          "type": "string",
          "minLength": 1
        },
        "type": {
          "type": "string",
          "enum": [
            "text",
            "url",
            "date",
            "person",
            "multiPerson",
            "phone",
            "select",
            "multiSelect",
            "number",
            "email",
            "checkbox",
            "relatedTo"
          ]
        },
        "format": {
          "type": "string",
          "description": "Number fields only.",
          "enum": [
            "plain",
            "formatted",
            "percent"
          ]
        },
        "toggle": {
          "type": "boolean",
          "description": "Checkbox fields only."
        },
        "options": {
          "type": "array",
          "description": "Select and multiSelect fields: the choices.",
          "items": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "value": {
                "type": "string"
              },
              "color": {
                "type": "string",
                "description": "Hex colour without alpha, such as #3B82F6."
              }
            },
            "required": [
              "value"
            ]
          }
        }
      },
      "required": [
        "workspaceId",
        "name",
        "type"
      ]
    },
  },
  {
    name: 'motion_custom_field_delete',
    description: "Delete a custom field. Deletes a custom field from a workspace, with its values (Motion beta API).",
    inputSchema: {
      "type": "object",
      "properties": {
        "workspaceId": {
          "type": "string"
        },
        "customFieldId": {
          "type": "string"
        }
      },
      "required": [
        "workspaceId",
        "customFieldId"
      ]
    },
  },
  {
    name: 'motion_custom_field_set_value',
    description: "Set a custom field value. Sets a custom field on a task or project (Motion beta API).",
    inputSchema: {
      "type": "object",
      "properties": {
        "target": {
          "type": "string",
          "enum": [
            "task",
            "project"
          ]
        },
        "targetId": {
          "type": "string",
          "description": "The task's or project's id."
        },
        "customFieldId": {
          "type": "string",
          "description": "The workspace custom field's id (see motion_custom_field_list)."
        },
        "type": {
          "type": "string",
          "enum": [
            "text",
            "url",
            "date",
            "person",
            "multiPerson",
            "phone",
            "select",
            "multiSelect",
            "number",
            "email",
            "checkbox",
            "relatedTo"
          ]
        },
        "value": {
          "description": "The value: text, a number, a date string, true or false, an option, or a list for multiSelect and multiPerson. Leave out to clear it."
        }
      },
      "required": [
        "target",
        "targetId",
        "customFieldId",
        "type"
      ]
    },
  },
  {
    name: 'motion_custom_field_remove_value',
    description: "Remove a custom field value. Clears a custom field value from a task or project (Motion beta API).",
    inputSchema: {
      "type": "object",
      "properties": {
        "target": {
          "type": "string",
          "enum": [
            "task",
            "project"
          ]
        },
        "targetId": {
          "type": "string"
        },
        "valueId": {
          "type": "string",
          "description": "The id of the value set on the task or project."
        }
      },
      "required": [
        "target",
        "targetId",
        "valueId"
      ]
    },
  },
  {
    name: 'motion_status_list',
    description: "List task statuses. Lists the task statuses of a workspace, or of every workspace.",
    inputSchema: {
      "type": "object",
      "properties": {
        "workspaceId": {
          "type": "string",
          "description": "Leave out for every workspace."
        }
      }
    },
  },
  {
    name: 'motion_user_list',
    description: "List users. Lists the people in a workspace or team, with the ids that assigneeId takes.",
    inputSchema: {
      "type": "object",
      "properties": {
        "workspaceId": {
          "type": "string"
        },
        "teamId": {
          "type": "string"
        }
      }
    },
  },
  {
    name: 'motion_user_me',
    description: "Get the account owner. Reads the Motion user this server signs in as.",
    inputSchema: {
      "type": "object",
      "properties": {}
    },
  },
  {
    name: 'motion_schedule_list',
    description: "List schedules. Lists the account's schedules (such as Work Hours) with their hours and time zone.",
    inputSchema: {
      "type": "object",
      "properties": {}
    },
  },
];
