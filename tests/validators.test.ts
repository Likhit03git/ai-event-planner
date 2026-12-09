import { describe, expect, it } from 'vitest';
import type { EventInput } from '../src/schemas/eventInput.js';
import type { WorkhorseOutput } from '../src/schemas/plan.js';
import { getTodayInKolkata } from '../src/validators/dateTime.js';
import { validatePlanCode } from '../src/validators/planValidators.js';

function makeInput(overrides: Partial<EventInput> = {}): EventInput {
  return {
    eventType: 'Workshop',
    otherEventType: '',
    date: '2026-12-20',
    budgetInr: 10000,
    guests: 100,
    startTime: '10:00',
    endTime: '17:00',
    city: 'Bengaluru',
    notes: '',
    ...overrides,
  };
}

function makePlan(overrides: Partial<WorkhorseOutput> = {}): WorkhorseOutput {
  return {
    schedule: [
      {
        id: 'sched-1',
        startTime: '10:00',
        endTime: '12:00',
        title: 'Registration & Opening',
        description: 'Welcome attendees',
        owner: 'Host',
        needsPrep: true,
        outdoor: false,
        backupPlan: '',
      },
      {
        id: 'sched-2',
        startTime: '12:00',
        endTime: '17:00',
        title: 'Main Workshop',
        description: 'Hands-on session',
        owner: 'Trainer',
        needsPrep: false,
        outdoor: false,
        backupPlan: '',
      },
    ],
    budget: [
      {
        id: 'bud-1',
        category: 'Venue & Lunch',
        description: 'Hall + catering',
        amountInr: 9000,
        isContingency: false,
        perGuest: true,
      },
      {
        id: 'bud-2',
        category: 'Contingency Reserve',
        description: 'Emergency buffer',
        amountInr: 1000,
        isContingency: true,
        perGuest: false,
      },
    ],
    checklist: [
      {
        id: 'chk-1',
        task: 'Print badges and set up registration desk',
        category: 'Logistics',
        dueBefore: '1 day before',
        owner: 'Host',
        relatedScheduleId: 'sched-1',
      },
    ],
    ...overrides,
  };
}

