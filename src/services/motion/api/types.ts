// Motion API shapes
// Written from Motion's public API reference (docs.usemotion.com). Field names
// match the API exactly; these are the shapes Motion sends and accepts.

export type MotionPriority = 'ASAP' | 'HIGH' | 'MEDIUM' | 'LOW';
export type MotionDeadlineType = 'HARD' | 'SOFT' | 'NONE';
/** Minutes (a whole number above 0), or Motion's "NONE" or "REMINDER". */
export type MotionDuration = number | 'NONE' | 'REMINDER';

export interface MotionStatusInfo {
  readonly name: string;
  readonly isDefaultStatus: boolean;
  readonly isResolvedStatus: boolean;
}

export interface MotionLabel {
  readonly name: string;
}

export interface MotionPerson {
  readonly id: string;
  readonly name?: string;
  readonly email: string;
}

export interface MotionWorkspaceInfo {
  readonly id: string;
  readonly name: string;
  readonly teamId: string | null;
  readonly type: string;
  readonly labels: readonly MotionLabel[];
  readonly statuses: readonly MotionStatusInfo[];
}

export type MotionCustomFieldType =
  | 'text'
  | 'url'
  | 'date'
  | 'person'
  | 'multiPerson'
  | 'phone'
  | 'select'
  | 'multiSelect'
  | 'number'
  | 'email'
  | 'checkbox'
  | 'relatedTo';

export interface MotionCustomFieldValue {
  readonly type: MotionCustomFieldType;
  readonly value: unknown;
}

export interface MotionProjectInfo {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly workspaceId: string;
  readonly status?: MotionStatusInfo;
  readonly createdTime?: string;
  readonly updatedTime?: string;
  readonly customFieldValues?: Readonly<Record<string, MotionCustomFieldValue>>;
}

export interface MotionChunk {
  readonly id: string;
  readonly duration: number;
  readonly scheduledStart: string;
  readonly scheduledEnd: string;
  readonly completedTime?: string | null;
  readonly isFixed: boolean;
}

export interface MotionTaskInfo {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly duration?: MotionDuration;
  readonly dueDate?: string | null;
  readonly deadlineType: MotionDeadlineType;
  readonly parentRecurringTaskId: string | null;
  readonly completed: boolean;
  readonly completedTime?: string | null;
  readonly updatedTime?: string;
  readonly startOn?: string | null;
  readonly creator: MotionPerson;
  readonly project?: MotionProjectInfo | null;
  readonly workspace: MotionWorkspaceInfo;
  readonly status: MotionStatusInfo;
  readonly priority: MotionPriority;
  readonly labels: readonly MotionLabel[];
  readonly assignees: readonly MotionPerson[];
  readonly scheduledStart?: string | null;
  readonly scheduledEnd?: string | null;
  readonly createdTime: string;
  readonly schedulingIssue: boolean;
  readonly lastInteractedTime?: string;
  readonly customFieldValues?: Readonly<Record<string, MotionCustomFieldValue>>;
  readonly chunks?: readonly MotionChunk[];
}

export interface MotionAutoSchedule {
  readonly startDate?: string;
  readonly deadlineType?: MotionDeadlineType;
  readonly schedule?: string;
}

/** The body Motion takes to create a task. */
export interface MotionTaskFields {
  readonly name: string;
  readonly workspaceId: string;
  readonly dueDate?: string;
  readonly duration?: MotionDuration;
  readonly status?: string;
  readonly autoScheduled?: MotionAutoSchedule | null;
  readonly projectId?: string | null;
  readonly description?: string;
  readonly priority?: MotionPriority;
  readonly labels?: readonly string[];
  readonly assigneeId?: string | null;
}

/**
 * The body Motion takes to update a task. Motion's reference lists workspaceId
 * here too, but the live API refuses it ("property workspaceId should not
 * exist"); a task changes workspace only through the move endpoint.
 */
export type MotionTaskChanges = Partial<Omit<MotionTaskFields, 'workspaceId'>>;

export interface MotionTaskQuery {
  readonly workspaceId?: string;
  readonly projectId?: string;
  readonly assigneeId?: string;
  readonly label?: string;
  readonly name?: string;
  /** Exact status names. Motion can't combine this with includeAllStatuses. */
  readonly status?: readonly string[];
  readonly includeAllStatuses?: boolean;
}

export interface MotionStageInput {
  readonly stageDefinitionId: string;
  readonly dueDate: string;
  readonly variableInstances?: readonly { readonly variableName: string; readonly value: string }[];
}

export interface MotionProjectFields {
  readonly name: string;
  readonly workspaceId: string;
  readonly dueDate?: string;
  readonly description?: string;
  readonly labels?: readonly string[];
  readonly priority?: MotionPriority;
  readonly projectDefinitionId?: string;
  readonly stages?: readonly MotionStageInput[];
}

export interface MotionRecurringTaskInfo {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly workspace: MotionWorkspaceInfo;
  readonly creator: MotionPerson;
  readonly assignee: MotionPerson;
  readonly project?: MotionProjectInfo | null;
  readonly status: MotionStatusInfo;
  readonly priority: MotionPriority;
  readonly labels: readonly MotionLabel[];
}

export interface MotionRecurringTaskFields {
  readonly name: string;
  readonly workspaceId: string;
  readonly assigneeId: string;
  /** Motion's frequency string, such as "weekly_specific_days_[MO, TH]". */
  readonly frequency: string;
  readonly deadlineType?: 'HARD' | 'SOFT';
  readonly duration?: number | 'REMINDER';
  readonly startingOn?: string;
  readonly idealTime?: string;
  readonly schedule?: string;
  readonly description?: string;
  readonly priority?: 'HIGH' | 'MEDIUM';
}

export interface MotionCommentInfo {
  readonly id: string;
  readonly taskId: string;
  readonly content: string;
  readonly createdAt: string;
  readonly creator: MotionPerson;
}

export interface MotionCustomFieldInfo {
  readonly id: string;
  readonly field: MotionCustomFieldType;
  readonly name?: string;
}

export interface MotionCustomFieldOption {
  readonly id?: string;
  readonly value: string;
  readonly color?: string;
}

export interface MotionCustomFieldFields {
  readonly name: string;
  readonly type: MotionCustomFieldType;
  readonly metadata?: {
    readonly format?: 'plain' | 'formatted' | 'percent';
    readonly toggle?: boolean;
    readonly options?: readonly MotionCustomFieldOption[];
  };
}

export interface MotionScheduleInfo {
  readonly name: string;
  readonly isDefaultTimezone: boolean;
  readonly timezone: string;
  readonly schedule: Readonly<Record<string, readonly { readonly start: string; readonly end: string }[]>>;
}

/** What a task or project custom field is set to. */
export interface MotionCustomFieldValueInput {
  readonly customFieldInstanceId: string;
  readonly value: { readonly type: MotionCustomFieldType; readonly value?: unknown };
}

export type CustomFieldTarget = 'task' | 'project';
