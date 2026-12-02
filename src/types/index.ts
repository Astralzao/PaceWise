export type EnvironmentMode = 'demo_b2c' | 'demo_b2b' | 'personal';

export type ProfileCategory = 'professional' | 'student' | 'personal' | 'corporate';

export type TaskStatus = 'backlog' | 'todo' | 'in_progress' | 'blocked' | 'done';

export type TaskVisibility = 'private' | 'workspace';

export type GUTValue = 1 | 2 | 3 | 4 | 5 | null;

export type GUTTier = 'unscored' | 'low' | 'moderate' | 'high' | 'critical';

export type NavigationTab =
  | 'overview'
  | 'backlog'
  | 'planning'
  | 'kanban'
  | 'focus'
  | 'pace_method'
  | 'review'
  | 'team_view'
  | 'settings';

export interface BaseEntity {
  id: string;
  createdAt: string; // ISO local timestamp YYYY-MM-DDTHH:mm:ss
  updatedAt: string; // ISO local timestamp YYYY-MM-DDTHH:mm:ss
}

export interface IkigaiReflection {
  whatYouLove: string;
  whatYouAreGoodAt: string;
  whatTheWorldNeeds: string;
  whatYouCanBePaidFor: string;
  corePurposeStatement: string;
}

export interface CHAMapping {
  knowledge: string[]; // Conhecimentos a dominar/aplicar
  skills: string[];    // Habilidades práticas
  attitudes: string[]; // Atitudes e posturas comportamentais
}

// 1. UserProfile
export interface UserProfile extends BaseEntity {
  name: string;
  email?: string;
  roleTitle?: string;
  profileType: ProfileCategory;
  mainGoals: string[];
  mainChallenges: string[];
  focusCycleMinutes: number; // padrão: 25
  shortBreakMinutes: number; // padrão: 5
  longBreakMinutes: number;  // padrão: 15
  cyclesBeforeLongBreak?: number; // padrão: 4
  onboardingCompleted: boolean;
  onboardingSkipped: boolean;
  ikigai?: IkigaiReflection;
  cha?: CHAMapping;
}

// 2. Workspace
export interface Workspace extends BaseEntity {
  name: string;
  slug: string;
  mode: EnvironmentMode;
  isDemo: boolean;
  isCorporate: boolean;
  description: string;
  wipLimitDefault: number; // padrão: 2 tarefas
  ethicalCommitmentAccepted: boolean; // Sem ranking de horas ou vigilância
}

// 3. Membership (Colaboradores do Workspace; no B2B inclui indicadores agregáveis compartilhados)
export interface Membership extends BaseEntity {
  workspaceId: string;
  userId: string;
  memberName: string;
  memberRole: string;
  department: string;
  accessLevel: 'owner' | 'coordinator' | 'member';
  shareAggregatedCapacity: boolean;
  // Dados compartilhados anonimizáveis para cálculo dinâmico de indicadores agregados B2B (mín. 5 participantes)
  sharedStats?: {
    methodologyAdherencePct: number;
    completedModulesCount: number; // de 6
    weeklyReviewCompletedThisWeek: boolean;
    beforeTrainingFulfillmentPct: number;
    currentPlanFulfillmentPct: number;
    overloadOccurrencesThisWeek: number;
    reportedBlocksThisWeek: number;
  };
}

// 4. Goal
export interface Goal extends BaseEntity {
  workspaceId: string;
  userId: string;
  title: string;
  description: string;
  horizon: 'short' | 'medium' | 'long';
  pacePillar: 'P' | 'A' | 'C' | 'E';
  category: string;
  targetDate: string; // YYYY-MM-DD local
  progressPercentage: number;
  status: 'active' | 'paused' | 'completed';
}

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
}

export interface DeadlineRenegotiationEntry {
  previousDueDate: string | null;
  newDueDate: string;
  renegotiatedAt: string; // ISO local timestamp
}

// 5. Task
export interface Task extends BaseEntity {
  workspaceId: string;
  userId: string;
  assigneeName?: string;
  title: string;
  description: string;
  category: string;
  goalId: string | null;
  dueDate: string | null;     // YYYY-MM-DD local (ou YYYY-MM-DDTHH:mm)
  plannedDate: string | null; // YYYY-MM-DD local
  estimatedMinutes: number;
  remainingMinutes: number;
  gravity: GUTValue;
  urgency: GUTValue;
  tendency: GUTValue;
  gutScore: number | null; // 1 a 125 ou null quando "A priorizar"
  status: TaskStatus;
  subtasks: Subtask[];
  nextAction: string;
  blockReason: string;
  isManualPriority: boolean;
  manualOrderIndex: number | null;
  visibility: TaskVisibility;
  completedAt: string | null;
  renegotiatedCount?: number;
  renegotiationHistory?: DeadlineRenegotiationEntry[];
  prioritizedForToday?: string | null;
}

