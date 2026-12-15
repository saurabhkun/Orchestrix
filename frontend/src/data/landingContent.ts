export interface AgentHandoffStage {
  id: 'mastermind' | 'workhorse' | 'devils_advocate';
  name: string;
  role: string;
  receives: string;
  produces: string;
  passesNext: string;
  accentBg: string;
}

export interface SampleBudgetCategory {
  id: string;
  label: string;
  type: 'Mandatory' | 'Variable';
  amount: number;
  amountFormatted: string;
  percentage: number;
  barClass: string;
}

export interface SampleTaskItem {
  step: number;
  title: string;
  window: string;
  dependency: string;
}

export interface LevelMapStep {
  level: string;
  agent: string;
  title: string;
  description: string;
  reward: string;
  badgeColor: string;
}

export const SHARED_CONTAINER_CLASS = 'w-full max-w-[1720px] mx-auto px-5 sm:px-6';
export const APP_CONTAINER_CLASS = 'w-full max-w-[1600px] mx-auto px-5 sm:px-6 py-6 sm:py-8';

export const ORCHESTRIX_BRAND = {
  name: 'Orchestrix',
  fullName: 'Orchestrix AI',
  heroLine1: 'Plan the event.',
  heroLine2: 'Know what could go wrong.',
  heroDescription:
    'Organize event budgets, task dependencies and vendor deadlines with specialized planning agents and deterministic checks.',
} as const;

export const LANDING_ROUTES = {
  home: '/',
  login: '/login',
  signup: '/signup',
  dashboard: '/dashboard',
  planner: '/planner',
  workspace: '/workspace',
} as const;

export const HERO_SAMPLE_EVENT = {
  badge: 'Sample data',
  title: 'Royal Garden Wedding',
  meta: '250 guests, ₹5,00,000 budget',
  budgetTotal: 500000,
  budgetTotalFormatted: '₹5,00,000',
  budgetCategories: [
    {
      id: 'venue',
      label: 'Venue deposit',
      type: 'Mandatory',
      amount: 200000,
      amountFormatted: '₹2,00,000',
      percentage: 40,
      barClass: 'bg-[#FF6B35]',
    },
    {
      id: 'catering',
      label: 'Catering & decor',
      type: 'Variable',
      amount: 215000,
      amountFormatted: '₹2,15,000',
      percentage: 43,
      barClass: 'bg-[#B8A1FF]',
    },
    {
      id: 'av',
      label: 'AV & logistics',
      type: 'Variable',
      amount: 85000,
      amountFormatted: '₹85,000',
      percentage: 17,
      barClass: 'bg-[#A8D5A2]',
    },
  ] as readonly SampleBudgetCategory[],
  tasks: [
    {
      step: 1,
      title: 'Lock venue and curfew permit',
      window: 'T-28d',
      dependency: 'Prerequisite',
    },
    {
      step: 2,
      title: 'Confirm catering and guest count',
      window: 'T-18d',
      dependency: 'After task 1',
    },
    {
      step: 3,
      title: 'Finalize AV and event run-of-show',
      window: 'T-05d',
      dependency: 'After tasks 1 and 2',
    },
  ] as readonly SampleTaskItem[],
  riskFlag: {
    flagged: 'AV setup has no buffer before guest arrival.',
    mitigation: 'Move AV setup completion three days earlier and confirm the vendor load-in window.',
    replanCheck: 'Revising total from ₹5,00,000 to ₹4,00,000 preserves ₹2,00,000 venue deposit.',
  },
} as const;

export const AGENT_HANDOFF_CHAIN: readonly AgentHandoffStage[] = [
  {
    id: 'mastermind',
    name: 'Mastermind',
    role: 'Strategy & requirements',
    receives: 'Event date, guest count, venue type and budget ceiling',
    produces: 'Milestone sequence, operational scope and missed constraints such as sound curfews',
    passesNext: 'Hands constraint list and milestones to Workhorse',
    accentBg: 'bg-[#B8A1FF]',
  },
  {
    id: 'workhorse',
    name: 'Workhorse',
    role: 'Budgets, tasks & vendors',
    receives: 'Milestones and missed constraints from Mastermind',
    produces: 'Mandatory vs. variable budget splits, dependency-ordered tasks and vendor slots',
    passesNext: 'Hands full schedule and financial allocations to Devil\'s Advocate',
    accentBg: 'bg-[#FF6B35]',
  },
  {
    id: 'devils_advocate',
    name: "Devil's Advocate",
    role: 'Risk audit & revision check',
    receives: 'Budget table, vendor commitments and task dates from Workhorse',
    produces: 'Flagged schedule collisions, exposure alerts and requested date adjustments',
    passesNext: 'Outputs final risk notes for PlanForge constraint checks',
    accentBg: 'bg-[#A8D5A2]',
  },
] as const;

export const LEVEL_MAP_STEPS: readonly LevelMapStep[] = [
  {
    level: 'Step 1',
    agent: 'Input brief',
    title: 'Set budget and date constraints',
    description:
      'Enter event type, venue date, guest count and any mandatory deposits that cannot shrink during revisions.',
    reward: 'Output: Initial constraint brief',
    badgeColor: 'bg-[#B8A1FF]',
  },
  {
    level: 'Step 2',
    agent: 'Handoff pipeline',
    title: 'Generate budget, tasks and risk review',
    description:
      'Agents map strategy, build dependent tasks and vendor categories, and challenge same-day load-in risks.',
    reward: 'Output: Audited plan draft',
    badgeColor: 'bg-[#FF6B35]',
  },
  {
    level: 'Step 3',
    agent: 'PlanForge checks',
    title: 'Test changes with deterministic math',
    description:
      'Simulate budget or date shifts safely. Revisions below paid or committed costs are blocked before saving.',
    reward: 'Output: Versioned baseline',
    badgeColor: 'bg-[#A8D5A2]',
  },
] as const;
