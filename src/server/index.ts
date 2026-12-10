#!/usr/bin/env ts-node

// Motion MCP Server Entry Point
// Follows the work-stable-api pattern: Controller > App > Services

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { logger } from '../services/utils/logger.js';
import { Config, createDependencies, Dependencies } from '../setup/dependencies.js';
import { loadHttpAuthConfig } from './http/auth-config.js';
import { startHttpServer } from './http/http-server.js';
import { createMcpServer } from './mcp-server.js';

// Load environment configuration
import * as dotenv from 'dotenv';
dotenv.config({ override: true });

function loadConfig(): Config {
  const apiKey = process.env.MOTION_API_KEY;
  const workspaceId = process.env.MOTION_WORKSPACE_ID;
  const baseUrl = process.env.MOTION_BASE_URL;
  
  // Debug logging for environment variables
  logger.info('Debug: Environment variables', {
    hasApiKey: !!apiKey,
    apiKeyLength: apiKey ? apiKey.length : 0,
    workspaceId: workspaceId ? `${workspaceId.substring(0, 8)}...` : 'undefined',
    baseUrl: baseUrl || 'undefined',
    envKeys: Object.keys(process.env).filter(key => key.startsWith('MOTION_')).length
  });
  
  if (!apiKey) {
    throw new Error('MOTION_API_KEY environment variable is required');
  }

  return {
    motion: {
      apiKey,
      baseUrl,
      workspaceId,
    },
    ai: {
      apiKey: process.env.AI_API_KEY,
      model: process.env.AI_MODEL || 'gpt-4o-mini',
    },
  };
}

async function runStdio(dependencies: Dependencies): Promise<void> {
  const server = createMcpServer(dependencies);
  await server.connect(new StdioServerTransport());
  logger.info('Motion MCP Server running on stdio');
}

async function runHttp(dependencies: Dependencies): Promise<void> {
  // Fail fast, before binding a port, if no authentication is configured.
  const auth = loadHttpAuthConfig();
  // MCP_PORT wins; otherwise use PORT, which Cloud Run sets for the container.
  const port = Number.parseInt(process.env.MCP_PORT || process.env.PORT || '4000', 10);
  const host = process.env.MCP_HOST || '0.0.0.0';

  const httpServer = await startHttpServer({ auth, createServer: () => createMcpServer(dependencies) }, port, host);

  // Field names avoid words like "auth" and "token", which the logger redacts.
  const signInModes = [auth.oauth ? 'oauth-password' : '', auth.staticToken ? 'static-bearer' : '']
    .filter(Boolean)
    .join(', ');
  logger.info(`Motion MCP Server running on HTTP transport at ${host}:${port}`, {
    endpoint: '/mcp',
    signIn: signInModes || 'none (MCP_ALLOW_UNAUTHENTICATED)',
  });
  if (auth.allowUnauthenticated) {
    logger.warn('MCP_ALLOW_UNAUTHENTICATED=true: anyone who can reach this port can use your Motion account');
  }

  const shutdown = (signal: string) => {
    logger.info(`Received ${signal}, shutting down HTTP server`);
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

// Main entry point
async function main() {
  logger.info('Starting Motion MCP Server');
  const transportType = process.env.MCP_TRANSPORT || 'stdio';
  if (transportType !== 'stdio' && transportType !== 'http') {
    throw new Error(`MCP_TRANSPORT must be "stdio" or "http", got "${transportType}"`);
  }
  if (transportType === 'http') {
    // Check auth settings before touching the Motion API.
    loadHttpAuthConfig();
  }

  const config = loadConfig();
  const dependencies = await createDependencies(config);
  logger.info('Server initialized successfully', {
    hasMotionApiKey: !!config.motion.apiKey,
    hasAIKey: !!(config.ai && config.ai.apiKey),
  });

  if (transportType === 'http') {
    await runHttp(dependencies);
  } else {
    await runStdio(dependencies);
  }
}

main().catch((error) => {
  logger.error('Fatal error', {
    error: error instanceof Error ? {
      name: error.name,
      message: error.message,
      stack: error.stack,
    } : String(error),
  });
  process.exit(1);
});