// 6. TaskDependency
export interface TaskDependency extends BaseEntity {
  workspaceId: string;
  taskId: string;          // Tarefa dependente (bloqueada até a predecessora concluir)
  dependsOnTaskId: string; // Tarefa predecessora necessária
  note?: string;
}

// 7. Availability
export interface Availability extends BaseEntity {
  workspaceId: string;
  userId: string;
  availableDaysOfWeek: number[]; // 0 (Dom) a 6 (Sáb)
  dailyGrossMinutes: number;     // Disponibilidade bruta diária padrão em minutos
  dailyMinutesByDay?: Record<number, number>; // Disponibilidade customizada por dia da semana (0..6) em minutos
  restStartHour: string;         // ex.: "12:00"
  restEndHour: string;           // ex.: "13:30"
  eveningCutoffHour: string;     // ex.: "18:30"
  bufferPercentage: number;      // Reserva para imprevistos (padrão 20%)
}

// 8. Commitment
export interface Commitment extends BaseEntity {
  workspaceId: string;
  userId: string;
  title: string;
  dayOfWeek: number; // 0 a 6
  date?: string;     // YYYY-MM-DD opcional para compromisso em data específica
  isRecurring?: boolean; // true se repete toda semana no dayOfWeek
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  durationMinutes: number;
  category: 'meeting' | 'class' | 'routine' | 'personal';
}

// 9. WeeklyPlan
export interface WeeklyPlan extends BaseEntity {
  workspaceId: string;
  userId: string;
  weekStartDate: string; // YYYY-MM-DD (Segunda-feira local)
  weekEndDate: string;   // YYYY-MM-DD (Domingo local)
  grossCapacityMinutes: number;
  bufferMinutes: number;
  commitmentsMinutes: number;
  netBuildableMinutes: number;
  plannedTasksMinutes: number;
  status: 'draft' | 'active' | 'closed';
  weekFocusNote: string;
  // Snapshot histórico imutável de IDs de tarefas planejadas na semana
  plannedTaskIdsSnapshot?: string[];
}

// 10. PlanEntry
export interface PlanEntry extends BaseEntity {
  weeklyPlanId: string;
  workspaceId: string;
  taskId: string;
  plannedDate: string; // YYYY-MM-DD local
  allocatedMinutes: number;
  completedMinutes: number;
  orderIndex: number;
}

// 11. FocusSession
export interface FocusSession extends BaseEntity {
  workspaceId: string;
  userId: string;
  taskId: string | null;
  startedAt: string;
  endedAt: string | null;
  plannedDurationMinutes: number;
  actualDurationMinutes: number;
  completedCycle: boolean;
  interruptionNote: string;
  progressNote?: string;
}

export type FocusTimerPhase = 'focus' | 'short_break' | 'long_break';
export type FocusTimerStatus = 'idle' | 'running' | 'paused' | 'checkout';

export interface ActiveFocusTimerState {
  phase: FocusTimerPhase;
  status: FocusTimerStatus;
  selectedTaskId: string | null;
  startedAtISO: string | null;
  lastResumedAtEpochMs: number | null;
  accumulatedElapsedSeconds: number;
  targetDurationMinutes: number;
  completedFocusCyclesCount: number;
}

// 12. DiagnosticResponse
export interface DiagnosticResponse extends BaseEntity {
  workspaceId: string;
  userId: string;
  clarityOfPriorities: 1 | 2 | 3 | 4 | 5;
  planningConsistency: 1 | 2 | 3 | 4 | 5;
  overloadLevel: 1 | 2 | 3 | 4 | 5;
  initiationDifficulty: 1 | 2 | 3 | 4 | 5;
  commitmentTracking: 1 | 2 | 3 | 4 | 5;
  educationalGuidance: string[];
}

