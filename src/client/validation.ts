import { getKolkataTodayString } from './samplePlan.js';
import type { EventFormPayload, EventTypeChoice } from './types.js';

export type FieldControl = HTMLInputElement | HTMLTextAreaElement;

export function setFieldError(control: FieldControl, message: string | null): void {
  const errorId = control.dataset.error;
  if (!errorId) {
    return;
  }
  const errorEl = document.getElementById(errorId);
  const existingIds = (control.getAttribute('aria-describedby') ?? '')
    .split(/\s+/)
    .filter((id) => id.length > 0 && id !== errorId);

  if (message) {
    control.setAttribute('aria-invalid', 'true');
    existingIds.push(errorId);
    control.setAttribute('aria-describedby', existingIds.join(' '));
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    }
  } else {
    control.setAttribute('aria-invalid', 'false');
    if (existingIds.length > 0) {
      control.setAttribute('aria-describedby', existingIds.join(' '));
    } else {
      control.removeAttribute('aria-describedby');
    }
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }
  }
}

export function validateSingleControl(
  control: FieldControl,
  getEventType: () => EventTypeChoice,
  startTimeInput: HTMLInputElement
): string | null {
  const id = control.id;
  const val = control.value.trim();

  if (id === 'otherEventType') {
    if (getEventType() === 'Other' && val.length < 2) {
      return 'Please describe the event type (at least 2 characters).';
    }
    if (val.length > 80) {
      return 'Custom event type must be 80 characters or fewer.';
    }
    return null;
  }

  if (id === 'event-date') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val);
    if (!m) {
      return 'Please choose a valid date.';
    }
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const utc = new Date(Date.UTC(y, mo - 1, d));
    if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== mo - 1 || utc.getUTCDate() !== d) {
      return 'Please choose a valid calendar date.';
    }
    if (val < getKolkataTodayString()) {
      return 'Event date cannot be before today (Asia/Kolkata).';
    }
    return null;
  }

  if (id === 'budget-inr') {
    const num = Number(val);
    if (!val || !Number.isFinite(num) || num < 1 || num > 100_000_000) {
      return 'Enter a budget between INR 1 and 100,000,000.';
    }
    return null;
  }

  if (id === 'guests-count') {
    const num = Number(val);
    if (!val || !Number.isInteger(num) || num < 1 || num > 5000) {
      return 'Enter a whole number of guests from 1 to 5000.';
    }
    return null;
  }

  if (id === 'start-time') {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(val)) {
      return 'Enter a valid start time (HH:MM).';
    }
    return null;
  }

  if (id === 'end-time') {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(val)) {
      return 'Enter a valid end time (HH:MM).';
    }
    if (val === startTimeInput.value.trim()) {
      return 'End time must differ from start time.';
    }
    return null;
  }

  if (id === 'event-city' && val.length > 80) {
    return 'City must be 80 characters or fewer.';
  }

  if (id === 'event-notes' && val.length > 500) {
    return 'Notes must be 500 characters or fewer.';
  }

  return null;
}

export function readAndValidateForm(
  form: HTMLFormElement,
  getEventType: () => EventTypeChoice
): { payload: EventFormPayload | null; firstInvalid: FieldControl | null } {
  const otherInput = form.querySelector<HTMLInputElement>('#otherEventType');
  const dateInput = form.querySelector<HTMLInputElement>('#event-date');
  const budgetInput = form.querySelector<HTMLInputElement>('#budget-inr');
  const guestsInput = form.querySelector<HTMLInputElement>('#guests-count');
  const startInput = form.querySelector<HTMLInputElement>('#start-time');
  const endInput = form.querySelector<HTMLInputElement>('#end-time');
  const cityInput = form.querySelector<HTMLInputElement>('#event-city');
  const notesInput = form.querySelector<HTMLTextAreaElement>('#event-notes');

  if (
    !otherInput ||
    !dateInput ||
    !budgetInput ||
    !guestsInput ||
    !startInput ||
    !endInput ||
    !cityInput ||
    !notesInput
  ) {
    return { payload: null, firstInvalid: null };
  }

  const controls: FieldControl[] = [
    otherInput,
    dateInput,
    budgetInput,
    guestsInput,
    startInput,
    endInput,
    cityInput,
    notesInput,
  ];

  let firstInvalid: FieldControl | null = null;
  for (const ctrl of controls) {
    const err = validateSingleControl(ctrl, getEventType, startInput);
    setFieldError(ctrl, err);
    if (err && !firstInvalid) {
      firstInvalid = ctrl;
    }
  }

  if (firstInvalid) {
    return { payload: null, firstInvalid };
  }

  const eventType = getEventType();
  const payload: EventFormPayload = {
    eventType,
    date: dateInput.value.trim(),
    budgetInr: Number(budgetInput.value),
    guests: Number(guestsInput.value),
    startTime: startInput.value.trim() || '10:00',
    endTime: endInput.value.trim() || '17:00',
  };

  if (eventType === 'Other') {
    payload.otherEventType = otherInput.value.trim();
  }
  if (cityInput.value.trim()) {
    payload.city = cityInput.value.trim();
  }
  if (notesInput.value.trim()) {
    payload.notes = notesInput.value.trim();
  }

  return { payload, firstInvalid: null };
}
