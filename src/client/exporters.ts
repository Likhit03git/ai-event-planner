export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}
import { runStressTests } from '../validators/stressTest.js';
import type { FinalPlanResult } from './types.js';

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

function toUtcIcsTimestamp(dateStr: string, timeStr: string, dayOffset = 0): string {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const [hhStr, mmStr] = timeStr.split(':');
  // Convert Asia/Kolkata (UTC+05:30) to UTC by subtracting 330 minutes
  const istMillis = Date.UTC(
    Number(yStr),
    Number(mStr) - 1,
    Number(dStr) + dayOffset,
    Number(hhStr),
    Number(mmStr),
    0
  );
  const utcDate = new Date(istMillis - 330 * 60 * 1000);
  return (
    String(utcDate.getUTCFullYear()) +
    pad2(utcDate.getUTCMonth() + 1) +
    pad2(utcDate.getUTCDate()) +
    'T' +
    pad2(utcDate.getUTCHours()) +
    pad2(utcDate.getUTCMinutes()) +
    '00Z'
  );
}

function escapeIcsText(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,')
    .replaceAll('\r\n', '\\n')
    .replaceAll('\n', '\\n');
}

export function buildIcsContent(plan: FinalPlanResult): string {
  const eventStartParts = plan.input.startTime.split(':');
  const eventStartMinutes = Number(eventStartParts[0]) * 60 + Number(eventStartParts[1]);
  const eventEndParts = plan.input.endTime.split(':');
  const eventEndMinutes = Number(eventEndParts[0]) * 60 + Number(eventEndParts[1]);
  const crossesMidnight = eventEndMinutes < eventStartMinutes;
  const nowStamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AI Event Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const item of plan.schedule) {
    const [sH, sM] = item.startTime.split(':');
    const [eH, eM] = item.endTime.split(':');
    const sMin = Number(sH) * 60 + Number(sM);
    const eMin = Number(eH) * 60 + Number(eM);
    const startOffset = crossesMidnight && sMin < eventStartMinutes ? 1 : 0;
    const endOffset = crossesMidnight && (eMin < eventStartMinutes || eMin < sMin) ? 1 : 0;

    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeIcsText(item.id)}-${plan.input.date}@ai-event-planner`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${toUtcIcsTimestamp(plan.input.date, item.startTime, startOffset)}`,
      `DTEND:${toUtcIcsTimestamp(plan.input.date, item.endTime, endOffset)}`,
      `SUMMARY:${escapeIcsText(`${plan.input.eventType}: ${item.title}`)}`,
      `DESCRIPTION:${escapeIcsText(`${item.description} (Owner: ${item.owner})`)}`,
      ...(plan.input.city ? [`LOCATION:${escapeIcsText(plan.input.city)}`] : []),
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) and quote per RFC 4180.
 */
export function sanitizeCsvCell(raw: string | number | boolean | null): string {
  const str = raw === null ? '' : String(raw);
  const needsPrefix = /^[=+\-@\t\r]/.test(str.trimStart());
  const safe = needsPrefix ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function buildCsvContent(plan: FinalPlanResult): string {
  const rows: string[][] = [
    ['Section', 'ID', 'Title / Category', 'Time / Due', 'Owner / Type', 'Details', 'Amount (INR)'],
  ];

  for (const s of plan.schedule) {
    rows.push([
      'Schedule',
      s.id,
      s.title,
      `${s.startTime}-${s.endTime}`,
      s.owner,
      `${s.description}${s.needsPrep ? ' [Prep required]' : ''}`,
      '',
    ]);
  }

  for (const b of plan.budget) {
    rows.push([
      'Budget',
      b.id,
      b.category,
      '',
      b.isContingency ? 'Contingency' : 'Expense',
      b.description,
      String(b.amountInr),
    ]);
  }

  for (const c of plan.checklist) {
    rows.push([
      'Checklist',
      c.id,
      c.task,
      c.dueBefore,
      c.owner,
      c.relatedScheduleId ? `Linked to ${c.relatedScheduleId}` : c.category,
      '',
    ]);
  }

  return rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(',')).join('\r\n');
}

export function buildPlainTextSummary(plan: FinalPlanResult): string {
  const stress = runStressTests(plan.input, plan.schedule, plan.budget);
  const lines: string[] = [
    `${plan.input.eventType} — ${plan.input.date} (${plan.input.startTime}–${plan.input.endTime})`,
    `Guests: ${String(plan.input.guests)} | City: ${plan.input.city || 'Not specified'}`,
    `Budget: ${formatInr(plan.budgetSummary.budgetInr)} | Allocated: ${formatInr(plan.budgetSummary.totalAllocatedInr)} | Remaining: ${formatInr(plan.budgetSummary.remainingInr)} | Per Guest: ${formatInr(plan.budgetSummary.perGuestInr)}`,
    '',
    'SCHEDULE',
    ...plan.schedule.map(
      (s) =>
        `- ${s.startTime}–${s.endTime} ${s.title} (${s.owner}${s.outdoor ? `, Outdoor; backup: ${s.backupPlan || 'None'}` : ''}): ${s.description}`
    ),
    '',
    'BUDGET',
    ...plan.budget.map(
      (b) =>
        `- ${b.category}${b.isContingency ? ' [Contingency]' : ''}${b.perGuest ? ' [Per-guest]' : ''}: ${formatInr(b.amountInr)} — ${b.description}`
    ),
    '',
    'CHECKLIST',
    ...plan.checklist.map(
      (c) =>
        `- [ ] ${c.task} (${c.dueBefore}, ${c.owner}${c.relatedScheduleId ? `, ref: ${c.relatedScheduleId}` : ''})`
    ),
    '',
    `DEVIL'S STRESS TEST (Resilience: ${String(stress.resilienceScore)}/${String(stress.totalScenarios)} scenarios survived)`,
    ...stress.scenarios.map(
      (sc) =>
        `- ${sc.title}: ${sc.survives ? 'Survives' : 'Breaks'} | ${sc.numbersSummary} | How to survive: ${sc.howToSurvive}`
    ),
  ];

  return lines.join('\n');
}
