import { describe, expect, it } from 'vitest';
import type { EventInput } from '../src/schemas/eventInput.js';
import type { PlanStreamEvent } from '../src/schemas/plan.js';
import type { AiCaller, StructuredCallParams } from '../src/services/geminiClient.js';
import { orchestrateEventPlan } from '../src/services/orchestrator.js';

function makeValidInput(): EventInput {
  return {
    eventType: 'Workshop',
    otherEventType: '',
    date: '2027-01-15',
    budgetInr: 40000,
    guests: 80,
    startTime: '10:00',
    endTime: '17:00',
    city: 'Bengaluru',
    notes: 'Include Wi-Fi backup',
  };
}

class SequenceMockAi implements AiCaller {
  calls: string[] = [];
  private readonly responses: unknown[];

  constructor(responses: unknown[]) {
    this.responses = responses;
  }

  getModelName(): string {
    return 'mock-gemini';
  }

  generateStructured<T>(params: StructuredCallParams<T>): Promise<T> {
    this.calls.push(params.agentName);
    const next = this.responses.shift();
    if (next === undefined) {
      return Promise.reject(new Error('No mock response left'));
    }
    return Promise.resolve(params.zodSchema.parse(next));
  }
}

describe('orchestrateEventPlan', () => {
  it('runs 3 model calls when initial plan passes checks and Devil Advocate finds no high/medium issues', async () => {
    const ai = new SequenceMockAi([
      {
        steps: [
          { id: 's1', section: 'schedule', instructions: 'Build schedule' },
          { id: 's2', section: 'budget', instructions: 'Build budget' },
          { id: 's3', section: 'checklist', instructions: 'Build checklist' },
        ],
      },
      {
        schedule: [
          {
            id: 'sched-1',
            startTime: '10:00',
            endTime: '17:00',
            title: 'Full Workshop',
            description: 'All day workshop',
            owner: 'Lead',
            needsPrep: true,
            outdoor: false,
            backupPlan: '',
          },
        ],
        budget: [
          {
            id: 'bud-1',
            category: 'Venue & Catering',
            description: 'Hall + meals',
            amountInr: 36000,
            isContingency: false,
            perGuest: true,
          },
          {
            id: 'bud-2',
            category: 'Contingency Reserve',
            description: 'Buffer',
            amountInr: 4000,
            isContingency: true,
            perGuest: false,
          },
        ],
        checklist: [
          {
            id: 'chk-1',
            task: 'Confirm Wi-Fi & projector',
            category: 'AV',
            dueBefore: '1 day before',
            owner: 'Lead',
            relatedScheduleId: 'sched-1',
          },
        ],
      },
      {
        issues: [
          {
            severity: 'low',
            section: 'checklist',
            problem: 'Keep spare HDMI cable',
            fix: 'Pack spare cable',
          },
        ],
      },
    ]);

    const events: PlanStreamEvent[] = [];
    const result = await orchestrateEventPlan(makeValidInput(), ai, (ev) => events.push(ev));

    expect(ai.calls).toEqual(['Mastermind', 'Workhorse', "Devil's Advocate"]);
    expect(result.advocateReport.modelCallsUsed).toBe(3);
    expect(result.advocateReport.fixesAttempted).toBe(false);
    expect(events.some((e) => e.type === 'plan_complete')).toBe(true);
  });

  it('runs targeted Workhorse fix and second Devil Advocate pass (max 5 calls) when medium/high issues exist', async () => {
    const ai = new SequenceMockAi([
      // 1. Mastermind
      {
        steps: [
          { id: 's1', section: 'schedule', instructions: 'Build schedule' },
          { id: 's2', section: 'budget', instructions: 'Build budget' },
          { id: 's3', section: 'checklist', instructions: 'Build checklist' },
        ],
      },
      // 2. Workhorse initial (note: contingency too small -> validator error + DA issue on budget)
      {
        schedule: [
          {
            id: 'sched-1',
            startTime: '10:00',
            endTime: '17:00',
            title: 'Workshop',
            description: 'Main session',
            owner: 'Lead',
            needsPrep: true,
            outdoor: false,
            backupPlan: '',
          },
        ],
        budget: [
          {
            id: 'bud-1',
            category: 'Hall',
            description: 'Venue',
            amountInr: 39500,
            isContingency: false,
            perGuest: false,
          },
          {
            id: 'bud-2',
            category: 'Contingency',
            description: 'Too small',
            amountInr: 500,
            isContingency: true,
            perGuest: false,
          },
        ],
        checklist: [
          {
            id: 'chk-1',
            task: 'Setup room',
            category: 'Logistics',
            dueBefore: '1 day before',
            owner: 'Lead',
            relatedScheduleId: 'sched-1',
          },
        ],
      },
      // 3. Devil's Advocate pass 1
      {
        issues: [
          {
            severity: 'high',
            section: 'budget',
            problem: 'Contingency below 5% and no Wi-Fi backup cost',
            fix: 'Increase contingency to at least INR 2,000 and add Wi-Fi backup',
          },
        ],
      },
      // 4. Workhorse fix (budget only)
      {
        budget: [
          {
            id: 'bud-1',
            category: 'Hall & Wi-Fi Backup',
            description: 'Venue + 5G router',
            amountInr: 37000,
            isContingency: false,
            perGuest: false,
          },
          {
            id: 'bud-2',
            category: 'Contingency Reserve',
            description: '7.5% buffer',
            amountInr: 3000,
            isContingency: true,
            perGuest: false,
          },
        ],
      },
      // 5. Devil's Advocate pass 2 (still notes one medium issue -> becomes warning, no 6th call!)
      {
        issues: [
          {
            severity: 'medium',
            section: 'schedule',
            problem: 'Add explicit lunch break slot',
            fix: 'Split 10:00-17:00 with 13:00-14:00 lunch',
          },
        ],
      },
    ]);

    const events: PlanStreamEvent[] = [];
    const result = await orchestrateEventPlan(makeValidInput(), ai, (ev) => events.push(ev));

    expect(ai.calls).toEqual([
      'Mastermind',
      'Workhorse',
      "Devil's Advocate",
      'Workhorse (Fix)',
      "Devil's Advocate",
    ]);
    expect(result.advocateReport.modelCallsUsed).toBe(5);
    expect(result.advocateReport.fixesAttempted).toBe(true);
    expect(result.advocateReport.fixedSections).toEqual(['budget']);
    expect(result.advocateReport.beforeIssues).toHaveLength(1);
    expect(result.advocateReport.afterIssues).toHaveLength(1);
    expect(result.warnings.some((w) => w.code === 'UNRESOLVED_MEDIUM')).toBe(true);
    expect(events.some((e) => e.type === 'fix_started')).toBe(true);
  });

  it('surfaces still-failing validator errors as warnings after 5 model calls without looping', async () => {
    const ai = new SequenceMockAi([
      {
        steps: [
          { id: 's1', section: 'schedule', instructions: 'Build schedule' },
          { id: 's2', section: 'budget', instructions: 'Build budget' },
          { id: 's3', section: 'checklist', instructions: 'Build checklist' },
        ],
      },
      {
        schedule: [
          {
            id: 'sched-1',
            startTime: '10:00',
            endTime: '17:00',
            title: 'Workshop',
            description: 'Main session',
            owner: 'Lead',
            needsPrep: true,
            outdoor: false,
            backupPlan: '',
          },
        ],
        budget: [
          {
            id: 'bud-1',
            category: 'Venue',
            description: 'Hall',
            amountInr: 45000,
            isContingency: false,
            perGuest: false,
          },
        ],
        checklist: [
          {
            id: 'chk-1',
            task: 'Setup room',
            category: 'Logistics',
            dueBefore: '1 day before',
            owner: 'Lead',
            relatedScheduleId: 'sched-1',
          },
        ],
      },
      { issues: [] },
      // Workhorse fix still exceeds budget and omits contingency -> validator errors persist!
      {
        budget: [
          {
            id: 'bud-1',
            category: 'Venue',
            description: 'Still over budget',
            amountInr: 42000,
            isContingency: false,
            perGuest: false,
          },
        ],
      },
      { issues: [] },
    ]);

    const result = await orchestrateEventPlan(makeValidInput(), ai, () => undefined);
    expect(ai.calls).toHaveLength(5);
    expect(result.advocateReport.modelCallsUsed).toBe(5);
    expect(result.advocateReport.afterValidatorErrors.length).toBeGreaterThan(0);
    expect(result.warnings.some((w) => w.code === 'UNRESOLVED_BUDGET_EXCEEDED')).toBe(true);
    expect(result.warnings.some((w) => w.code === 'UNRESOLVED_INSUFFICIENT_CONTINGENCY')).toBe(
      true
    );
  });

  it('stops immediately when AbortSignal is triggered', async () => {
    const controller = new AbortController();
    controller.abort();
    const ai = new SequenceMockAi([]);

    await expect(
      orchestrateEventPlan(makeValidInput(), ai, () => undefined, controller.signal)
    ).rejects.toThrow();
    expect(ai.calls).toHaveLength(0);
  });
});
