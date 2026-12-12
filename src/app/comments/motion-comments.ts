// Motion comments
// Comments on a task. Motion takes Markdown and answers with HTML.

import type { MotionApi } from '../../services/motion/api/motion-api.js';
import type { MotionCommentInfo } from '../../services/motion/api/types.js';

export interface MotionComments {
  readonly list: (taskId: string) => Promise<MotionCommentInfo[]>;
  readonly create: (taskId: string, content: string) => Promise<MotionCommentInfo>;
}

export function createMotionComments(deps: { readonly api: MotionApi }): MotionComments {
  return {
    list: taskId => deps.api.comments.list(taskId),
    create: (taskId, content) => deps.api.comments.create(taskId, content),
  };
}
