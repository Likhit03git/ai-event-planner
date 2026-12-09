import { describe, expect, it } from 'vitest';
import {
  runStressTests,
  testLateStart,
  testLessBudget,
  testMoreGuests,
  testRain,
  type StressTestBudgetItem,
  type StressTestEventInput,
  type StressTestScheduleItem,
} from '../src/validators/stressTest.js';

function makeInput(overrides: Partial<StressTestEventInput> = {}): StressTestEventInput {
  return {
    budgetInr: 40000,
    guests: 80,
    startTime: '10:00',
    endTime: '17:00',
    ...overrides,
  };
}

function makeBudget(): StressTestBudgetItem[] {
  return [
    { id: 'b1', category: 'Venue', amountInr: 12000, isContingency: false, perGuest: false },
    { id: 'b2', category: 'Catering', amountInr: 20000, isContingency: false, perGuest: true },
    { id: 'b3', category: 'Badges', amountInr: 4000, isContingency: false, perGuest: true },
    { id: 'b4', category: 'Contingency', amountInr: 4000, isContingency: true, perGuest: false },
  ];
}

function makeSchedule(): StressTestScheduleItem[] {
  return [
    {
      id: 's1',
      startTime: '10:00',
      endTime: '12:00',
      title: 'Opening Keynote',
      outdoor: false,
      backupPlan: '',
    },
    {
      id: 's2',
      startTime: '12:00',
      endTime: '13:30',
      title: 'Lawn Lunch',
      outdoor: true,
      backupPlan: 'Move tables into Atrium Hall',
    },
    {
      id: 's3',
      startTime: '13:30',
      endTime: '16:30',
      title: 'Afternoon Sprint',
      outdoor: false,
      backupPlan: '',
    },
  ];
}

