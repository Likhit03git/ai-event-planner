import { Router, type Request, type Response } from 'express';
import { EventInputSchema } from '../schemas/eventInput.js';
import type { PlanStreamEvent } from '../schemas/plan.js';
import { GeminiClientError, type AiCaller } from '../services/geminiClient.js';
import { orchestrateEventPlan } from '../services/orchestrator.js';
import { PlanCache } from '../services/planCache.js';

function writeSseEvent(res: Response, event: PlanStreamEvent): void {
  if (res.writableEnded) {
    return;
  }
  res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
}

function getSafeErrorMessage(err: unknown): string {
  if (err instanceof GeminiClientError) {
    switch (err.code) {
      case 'CONFIG':
        return 'AI planner is not configured on the server.';
      case 'TIMEOUT':
        return 'The AI planner took too long to respond. Please try again.';
      case 'ABORTED':
        return 'Plan generation was cancelled.';
      case 'INVALID_OUTPUT':
      case 'UPSTREAM':
        return 'The AI planner could not complete a valid plan right now. Please retry.';
    }
  }
  return 'Could not generate your event plan right now. Please try again.';
}

export interface PlanRouterDeps {
  ai: AiCaller;
  cache: PlanCache;
}

export function createPlanRouter({ ai, cache }: PlanRouterDeps): Router {
  const router = Router();

  router.post('/plan', async (req: Request, res: Response): Promise<void> => {
    const parsed = EventInputSchema.safeParse(req.body);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] ? String(issue.path[0]) : 'form';
        if (!(key in fieldErrors)) {
          fieldErrors[key] = issue.message;
        }
      }
      res.status(400).json({
        error: 'Please check your event inputs and fix the highlighted fields.',
        fieldErrors,
      });
      return;
    }

    const input = parsed.data;
    const cacheKey = PlanCache.buildKey(input, ai.getModelName());

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const cached = cache.get(cacheKey);
    if (cached) {
      const modelCalls = cached.advocateReport.modelCallsUsed;
      writeSseEvent(res, {
        type: 'agent_status',
        agent: 'mastermind',
        status: 'done',
        detail: `Loaded ${String(cached.steps.length)} cached steps.`,
        modelCallsUsed: 0,
      });
      writeSseEvent(res, {
        type: 'mastermind_steps',
        steps: cached.steps,
      });
      writeSseEvent(res, {
        type: 'agent_status',
        agent: 'workhorse',
        status: 'done',
        detail: 'Loaded plan from cache.',
        modelCallsUsed: 0,
      });
      writeSseEvent(res, {
        type: 'agent_status',
        agent: 'advocate',
        status: 'done',
        detail: `Loaded verified audit (${String(modelCalls)} original calls).`,
        modelCallsUsed: 0,
      });
      writeSseEvent(res, {
        type: 'plan_complete',
        plan: { ...cached, cached: true },
      });
      res.end();
      return;
    }

    const abortController = new AbortController();
    const onClose = (): void => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    res.on('close', onClose);

    try {
      const plan = await orchestrateEventPlan(
        input,
        ai,
        (event) => {
          writeSseEvent(res, event);
        },
        abortController.signal
      );

      if (!abortController.signal.aborted) {
        cache.set(cacheKey, plan);
      }
    } catch (err) {
      if (!abortController.signal.aborted && !res.writableEnded) {
        writeSseEvent(res, {
          type: 'error',
          message: getSafeErrorMessage(err),
        });
      }
    } finally {
      res.off('close', onClose);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  return router;
}
