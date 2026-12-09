export type EventTypeChoice = 'College fest' | 'Workshop' | 'Birthday' | 'Other';
export type PlanSection = 'schedule' | 'budget' | 'checklist';
export type AgentName = 'mastermind' | 'workhorse' | 'advocate';
export type AgentStatus = 'waiting' | 'working' | 'done' | 'sent_back';
export type IssueSeverity = 'high' | 'medium' | 'low';

export interface EventFormPayload {
  eventType: EventTypeChoice;
  otherEventType?: string;
  date: string;
  budgetInr: number;
  guests: number;
  startTime: string;
  endTime: string;
  city?: string;
  notes?: string;
}

export interface MastermindStep {
  id: string;
  section: PlanSection;
  instructions: string;
}

export interface ScheduleItem {
  id: string;
  startTime: string;
  endTime: string;
  title: string;
  description: string;
  owner: string;
  needsPrep: boolean;
  outdoor: boolean;
  backupPlan: string;
}

export interface BudgetItem {
  id: string;
  category: string;
  description: string;
  amountInr: number;
  isContingency: boolean;
  perGuest: boolean;
}

export interface ChecklistItem {
  id: string;
  task: string;
  category: string;
  dueBefore: string;
  owner: string;
  relatedScheduleId: string | null;
}

export interface AdvocateIssue {
  severity: IssueSeverity;
  section: PlanSection;
  problem: string;
  fix: string;
}

export interface CodeValidationFinding {
  level: 'error' | 'warning';
  section: PlanSection | 'general';
  code: string;
  message: string;
}

export interface BudgetSummary {
  budgetInr: number;
  totalAllocatedInr: number;
  remainingInr: number;
  perGuestInr: number;
  contingencyInr: number;
  contingencyPercent: number;
}

export interface AdvocateReport {
  beforeIssues: AdvocateIssue[];
  afterIssues: AdvocateIssue[];
  beforeValidatorErrors: CodeValidationFinding[];
  afterValidatorErrors: CodeValidationFinding[];
  fixedSections: PlanSection[];
  fixesAttempted: boolean;
  modelCallsUsed: number;
}

export interface FinalPlanResult {
  input: {
    eventType: string;
    date: string;
    budgetInr: number;
    guests: number;
    startTime: string;
    endTime: string;
    city: string;
    notes: string;
  };
  steps: MastermindStep[];
  schedule: ScheduleItem[];
  budget: BudgetItem[];
  checklist: ChecklistItem[];
  budgetSummary: BudgetSummary;
  warnings: CodeValidationFinding[];
  advocateReport: AdvocateReport;
  cached: boolean;
}

export type PlanStreamEvent =
  | {
      type: 'agent_status';
      agent: AgentName;
      status: AgentStatus;
      detail: string;
      modelCallsUsed: number;
    }
  | {
      type: 'mastermind_steps';
      steps: MastermindStep[];
    }
  | {
      type: 'issues_found';
      round: 1 | 2;
      advocateIssues: AdvocateIssue[];
      validatorErrors: CodeValidationFinding[];
      warnings: CodeValidationFinding[];
    }
  | {
      type: 'fix_started';
      sections: PlanSection[];
      detail: string;
    }
  | {
      type: 'plan_complete';
      plan: FinalPlanResult;
    }
  | {
      type: 'error';
      message: string;
    };
