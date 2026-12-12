// Custom Field Controller
// MCP tool handlers for Motion's custom fields (a beta part of Motion's API).

import type { MotionCustomFields } from '../../../app/custom-fields/motion-custom-fields.js';
import { CustomFieldController } from '../v1-routes/routes/CustomFieldControllerRoutes.js';
import { answer } from './tool-response.js';

export function createCustomFieldController(deps: {
  readonly app: { readonly motionCustomFields: MotionCustomFields };
}): CustomFieldController {
  const { motionCustomFields } = deps.app;

  return {
    listCustomFields: ({ workspaceId }) =>
      answer('list custom fields', async () => {
        const fields = await motionCustomFields.list(workspaceId);
        return { customFields: fields, count: fields.length };
      }),

    createCustomField: ({ workspaceId, name, type, format, toggle, options }) =>
      answer('create the custom field', () => {
        const metadata = {
          ...(format ? { format } : {}),
          ...(toggle !== undefined ? { toggle } : {}),
          ...(options ? { options } : {}),
        };
        return motionCustomFields.create(workspaceId, {
          name,
          type,
          ...(Object.keys(metadata).length ? { metadata } : {}),
        });
      }),

    deleteCustomField: ({ workspaceId, customFieldId }) =>
      answer('delete the custom field', async () => {
        await motionCustomFields.remove(workspaceId, customFieldId);
        return { deleted: customFieldId };
      }),

    setCustomFieldValue: request => answer('set the custom field', () => motionCustomFields.setValue(request)),

    removeCustomFieldValue: ({ target, targetId, valueId }) =>
      answer('remove the custom field value', async () => {
        await motionCustomFields.removeValue(target, targetId, valueId);
        return { removed: valueId };
      }),
  };
}
