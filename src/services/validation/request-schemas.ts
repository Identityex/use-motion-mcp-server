// Request validation schemas for MCP tools
// Provides comprehensive validation for all incoming requests

import { z } from 'zod';
import { validators } from './validators.js';

// Shared pieces
const duration = z.union([z.number().int().min(1), z.enum(['NONE', 'REMINDER'])]);
const labels = z.array(z.string().min(1).max(100)).max(50);
const autoScheduled = z
  .object({
    startDate: validators.isoDate.optional(),
    deadlineType: z.enum(['HARD', 'SOFT', 'NONE']).optional(),
    schedule: z.string().min(1).max(100).optional(),
  })
  .nullable();
const customFieldType = z.enum([
  'text', 'url', 'date', 'person', 'multiPerson', 'phone',
  'select', 'multiSelect', 'number', 'email', 'checkbox', 'relatedTo',
]);
const customFieldTarget = z.enum(['task', 'project']);
const anyId = z.string().min(1).max(128);

// Project request schemas
export const listProjectsRequestSchema = z.object({
  workspaceId: validators.workspaceId.optional(),
});

export const getProjectRequestSchema = z.object({
  projectId: validators.projectId,
});

export const createProjectRequestSchema = z.object({
  name: validators.name,
  workspaceId: validators.workspaceId.optional(),
  description: validators.description,
  dueDate: validators.isoDate.optional(),
  priority: validators.priority.optional(),
  labels: labels.optional(),
  projectDefinitionId: anyId.optional(),
  stages: z
    .array(
      z.object({
        stageDefinitionId: anyId,
        dueDate: validators.isoDate,
        variableInstances: z.array(z.object({ variableName: z.string().min(1), value: z.string() })).optional(),
      })
    )
    .optional(),
});

export const bindProjectRequestSchema = z.object({
  projectId: validators.projectId,
});

export const syncProjectRequestSchema = z.object({
  projectId: validators.projectId,
  force: z.boolean().optional(),
});

// Task request schemas
const taskDetails = {
  description: validators.description,
  priority: validators.priority.optional(),
  status: validators.statusName.optional(),
  dueDate: validators.isoDate.optional(),
  duration: duration.optional(),
  labels: labels.optional(),
  assigneeId: validators.userId.optional(),
  autoScheduled: autoScheduled.optional(),
};

export const createTaskRequestSchema = z.object({
  name: validators.name,
  projectId: validators.projectId.optional(),
  workspaceId: validators.workspaceId.optional(),
  ...taskDetails,
  unassigned: z.boolean().optional(),
  enrich: z.boolean().optional(),
});

export const batchCreateTasksRequestSchema = z.object({
  goal: z.string().min(1, 'Goal is required').max(1000, 'Goal too long'),
  projectId: validators.projectId,
  maxTasks: z.number().int().min(1).max(20).optional(),
  context: z.string().max(5000).optional(),
});

export const listTasksRequestSchema = z.object({
  workspaceId: validators.workspaceId.optional(),
  projectId: validators.projectId.optional(),
  assigneeId: validators.userId.optional(),
  label: z.string().min(1).max(100).optional(),
  name: z.string().min(1).max(255).optional(),
  status: validators.statusName.optional(),
  priority: validators.priority.optional(),
  limit: z.number().int().min(1).max(100).optional(),
  cursor: validators.cursor,
});

export const searchTasksRequestSchema = z.object({
  query: z.string().min(1).max(255),
  projectId: validators.projectId.optional(),
  status: validators.status.optional(),
});

export const updateTaskRequestSchema = z.object({
  taskId: validators.taskId,
  name: validators.name.optional(),
  projectId: validators.projectId.nullable().optional(),
  ...taskDetails,
});

export const taskIdRequestSchema = z.object({
  taskId: validators.taskId,
});

export const completeTaskRequestSchema = taskIdRequestSchema;

export const moveTaskRequestSchema = z.object({
  taskId: validators.taskId,
  targetProjectId: validators.projectId.nullable().optional(),
  targetWorkspaceId: validators.workspaceId.optional(),
  assigneeId: validators.userId.optional(),
});

export const enrichTaskRequestSchema = z.object({
  taskId: validators.taskId,
  context: z.string().max(10000).optional(),
});

export const analyzeTaskRequestSchema = z.object({
  taskId: validators.taskId,
});

// Recurring task request schemas
export const workspaceIdRequestSchema = z.object({
  workspaceId: validators.workspaceId.optional(),
});

export const requiredWorkspaceIdRequestSchema = z.object({
  workspaceId: validators.workspaceId,
});

export const createRecurringTaskRequestSchema = z.object({
  name: validators.name,
  frequency: z.string().min(1).max(200),
  workspaceId: validators.workspaceId.optional(),
  assigneeId: validators.userId.optional(),
  description: validators.description,
  priority: z.enum(['HIGH', 'MEDIUM']).optional(),
  duration: z.union([z.number().int().min(1), z.literal('REMINDER')]).optional(),
  deadlineType: z.enum(['HARD', 'SOFT']).optional(),
  startingOn: validators.isoDate.optional(),
  idealTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm, such as 09:30').optional(),
  schedule: z.string().min(1).max(100).optional(),
});

export const deleteRecurringTaskRequestSchema = z.object({
  recurringTaskId: anyId,
});