describe('validatePlanCode', () => {
  const fixedNow = new Date('2026-12-09T05:00:00Z'); // 10:30 IST on 2026-12-09

  it('passes a valid plan with zero errors and accurate arithmetic', () => {
    const res = validatePlanCode(makeInput(), makePlan(), fixedNow);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.warnings).toEqual([]);
    expect(res.budgetSummary).toEqual({
      budgetInr: 10000,
      totalAllocatedInr: 10000,
      remainingInr: 0,
      perGuestInr: 100,
      contingencyInr: 1000,
      contingencyPercent: 10,
    });
  });

  it('rejects negative budget, budget overrun, and contingency below 5%', () => {
    const res = validatePlanCode(
      makeInput({ budgetInr: 10000 }),
      makePlan({
        budget: [
          {
            id: 'b1',
            category: 'Food',
            description: 'Meals',
            amountInr: -100,
            isContingency: false,
            perGuest: true,
          },
          {
            id: 'b2',
            category: 'Venue',
            description: 'Hall',
            amountInr: 10500,
            isContingency: false,
            perGuest: false,
          },
          {
            id: 'b3',
            category: 'Contingency',
            description: 'Buffer',
            amountInr: 200,
            isContingency: true,
            perGuest: false,
          },
        ],
      }),
      fixedNow
    );
    expect(res.valid).toBe(false);
    const codes = res.errors.map((e) => e.code);
    expect(codes).toContain('NEGATIVE_BUDGET_AMOUNT');
    expect(codes).toContain('BUDGET_EXCEEDED');
    expect(codes).toContain('INSUFFICIENT_CONTINGENCY');
  });

  it('warns when budget per guest is under INR 50', () => {
    const res = validatePlanCode(
      makeInput({ budgetInr: 4000, guests: 100 }),
      makePlan({
        budget: [
          {
            id: 'b1',
            category: 'Snacks',
            description: 'Tea',
            amountInr: 3500,
            isContingency: false,
            perGuest: true,
          },
          {
            id: 'b2',
            category: 'Contingency',
            description: 'Buffer',
            amountInr: 500,
            isContingency: true,
            perGuest: false,
          },
        ],
      }),
      fixedNow
    );
    expect(res.valid).toBe(true);
    expect(res.warnings.some((w) => w.code === 'LOW_PER_GUEST_BUDGET')).toBe(true);
  });

  it('detects overlapping, reversed, and out-of-hours schedule items', () => {
    const res = validatePlanCode(
      makeInput({ startTime: '10:00', endTime: '17:00' }),
      makePlan({
        schedule: [
          {
            id: 's1',
            startTime: '09:30',
            endTime: '12:00',
            title: 'Too early',
            description: 'Starts early',
            owner: 'A',
            needsPrep: false,
            outdoor: false,
            backupPlan: '',
          },
          {
            id: 's2',
            startTime: '11:30',
            endTime: '13:00',
            title: 'Overlaps s1',
            description: 'Overlap',
            owner: 'B',
            needsPrep: false,
            outdoor: false,
            backupPlan: '',
          },
          {
            id: 's3',
            startTime: '15:00',
            endTime: '14:00',
            title: 'Reversed',
            description: 'Backwards',
            owner: 'C',
            needsPrep: false,
            outdoor: false,
            backupPlan: '',
          },
        ],
      }),
      fixedNow
    );
    const codes = res.errors.map((e) => e.code);
    expect(codes).toContain('OUTSIDE_EVENT_HOURS');
    expect(codes).toContain('SCHEDULE_OVERLAP');
    expect(codes).toContain('REVERSED_SCHEDULE_TIME');
  });

  it('supports midnight-wrapping event hours (20:00 to 02:00)', () => {
    const res = validatePlanCode(
      makeInput({ startTime: '20:00', endTime: '02:00' }),
      makePlan({
        schedule: [
          {
            id: 's1',
            startTime: '20:00',
            endTime: '23:30',
            title: 'Dinner & Music',
            description: 'Main party',
            owner: 'DJ',
            needsPrep: true,
            outdoor: true,
            backupPlan: 'Move console under covered pavilion.',
          },
          {
            id: 's2',
            startTime: '23:30',
            endTime: '01:30',
            title: 'Midnight Toast & Games',
            description: 'Celebration',
            owner: 'Host',
            needsPrep: false,
            outdoor: false,
            backupPlan: '',
          },
        ],
        checklist: [
          {
            id: 'c1',
            task: 'Soundcheck DJ gear',
            category: 'AV',
            dueBefore: '2 hours before',
            owner: 'DJ',
            relatedScheduleId: 's1',
          },
        ],
      }),
      fixedNow
    );
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('rejects past date in Asia/Kolkata and invalid calendar dates', () => {
    const todayIst = getTodayInKolkata(fixedNow);
    expect(todayIst).toBe('2026-12-09');

    const past = validatePlanCode(makeInput({ date: '2026-12-08' }), makePlan(), fixedNow);
    expect(past.errors.some((e) => e.code === 'PAST_DATE')).toBe(true);

    const invalid = validatePlanCode(makeInput({ date: '2026-02-30' }), makePlan(), fixedNow);
    expect(invalid.errors.some((e) => e.code === 'INVALID_DATE')).toBe(true);
  });

  it('requires checklist linkage for every schedule item marked needsPrep', () => {
    const res = validatePlanCode(
      makeInput(),
      makePlan({
        checklist: [
          {
            id: 'chk-1',
            task: 'General check',
            category: 'General',
            dueBefore: '1 day before',
            owner: 'Host',
            relatedScheduleId: null,
          },
        ],
      }),
      fixedNow
    );
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.code === 'MISSING_PREP_CHECKLIST')).toBe(true);
  });
});
