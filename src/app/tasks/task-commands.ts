// Task Commands
// The AI-assisted task writes: creating with an expanded description, breaking a
// goal into tasks, and enriching or sizing a task. Plain reads and writes live in
// motion-tasks.ts.

import type { AIService } from '../../services/ai/ai-service.js';
import type { MotionTaskInfo } from '../../services/motion/api/types.js';
import type { CreateMotionTask, MotionTasks } from './motion-tasks.js';
import type { PriorityInput } from './task-shapes.js';

export interface CreateTaskCommand extends CreateMotionTask {
  /** Have the AI service expand the description before the task is created. */
  readonly enrich?: boolean;
}

export interface TaskCommands {
  readonly createTask: (req: CreateTaskCommand) => Promise<MotionTaskInfo>;
  readonly batchCreateTasks: (req: {
    goal: string;
    projectId: string;
    maxTasks?: number;
    context?: string;
  }) => Promise<{ tasks: Array<{ id: string; name: string }> }>;
  readonly enrichTask: (req: { taskId: string; context?: string }) => Promise<{ taskId: string; enhanced: boolean }>;
  readonly analyzeTask: (req: { taskId: string }) => Promise<{ taskId: string; complexity: string; estimatedDuration: number }>;
}

const AI_PRIORITIES: readonly PriorityInput[] = ['ASAP', 'HIGH', 'MEDIUM', 'LOW', 'URGENT'];

export function createTaskCommands(deps: {
  readonly services: { readonly aiService: AIService };
  readonly motionTasks: MotionTasks;
}): TaskCommands {
  const { aiService } = deps.services;
  const { motionTasks } = deps;

  return {
    createTask: async ({ enrich, ...request }) => {
      const description = enrich
        ? await aiService.enhanceTaskDescription(request.description || request.name, { taskName: request.name })
        : request.description;
      return motionTasks.create({ ...request, description });
    },

    batchCreateTasks: async req => {
      const suggestions = await aiService.breakdownGoal({
        goal: req.goal,
        maxTasks: req.maxTasks || 5,
        context: req.context,
      });

      const created: Array<{ id: string; name: string }> = [];
      for (const suggestion of suggestions) {
        const priority = AI_PRIORITIES.find(value => value === suggestion.priority?.toUpperCase()) ?? 'MEDIUM';
        const task = await motionTasks.create({
          name: suggestion.name,
          description: suggestion.description,
          priority,
          projectId: req.projectId,
          duration: suggestion.estimatedMinutes && suggestion.estimatedMinutes > 0 ? suggestion.estimatedMinutes : undefined,
        });
        created.push({ id: task.id, name: task.name });
      }
      return { tasks: created };
    },

    enrichTask: async req => {
      const task = await motionTasks.get(req.taskId);
      const description = await aiService.enhanceTaskDescription(task.description || task.name, {
        taskName: task.name,
        context: req.context,
      });
      const updated = await motionTasks.update({ taskId: task.id, description });
      return { taskId: updated.id, enhanced: true };
    },

    analyzeTask: async req => {
      const task = await motionTasks.get(req.taskId);
      const analysis = await aiService.analyzeTask({ name: task.name, description: task.description });
      return { taskId: task.id, complexity: analysis.complexity, estimatedDuration: analysis.estimatedMinutes };
    },
  };
}