describe("Devil's Stress Test validators", () => {
  describe('testMoreGuests (+25% guests)', () => {
    it('scales per-guest lines, computes exact shortfall and max guests', () => {
      const res = testMoreGuests(makeInput(), makeBudget());
      expect(res.survives).toBe(false);
      expect(res.scaledGuests).toBe(100);
      expect(res.perGuestTotalInr).toBe(24000); // 300/guest
      expect(res.projectedTotalInr).toBe(46000); // 16000 fixed + 30000 scaled
      expect(res.shortfallInr).toBe(6000);
      expect(res.maxGuests).toBe(80); // (40000 - 16000) / 300
    });

    it('survives when unallocated budget absorbs +25% guests', () => {
      const res = testMoreGuests(makeInput({ budgetInr: 50000 }), makeBudget());
      expect(res.survives).toBe(true);
      expect(res.shortfallInr).toBe(0);
      expect(res.maxGuests).toBe(113); // floor((50000 - 16000) / 300)
    });

    it('handles no per-guest lines edge case cleanly', () => {
      const fixedOnly: StressTestBudgetItem[] = [
        { id: 'b1', category: 'Hall', amountInr: 30000, isContingency: false, perGuest: false },
        {
          id: 'b2',
          category: 'Contingency',
          amountInr: 5000,
          isContingency: true,
          perGuest: false,
        },
      ];
      const res = testMoreGuests(makeInput(), fixedOnly);
      expect(res.survives).toBe(true);
      expect(res.shortfallInr).toBe(0);
      expect(res.maxGuests).toBeNull();
      expect(res.howToSurvive).toContain('No budget lines are marked per-guest');
    });
  });

  describe('testLessBudget (-20% budget)', () => {
    it('reports shortfall and suggests non-contingency trims descending by amount', () => {
      const res = testLessBudget(makeInput(), makeBudget());
      expect(res.survives).toBe(false);
      expect(res.reducedBudgetInr).toBe(32000);
      expect(res.shortfallInr).toBe(8000);
      expect(res.uncoveredInr).toBe(0);
      expect(res.trimSuggestions).toEqual([
        { id: 'b2', category: 'Catering', currentAmountInr: 20000, suggestedTrimInr: 8000 },
      ]);
    });

    it('handles zero shortfall when allocated budget already fits 20% cut', () => {
      const leanBudget: StressTestBudgetItem[] = [
        { id: 'b1', category: 'Hall', amountInr: 25000, isContingency: false, perGuest: false },
        {
          id: 'b2',
          category: 'Contingency',
          amountInr: 5000,
          isContingency: true,
          perGuest: false,
        },
      ];
      const res = testLessBudget(makeInput({ budgetInr: 40000 }), leanBudget);
      expect(res.survives).toBe(true);
      expect(res.shortfallInr).toBe(0);
      expect(res.trimSuggestions).toEqual([]);
    });
  });

  describe('testLateStart (+60 min delay)', () => {
    it('lists items running past event endTime', () => {
      const res = testLateStart(
        makeInput({ startTime: '10:00', endTime: '17:00' }),
        makeSchedule()
      );
      expect(res.survives).toBe(false);
      expect(res.overrunningItems).toEqual([
        {
          id: 's3',
          title: 'Afternoon Sprint',
          originalRange: '13:30–16:30',
          shiftedRange: '14:30–17:30',
          overrunMinutes: 30,
        },
      ]);
      expect(res.maxOverrunMinutes).toBe(30);
    });

    it('survives when schedule has >= 60 min slack before endTime', () => {
      const slackSchedule: StressTestScheduleItem[] = [
        {
          id: 's1',
          startTime: '10:00',
          endTime: '16:00',
          title: 'Main Block',
          outdoor: false,
          backupPlan: '',
        },
      ];
      const res = testLateStart(makeInput({ startTime: '10:00', endTime: '17:00' }), slackSchedule);
      expect(res.survives).toBe(true);
      expect(res.overrunningItems).toEqual([]);
      expect(res.maxOverrunMinutes).toBe(0);
    });

    it('handles midnight-wrapping events accurately (20:00 to 02:00)', () => {
      const midnightSchedule: StressTestScheduleItem[] = [
        {
          id: 'm1',
          startTime: '20:00',
          endTime: '23:30',
          title: 'Dinner',
          outdoor: false,
          backupPlan: '',
        },
        {
          id: 'm2',
          startTime: '23:30',
          endTime: '00:45',
          title: 'Midnight Toast',
          outdoor: false,
          backupPlan: '',
        },
        {
          id: 'm3',
          startTime: '00:45',
          endTime: '01:30',
          title: 'Afterparty',
          outdoor: false,
          backupPlan: '',
        },
      ];
      const res = testLateStart(
        makeInput({ startTime: '20:00', endTime: '02:00' }),
        midnightSchedule
      );
      expect(res.survives).toBe(false);
      expect(res.overrunningItems).toEqual([
        {
          id: 'm3',
          title: 'Afterparty',
          originalRange: '00:45–01:30',
          shiftedRange: '01:45–02:30',
          overrunMinutes: 30,
        },
      ]);

      // Remove m3 -> m2 shifts to 00:30-01:45 <= 02:00, so midnight event survives!
      const survivesRes = testLateStart(
        makeInput({ startTime: '20:00', endTime: '02:00' }),
        midnightSchedule.slice(0, 2)
      );
      expect(survivesRes.survives).toBe(true);
      expect(survivesRes.overrunningItems).toEqual([]);
    });
  });

  describe('testRain (outdoor backup verification)', () => {
    it('passes when all outdoor items have backup plans', () => {
      const res = testRain(makeSchedule());
      expect(res.survives).toBe(true);
      expect(res.outdoorItems).toHaveLength(1);
      expect(res.missingBackupCount).toBe(0);
    });

    it('fails any outdoor item without a backup plan', () => {
      const schedule = makeSchedule();
      schedule.push({
        id: 's4',
        startTime: '16:30',
        endTime: '17:00',
        title: 'Rooftop Closing',
        outdoor: true,
        backupPlan: '   ',
      });
      const res = testRain(schedule);
      expect(res.survives).toBe(false);
      expect(res.missingBackupCount).toBe(1);
      expect(res.howToSurvive).toContain('Rooftop Closing');
    });
  });

  describe('runStressTests (resilience score)', () => {
    it('computes resilienceScore out of 4 across all scenarios', () => {
      const report = runStressTests(makeInput(), makeSchedule(), makeBudget());
      expect(report.totalScenarios).toBe(4);
      // Rain survives (1/4); +25% guests, -20% budget, +60m late start break
      expect(report.resilienceScore).toBe(1);
      expect(report.scenarios).toHaveLength(4);
    });
  });
});
