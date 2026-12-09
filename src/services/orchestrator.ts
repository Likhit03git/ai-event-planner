import { runDevilsAdvocate } from '../agents/devilsAdvocate.js';
import { runMastermind } from '../agents/mastermind.js';
import { runWorkhorse, runWorkhorseFix } from '../agents/workhorse.js';
import { getDisplayEventType, type EventInput } from '../schemas/eventInput.js';
import type {
  AdvocateIssue,
  CodeValidationFinding,
  FinalPlanResult,
  PlanSection,
  PlanStreamEvent,
  WorkhorseOutput,
} from '../schemas/plan.js';
import { validatePlanCode } from '../validators/planValidators.js';
import type { AiCaller } from './geminiClient.js';

/** Callback receiving real-time SSE progress events during orchestration. */
export type ProgressEmitter = (event: PlanStreamEvent) => void;

const SECTION_ORDER: PlanSection[] = ['schedule', 'budget', 'checklist'];

function collectSectionsToFix(
  validatorErrors: CodeValidationFinding[],
  advocateIssues: AdvocateIssue[]
): PlanSection[] {
  const needed = new Set<PlanSection>();

  for (const err of validatorErrors) {
    if (err.section !== 'general') {
      needed.add(err.section);
    }
  }

  for (const issue of advocateIssues) {
    if (issue.severity === 'high' || issue.severity === 'medium') {
      needed.add(issue.section);
    }
  }

  return SECTION_ORDER.filter((s) => needed.has(s));
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Plan generation cancelled', 'AbortError');
  }
}

function emitInitialWaitingStatuses(emit: ProgressEmitter, modelCallsUsed: number): void {
  emit({
    type: 'agent_status',
    agent: 'mastermind',
    status: 'waiting',
    detail: 'Queued to break down your event.',
    modelCallsUsed,
  });
  emit({
    type: 'agent_status',
    agent: 'workhorse',
    status: 'waiting',
    detail: 'Waiting for Mastermind steps.',
    modelCallsUsed,
  });
  emit({
    type: 'agent_status',
    agent: 'advocate',
    status: 'waiting',
    detail: 'Waiting to audit the draft plan.',
    modelCallsUsed,
  });
}

function buildUnresolvedWarnings(
  validatorWarnings: CodeValidationFinding[],
  afterValidatorErrors: CodeValidationFinding[],
  afterIssues: AdvocateIssue[]
): CodeValidationFinding[] {
  return [
    ...validatorWarnings,
    ...afterValidatorErrors.map((err) => ({
      level: 'warning' as const,
      section: err.section,
      code: `UNRESOLVED_${err.code}`,
      message: `Unresolved check: ${err.message}`,
    })),
    ...afterIssues
      .filter((issue) => issue.severity === 'high' || issue.severity === 'medium')
      .map((issue) => ({
        level: 'warning' as const,
        section: issue.section,
        code: `UNRESOLVED_${issue.severity.toUpperCase()}`,
        message: `${issue.severity.toUpperCase()} (${issue.section}): ${issue.problem}`,
      })),
  ];
}

/**
 * Coordinates the multi-agent planning pipeline:
 * Mastermind -> Workhorse -> Code Validators -> Devil's Advocate,
 * with at most one targeted Workhorse fix pass + re-audit (max 5 model calls).
 */
