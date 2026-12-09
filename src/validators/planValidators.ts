import type { EventInput } from '../schemas/eventInput.js';
import type {
  BudgetSummary,
  CodeValidationFinding,
  CodeValidationResult,
  WorkhorseOutput,
} from '../schemas/plan.js';
import {
  getEventWindow,
  isDateBeforeTodayKolkata,
  isValidCalendarDate,
  normalizeTimeInWindow,
  parseTimeToMinutes,
} from './dateTime.js';

function roundInr(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computeBudgetSummary(input: EventInput, plan: WorkhorseOutput): BudgetSummary {
  const totalAllocatedInr = roundInr(
    plan.budget.reduce(
      (sum, item) => sum + (Number.isFinite(item.amountInr) ? item.amountInr : 0),
      0
    )
  );
  const remainingInr = roundInr(input.budgetInr - totalAllocatedInr);
  const perGuestInr = roundInr(input.budgetInr / input.guests);
  const contingencyInr = roundInr(
    plan.budget
      .filter((item) => item.isContingency)
      .reduce((sum, item) => sum + (Number.isFinite(item.amountInr) ? item.amountInr : 0), 0)
  );
  const contingencyPercent =
    input.budgetInr > 0 ? roundInr((contingencyInr / input.budgetInr) * 100) : 0;

  return {
    budgetInr: input.budgetInr,
    totalAllocatedInr,
    remainingInr,
    perGuestInr,
    contingencyInr,
    contingencyPercent,
  };
}

export function validatePlanCode(
  input: EventInput,
  plan: WorkhorseOutput,
  now: Date = new Date()
): CodeValidationResult {
  const errors: CodeValidationFinding[] = [];
  const warnings: CodeValidationFinding[] = [];

  // 1. Date validation in Asia/Kolkata
  if (!isValidCalendarDate(input.date)) {
    errors.push({
      level: 'error',
      section: 'general',
      code: 'INVALID_DATE',
      message: `Event date "${input.date}" is not a valid calendar date.`,
    });
  } else if (isDateBeforeTodayKolkata(input.date, now)) {
    errors.push({
      level: 'error',
      section: 'general',
      code: 'PAST_DATE',
      message: `Event date "${input.date}" is before today in Asia/Kolkata.`,
    });
  }

  // 2. Budget arithmetic (code does all arithmetic)
  const budgetSummary = computeBudgetSummary(input, plan);

  for (const item of plan.budget) {
    if (!Number.isFinite(item.amountInr) || item.amountInr < 0) {
      errors.push({
        level: 'error',
        section: 'budget',
        code: 'NEGATIVE_BUDGET_AMOUNT',
        message: `Budget line "${item.category}" has a negative or invalid amount (${String(item.amountInr)}).`,
      });
    }
  }

  if (budgetSummary.totalAllocatedInr > input.budgetInr + 0.01) {
    errors.push({
      level: 'error',
      section: 'budget',
      code: 'BUDGET_EXCEEDED',
      message: `Total allocated budget (INR ${String(budgetSummary.totalAllocatedInr)}) exceeds target budget (INR ${String(input.budgetInr)}).`,
    });
  }

  const minContingency = input.budgetInr * 0.05;
  const hasContingencyLine = plan.budget.some((item) => item.isContingency && item.amountInr > 0);
  if (!hasContingencyLine || budgetSummary.contingencyInr + 0.01 < minContingency) {
    errors.push({
      level: 'error',
      section: 'budget',
      code: 'INSUFFICIENT_CONTINGENCY',
      message: `A contingency line of at least 5% (INR ${String(roundInr(minContingency))}) is required; current contingency is INR ${String(budgetSummary.contingencyInr)} (${String(budgetSummary.contingencyPercent)}%).`,
    });
  }

  // Low per-guest budget warning (< INR 50)
  if (budgetSummary.perGuestInr < 50) {
    warnings.push({
      level: 'warning',
      section: 'budget',
      code: 'LOW_PER_GUEST_BUDGET',
      message: `Budget per guest is INR ${budgetSummary.perGuestInr.toFixed(2)}, which is under INR 50 per guest.`,
    });
  }

  // 3. Schedule time validation
  const eventWindow = getEventWindow(input.startTime, input.endTime);
  if (!eventWindow) {
    errors.push({
      level: 'error',
      section: 'schedule',
      code: 'INVALID_EVENT_HOURS',
      message: `Event hours ${input.startTime} to ${input.endTime} are invalid.`,
    });
  } else {
    interface NormalizedSlot {
      id: string;
      title: string;
      start: number;
      end: number;
      originalIndex: number;
    }

    const validSlots: NormalizedSlot[] = [];
    const seenIds = new Set<string>();

    plan.schedule.forEach((item, index) => {
      if (seenIds.has(item.id)) {
        errors.push({
          level: 'error',
          section: 'schedule',
          code: 'DUPLICATE_SCHEDULE_ID',
          message: `Duplicate schedule item id "${item.id}".`,
        });
      }
      seenIds.add(item.id);

      const rawStart = parseTimeToMinutes(item.startTime);
      const rawEnd = parseTimeToMinutes(item.endTime);
      if (rawStart === null || rawEnd === null) {
        errors.push({
          level: 'error',
          section: 'schedule',
          code: 'INVALID_SCHEDULE_TIME',
          message: `Schedule item "${item.title}" has invalid time format (${item.startTime}–${item.endTime}).`,
        });
        return;
      }

      const normStart = normalizeTimeInWindow(rawStart, eventWindow);
      let normEnd = normalizeTimeInWindow(rawEnd, eventWindow);

      // If event does not cross midnight, rawEnd < rawStart is reversed.
      // Even if event crosses midnight, if normEnd <= normStart then it's reversed or zero-length.
      if (!eventWindow.crossesMidnight && rawEnd < rawStart) {
        errors.push({
          level: 'error',
          section: 'schedule',
          code: 'REVERSED_SCHEDULE_TIME',
          message: `Schedule item "${item.title}" ends (${item.endTime}) before it starts (${item.startTime}).`,
        });
        return;
      }

      if (normEnd <= normStart) {
        // Check if item itself crosses midnight while event window does too
        if (eventWindow.crossesMidnight && rawEnd < rawStart && normStart >= eventWindow.startMin) {
          normEnd = rawEnd + 1440;
        }
        if (normEnd <= normStart) {
          errors.push({
            level: 'error',
            section: 'schedule',
            code: 'REVERSED_SCHEDULE_TIME',
            message: `Schedule item "${item.title}" has reversed or zero duration (${item.startTime}–${item.endTime}).`,
          });
          return;
        }
      }

      if (normStart < eventWindow.startMin || normEnd > eventWindow.endMin) {
        errors.push({
          level: 'error',
          section: 'schedule',
          code: 'OUTSIDE_EVENT_HOURS',
          message: `Schedule item "${item.title}" (${item.startTime}–${item.endTime}) falls outside event hours (${input.startTime}–${input.endTime}).`,
        });
      }

      if (item.outdoor && item.backupPlan.trim().length < 3) {
        errors.push({
          level: 'error',
          section: 'schedule',
          code: 'MISSING_OUTDOOR_BACKUP',
          message: `Outdoor schedule item "${item.title}" is missing a rain/weather backupPlan.`,
        });
      }

      validSlots.push({
        id: item.id,
        title: item.title,
        start: normStart,
        end: normEnd,
        originalIndex: index,
      });
    });

    // Check chronological order and overlaps
    for (let i = 1; i < validSlots.length; i++) {
      const prev = validSlots[i - 1];
      const curr = validSlots[i];
      if (prev && curr && curr.start < prev.start) {
        errors.push({
          level: 'error',
          section: 'schedule',
          code: 'SCHEDULE_OUT_OF_ORDER',
          message: `Schedule item "${curr.title}" starts before previous item "${prev.title}".`,
        });
      }
    }

    const sorted = [...validSlots].sort((a, b) => a.start - b.start || a.end - b.end);
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      if (prev && curr && curr.start < prev.end) {
        errors.push({
          level: 'error',
          section: 'schedule',
          code: 'SCHEDULE_OVERLAP',
          message: `Schedule item "${curr.title}" overlaps with "${prev.title}".`,
        });
      }
    }
  }

  // 4. Every schedule item marked needsPrep has a checklist item referring to its id
  const linkedScheduleIds = new Set(
    plan.checklist
      .map((c) => c.relatedScheduleId?.trim())
      .filter((id): id is string => Boolean(id && id.length > 0))
  );

  for (const item of plan.schedule) {
    if (item.needsPrep && !linkedScheduleIds.has(item.id)) {
      errors.push({
        level: 'error',
        section: 'checklist',
        code: 'MISSING_PREP_CHECKLIST',
        message: `Schedule item "${item.id}" ("${item.title}") is marked needsPrep=true, so a checklist item must reference relatedScheduleId="${item.id}".`,
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    budgetSummary,
  };
}
