#!/usr/bin/env ts-node

// Motion MCP Server Entry Point
// Follows the work-stable-api pattern: Controller > App > Services

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { logger } from '../services/utils/logger.js';
import { Config, createDependencies, Dependencies } from '../setup/dependencies.js';
import { loadHttpAuthConfig } from './http/auth-config.js';
import { startHttpServer, TaskWatchRoute } from './http/http-server.js';
import { loadTaskWatchConfig, TaskWatchConfig } from './http/task-watch-config.js';
import { OwnTaskLedger, runNewTaskWatch } from '../app/task-watch/new-task-watch.js';
import { createMotionApi } from '../services/motion/api/motion-api.js';
import { createRoutineNotifier } from '../services/task-watch/routine-notifier.js';
import { createGoogleIdTokenVerifier } from '../services/task-watch/google-id-token.js';
import { safeEqual } from './http/token-signer.js';
import {
  createCloudStorageStateStore,
  createFileStateStore,
} from '../services/task-watch/watch-state-stores.js';
import {
  createCloudStorageOwnTaskLedger,
  createFileOwnTaskLedger,
} from '../services/task-watch/own-task-ledger.js';
import { createMcpServer } from './mcp-server.js';

// Load environment configuration
import * as dotenv from 'dotenv';
dotenv.config({ override: true });

function loadConfig(ownTasks?: OwnTaskLedger): Config {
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
      onTaskCreated: ownTasks?.remember,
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

/** Accepts the scheduler's Google OIDC token, the static watch secret, or both, as configured. */
function authorizeWatchCaller(config: TaskWatchConfig): (bearerToken: string) => Promise<boolean> {
  const verifyIdToken = config.googleCaller ? createGoogleIdTokenVerifier(config.googleCaller) : undefined;
  return async bearerToken => {
    if (config.secret && safeEqual(bearerToken, config.secret)) return true;
    return verifyIdToken ? verifyIdToken(bearerToken) : false;
  };
}

function createOwnTaskLedger(config: TaskWatchConfig): OwnTaskLedger {
  return config.ownTasks.kind === 'cloud-storage'
    ? createCloudStorageOwnTaskLedger({ bucket: config.ownTasks.bucket, prefix: config.ownTasks.prefix })
    : createFileOwnTaskLedger(config.ownTasks.path);
}

/** Connects the new task watch to Motion, its watermark store and the Claude routine it wakes. */
function createTaskWatchRoute(
  config: TaskWatchConfig,
  dependencies: Dependencies,
  ownTasks: OwnTaskLedger
): TaskWatchRoute {
  const api = createMotionApi(dependencies.services.motionService.client);
  const store =
    config.state.kind === 'cloud-storage'
      ? createCloudStorageStateStore({ bucket: config.state.bucket, objectName: config.state.objectName })
      : createFileStateStore(config.state.path);
  const notify = createRoutineNotifier({ routineId: config.routineId, token: config.routineToken });
  return {
    authorize: authorizeWatchCaller(config),
    // No workspace filter: Motion then lists open tasks from every workspace the key can see.
    runCheck: () => runNewTaskWatch({ listTasks: () => api.tasks.list({}), store, notify, ownTasks }),
  };
}

interface TaskWatchSetup {
  readonly config: TaskWatchConfig;
  readonly ownTasks: OwnTaskLedger;
}

async function runHttp(dependencies: Dependencies, watch: TaskWatchSetup | undefined): Promise<void> {
  // Fail fast, before binding a port, if no authentication is configured.
  const auth = loadHttpAuthConfig();
  // MCP_PORT wins; otherwise use PORT, which Cloud Run sets for the container.
  const port = Number.parseInt(process.env.MCP_PORT || process.env.PORT || '4000', 10);
  const host = process.env.MCP_HOST || '0.0.0.0';

  const taskWatch = watch ? createTaskWatchRoute(watch.config, dependencies, watch.ownTasks) : undefined;

  const httpServer = await startHttpServer(
    { auth, createServer: () => createMcpServer(dependencies), taskWatch },
    port,
    host
  );

  // Field names avoid words like "auth" and "token", which the logger redacts.
  const signInModes = [auth.oauth ? 'oauth-password' : '', auth.staticToken ? 'static-bearer' : '']
    .filter(Boolean)
    .join(', ');
  logger.info(`Motion MCP Server running on HTTP transport at ${host}:${port}`, {
    endpoint: '/mcp',
    signIn: signInModes || 'none (MCP_ALLOW_UNAUTHENTICATED)',
    newTaskWatch: watch
      ? `on, state in ${watch.config.state.kind}, callers: ${[watch.config.googleCaller ? 'google-oidc' : '', watch.config.secret ? 'static-secret' : ''].filter(Boolean).join(' and ')}`
      : 'off',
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
  let watch: TaskWatchSetup | undefined;
  if (transportType === 'http') {
    // Check auth and watch settings before touching the Motion API.
    loadHttpAuthConfig();
    const watchConfig = loadTaskWatchConfig();
    // The ledger goes into the Motion client too, so tasks Claude creates are recorded and skipped.
    watch = watchConfig ? { config: watchConfig, ownTasks: createOwnTaskLedger(watchConfig) } : undefined;
  }

  const config = loadConfig(watch?.ownTasks);
  const dependencies = await createDependencies(config);
  logger.info('Server initialized successfully', {
    hasMotionApiKey: !!config.motion.apiKey,
    hasAIKey: !!(config.ai && config.ai.apiKey),
  });

  if (transportType === 'http') {
    await runHttp(dependencies, watch);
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