// 13. WeeklyReview (Com preservação histórica de snapshot da semana e as 4 perguntas obrigatórias)
export interface WeeklyReview extends BaseEntity {
  workspaceId: string;
  userId: string;
  weekStartDate: string;
  weekEndDate?: string;
  // Snapshot histórico congelado no momento da revisão (impede que remarcação futura altere indicadores passados)
  plannedTasksCount?: number;
  completedTasksCount: number;
  uncompletedTasksCount?: number;
  overdueTasksCount?: number;
  plannedMinutesTotal?: number;
  focusMinutesTotal: number;
  completedFocusSessionsCount?: number;
  daysWithPlanningCount?: number;
  overloadOccurrencesCount?: number;
  recordedBlockReasons?: string[];
  plannedTaskIdsSnapshot?: string[];
  plannedVsExecutedRatio: number; // Taxa de cumprimento (0 a 1)
  // As 4 perguntas de revisão
  whatWorkedWell: string;         // 1. O que funcionou nesta semana?
  bottlenecksIdentified: string;  // 2. O que dificultou minhas entregas?
  nextWeekAdjustment: string;     // 3. O que devo modificar na próxima semana?
  demandsToRenegotiate?: string;  // 4. Quais demandas precisam ser renegociadas?
  sustainablePaceRating: 1 | 2 | 3 | 4 | 5;
}

// 14. LearningModule (6 módulos completos com explicação, exemplo, exercício e botão de navegação)
export interface LearningModule extends BaseEntity {
  code: string;
  orderNumber?: number;
  pacePillar: 'P' | 'A' | 'C' | 'E';
  title: string;
  summary: string;
  conceptualExplanation?: string;
  practicalExample?: string;
  practicalExercisePrompt: string;
  targetTab?: NavigationTab;
  actionButtonLabel?: string;
  estimatedReadMinutes: number;
}

// 15. LessonProgress
export interface LessonProgress extends BaseEntity {
  workspaceId: string;
  userId: string;
  moduleId: string;
  completed: boolean;
  reflectionNote: string;
  completedAt: string | null;
}

// 16. Achievement
export interface Achievement extends BaseEntity {
  workspaceId: string;
  userId: string;
  code: string;
  title: string;
  description: string;
  pacePillar: 'P' | 'A' | 'C' | 'E';
  unlockedAt: string | null;
}

// 17. TutoringSession (Encontros de tutoria coletiva B2B sem videoconferência)
export interface TutoringSession extends BaseEntity {
  workspaceId: string;
  userId: string;
  mentorName: string;
  topic: string;
  scheduledDate: string;
  durationMinutes: number;
  status: 'scheduled' | 'completed' | 'cancelled';
  actionItems: string[]; // Orientações coletivas
}

// 18. SharedMetrics (Agregado ético B2B — sem vigilância individual de horas)
export interface SharedMetrics extends BaseEntity {
  workspaceId: string;
  department: string;
  memberCount: number;
  activeDemandsCount: number;
  blockedDemandsCount: number;
  criticalGutCount: number;
  averageCapacityUtilizationPercentage: number; // Saudável: 70-85%
  overloadRiskAlert: boolean;
  adherencePercentage?: number;
  learningTrackCompletionPercentage?: number;
  weeklyReviewRatePercentage?: number;
  planFulfillmentBeforeTrainingPercentage?: number;
  planFulfillmentAfterTrainingPercentage?: number;
  overloadOccurrencesCount?: number;
  topReportedBlocks?: string[];
}

// Repositório completo de um ambiente isolado
export interface PaceEnvironmentStore {
  mode: EnvironmentMode;
  userProfile: UserProfile;
  workspace: Workspace;
  memberships: Membership[];
  goals: Goal[];
  tasks: Task[];
  taskDependencies: TaskDependency[];
  availability: Availability;
  commitments: Commitment[];
  weeklyPlans: WeeklyPlan[];
  planEntries: PlanEntry[];
  focusSessions: FocusSession[];
  diagnostics: DiagnosticResponse[];
  weeklyReviews: WeeklyReview[];
  learningModules: LearningModule[];
  lessonProgress: LessonProgress[];
  achievements: Achievement[];
  tutoringSessions: TutoringSession[];
  sharedMetrics: SharedMetrics[];
  activeFocusTimer?: ActiveFocusTimerState | null;
}

// Papéis fixos imutáveis pela interface para usuários autenticados em produção
export type FixedUserRole = 'b2c' | 'b2b_member' | 'b2b_manager';

export type AccessSessionMode = 'none' | 'demo' | 'authenticated';

export interface AuthenticatedUserRecord {
  uid: string;
  email: string;
  displayName: string;
  role: FixedUserRole;
  workspaceId: string;
  workspaceName: string;
  department?: string;
}

