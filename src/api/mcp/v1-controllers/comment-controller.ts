// Comment Controller
// MCP tool handlers for comments on Motion tasks.

import type { MotionComments } from '../../../app/comments/motion-comments.js';
import { CommentController } from '../v1-routes/routes/CommentControllerRoutes.js';
import { answer } from './tool-response.js';

export function createCommentController(deps: {
  readonly app: { readonly motionComments: MotionComments };
}): CommentController {
  const { motionComments } = deps.app;

  return {
    listComments: ({ taskId }) =>
      answer('list comments', async () => {
        const comments = await motionComments.list(taskId);
        return { comments, count: comments.length };
      }),

    createComment: ({ taskId, content }) =>
      answer('add the comment', () => motionComments.create(taskId, content)),
  };
}
