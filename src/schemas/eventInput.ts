import { z } from 'zod';
import { isDateBeforeTodayKolkata, isValidCalendarDate } from '../validators/dateTime.js';

export const EVENT_TYPES = ['College fest', 'Workshop', 'Birthday', 'Other'] as const;
export type EventTypeOption = (typeof EVENT_TYPES)[number];

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const EventInputSchema = z
  .object({
    eventType: z.enum(EVENT_TYPES),
    otherEventType: z
      .string()
      .trim()
      .max(80, 'Custom event type must be 80 characters or fewer')
      .optional()
      .default(''),
    date: z
      .string()
      .trim()
      .regex(DATE_PATTERN, 'Date must be in YYYY-MM-DD format')
      .refine((val) => isValidCalendarDate(val), 'Please enter a valid calendar date')
      .refine(
        (val) => !isDateBeforeTodayKolkata(val),
        'Event date cannot be before today (Asia/Kolkata)'
      ),
    budgetInr: z
      .number({ invalid_type_error: 'Budget must be a number' })
      .finite('Budget must be a finite number')
      .min(1, 'Budget must be at least INR 1')
      .max(100_000_000, 'Budget cannot exceed INR 100,000,000'),
    guests: z
      .number({ invalid_type_error: 'Guests must be a number' })
      .int('Guests must be a whole number')
      .min(1, 'At least 1 guest is required')
      .max(5000, 'Guests cannot exceed 5000'),
    startTime: z
      .string()
      .trim()
      .regex(TIME_PATTERN, 'Start time must be HH:MM (24-hour)')
      .default('10:00'),
    endTime: z
      .string()
      .trim()
      .regex(TIME_PATTERN, 'End time must be HH:MM (24-hour)')
      .default('17:00'),
    city: z.string().trim().max(80, 'City must be 80 characters or fewer').optional().default(''),
    notes: z
      .string()
      .trim()
      .max(500, 'Notes must be 500 characters or fewer')
      .optional()
      .default(''),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.eventType === 'Other' && data.otherEventType.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['otherEventType'],
        message: 'Please describe the event type (at least 2 characters)',
      });
    }
    if (data.startTime === data.endTime) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endTime'],
        message: 'End time must differ from start time',
      });
    }
  });

export type EventInput = z.infer<typeof EventInputSchema>;

export function getDisplayEventType(input: EventInput): string {
  if (input.eventType === 'Other') {
    return input.otherEventType.trim() || 'Other event';
  }
  return input.eventType;
}
