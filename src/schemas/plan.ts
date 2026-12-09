import { z } from 'zod';

export const PlanSectionSchema = z.enum(['schedule', 'budget', 'checklist']);
export type PlanSection = z.infer<typeof PlanSectionSchema>;

export const MastermindStepSchema = z.object({
  id: z.string().trim().min(1).max(32),
  section: PlanSectionSchema,
  instructions: z.string().trim().min(5).max(400),
});

export const MastermindOutputSchema = z.object({
  steps: z.array(MastermindStepSchema).min(3).max(12),
});
export type MastermindOutput = z.infer<typeof MastermindOutputSchema>;

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const ScheduleItemSchema = z
  .object({
    id: z.string().trim().min(1).max(32),
    startTime: z.string().trim().regex(TIME_PATTERN),
    endTime: z.string().trim().regex(TIME_PATTERN),
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().min(2).max(350),
    owner: z.string().trim().min(1).max(80),
    needsPrep: z.boolean(),
    outdoor: z.boolean(),
    backupPlan: z.string().trim().max(300),
  })
  .superRefine((item, ctx) => {
    if (item.outdoor && item.backupPlan.trim().length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['backupPlan'],
        message: 'Outdoor schedule items require a non-empty backupPlan',
      });
    }
  });
export type ScheduleItem = z.infer<typeof ScheduleItemSchema>;

export const BudgetItemSchema = z.object({
  id: z.string().trim().min(1).max(32),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(250),
  amountInr: z.number().finite().min(0).max(100_000_000),
  isContingency: z.boolean(),
  perGuest: z.boolean(),
});
export type BudgetItem = z.infer<typeof BudgetItemSchema>;

export const ChecklistItemSchema = z.object({
  id: z.string().trim().min(1).max(32),
  task: z.string().trim().min(2).max(240),
  category: z.string().trim().min(1).max(60),
  dueBefore: z.string().trim().min(1).max(80),
  owner: z.string().trim().min(1).max(80),
  relatedScheduleId: z.string().trim().max(32).nullable(),
});
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

export const WorkhorseOutputSchema = z.object({
  schedule: z.array(ScheduleItemSchema).min(1).max(30),
  budget: z.array(BudgetItemSchema).min(1).max(30),
  checklist: z.array(ChecklistItemSchema).min(1).max(40),
});
export type WorkhorseOutput = z.infer<typeof WorkhorseOutputSchema>;

export const WorkhorseFixOutputSchema = z.object({
  schedule: z.array(ScheduleItemSchema).min(1).max(30).optional(),
  budget: z.array(BudgetItemSchema).min(1).max(30).optional(),
  checklist: z.array(ChecklistItemSchema).min(1).max(40).optional(),
});
export type WorkhorseFixOutput = z.infer<typeof WorkhorseFixOutputSchema>;

export const IssueSeveritySchema = z.enum(['high', 'medium', 'low']);
export type IssueSeverity = z.infer<typeof IssueSeveritySchema>;

export const AdvocateIssueSchema = z.object({
  severity: IssueSeveritySchema,
  section: PlanSectionSchema,
  problem: z.string().trim().min(4).max(350),
  fix: z.string().trim().min(4).max(350),
});
export type AdvocateIssue = z.infer<typeof AdvocateIssueSchema>;

export const AdvocateOutputSchema = z.object({
  issues: z.array(AdvocateIssueSchema).max(20),
});
export type AdvocateOutput = z.infer<typeof AdvocateOutputSchema>;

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

export interface CodeValidationResult {
  valid: boolean;
  errors: CodeValidationFinding[];
  warnings: CodeValidationFinding[];
  budgetSummary: BudgetSummary;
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
  steps: z.infer<typeof MastermindStepSchema>[];
  schedule: ScheduleItem[];
  budget: BudgetItem[];
  checklist: ChecklistItem[];
  budgetSummary: BudgetSummary;
  warnings: CodeValidationFinding[];
  advocateReport: AdvocateReport;
  cached: boolean;
}

export type AgentName = 'mastermind' | 'workhorse' | 'advocate';
export type AgentStatus = 'waiting' | 'working' | 'done' | 'sent_back';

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
      steps: z.infer<typeof MastermindStepSchema>[];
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
