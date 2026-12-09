import { describe, expect, it } from 'vitest';
import {
  buildCsvContent,
  buildIcsContent,
  buildPlainTextSummary,
  sanitizeCsvCell,
} from '../src/client/exporters.js';
import { buildSamplePlan } from '../src/client/samplePlan.js';

describe('exporters', () => {
  it('blocks CSV formula injection characters', () => {
    expect(sanitizeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(sanitizeCsvCell('+1+1')).toBe("'+1+1");
    expect(sanitizeCsvCell('-2+3')).toBe("'-2+3");
    expect(sanitizeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeCsvCell('\t=1')).toBe("'\t=1");
    expect(sanitizeCsvCell('Normal text, ok')).toBe('"Normal text, ok"');
  });

  it('builds CSV and ICS output cleanly including midnight wrap', () => {
    const plan = buildSamplePlan();
    plan.input.date = '2027-01-20';
    plan.input.startTime = '20:00';
    plan.input.endTime = '02:00';
    plan.schedule = [
      {
        id: 's1',
        startTime: '23:30',
        endTime: '00:30',
        title: '=DangerousTitle',
        description: 'Midnight toast',
        owner: 'Host',
        needsPrep: false,
        outdoor: false,
        backupPlan: '',
      },
    ];

    const csv = buildCsvContent(plan);
    expect(csv).toContain("'=DangerousTitle");

    const summary = buildPlainTextSummary(plan);
    expect(summary).toContain("DEVIL'S STRESS TEST");
    expect(summary).toContain('Resilience:');

    const ics = buildIcsContent(plan);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    // 23:30 IST on 2027-01-20 = 18:00Z on 2027-01-20; 00:30 IST on 2027-01-21 = 19:00Z on 2027-01-20
    expect(ics).toContain('DTSTART:20270120T180000Z');
    expect(ics).toContain('DTEND:20270120T190000Z');
  });

  it('escapes special ICS characters (comma, semicolon, newline) cleanly', () => {
    const plan = buildSamplePlan();
    plan.input.city = 'Bengaluru, KA';
    plan.schedule = [
      {
        id: 's1',
        startTime: '10:00',
        endTime: '11:00',
        title: 'Keynote; Opening',
        description: 'Line 1\nLine 2',
        owner: 'Host',
        needsPrep: false,
        outdoor: false,
        backupPlan: '',
      },
    ];
    const ics = buildIcsContent(plan);
    expect(ics).toContain('Keynote\\; Opening');
    expect(ics).toContain('Line 1\\nLine 2');
    expect(ics).toContain('LOCATION:Bengaluru\\, KA');
  });
});
