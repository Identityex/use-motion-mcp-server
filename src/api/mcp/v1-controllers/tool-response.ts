// Tool responses
// The shape every Motion tool answers with: JSON text, or an error the caller
// can read and act on.

import type { MCPToolResponse } from '../v1-routes/models/index.js';

export function toolResult(data: unknown): MCPToolResponse {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

export function toolError(action: string, error: unknown): MCPToolResponse {
  const message = error instanceof Error ? error.message : String(error);
  return { content: [{ type: 'text', text: `Could not ${action}: ${message}` }], isError: true };
}

/** Runs a tool and turns a thrown error into an error response. */
export async function answer(action: string, run: () => Promise<unknown>): Promise<MCPToolResponse> {
  try {
    return toolResult(await run());
  } catch (error) {
    return toolError(action, error);
  }
}
