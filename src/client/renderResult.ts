import { runStressTests, type StressTestReport } from '../validators/stressTest.js';
import { clearNode, createEl, createStatusSvg } from './dom.js';
import { formatInr } from './exporters.js';
import type { AdvocateIssue, FinalPlanResult } from './types.js';

const CHECKLIST_STORAGE_PREFIX = 'ai-event-planner-checklist:';

function getChecklistStorageKey(plan: FinalPlanResult): string {
  return `${CHECKLIST_STORAGE_PREFIX}${plan.input.eventType}|${plan.input.date}|${String(plan.input.guests)}|${String(plan.input.budgetInr)}`;
}

function loadCheckedIds(storageKey: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      return new Set<string>();
    }
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string'));
    }
  } catch {
    // Ignore storage errors
  }
  return new Set<string>();
}

function saveCheckedIds(storageKey: string, checkedIds: Set<string>): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify([...checkedIds]));
  } catch {
    // Ignore storage errors
  }
}

function renderIssueList(issues: AdvocateIssue[], emptyText: string): HTMLElement {
  if (issues.length === 0) {
    return createEl('p', { className: 'agent-detail', text: emptyText });
  }
  const ul = createEl('ul', { className: 'issues-list' });
  for (const issue of issues) {
    const li = createEl('li', { className: 'issue-card' });
    const head = createEl('div', { className: 'issue-head' });

    const sev = createEl('span', { className: `severity-badge severity-${issue.severity}` });
    sev.appendChild(createStatusSvg(issue.severity === 'high' ? 'warn' : 'sent_back'));
    sev.appendChild(document.createTextNode(issue.severity));

    const sec = createEl('span', { className: 'section-tag', text: issue.section });
    head.append(sev, sec);

    const problem = createEl('p', { className: 'issue-problem' });
    const problemStrong = createEl('strong', { text: 'Problem: ' });
    problem.append(problemStrong, document.createTextNode(issue.problem));

    const fix = createEl('p', { className: 'issue-fix' });
    const fixStrong = createEl('strong', { text: 'Suggested fix: ' });
    fix.append(fixStrong, document.createTextNode(issue.fix));

    li.append(head, problem, fix);
    ul.appendChild(li);
  }
  return ul;
}

