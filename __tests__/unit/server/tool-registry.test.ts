// Keeps the tools described to clients (generated from the schemas) and the
// tools the server runs and validates in step, so a field can't be offered in
// one place and rejected or dropped in the other.

import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';
import { MCPTools } from '../../../src/api/mcp/v1-routes/tools';
import { toolRegistry } from '../../../src/server/mcp-server';
import type { Dependencies } from '../../../src/setup/dependencies';

const registry = toolRegistry({ controllers: {} } as unknown as Dependencies);

function shapeOf(schema: z.ZodTypeAny): Record<string, z.ZodTypeAny> {
  if (schema instanceof z.ZodObject) return schema.shape;
  if (schema instanceof z.ZodEffects) return shapeOf(schema.innerType());
  throw new Error('Tool schemas must be objects');
}

function isOptional(field: z.ZodTypeAny): boolean {
  return field.safeParse(undefined).success;
}

describe('tool registry', () => {
  it('runs every tool it describes, and describes every tool it runs', () => {
    expect(Object.keys(registry).sort()).toEqual(MCPTools.map(tool => tool.name).sort());
  });

  it.each(MCPTools.map(tool => [tool.name, tool] as const))('%s accepts exactly the fields it describes', (name, tool) => {
    const shape = shapeOf(registry[name]!.schema as z.ZodTypeAny);
    const described = Object.keys((tool.inputSchema.properties ?? {}) as Record<string, unknown>).sort();
    expect(Object.keys(shape).sort()).toEqual(described);

    const required = [...((tool.inputSchema.required as string[] | undefined) ?? [])].sort();
    const validatedRequired = Object.entries(shape)
      .filter(([, field]) => !isOptional(field))
      .map(([field]) => field)
      .sort();
    expect(validatedRequired).toEqual(required);
  });

  it('gives every tool a description', () => {
    for (const tool of MCPTools) {
      expect(tool.description?.length).toBeGreaterThan(5);
    }
  });
});
