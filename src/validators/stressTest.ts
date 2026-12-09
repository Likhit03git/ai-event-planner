import {
  formatMinutesToHHMM,
  getEventWindow,
  normalizeTimeInWindow,
  parseTimeToMinutes,
} from './dateTime.js';

export interface StressTestEventInput {
  budgetInr: number;
  guests: number;
  startTime: string;
  endTime: string;
}

export interface StressTestScheduleItem {
  id: string;
  startTime: string;
  endTime: string;
  title: string;
  outdoor: boolean;
  backupPlan: string;
}

export interface StressTestBudgetItem {
  id: string;
  category: string;
  amountInr: number;
  isContingency: boolean;
  perGuest: boolean;
}

export interface BudgetTrimSuggestion {
  id: string;
  category: string;
  currentAmountInr: number;
  suggestedTrimInr: number;
}

export interface ScheduleOverrunItem {
  id: string;
  title: string;
  originalRange: string;
  shiftedRange: string;
  overrunMinutes: number;
}

export interface RainOutdoorItem {
  id: string;
  title: string;
  timeRange: string;
  backupPlan: string;
  hasBackup: boolean;
}

export interface MoreGuestsResult {
  id: 'more_guests';
  title: string;
  survives: boolean;
  originalGuests: number;
  scaledGuests: number;
  perGuestTotalInr: number;
  projectedTotalInr: number;
  shortfallInr: number;
  maxGuests: number | null;
  numbersSummary: string;
  howToSurvive: string;
}

export interface LessBudgetResult {
  id: 'less_budget';
  title: string;
  survives: boolean;
  originalBudgetInr: number;
  reducedBudgetInr: number;
  totalAllocatedInr: number;
  shortfallInr: number;
  trimSuggestions: BudgetTrimSuggestion[];
  uncoveredInr: number;
  numbersSummary: string;
  howToSurvive: string;
}

export interface LateStartResult {
  id: 'late_start';
  title: string;
  survives: boolean;
  shiftMinutes: number;
  eventEndTime: string;
  overrunningItems: ScheduleOverrunItem[];
  maxOverrunMinutes: number;
  numbersSummary: string;
  howToSurvive: string;
}

export interface RainStressResult {
  id: 'rain';
  title: string;
  survives: boolean;
  outdoorItems: RainOutdoorItem[];
  missingBackupCount: number;
  numbersSummary: string;
  howToSurvive: string;
}

export type StressScenarioResult =
  MoreGuestsResult | LessBudgetResult | LateStartResult | RainStressResult;

export interface StressTestReport {
  resilienceScore: number;
  totalScenarios: 4;
  moreGuests: MoreGuestsResult;
  lessBudget: LessBudgetResult;
  lateStart: LateStartResult;
  rain: RainStressResult;
  scenarios: [MoreGuestsResult, LessBudgetResult, LateStartResult, RainStressResult];
}

function roundInr(value: number): number {
  return Math.round(value * 100) / 100;
}