export function renderPlanResult(plan: FinalPlanResult, isSample: boolean): void {
  const resultSection = document.getElementById('result-section');
  const sampleBanner = document.getElementById('sample-banner');
  const resultMeta = document.getElementById('result-meta');
  const warningsContainer = document.getElementById('warnings-container');

  const metricTotal = document.getElementById('metric-total');
  const metricBudgetCap = document.getElementById('metric-budget-cap');
  const metricRemaining = document.getElementById('metric-remaining');
  const metricContingency = document.getElementById('metric-contingency');
  const metricPerGuest = document.getElementById('metric-per-guest');
  const metricGuestsCount = document.getElementById('metric-guests-count');
  const metricIssues = document.getElementById('metric-issues');
  const metricCallsUsed = document.getElementById('metric-calls-used');

  const scheduleTimeline = document.getElementById('schedule-timeline');
  const budgetBars = document.getElementById('budget-bars');
  const budgetTableBody = document.getElementById('budget-table-body');
  const checklistItems = document.getElementById('checklist-items');
  const checklistProgressText = document.getElementById('checklist-progress-text');
  const checklistProgressBar = document.getElementById(
    'checklist-progress-bar'
  ) as HTMLProgressElement | null;
  const advocateReportBody = document.getElementById('advocate-report-body');

  if (
    !resultSection ||
    !sampleBanner ||
    !resultMeta ||
    !warningsContainer ||
    !metricTotal ||
    !metricBudgetCap ||
    !metricRemaining ||
    !metricContingency ||
    !metricPerGuest ||
    !metricGuestsCount ||
    !metricIssues ||
    !metricCallsUsed ||
    !scheduleTimeline ||
    !budgetBars ||
    !budgetTableBody ||
    !checklistItems ||
    !checklistProgressText ||
    !checklistProgressBar ||
    !advocateReportBody
  ) {
    return;
  }

  sampleBanner.hidden = !isSample;
  resultSection.hidden = false;

  const cityPart = plan.input.city ? ` • ${plan.input.city}` : '';
  const cachePart = plan.cached ? ' • Cached' : '';
  resultMeta.textContent = `${plan.input.eventType} on ${plan.input.date} (${plan.input.startTime}–${plan.input.endTime})${cityPart}${cachePart}`;

  // Warnings
  clearNode(warningsContainer);
  if (plan.warnings.length > 0) {
    warningsContainer.hidden = false;
    for (const warning of plan.warnings) {
      const card = createEl('div', {
        className: 'card alert-card alert-warn',
        attrs: { role: 'status' },
      });
      const content = createEl('div', { className: 'alert-content' });
      content.appendChild(createStatusSvg('warn'));
      content.appendChild(createEl('p', { text: warning.message }));
      card.appendChild(content);
      warningsContainer.appendChild(card);
    }
  } else {
    warningsContainer.hidden = true;
  }

  // Summary metrics
  const beforeCount =
    plan.advocateReport.beforeIssues.length + plan.advocateReport.beforeValidatorErrors.length;
  const afterOpenCount =
    plan.advocateReport.afterIssues.filter((i) => i.severity !== 'low').length +
    plan.advocateReport.afterValidatorErrors.length;
  const fixedCount = Math.max(
    0,
    beforeCount -
      plan.advocateReport.afterIssues.length -
      plan.advocateReport.afterValidatorErrors.length
  );

  metricTotal.textContent = formatInr(plan.budgetSummary.totalAllocatedInr);
  metricBudgetCap.textContent = `Out of ${formatInr(plan.budgetSummary.budgetInr)} budget`;
  metricRemaining.textContent = formatInr(plan.budgetSummary.remainingInr);
  metricContingency.textContent = `Includes ${formatInr(plan.budgetSummary.contingencyInr)} contingency (${String(plan.budgetSummary.contingencyPercent)}%)`;
  metricPerGuest.textContent = formatInr(plan.budgetSummary.perGuestInr);
  metricGuestsCount.textContent = `Across ${String(plan.input.guests)} guests`;
  metricIssues.textContent = `${String(beforeCount)} found / ${String(fixedCount)} fixed`;
  metricCallsUsed.textContent = isSample
    ? 'Sample preview (0 AI calls)'
    : `${String(plan.advocateReport.modelCallsUsed)} / 5 model calls (${String(afterOpenCount)} open high/med)`;

  // Schedule timeline
  clearNode(scheduleTimeline);
  for (const item of plan.schedule) {
    const li = createEl('li', { className: 'timeline-item' });
    const top = createEl('div', { className: 'timeline-top' });
    top.appendChild(
      createEl('span', { className: 'timeline-time', text: `${item.startTime} – ${item.endTime}` })
    );

    const badgesWrap = createEl('div', { className: 'timeline-meta' });
    if (item.needsPrep) {
      const prepBadge = createEl('span', { className: 'status-badge status-working' });
      prepBadge.appendChild(createStatusSvg('working'));
      prepBadge.appendChild(document.createTextNode(`Prep required (${item.id})`));
      badgesWrap.appendChild(prepBadge);
    }
    if (item.outdoor) {
      const outdoorBadge = createEl('span', { className: 'status-badge status-sent_back' });
      outdoorBadge.appendChild(createStatusSvg('warn'));
      outdoorBadge.appendChild(document.createTextNode('Outdoor'));
      badgesWrap.appendChild(outdoorBadge);
    }
    if (badgesWrap.childElementCount > 0) {
      top.appendChild(badgesWrap);
    }

    const title = createEl('h4', { className: 'timeline-title', text: item.title });
    const desc = createEl('p', { className: 'timeline-desc', text: item.description });
    const meta = createEl('div', { className: 'timeline-meta' });
    meta.appendChild(createEl('span', { text: `Owner: ${item.owner}` }));
    meta.appendChild(createEl('span', { text: `ID: ${item.id}` }));
    if (item.outdoor) {
      meta.appendChild(
        createEl('span', {
          text: `Rain backup: ${item.backupPlan || 'None provided'}`,
        })
      );
    }

    li.append(top, title, desc, meta);
    scheduleTimeline.appendChild(li);
  }

  // Budget bars & table
  clearNode(budgetBars);
  clearNode(budgetTableBody);
  const divisor = plan.budgetSummary.budgetInr > 0 ? plan.budgetSummary.budgetInr : 1;

  for (const b of plan.budget) {
    const pct = Math.min(100, Math.round((b.amountInr / divisor) * 1000) / 10);
    const barRow = createEl('div', { className: 'budget-bar-row' });
    const labels = createEl('div', { className: 'budget-bar-labels' });
    labels.appendChild(
      createEl('span', {
        text: `${b.category}${b.isContingency ? ' (Contingency)' : ''}${b.perGuest ? ' (Per-guest)' : ''}`,
      })
    );
    labels.appendChild(createEl('span', { text: `${formatInr(b.amountInr)} (${String(pct)}%)` }));

    const track = createEl('div', {
      className: 'budget-bar-track',
      attrs: {
        role: 'img',
        'aria-label': `${b.category}: ${formatInr(b.amountInr)}, ${String(pct)}% of total budget`,
      },
    });
    const fill = createEl('div', {
      className: b.isContingency
        ? 'budget-bar-fill budget-bar-fill-contingency'
        : 'budget-bar-fill',
    });
    fill.style.width = `${String(pct)}%`;
    track.appendChild(fill);

    barRow.append(labels, track);
    budgetBars.appendChild(barRow);

    const tr = createEl('tr');
    const thCat = createEl('th', { attrs: { scope: 'row' }, text: b.category });
    const tdDesc = createEl('td', { text: b.description });
    const tdType = createEl('td', {
      text: b.isContingency ? 'Contingency' : b.perGuest ? 'Per-guest' : 'Fixed',
    });
    const tdAmt = createEl('td', { className: 'num-col', text: formatInr(b.amountInr) });
    const tdPct = createEl('td', { className: 'num-col', text: `${String(pct)}%` });
    tr.append(thCat, tdDesc, tdType, tdAmt, tdPct);
    budgetTableBody.appendChild(tr);
  }

  // Checklist with localStorage persistence
  clearNode(checklistItems);
  const storageKey = getChecklistStorageKey(plan);
  const checkedIds = loadCheckedIds(storageKey);

  const updateProgress = (): void => {
    const total = plan.checklist.length;
    const done = plan.checklist.filter((c) => checkedIds.has(c.id)).length;
    checklistProgressText.textContent = `${String(done)} of ${String(total)} completed`;
    checklistProgressBar.max = total > 0 ? total : 1;
    checklistProgressBar.value = done;
  };

  for (const c of plan.checklist) {
    const isChecked = checkedIds.has(c.id);
    const row = createEl('div', {
      className: 'checklist-item',
      attrs: { 'data-checked': String(isChecked) },
    });

    const checkboxId = `chk-box-${c.id}`;
    const checkbox = createEl('input', {
      className: 'checklist-checkbox',
      attrs: {
        type: 'checkbox',
        id: checkboxId,
      },
    });
    checkbox.checked = isChecked;

    checkbox.addEventListener('change', () => {
      if (checkbox.checked) {
        checkedIds.add(c.id);
      } else {
        checkedIds.delete(c.id);
      }
      row.setAttribute('data-checked', String(checkbox.checked));
      saveCheckedIds(storageKey, checkedIds);
      updateProgress();
    });

    const label = createEl('label', {
      className: 'checklist-label',
      attrs: { for: checkboxId },
    });
    label.appendChild(createEl('span', { className: 'checklist-task', text: c.task }));

    const refPart = c.relatedScheduleId ? ` • Linked to ${c.relatedScheduleId}` : '';
    label.appendChild(
      createEl('span', {
        className: 'checklist-meta',
        text: `${c.category} • Due: ${c.dueBefore} • Owner: ${c.owner}${refPart}`,
      })
    );

    row.append(checkbox, label);
    checklistItems.appendChild(row);
  }
  updateProgress();

  // Devil's Advocate Report (Before & After)
  clearNode(advocateReportBody);

  const beforeBlock = createEl('div', { className: 'report-block' });
  beforeBlock.appendChild(createEl('h4', { text: 'Before Fixes (Initial Audit)' }));
  if (plan.advocateReport.beforeValidatorErrors.length > 0) {
    const ul = createEl('ul', { className: 'issues-list' });
    for (const verr of plan.advocateReport.beforeValidatorErrors) {
      const li = createEl('li', { className: 'issue-card' });
      li.appendChild(
        createEl('p', {
          className: 'issue-problem',
          text: `Code check (${verr.section}): ${verr.message}`,
        })
      );
      ul.appendChild(li);
    }
    beforeBlock.appendChild(ul);
  }
  beforeBlock.appendChild(
    renderIssueList(plan.advocateReport.beforeIssues, 'No issues found during initial audit.')
  );

  const fixBlock = createEl('div', { className: 'report-block' });
  fixBlock.appendChild(createEl('h4', { text: 'Targeted Fixes Applied' }));
  fixBlock.appendChild(
    createEl('p', {
      className: 'agent-detail',
      text: plan.advocateReport.fixesAttempted
        ? `Workhorse revised: ${plan.advocateReport.fixedSections.join(', ')}.`
        : 'No revisions needed — plan passed initial audit and code checks.',
    })
  );

  const afterBlock = createEl('div', { className: 'report-block' });
  afterBlock.appendChild(createEl('h4', { text: 'After Fixes (Final Verification)' }));
  if (plan.advocateReport.afterValidatorErrors.length > 0) {
    const ul = createEl('ul', { className: 'issues-list' });
    for (const verr of plan.advocateReport.afterValidatorErrors) {
      const li = createEl('li', { className: 'issue-card' });
      li.appendChild(
        createEl('p', {
          className: 'issue-problem',
          text: `Remaining code check (${verr.section}): ${verr.message}`,
        })
      );
      ul.appendChild(li);
    }
    afterBlock.appendChild(ul);
  }
  afterBlock.appendChild(
    renderIssueList(
      plan.advocateReport.afterIssues,
      "Zero open Devil's Advocate issues after final review."
    )
  );

  advocateReportBody.append(beforeBlock, fixBlock, afterBlock);

  renderStressTestSection(plan);
}

