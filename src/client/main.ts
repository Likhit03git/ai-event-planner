import { getTodayInKolkata } from '../validators/dateTime.js';
import { appendAgentChatBubble, clearAgentChat, renderSampleAgentChat } from './agentChat.js';
import { clearNode, createEl, createStatusSvg, triggerFileDownload } from './dom.js';
import { initSpotlightHover, initStickyMiniHeader, prefersReducedMotion } from './effects.js';
import { buildCsvContent, buildIcsContent, buildPlainTextSummary } from './exporters.js';
import { renderPlanResult } from './renderResult.js';
import { addDaysToDateString, buildSamplePlan, getExamplePresets } from './samplePlan.js';
import { initKeyboardShortcuts } from './shortcuts.js';
import { PlanRequestError, streamEventPlan } from './sseClient.js';
import { initThemeToggle } from './theme.js';
import { showToast } from './toast.js';
import type {
  AgentName,
  AgentStatus,
  EventFormPayload,
  EventTypeChoice,
  FinalPlanResult,
  MastermindStep,
  PlanStreamEvent,
} from './types.js';
import {
  readAndValidateForm,
  setFieldError,
  validateSingleControl,
  type FieldControl,
} from './validation.js';

const STATUS_LABELS: Record<AgentStatus, string> = {
  waiting: 'Waiting',
  working: 'Working',
  done: 'Done',
  sent_back: 'Sent back',
};

function updateAgentCard(
  agent: AgentName,
  status: AgentStatus,
  detail: string,
  modelCallsUsed: number
): void {
  const card = document.getElementById(`agent-card-${agent}`);
  const badge = document.getElementById(`status-${agent}`);
  const detailEl = document.getElementById(`detail-${agent}`);
  const callsBadge = document.getElementById('model-calls-badge');

  if (card) {
    card.dataset.status = status;
  }
  if (badge) {
    badge.className = `status-badge status-${status}`;
    clearNode(badge);
    badge.appendChild(createStatusSvg(status));
    badge.appendChild(document.createTextNode(STATUS_LABELS[status]));
  }
  if (detailEl) {
    detailEl.textContent = detail;
  }
  if (callsBadge) {
    callsBadge.textContent = `${String(modelCallsUsed)} / 5 model calls`;
  }
}

function renderLiveSteps(steps: MastermindStep[]): void {
  const panel = document.getElementById('live-steps-panel');
  const list = document.getElementById('live-steps-list');
  if (!panel || !list) {
    return;
  }
  clearNode(list);
  for (const step of steps) {
    const li = createEl('li', { className: 'step-row' });
    li.appendChild(createEl('span', { className: 'section-tag', text: step.section }));
    li.appendChild(createEl('span', { text: step.instructions }));
    list.appendChild(li);
  }
  panel.hidden = steps.length === 0;
}

function setupTabs(): void {
  const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const panels = Array.from(document.querySelectorAll<HTMLElement>('[role="tabpanel"]'));

  const activateTab = (target: HTMLButtonElement, moveFocus: boolean): void => {
    for (const btn of tabButtons) {
      const selected = btn === target;
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
    }
    const controlId = target.getAttribute('aria-controls');
    for (const panel of panels) {
      panel.hidden = panel.id !== controlId;
    }
    if (window.innerWidth >= 1024 && controlId) {
      const targetPanel = document.getElementById(controlId);
      targetPanel?.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'nearest',
      });
    }
    if (moveFocus) {
      target.focus();
    }
  };

  tabButtons.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      activateTab(btn, false);
    });
    btn.addEventListener('keydown', (e) => {
      let nextIdx: number | null = null;
      if (e.key === 'ArrowRight') {
        nextIdx = (idx + 1) % tabButtons.length;
      } else if (e.key === 'ArrowLeft') {
        nextIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
      } else if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = tabButtons.length - 1;
      }
      if (nextIdx !== null) {
        e.preventDefault();
        const nextBtn = tabButtons[nextIdx];
        if (nextBtn) {
          activateTab(nextBtn, true);
        }
      }
    });
  });
}

