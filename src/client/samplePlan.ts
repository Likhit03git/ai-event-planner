import type { EventFormPayload, FinalPlanResult } from './types.js';

export function getKolkataTodayString(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const dt = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) + days));
  return dt.toISOString().slice(0, 10);
}

export function getExamplePresets(): Record<'fest' | 'workshop' | 'birthday', EventFormPayload> {
  const today = getKolkataTodayString();
  return {
    fest: {
      eventType: 'College fest',
      date: addDaysToDateString(today, 21),
      budgetInr: 150000,
      guests: 500,
      startTime: '09:30',
      endTime: '20:30',
      city: 'Pune',
      notes:
        'Main auditorium stage, two technical stalls, evening band performance, veg refreshments.',
    },
    workshop: {
      eventType: 'Workshop',
      date: addDaysToDateString(today, 14),
      budgetInr: 40000,
      guests: 80,
      startTime: '10:00',
      endTime: '17:00',
      city: 'Bengaluru',
      notes:
        'Hands-on AI coding bootcamp; need reliable Wi-Fi, extension boards, tea breaks, and lunch.',
    },
    birthday: {
      eventType: 'Birthday',
      date: addDaysToDateString(today, 10),
      budgetInr: 35000,
      guests: 60,
      startTime: '18:30',
      endTime: '23:00',
      city: 'Hyderabad',
      notes:
        'Rooftop family and friends dinner, acoustic playlist, vegetarian & gluten-free cake options.',
    },
  };
}

export function buildSamplePlan(): FinalPlanResult {
  const sampleDate = addDaysToDateString(getKolkataTodayString(), 14);
  return {
    input: {
      eventType: 'Workshop',
      date: sampleDate,
      budgetInr: 40000,
      guests: 80,
      startTime: '10:00',
      endTime: '17:00',
      city: 'Bengaluru',
      notes: 'Sample hands-on developer workshop with Wi-Fi, lunch, and certificate distribution.',
    },
    steps: [
      {
        id: 'step-1',
        section: 'schedule',
        instructions:
          'Design a 10:00–17:00 workshop timeline with registration, 3 labs, and tea/lunch breaks.',
      },
      {
        id: 'step-2',
        section: 'budget',
        instructions: 'Split INR 40,000 across hall AV, catering, kits, and >= 5% contingency.',
      },
      {
        id: 'step-3',
        section: 'checklist',
        instructions: 'Create advance prep tasks linked to all schedule items requiring setup.',
      },
    ],
    schedule: [
      {
        id: 'sched-1',
        startTime: '10:00',
        endTime: '10:30',
        title: 'Registration & Badge Pickup',
        description: 'Check in attendees, verify Wi-Fi credentials, and distribute workshop kits.',
        owner: 'Registration Desk',
        needsPrep: true,
        outdoor: false,
        backupPlan: '',
      },
      {
        id: 'sched-2',
        startTime: '10:30',
        endTime: '12:45',
        title: 'Session 1: Core Concepts & Guided Lab',
        description: 'Keynote walkthrough followed by hands-on exercises on attendee laptops.',
        owner: 'Lead Instructor',
        needsPrep: true,
        outdoor: false,
        backupPlan: '',
      },
      {
        id: 'sched-3',
        startTime: '12:45',
        endTime: '13:45',
        title: 'Networking Lunch on Courtyard Patio',
        description: 'Buffet lunch service with clearly labelled vegetarian and allergen options.',
        owner: 'Catering Lead',
        needsPrep: true,
        outdoor: true,
        backupPlan: 'Move buffet tables and seating into Indoor Atrium Hall B.',
      },
      {
        id: 'sched-4',
        startTime: '13:45',
        endTime: '15:30',
        title: 'Session 2: Team Build Sprint',
        description: 'Mentors assist small teams in building and testing mini prototypes.',
        owner: 'Mentor Team',
        needsPrep: false,
        outdoor: false,
        backupPlan: '',
      },
      {
        id: 'sched-5',
        startTime: '15:30',
        endTime: '16:00',
        title: 'Demos, Q&A & Wrap-up',
        description: 'Short team demos, feedback form scan, and digital certificate rollout.',
        owner: 'Host & Coordinators',
        needsPrep: false,
        outdoor: false,
        backupPlan: '',
      },
    ],
    budget: [
      {
        id: 'bud-1',
        category: 'Venue & AV Setup',
        description: 'Hall booking, projector, 2 cordless mics, and power strips',
        amountInr: 12000,
        isContingency: false,
        perGuest: false,
      },
      {
        id: 'bud-2',
        category: 'Catering & Tea Breaks',
        description: 'Lunch + 2 tea/snack breaks for 80 attendees',
        amountInr: 18000,
        isContingency: false,
        perGuest: true,
      },
      {
        id: 'bud-3',
        category: 'Badges & Stationery',
        description: 'Printed name badges, notepads, and markers',
        amountInr: 4000,
        isContingency: false,
        perGuest: true,
      },
      {
        id: 'bud-4',
        category: 'Internet Backup & Logistics',
        description: 'Dual 5G router backup and local transport',
        amountInr: 2500,
        isContingency: false,
        perGuest: false,
      },
      {
        id: 'bud-5',
        category: 'Contingency Reserve',
        description: 'Emergency buffer (8.75% of total budget)',
        amountInr: 3500,
        isContingency: true,
        perGuest: false,
      },
    ],
    checklist: [
      {
        id: 'chk-1',
        task: 'Print attendee badges and set up QR check-in table',
        category: 'Logistics',
        dueBefore: '1 day before',
        owner: 'Registration Desk',
        relatedScheduleId: 'sched-1',
      },
      {
        id: 'chk-2',
        task: 'Test projector HDMI/USB-C adapters, mics, and backup Wi-Fi',
        category: 'Tech & AV',
        dueBefore: 'Morning 09:00',
        owner: 'Lead Instructor',
        relatedScheduleId: 'sched-2',
      },
      {
        id: 'chk-3',
        task: 'Confirm final veg/non-veg headcount and buffet setup with caterer',
        category: 'Catering',
        dueBefore: '2 days before',
        owner: 'Catering Lead',
        relatedScheduleId: 'sched-3',
      },
      {
        id: 'chk-4',
        task: 'Keep first-aid kit and building emergency exits briefing ready',
        category: 'Safety',
        dueBefore: 'Morning 09:15',
        owner: 'Host & Coordinators',
        relatedScheduleId: null,
      },
    ],
    budgetSummary: {
      budgetInr: 40000,
      totalAllocatedInr: 40000,
      remainingInr: 0,
      perGuestInr: 500,
      contingencyInr: 3500,
      contingencyPercent: 8.75,
    },
    warnings: [],
    advocateReport: {
      beforeIssues: [
        {
          severity: 'high',
          section: 'budget',
          problem: 'No dedicated backup internet budget for 80 concurrent laptops.',
          fix: 'Added INR 2,500 line item for dual 5G router backup.',
        },
        {
          severity: 'low',
          section: 'checklist',
          problem: 'Missing explicit emergency exit briefing task.',
          fix: 'Added morning safety check to checklist.',
        },
      ],
      afterIssues: [
        {
          severity: 'low',
          section: 'checklist',
          problem: 'Confirm building power-strip load limits with venue manager on arrival.',
          fix: 'Verify circuit breaker rating during 09:00 AV check.',
        },
      ],
      beforeValidatorErrors: [],
      afterValidatorErrors: [],
      fixedSections: ['budget', 'checklist'],
      fixesAttempted: true,
      modelCallsUsed: 0,
    },
    cached: false,
  };
}