function activateSectionTab(tabId: string): void {
  const tabBtn = document.getElementById(tabId);
  if (tabBtn instanceof HTMLButtonElement) {
    tabBtn.click();
    tabBtn.focus();
  }
}

function buildScenarioCard(options: {
  title: string;
  survives: boolean;
  numbersSummary: string;
  howToSurvive: string;
  details: string[];
  jumpTabId: string;
  jumpLabel: string;
}): HTMLElement {
  const card = createEl('article', { className: 'stress-card' });
  const head = createEl('div', { className: 'stress-card-head' });
  head.appendChild(createEl('h4', { className: 'stress-card-title', text: options.title }));

  const badge = createEl('span', {
    className: options.survives ? 'status-badge status-done' : 'status-badge severity-high',
  });
  badge.appendChild(createStatusSvg(options.survives ? 'done' : 'warn'));
  badge.appendChild(document.createTextNode(options.survives ? 'Survives' : 'Breaks'));
  head.appendChild(badge);

  const numbers = createEl('p', { className: 'stress-numbers', text: options.numbersSummary });
  card.append(head, numbers);

  if (options.details.length > 0) {
    const ul = createEl('ul', { className: 'stress-details-list' });
    for (const line of options.details) {
      ul.appendChild(createEl('li', { text: line }));
    }
    card.appendChild(ul);
  }

  const advice = createEl('p', { className: 'stress-advice' });
  advice.appendChild(createEl('strong', { text: 'How to survive: ' }));
  advice.appendChild(document.createTextNode(options.howToSurvive));
  card.appendChild(advice);

  const actions = createEl('div', { className: 'stress-card-actions' });
  const jumpBtn = createEl('button', {
    className: 'btn btn-secondary stress-jump-btn',
    text: options.jumpLabel,
    attrs: { type: 'button' },
  });
  jumpBtn.addEventListener('click', () => {
    activateSectionTab(options.jumpTabId);
  });
  actions.appendChild(jumpBtn);
  card.appendChild(actions);

  return card;
}

