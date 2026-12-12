// Motion custom fields
// Motion's custom-field endpoints are in beta: workspace fields, and the values
// set on tasks and projects.

import type { MotionApi } from '../../services/motion/api/motion-api.js';
import type {
  CustomFieldTarget,
  MotionCustomFieldFields,
  MotionCustomFieldInfo,
  MotionCustomFieldType,
} from '../../services/motion/api/types.js';

export interface SetMotionCustomFieldValue {
  readonly target: CustomFieldTarget;
  readonly targetId: string;
  readonly customFieldId: string;
  readonly type: MotionCustomFieldType;
  readonly value?: unknown;
}

export interface MotionCustomFields {
  readonly list: (workspaceId: string) => Promise<MotionCustomFieldInfo[]>;
  readonly create: (workspaceId: string, fields: MotionCustomFieldFields) => Promise<{ id: string; type: string }>;
  readonly remove: (workspaceId: string, customFieldId: string) => Promise<void>;
  readonly setValue: (request: SetMotionCustomFieldValue) => Promise<{ type: string; value: unknown }>;
  readonly removeValue: (target: CustomFieldTarget, targetId: string, valueId: string) => Promise<void>;
}

export function createMotionCustomFields(deps: { readonly api: MotionApi }): MotionCustomFields {
  const { api } = deps;
  return {
    list: workspaceId => api.customFields.list(workspaceId),
    create: (workspaceId, fields) => api.customFields.create(workspaceId, fields),
    remove: (workspaceId, customFieldId) => api.customFields.remove(workspaceId, customFieldId),
    setValue: request =>
      api.customFields.setValue(request.target, request.targetId, {
        customFieldInstanceId: request.customFieldId,
        value: request.value === undefined ? { type: request.type } : { type: request.type, value: request.value },
      }),
    removeValue: (target, targetId, valueId) => api.customFields.removeValue(target, targetId, valueId),
  };
}