function fmtInr(amount: number): string {
  return `INR ${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export function testMoreGuests(
  input: StressTestEventInput,
  budget: readonly StressTestBudgetItem[]
): MoreGuestsResult {
  const scaledGuests = Math.ceil(input.guests * 1.25);
  const scaleFactor = input.guests > 0 ? scaledGuests / input.guests : 1.25;

  let perGuestTotal = 0;
  let fixedTotal = 0;

  for (const item of budget) {
    const amt = Number.isFinite(item.amountInr) && item.amountInr > 0 ? item.amountInr : 0;
    if (item.perGuest) {
      perGuestTotal += amt;
    } else {
      fixedTotal += amt;
    }
  }

  perGuestTotal = roundInr(perGuestTotal);
  fixedTotal = roundInr(fixedTotal);

  const scaledPerGuestTotal = roundInr(perGuestTotal * scaleFactor);
  const projectedTotalInr = roundInr(fixedTotal + scaledPerGuestTotal);
  const shortfallInr = Math.max(0, roundInr(projectedTotalInr - input.budgetInr));

  let maxGuests: number | null = null;
  if (perGuestTotal > 0 && input.guests > 0) {
    const unitCost = perGuestTotal / input.guests;
    const availableForPerGuest = Math.max(0, input.budgetInr - fixedTotal);
    maxGuests = Math.floor(availableForPerGuest / unitCost);
  }

  const survives = shortfallInr === 0;
  const maxGuestsText =
    maxGuests === null ? 'Unlimited (no per-guest lines)' : `${String(maxGuests)} guests`;
  const numbersSummary =
    `+25% guests (${String(input.guests)} -> ${String(scaledGuests)}): ` +
    `Per-guest lines ${fmtInr(perGuestTotal)} -> ${fmtInr(scaledPerGuestTotal)}; ` +
    `Projected total ${fmtInr(projectedTotalInr)}; ` +
    `Shortfall ${fmtInr(shortfallInr)}; Max guests ${maxGuestsText}.`;

  let howToSurvive: string;
  if (perGuestTotal === 0) {
    howToSurvive = survives
      ? 'No budget lines are marked per-guest, so +25% guests adds INR 0. Verify whether catering or kits scale by headcount.'
      : `Fixed costs already exceed budget by ${fmtInr(shortfallInr)}. Trim fixed items or raise budget to ${fmtInr(projectedTotalInr)}.`;
  } else if (survives) {
    const spare = roundInr(input.budgetInr - projectedTotalInr);
    howToSurvive = `Remaining buffer absorbs the extra ${String(scaledGuests - input.guests)} guests with ${fmtInr(spare)} spare. Cap RSVPs at ${String(maxGuests)} guests.`;
  } else {
    const maxCap = maxGuests ?? input.guests;
    howToSurvive = `Shortfall of ${fmtInr(shortfallInr)} for ${String(scaledGuests)} guests. Cap RSVPs at ${String(maxCap)} guests, trim ${fmtInr(shortfallInr)} from fixed lines, or raise budget to ${fmtInr(projectedTotalInr)}.`;
  }

  return {
    id: 'more_guests',
    title: '25% More Guests',
    survives,
    originalGuests: input.guests,
    scaledGuests,
    perGuestTotalInr: perGuestTotal,
    projectedTotalInr,
    shortfallInr,
    maxGuests,
    numbersSummary,
    howToSurvive,
  };
}

export function testLessBudget(
  input: StressTestEventInput,
  budget: readonly StressTestBudgetItem[]
): LessBudgetResult {
  const reducedBudgetInr = roundInr(input.budgetInr * 0.8);
  const totalAllocatedInr = roundInr(
    budget.reduce(
      (sum, item) =>
        sum + (Number.isFinite(item.amountInr) && item.amountInr > 0 ? item.amountInr : 0),
      0
    )
  );
  const shortfallInr = Math.max(0, roundInr(totalAllocatedInr - reducedBudgetInr));
  const survives = shortfallInr === 0;

  const nonContingencyLines = budget
    .filter((item) => !item.isContingency && Number.isFinite(item.amountInr) && item.amountInr > 0)
    .sort((a, b) => b.amountInr - a.amountInr);

  const trimSuggestions: BudgetTrimSuggestion[] = [];
  let remainingToTrim = shortfallInr;

  for (const line of nonContingencyLines) {
    if (remainingToTrim <= 0) {
      break;
    }
    const trim = roundInr(Math.min(line.amountInr, remainingToTrim));
    if (trim > 0) {
      trimSuggestions.push({
        id: line.id,
        category: line.category,
        currentAmountInr: roundInr(line.amountInr),
        suggestedTrimInr: trim,
      });
      remainingToTrim = roundInr(remainingToTrim - trim);
    }
  }

  const uncoveredInr = Math.max(0, remainingToTrim);
  const numbersSummary =
    `20% budget cut (${fmtInr(input.budgetInr)} -> ${fmtInr(reducedBudgetInr)}): ` +
    `Allocated ${fmtInr(totalAllocatedInr)}; Shortfall ${fmtInr(shortfallInr)}.`;

  let howToSurvive: string;
  if (survives) {
    const spare = roundInr(reducedBudgetInr - totalAllocatedInr);
    howToSurvive = `Current allocation (${fmtInr(totalAllocatedInr)}) already fits inside the 20%-reduced budget (${fmtInr(reducedBudgetInr)}) with ${fmtInr(spare)} spare.`;
  } else {
    const trimText = trimSuggestions
      .map((t) => `${t.category} (-${fmtInr(t.suggestedTrimInr)})`)
      .join(', ');
    if (uncoveredInr === 0) {
      howToSurvive = `Trim non-contingency lines to cover ${fmtInr(shortfallInr)}: ${trimText}. Contingency remains untouched.`;
    } else {
      howToSurvive = `Trimming all non-contingency lines (${trimText || 'none'}) leaves ${fmtInr(uncoveredInr)} uncovered; reduce contingency or scale down guest count.`;
    }
  }

  return {
    id: 'less_budget',
    title: '20% Less Budget',
    survives,
    originalBudgetInr: input.budgetInr,
    reducedBudgetInr,
    totalAllocatedInr,
    shortfallInr,
    trimSuggestions,
    uncoveredInr,
    numbersSummary,
    howToSurvive,
  };
}

export function testLateStart(
  input: StressTestEventInput,
  schedule: readonly StressTestScheduleItem[]
): LateStartResult {
  const shiftMinutes = 60;
  const eventWindow = getEventWindow(input.startTime, input.endTime);
  const overrunningItems: ScheduleOverrunItem[] = [];

  if (eventWindow) {
    for (const item of schedule) {
      const rawStart = parseTimeToMinutes(item.startTime);
      const rawEnd = parseTimeToMinutes(item.endTime);
      if (rawStart === null || rawEnd === null) {
        continue;
      }

      const normStart = normalizeTimeInWindow(rawStart, eventWindow);
      let normEnd = normalizeTimeInWindow(rawEnd, eventWindow);
      if (eventWindow.crossesMidnight && rawEnd < rawStart && normStart >= eventWindow.startMin) {
        normEnd = rawEnd + 1440;
      }

      const shiftedStart = normStart + shiftMinutes;
      const shiftedEnd = normEnd + shiftMinutes;

      if (shiftedEnd > eventWindow.endMin) {
        overrunningItems.push({
          id: item.id,
          title: item.title,
          originalRange: `${item.startTime}–${item.endTime}`,
          shiftedRange: `${formatMinutesToHHMM(shiftedStart)}–${formatMinutesToHHMM(shiftedEnd)}`,
          overrunMinutes: shiftedEnd - eventWindow.endMin,
        });
      }
    }
  }

  const maxOverrunMinutes = overrunningItems.reduce(
    (max, item) => Math.max(max, item.overrunMinutes),
    0
  );
  const survives = eventWindow !== null && overrunningItems.length === 0;

  const numbersSummary =
    `+60 min delay (end ${input.endTime}): ` +
    `${String(overrunningItems.length)} of ${String(schedule.length)} item(s) run past ${input.endTime}` +
    (maxOverrunMinutes > 0
      ? ` (max overrun ${String(maxOverrunMinutes)} min).`
      : ' (0 min overrun).');

  let howToSurvive: string;
  if (!eventWindow) {
    howToSurvive = 'Fix invalid event start/end times before stress-testing schedule delay.';
  } else if (survives) {
    howToSurvive = `Schedule absorbs a 60-minute late start and still finishes by ${input.endTime}.`;
  } else {
    const names = overrunningItems.map((i) => `${i.title} (${i.shiftedRange})`).join(', ');
    howToSurvive = `Shorten breaks/sessions by ${String(maxOverrunMinutes)} min total or extend venue close past ${input.endTime}. Affected: ${names}.`;
  }

  return {
    id: 'late_start',
    title: '60-Minute Late Start',
    survives,
    shiftMinutes,
    eventEndTime: input.endTime,
    overrunningItems,
    maxOverrunMinutes,
    numbersSummary,
    howToSurvive,
  };
}

export function testRain(schedule: readonly StressTestScheduleItem[]): RainStressResult {
  const outdoorItems: RainOutdoorItem[] = schedule
    .filter((item) => item.outdoor)
    .map((item) => {
      const plan = item.backupPlan.trim();
      return {
        id: item.id,
        title: item.title,
        timeRange: `${item.startTime}–${item.endTime}`,
        backupPlan: plan,
        hasBackup: plan.length > 0,
      };
    });

  const missing = outdoorItems.filter((item) => !item.hasBackup);
  const survives = missing.length === 0;

  const numbersSummary =
    outdoorItems.length === 0
      ? `0 of ${String(schedule.length)} items outdoors (all indoor).`
      : `${String(outdoorItems.length)} outdoor item(s): ${String(outdoorItems.length - missing.length)} with backup, ${String(missing.length)} missing backup.`;

  let howToSurvive: string;
  if (outdoorItems.length === 0) {
    howToSurvive = 'All scheduled activities are indoors; rain poses no venue disruption.';
  } else if (survives) {
    howToSurvive = `Every outdoor item has a documented backup plan. Pre-book or clear indoor fallback spaces 24 hours before the event.`;
  } else {
    const missingNames = missing.map((i) => `${i.title} (${i.timeRange})`).join(', ');
    howToSurvive = `Add indoor relocation or waterproof canopy plans for: ${missingNames}.`;
  }

  return {
    id: 'rain',
    title: 'Rain & Weather',
    survives,
    outdoorItems,
    missingBackupCount: missing.length,
    numbersSummary,
    howToSurvive,
  };
}

export function runStressTests(
  input: StressTestEventInput,
  schedule: readonly StressTestScheduleItem[],
  budget: readonly StressTestBudgetItem[]
): StressTestReport {
  const moreGuests = testMoreGuests(input, budget);
  const lessBudget = testLessBudget(input, budget);
  const lateStart = testLateStart(input, schedule);
  const rain = testRain(schedule);

  const scenarios: [MoreGuestsResult, LessBudgetResult, LateStartResult, RainStressResult] = [
    moreGuests,
    lessBudget,
    lateStart,
    rain,
  ];
  const resilienceScore = scenarios.filter((s) => s.survives).length;

  return {
    resilienceScore,
    totalScenarios: 4,
    moreGuests,
    lessBudget,
    lateStart,
    rain,
    scenarios,
  };
}