function main(): void {
  const themeBtn = document.getElementById('theme-toggle') as HTMLButtonElement | null;
  const themeLabel = document.getElementById('theme-toggle-label');
  if (themeBtn && themeLabel) {
    initThemeToggle(themeBtn, themeLabel);
  }

  setupTabs();
  initSpotlightHover();

  const resultSectionEl = document.getElementById('result-section');
  const miniHeaderEl = document.getElementById('sticky-mini-header');
  const miniProgressEl = document.getElementById(
    'sticky-scroll-progress'
  ) as HTMLProgressElement | null;
  const backToTopBtn = document.getElementById('back-to-top-btn') as HTMLButtonElement | null;
  if (resultSectionEl && miniHeaderEl && miniProgressEl && backToTopBtn) {
    initStickyMiniHeader({
      resultSection: resultSectionEl,
      miniHeader: miniHeaderEl,
      progressEl: miniProgressEl,
      backToTopBtn,
    });
  }

  const form = document.getElementById('planner-form') as HTMLFormElement | null;
  const otherTypeGroup = document.getElementById('other-type-group');
  const otherTypeInput = document.getElementById('otherEventType') as HTMLInputElement | null;
  const dateInput = document.getElementById('event-date') as HTMLInputElement | null;
  const budgetInput = document.getElementById('budget-inr') as HTMLInputElement | null;
  const guestsInput = document.getElementById('guests-count') as HTMLInputElement | null;
  const startInput = document.getElementById('start-time') as HTMLInputElement | null;
  const endInput = document.getElementById('end-time') as HTMLInputElement | null;
  const cityInput = document.getElementById('event-city') as HTMLInputElement | null;
  const notesInput = document.getElementById('event-notes') as HTMLTextAreaElement | null;

  const generateBtn = document.getElementById('generate-btn') as HTMLButtonElement | null;
  const cancelBtn = document.getElementById('cancel-btn') as HTMLButtonElement | null;
  const retryBtn = document.getElementById('retry-btn') as HTMLButtonElement | null;
  const viewSampleBtn = document.getElementById('view-sample-btn') as HTMLButtonElement | null;
  const errorBanner = document.getElementById('error-banner');
  const errorBannerText = document.getElementById('error-banner-text');
  const announcer = document.getElementById('live-announcer');

  const editReplanBtn = document.getElementById('edit-replan-btn');
  const errorEditBtn = document.getElementById('error-edit-btn');
  const emptyStateEl = document.getElementById('empty-state');
  const emptyExampleBtn = document.getElementById('empty-example-btn');
  const emptySampleBtn = document.getElementById('empty-sample-btn');
  const skeletonEl = document.getElementById('result-skeleton');
  const shortcutsDialog = document.getElementById('shortcuts-dialog') as HTMLDialogElement | null;
  const shortcutsOpenBtn = document.getElementById(
    'shortcuts-open-btn'
  ) as HTMLButtonElement | null;
  const shortcutsCloseBtn = document.getElementById(
    'shortcuts-close-btn'
  ) as HTMLButtonElement | null;
  const downloadIcsBtn = document.getElementById('download-ics-btn');
  const downloadCsvBtn = document.getElementById('download-csv-btn');
  const copyPlanBtn = document.getElementById('copy-plan-btn');
  const printPlanBtn = document.getElementById('print-plan-btn');

  if (
    !form ||
    !otherTypeGroup ||
    !otherTypeInput ||
    !dateInput ||
    !budgetInput ||
    !guestsInput ||
    !startInput ||
    !endInput ||
    !cityInput ||
    !notesInput ||
    !generateBtn ||
    !cancelBtn ||
    !retryBtn ||
    !viewSampleBtn ||
    !errorBanner ||
    !errorBannerText ||
    !announcer
  ) {
    return;
  }

  const announce = (msg: string): void => {
    announcer.textContent = '';
    setTimeout(() => {
      announcer.textContent = msg;
    }, 50);
  };

  // Initialize date default & min in Asia/Kolkata
  const todayKolkata = getTodayInKolkata();
  dateInput.min = todayKolkata;
  dateInput.value = addDaysToDateString(todayKolkata, 14);
  budgetInput.value = '50000';
  guestsInput.value = '100';

  const getEventType = (): EventTypeChoice => {
    const checked = form.querySelector<HTMLInputElement>('input[name="eventType"]:checked');
    const val = checked?.value;
    if (val === 'Workshop' || val === 'Birthday' || val === 'Other') {
      return val;
    }
    return 'College fest';
  };

  const syncOtherVisibility = (): void => {
    const isOther = getEventType() === 'Other';
    otherTypeGroup.classList.toggle('hidden', !isOther);
    otherTypeInput.required = isOther;
    if (!isOther) {
      setFieldError(otherTypeInput, null);
    }
  };

  form.querySelectorAll<HTMLInputElement>('input[name="eventType"]').forEach((radio) => {
    radio.addEventListener('change', syncOtherVisibility);
  });
  syncOtherVisibility();

  // Field blur/input validation bridge
  const allControls: FieldControl[] = [
    otherTypeInput,
    dateInput,
    budgetInput,
    guestsInput,
    startInput,
    endInput,
    cityInput,
    notesInput,
  ];

  for (const ctrl of allControls) {
    ctrl.addEventListener('blur', () => {
      setFieldError(ctrl, validateSingleControl(ctrl, getEventType, startInput));
    });
    ctrl.addEventListener('input', () => {
      if (ctrl.getAttribute('aria-invalid') === 'true') {
        setFieldError(ctrl, validateSingleControl(ctrl, getEventType, startInput));
      }
    });
  }

  let activeAbortController: AbortController | null = null;
  let lastPayload: EventFormPayload | null = null;
  let currentDisplayedPlan: FinalPlanResult | null = null;

  const setRunningState = (running: boolean): void => {
    generateBtn.disabled = running;
    cancelBtn.hidden = !running;
    viewSampleBtn.disabled = running;
    if (skeletonEl) {
      skeletonEl.hidden = !running;
    }
    if (running) {
      if (emptyStateEl) emptyStateEl.hidden = true;
      if (resultSectionEl) resultSectionEl.hidden = true;
    }
  };

  const resetAgentCards = (): void => {
    updateAgentCard('mastermind', 'waiting', 'Queued to break down the task.', 0);
    updateAgentCard('workhorse', 'waiting', 'Waiting for Mastermind steps.', 0);
    updateAgentCard('advocate', 'waiting', 'Waiting to audit draft plan.', 0);
    renderLiveSteps([]);
    clearAgentChat();
  };

  const showErrorBanner = (message: string): void => {
    errorBannerText.textContent = message;
    errorBanner.hidden = false;
    if (skeletonEl) {
      skeletonEl.hidden = true;
    }
    if (emptyStateEl && !currentDisplayedPlan) {
      emptyStateEl.hidden = false;
    }
    showToast(message, 'error');
    announce(message);
  };

  const hideErrorBanner = (): void => {
    errorBanner.hidden = true;
    errorBannerText.textContent = '';
  };

  const runPlan = async (payload: EventFormPayload): Promise<void> => {
    lastPayload = payload;
    hideErrorBanner();
    resetAgentCards();
    setRunningState(true);
    announce('Starting event plan generation.');

    const controller = new AbortController();
    activeAbortController = controller;
    let workhorseFixDone = false;

    try {
      await streamEventPlan(payload, {
        signal: controller.signal,
        onEvent: (event: PlanStreamEvent) => {
          if (event.type === 'agent_status') {
            updateAgentCard(event.agent, event.status, event.detail, event.modelCallsUsed);
            if (event.agent === 'workhorse' && event.status === 'done') {
              appendAgentChatBubble(
                'workhorse',
                workhorseFixDone ? 'Revision' : 'Draft',
                event.detail
              );
            }
          } else if (event.type === 'mastermind_steps') {
            renderLiveSteps(event.steps);
            appendAgentChatBubble(
              'mastermind',
              'Plan',
              `Assigned ${String(event.steps.length)} steps across schedule, budget, and checklist.`,
              event.steps.map((s) => `${s.section}: ${s.instructions}`)
            );
          } else if (event.type === 'issues_found') {
            const totalFound = event.advocateIssues.length + event.validatorErrors.length;
            if (event.round === 1 && totalFound > 0) {
              const bullets = [
                ...event.validatorErrors.map((e) => `[Code check] ${e.message}`),
                ...event.advocateIssues.map((i) => `[${i.severity}] ${i.section}: ${i.problem}`),
              ];
              appendAgentChatBubble(
                'advocate',
                'Objection',
                `Found ${String(totalFound)} issue(s); challenging draft sections.`,
                bullets
              );
            } else {
              appendAgentChatBubble(
                'advocate',
                totalFound === 0 ? 'Agreed' : 'Final check',
                totalFound === 0
                  ? 'Audit passed — plan is practical and ready.'
                  : `Final audit noted ${String(totalFound)} remaining item(s).`
              );
            }
          } else if (event.type === 'fix_started') {
            workhorseFixDone = true;
            announce(
              `Devil's Advocate sent ${event.sections.join(', ')} back to Workhorse for fixes.`
            );
          } else if (event.type === 'plan_complete') {
            currentDisplayedPlan = event.plan;
            renderPlanResult(event.plan, false);
            showToast('Event plan ready and stress-tested.', 'success');
            announce('Event plan ready.');
          } else {
            showErrorBanner(event.message);
          }
        },
      });
    } catch (err) {
      if (controller.signal.aborted) {
        updateAgentCard('mastermind', 'waiting', 'Cancelled by user.', 0);
        updateAgentCard('workhorse', 'waiting', 'Cancelled by user.', 0);
        updateAgentCard('advocate', 'waiting', 'Cancelled by user.', 0);
        showErrorBanner('Plan generation was cancelled.');
      } else if (err instanceof PlanRequestError) {
        if (err.fieldErrors) {
          const map: Record<string, FieldControl> = {
            otherEventType: otherTypeInput,
            date: dateInput,
            budgetInr: budgetInput,
            guests: guestsInput,
            startTime: startInput,
            endTime: endInput,
            city: cityInput,
            notes: notesInput,
          };
          for (const [key, msg] of Object.entries(err.fieldErrors)) {
            const ctrl = map[key];
            if (ctrl) {
              setFieldError(ctrl, msg);
            }
          }
        }
        showErrorBanner(err.message);
      } else {
        showErrorBanner('Network or server error while generating the plan. Please retry.');
      }
    } finally {
      if (activeAbortController === controller) {
        activeAbortController = null;
      }
      setRunningState(false);
    }
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (activeAbortController) {
      return;
    }
    const { payload, firstInvalid } = readAndValidateForm(form, getEventType);
    if (!payload) {
      firstInvalid?.focus();
      return;
    }
    void runPlan(payload);
  });

  cancelBtn.addEventListener('click', () => {
    activeAbortController?.abort();
  });

  retryBtn.addEventListener('click', () => {
    if (lastPayload) {
      void runPlan(lastPayload);
    } else {
      const { payload, firstInvalid } = readAndValidateForm(form, getEventType);
      if (!payload) {
        firstInvalid?.focus();
        return;
      }
      void runPlan(payload);
    }
  });

  // One-click examples
  const presets = getExamplePresets();
  const loadExample = (key: 'fest' | 'workshop' | 'birthday'): void => {
    const preset = presets[key];
    const radio = form.querySelector<HTMLInputElement>(
      `input[name="eventType"][value="${preset.eventType}"]`
    );
    if (radio) {
      radio.checked = true;
    }
    syncOtherVisibility();
    dateInput.value = preset.date;
    budgetInput.value = String(preset.budgetInr);
    guestsInput.value = String(preset.guests);
    startInput.value = preset.startTime;
    endInput.value = preset.endTime;
    cityInput.value = preset.city ?? '';
    notesInput.value = preset.notes ?? '';
    for (const ctrl of allControls) {
      setFieldError(ctrl, null);
    }
    announce(`Loaded ${preset.eventType} example.`);
  };

  document.querySelectorAll<HTMLButtonElement>('.example-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.example as 'fest' | 'workshop' | 'birthday' | undefined;
      if (key) {
        loadExample(key);
      }
    });
  });

  const openSample = (): void => {
    hideErrorBanner();
    const sample = buildSamplePlan();
    currentDisplayedPlan = sample;
    renderPlanResult(sample, true);
    updateAgentCard('mastermind', 'done', 'Sample steps loaded (not AI generated).', 0);
    updateAgentCard('workhorse', 'done', 'Sample plan loaded (not AI generated).', 0);
    updateAgentCard('advocate', 'done', 'Sample audit loaded (not AI generated).', 0);
    renderLiveSteps(sample.steps);
    renderSampleAgentChat(
      sample.steps,
      sample.advocateReport.beforeIssues,
      sample.advocateReport.afterIssues
    );
    announce('Sample plan displayed. Note: this is a sample, not AI generated.');
  };

  // View sample plan
  viewSampleBtn.addEventListener('click', openSample);
  emptySampleBtn?.addEventListener('click', openSample);
  emptyExampleBtn?.addEventListener('click', () => {
    loadExample('workshop');
    budgetInput.focus();
  });

  const scrollToForm = (): void => {
    document
      .getElementById('form-heading')
      ?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    budgetInput.focus();
  };

  const startNewPlan = (): void => {
    hideErrorBanner();
    if (!activeAbortController) {
      currentDisplayedPlan = null;
      if (resultSectionEl) resultSectionEl.hidden = true;
      if (emptyStateEl) emptyStateEl.hidden = false;
      if (miniHeaderEl) miniHeaderEl.hidden = true;
      resetAgentCards();
      document.title = 'AI Event Planner — Multi-Agent Schedule, Budget & Stress Test';
    }
    scrollToForm();
    announce('Ready to start a new event plan.');
  };

  if (shortcutsDialog && shortcutsOpenBtn && shortcutsCloseBtn) {
    initKeyboardShortcuts({
      dialog: shortcutsDialog,
      openBtn: shortcutsOpenBtn,
      closeBtn: shortcutsCloseBtn,
      onNewPlan: startNewPlan,
    });
  }

  // Result & error toolbar actions
  editReplanBtn?.addEventListener('click', scrollToForm);
  errorEditBtn?.addEventListener('click', scrollToForm);

  downloadIcsBtn?.addEventListener('click', () => {
    if (!currentDisplayedPlan) {
      return;
    }
    const content = buildIcsContent(currentDisplayedPlan);
    triggerFileDownload(
      `event-plan-${currentDisplayedPlan.input.date}.ics`,
      content,
      'text/calendar;charset=utf-8'
    );
    showToast('Calendar (.ics) downloaded.', 'success');
    announce('Calendar ICS file downloaded.');
  });

  downloadCsvBtn?.addEventListener('click', () => {
    if (!currentDisplayedPlan) {
      return;
    }
    const content = buildCsvContent(currentDisplayedPlan);
    triggerFileDownload(
      `event-plan-${currentDisplayedPlan.input.date}.csv`,
      content,
      'text/csv;charset=utf-8'
    );
    showToast('CSV spreadsheet downloaded.', 'success');
    announce('Plan CSV file downloaded.');
  });

  copyPlanBtn?.addEventListener('click', () => {
    if (!currentDisplayedPlan) {
      return;
    }
    const text = buildPlainTextSummary(currentDisplayedPlan);
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        showToast('Event plan copied to clipboard.', 'success');
        announce('Event plan copied to clipboard.');
      })
      .catch(() => {
        showErrorBanner('Clipboard permission unavailable in this browser.');
      });
  });

  printPlanBtn?.addEventListener('click', () => {
    window.print();
  });
}

document.addEventListener('DOMContentLoaded', main);