// Comment request schemas
export const createCommentRequestSchema = z.object({
  taskId: validators.taskId,
  content: z.string().min(1).max(20000),
});

// Custom field request schemas
export const createCustomFieldRequestSchema = z.object({
  workspaceId: validators.workspaceId,
  name: validators.name,
  type: customFieldType,
  format: z.enum(['plain', 'formatted', 'percent']).optional(),
  toggle: z.boolean().optional(),
  options: z
    .array(z.object({ id: z.string().optional(), value: z.string().min(1), color: z.string().optional() }))
    .optional(),
});

export const deleteCustomFieldRequestSchema = z.object({
  workspaceId: validators.workspaceId,
  customFieldId: anyId,
});

export const setCustomFieldValueRequestSchema = z.object({
  target: customFieldTarget,
  targetId: anyId,
  customFieldId: anyId,
  type: customFieldType,
  value: z.unknown().optional(),
});

export const removeCustomFieldValueRequestSchema = z.object({
  target: customFieldTarget,
  targetId: anyId,
  valueId: anyId,
});

// Reference request schemas
export const listUsersRequestSchema = z.object({
  workspaceId: validators.workspaceId.optional(),
  teamId: anyId.optional(),
});

export const emptyRequestSchema = z.object({});

// Workflow request schemas
export const planWorkflowRequestSchema = z.object({
  goal: z.string().min(1).max(1000),
  projectId: validators.projectId,
  context: z.string().max(10000).optional(),
  constraints: z.record(z.unknown()).optional(),
});

// Sync request schemas
export const syncAllRequestSchema = z.object({
  force: z.boolean().optional(),
});

export const checkSyncRequestSchema = z.object({
  projectId: validators.projectId.optional(),
});

// Context request schemas
export const saveContextRequestSchema = z.object({
  projectId: validators.projectId,
  context: z.string().max(100000), // Allow larger context
});

export const loadContextRequestSchema = z.object({
  projectId: validators.projectId,
});

// Docs request schemas
export const createDocsRequestSchema = z.object({
  projectId: validators.projectId,
  type: z.enum(['readme', 'architecture', 'api', 'user-guide']),
  template: z.string().max(100000).optional(),
});

export const updateDocsRequestSchema = z.object({
  projectId: validators.projectId,
  docId: validators.fileName,
  content: z.string().max(100000),
});

export const statusReportRequestSchema = z.object({
  projectId: validators.projectId,
  format: z.enum(['markdown', 'json', 'summary']).optional().default('markdown'),
  includeMetrics: z.boolean().optional().default(true),
});

// Type exports for validated requests
export type ListProjectsRequest = z.infer<typeof listProjectsRequestSchema>;
export type CreateProjectRequest = z.infer<typeof createProjectRequestSchema>;
export type BindProjectRequest = z.infer<typeof bindProjectRequestSchema>;
export type SyncProjectRequest = z.infer<typeof syncProjectRequestSchema>;

export type CreateTaskRequest = z.infer<typeof createTaskRequestSchema>;
export type BatchCreateTasksRequest = z.infer<typeof batchCreateTasksRequestSchema>;
export type ListTasksRequest = z.infer<typeof listTasksRequestSchema>;
export type SearchTasksRequest = z.infer<typeof searchTasksRequestSchema>;
export type UpdateTaskRequest = z.infer<typeof updateTaskRequestSchema>;
export type CompleteTaskRequest = z.infer<typeof completeTaskRequestSchema>;
export type MoveTaskRequest = z.infer<typeof moveTaskRequestSchema>;
export type EnrichTaskRequest = z.infer<typeof enrichTaskRequestSchema>;
export type AnalyzeTaskRequest = z.infer<typeof analyzeTaskRequestSchema>;

export type PlanWorkflowRequest = z.infer<typeof planWorkflowRequestSchema>;
export type SyncAllRequest = z.infer<typeof syncAllRequestSchema>;
export type CheckSyncRequest = z.infer<typeof checkSyncRequestSchema>;
export type SaveContextRequest = z.infer<typeof saveContextRequestSchema>;
export type LoadContextRequest = z.infer<typeof loadContextRequestSchema>;
export type CreateDocsRequest = z.infer<typeof createDocsRequestSchema>;
export type UpdateDocsRequest = z.infer<typeof updateDocsRequestSchema>;
export type StatusReportRequest = z.infer<typeof statusReportRequestSchema>;

// Workspace schemas
export const listWorkspacesRequestSchema = z.object({
  limit: z.number().min(1).max(100).default(50).optional(),
  cursor: z.string().optional(),
});

export const setDefaultWorkspaceRequestSchema = z.object({
  workspaceId: z.string(),
});

export const getWorkspaceSettingsRequestSchema = z.object({
  workspaceId: z.string().optional(),
});

export const updateWorkspaceSettingsRequestSchema = z.object({
  workspaceId: z.string(),
  settings: z.record(z.any()).optional(),
});

export type ListWorkspacesRequest = z.infer<typeof listWorkspacesRequestSchema>;
export type SetDefaultWorkspaceRequest = z.infer<typeof setDefaultWorkspaceRequestSchema>;
export type GetWorkspaceSettingsRequest = z.infer<typeof getWorkspaceSettingsRequestSchema>;
export type UpdateWorkspaceSettingsRequest = z.infer<typeof updateWorkspaceSettingsRequestSchema>;