export async function orchestrateEventPlan(
  input: EventInput,
  ai: AiCaller,
  emit: ProgressEmitter,
  signal?: AbortSignal
): Promise<FinalPlanResult> {
  let modelCallsUsed = 0;

  emitInitialWaitingStatuses(emit, modelCallsUsed);

  // 1. Mastermind (Model call 1)
  throwIfAborted(signal);
  emit({
    type: 'agent_status',
    agent: 'mastermind',
    status: 'working',
    detail: 'Breaking the event into structured steps...',
    modelCallsUsed,
  });
  const mastermindOut = await runMastermind(ai, input, signal);
  modelCallsUsed += 1;
  emit({ type: 'mastermind_steps', steps: mastermindOut.steps });
  emit({
    type: 'agent_status',
    agent: 'mastermind',
    status: 'done',
    detail: `Assigned ${String(mastermindOut.steps.length)} steps across schedule, budget, and checklist.`,
    modelCallsUsed,
  });

  // 2. Workhorse (Model call 2)
  throwIfAborted(signal);
  emit({
    type: 'agent_status',
    agent: 'workhorse',
    status: 'working',
    detail: 'Drafting schedule, budget split, and checklist...',
    modelCallsUsed,
  });
  let currentPlan: WorkhorseOutput = await runWorkhorse(ai, input, mastermindOut, signal);
  modelCallsUsed += 1;
  emit({
    type: 'agent_status',
    agent: 'workhorse',
    status: 'done',
    detail: 'Completed initial draft.',
    modelCallsUsed,
  });

  // 3. Code Validators (Pass 1)
  throwIfAborted(signal);
  let validation = validatePlanCode(input, currentPlan);
  const beforeValidatorErrors = [...validation.errors];

  // 4. Devil's Advocate (Model call 3)
  emit({
    type: 'agent_status',
    agent: 'advocate',
    status: 'working',
    detail: 'Auditing schedule, budget, and checklist for risks...',
    modelCallsUsed,
  });
  const advocateRound1 = await runDevilsAdvocate(
    ai,
    input,
    currentPlan,
    validation.errors,
    1,
    signal
  );
  modelCallsUsed += 1;
  const beforeIssues = [...advocateRound1.issues];

  emit({
    type: 'issues_found',
    round: 1,
    advocateIssues: beforeIssues,
    validatorErrors: beforeValidatorErrors,
    warnings: validation.warnings,
  });

  const sectionsToFix = collectSectionsToFix(validation.errors, beforeIssues);
  let afterIssues: AdvocateIssue[] = beforeIssues;
  let afterValidatorErrors: CodeValidationFinding[] = beforeValidatorErrors;
  let fixesAttempted = false;

  // 5. Targeted Workhorse Fix + Re-validation + Devil's Advocate Pass 2 (Model calls 4 & 5)
  if (sectionsToFix.length > 0) {
    fixesAttempted = true;
    throwIfAborted(signal);

    emit({
      type: 'agent_status',
      agent: 'advocate',
      status: 'sent_back',
      detail: `Flagged issues in ${sectionsToFix.join(', ')}; sending back for fixes.`,
      modelCallsUsed,
    });
    emit({
      type: 'agent_status',
      agent: 'workhorse',
      status: 'sent_back',
      detail: `Revising ${sectionsToFix.join(', ')} based on review feedback...`,
      modelCallsUsed,
    });
    emit({
      type: 'fix_started',
      sections: sectionsToFix,
      detail: `Fixing ${sectionsToFix.join(', ')}`,
    });

    const fixed = await runWorkhorseFix(
      ai,
      input,
      currentPlan,
      sectionsToFix,
      validation.errors,
      beforeIssues,
      signal
    );
    modelCallsUsed += 1;

    currentPlan = {
      schedule:
        sectionsToFix.includes('schedule') && fixed.schedule
          ? fixed.schedule
          : currentPlan.schedule,
      budget: sectionsToFix.includes('budget') && fixed.budget ? fixed.budget : currentPlan.budget,
      checklist:
        sectionsToFix.includes('checklist') && fixed.checklist
          ? fixed.checklist
          : currentPlan.checklist,
    };

    emit({
      type: 'agent_status',
      agent: 'workhorse',
      status: 'done',
      detail: `Updated ${sectionsToFix.join(', ')}.`,
      modelCallsUsed,
    });

    // Re-run code validators
    throwIfAborted(signal);
    validation = validatePlanCode(input, currentPlan);
    afterValidatorErrors = [...validation.errors];

    // Devil's Advocate Pass 2 (Model call 5)
    emit({
      type: 'agent_status',
      agent: 'advocate',
      status: 'working',
      detail: 'Re-checking updated sections...',
      modelCallsUsed,
    });
    const advocateRound2 = await runDevilsAdvocate(
      ai,
      input,
      currentPlan,
      validation.errors,
      2,
      signal
    );
    modelCallsUsed += 1;
    afterIssues = [...advocateRound2.issues];

    emit({
      type: 'issues_found',
      round: 2,
      advocateIssues: afterIssues,
      validatorErrors: afterValidatorErrors,
      warnings: validation.warnings,
    });
  }

  emit({
    type: 'agent_status',
    agent: 'advocate',
    status: 'done',
    detail:
      afterIssues.length === 0 && afterValidatorErrors.length === 0
        ? 'Audit passed with zero open issues.'
        : `Audit complete (${String(afterIssues.length + afterValidatorErrors.length)} item(s) noted).`,
    modelCallsUsed,
  });

  const finalResult: FinalPlanResult = {
    input: {
      eventType: getDisplayEventType(input),
      date: input.date,
      budgetInr: input.budgetInr,
      guests: input.guests,
      startTime: input.startTime,
      endTime: input.endTime,
      city: input.city,
      notes: input.notes,
    },
    steps: mastermindOut.steps,
    schedule: currentPlan.schedule,
    budget: currentPlan.budget,
    checklist: currentPlan.checklist,
    budgetSummary: validation.budgetSummary,
    warnings: buildUnresolvedWarnings(validation.warnings, afterValidatorErrors, afterIssues),
    advocateReport: {
      beforeIssues,
      afterIssues,
      beforeValidatorErrors,
      afterValidatorErrors,
      fixedSections: sectionsToFix,
      fixesAttempted,
      modelCallsUsed,
    },
    cached: false,
  };

  emit({ type: 'plan_complete', plan: finalResult });
  return finalResult;
}