function renderStressTestSection(plan: FinalPlanResult): StressTestReport {
  const report = runStressTests(plan.input, plan.schedule, plan.budget);
  const badge = document.getElementById('stress-resilience-badge');
  const grid = document.getElementById('stress-test-grid');
  if (!badge || !grid) {
    return report;
  }

  badge.textContent = `Resilience score: ${String(report.resilienceScore)} / ${String(report.totalScenarios)} scenarios survived`;
  clearNode(grid);

  const guestDetails: string[] = [
    `Scaled guests: ${String(report.moreGuests.originalGuests)} -> ${String(report.moreGuests.scaledGuests)}`,
    `Shortfall: ${formatInr(report.moreGuests.shortfallInr)}`,
    `Max guests budget can take: ${report.moreGuests.maxGuests === null ? 'Unlimited (no per-guest lines)' : String(report.moreGuests.maxGuests)}`,
  ];

  const budgetDetails: string[] = [
    `Shortfall at -20% budget: ${formatInr(report.lessBudget.shortfallInr)}`,
    ...report.lessBudget.trimSuggestions.map(
      (t) =>
        `Trim ${t.category}: -${formatInr(t.suggestedTrimInr)} (from ${formatInr(t.currentAmountInr)})`
    ),
  ];

  const lateDetails: string[] =
    report.lateStart.overrunningItems.length > 0
      ? report.lateStart.overrunningItems.map(
          (o) =>
            `${o.title}: ${o.originalRange} -> ${o.shiftedRange} (+${String(o.overrunMinutes)} min past ${report.lateStart.eventEndTime})`
        )
      : [`All shifted items finish by ${report.lateStart.eventEndTime}.`];

  const rainDetails: string[] =
    report.rain.outdoorItems.length > 0
      ? report.rain.outdoorItems.map(
          (r) =>
            `${r.title} (${r.timeRange}): ${r.hasBackup ? r.backupPlan : 'MISSING BACKUP PLAN'}`
        )
      : ['No outdoor schedule items; indoor rain risk is low.'];

  grid.append(
    buildScenarioCard({
      title: report.moreGuests.title,
      survives: report.moreGuests.survives,
      numbersSummary: report.moreGuests.numbersSummary,
      howToSurvive: report.moreGuests.howToSurvive,
      details: guestDetails,
      jumpTabId: 'tab-budget',
      jumpLabel: 'Review Budget',
    }),
    buildScenarioCard({
      title: report.lessBudget.title,
      survives: report.lessBudget.survives,
      numbersSummary: report.lessBudget.numbersSummary,
      howToSurvive: report.lessBudget.howToSurvive,
      details: budgetDetails,
      jumpTabId: 'tab-budget',
      jumpLabel: 'Inspect Budget Lines',
    }),
    buildScenarioCard({
      title: report.lateStart.title,
      survives: report.lateStart.survives,
      numbersSummary: report.lateStart.numbersSummary,
      howToSurvive: report.lateStart.howToSurvive,
      details: lateDetails,
      jumpTabId: 'tab-schedule',
      jumpLabel: 'Review Schedule',
    }),
    buildScenarioCard({
      title: report.rain.title,
      survives: report.rain.survives,
      numbersSummary: report.rain.numbersSummary,
      howToSurvive: report.rain.howToSurvive,
      details: rainDetails,
      jumpTabId: 'tab-schedule',
      jumpLabel: 'Check Outdoor Slots',
    })
  );

  return report;
}
