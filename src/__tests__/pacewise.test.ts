import { beforeEach, describe, expect, it } from 'vitest';
import {
  calculateAggregatedB2BManagerMetrics,
  calculateDailyCapacity,
  calculateDateCapacityBreakdown,
  calculateDeterministicGUT,
  calculateFocusTimerElapsedSeconds,
  calculateWeeklyReviewMetrics,
  evaluateTaskReadiness,
  generateDeterministicWeeklyPlanSuggestion,
  getGUTTierInfo,
  getNextRecommendedTask,
  pauseFocusTimerState,
  resumeFocusTimerState,
  sortTasksDeterministic,
  startFocusTimerState,
} from '../services/gutEngine';
import {
  firestoreRepository,
  localRepository,
  paceRepository,
} from '../services/repository';
import { buildAggregatedSharedMetricsForMember } from '../services/firestoreRepository';
import {
  formatOnboardingWelcomeTitle,
  getAutoTriggerGuideId,
  getAvailableGuidesForProfile,
  GUIDE_STORAGE_KEYS,
  GUT_FALLBACK_DESCRIPTION,
  isGuideCompleted,
  MANAGER_GUIDE_STEPS,
  markGuideCompleted,
  ONBOARDING_GUIDE_STEPS,
  resetGuideCompletion,
  resolveTourStepTarget,
  ROUTINE_GUIDE_STEPS,
} from '../services/routineTour';
import { createEmptyPersonalStore } from '../services/seedData';
import {
  ActiveFocusTimerState,
  Availability,
  Commitment,
  FocusSession,
  Membership,
  Task,
  TaskDependency,
  WeeklyReview,
} from '../types';
import { formatMinutesHuman, getLocalTodayDateString } from '../utils/dateUtils';

function createBaseTask(overrides: Partial<Task> = {}): Task {
  return {
    id: overrides.id || 'task-1',
    workspaceId: 'ws-test',
    userId: 'user-test',
    title: overrides.title || 'Demanda de teste',
    description: '',
    category: 'Trabalho',
    goalId: null,
    dueDate: overrides.dueDate ?? null,
    plannedDate: overrides.plannedDate ?? null,
    estimatedMinutes: overrides.estimatedMinutes ?? 60,
    remainingMinutes: overrides.remainingMinutes ?? 60,
    gravity: overrides.gravity ?? null,
    urgency: overrides.urgency ?? null,
    tendency: overrides.tendency ?? null,
    gutScore: overrides.gutScore ?? null,
    status: overrides.status ?? 'backlog',
    subtasks: overrides.subtasks ?? [],
    nextAction: overrides.nextAction ?? 'Próximo passo concreto',
    blockReason: overrides.blockReason ?? '',
    isManualPriority: overrides.isManualPriority ?? false,
    manualOrderIndex: overrides.manualOrderIndex ?? null,
    visibility: 'private',
    completedAt: overrides.completedAt ?? null,
    createdAt: overrides.createdAt ?? '2026-03-01T09:00:00',
    updatedAt: overrides.updatedAt ?? '2026-03-01T09:00:00',
  };
}

function createBaseAvailability(overrides: Partial<Availability> = {}): Availability {
  return {
    id: 'avail-test',
    workspaceId: 'ws-test',
    userId: 'user-test',
    availableDaysOfWeek: [1, 2, 3, 4, 5],
    dailyGrossMinutes: 360,
    dailyMinutesByDay: {
      0: 0,
      1: 360,
      2: 360,
      3: 360,
      4: 360,
      5: 360,
      6: 0,
    },
    restStartHour: '12:00',
    restEndHour: '13:30',
    eveningCutoffHour: '18:30',
    bufferPercentage: 20,
    createdAt: '2026-03-01T09:00:00',
    updatedAt: '2026-03-01T09:00:00',
    ...overrides,
  };
}

describe('Pacewise — Motor Determinístico GUT, Capacidade, Sugestão e B2B', () => {
  describe('1. Cálculo e Faixas de Classificação da Matriz GUT', () => {
    it('deve retornar null ("A priorizar") quando G, U ou T não forem preenchidos', () => {
      expect(calculateDeterministicGUT(null, 4, 3)).toBeNull();
      expect(calculateDeterministicGUT(5, null, 2)).toBeNull();
      expect(calculateDeterministicGUT(3, 3, null)).toBeNull();

      const meta = getGUTTierInfo(null);
      expect(meta.tier).toBe('unscored');
      expect(meta.label).toBe('A priorizar');
    });

    it('deve calcular G x U x T de forma determinística e classificar nas 4 faixas oficiais', () => {
      // Faixa 1 a 14: Baixa prioridade
      const scoreLow = calculateDeterministicGUT(2, 2, 3); // 12
      expect(scoreLow).toBe(12);
      expect(getGUTTierInfo(scoreLow).tier).toBe('low');
      expect(getGUTTierInfo(14).label).toBe('Baixa');

      // Faixa 15 a 39: Prioridade moderada
      const scoreMod = calculateDeterministicGUT(3, 3, 3); // 27
      expect(scoreMod).toBe(27);
      expect(getGUTTierInfo(scoreMod).tier).toBe('moderate');
      expect(getGUTTierInfo(15).label).toBe('Moderada');
      expect(getGUTTierInfo(39).label).toBe('Moderada');

      // Faixa 40 a 79: Alta prioridade
      const scoreHigh = calculateDeterministicGUT(4, 4, 4); // 64
      expect(scoreHigh).toBe(64);
      expect(getGUTTierInfo(scoreHigh).tier).toBe('high');
      expect(getGUTTierInfo(40).label).toBe('Alta');
      expect(getGUTTierInfo(79).label).toBe('Alta');

      // Faixa 80 a 125: Prioridade crítica
      const scoreCrit = calculateDeterministicGUT(5, 5, 4); // 100
      expect(scoreCrit).toBe(100);
      expect(getGUTTierInfo(scoreCrit).tier).toBe('critical');
      expect(getGUTTierInfo(80).label).toBe('Crítica');
      expect(getGUTTierInfo(125).label).toBe('Crítica');
    });
  });

  describe('2. Desempate Determinístico de Prioridade e Calibração de Vencidas', () => {
    it('deve desempatar mesma pontuação GUT por prazo mais próximo, menor duração restante e data de criação mais antiga', () => {
      const taskLaterDue = createBaseTask({
        id: 't-later-due',
        gutScore: 64,
        dueDate: '2099-03-20',
        remainingMinutes: 60,
        createdAt: '2026-03-01T10:00:00',
      });
      const taskEarlierDueLonger = createBaseTask({
        id: 't-earlier-due-longer',
        gutScore: 64,
        dueDate: '2099-03-10',
        remainingMinutes: 90,
        createdAt: '2026-03-01T10:00:00',
      });
      const taskEarlierDueShorterNewer = createBaseTask({
        id: 't-earlier-due-shorter-newer',
        gutScore: 64,
        dueDate: '2099-03-10',
        remainingMinutes: 30,
        createdAt: '2026-03-02T10:00:00',
      });
      const taskEarlierDueShorterOlder = createBaseTask({
        id: 't-earlier-due-shorter-older',
        gutScore: 64,
        dueDate: '2099-03-10',
        remainingMinutes: 30,
        createdAt: '2026-03-01T08:00:00',
      });

      const sorted = sortTasksDeterministic([
        taskLaterDue,
        taskEarlierDueLonger,
        taskEarlierDueShorterNewer,
        taskEarlierDueShorterOlder,
      ]);

      expect(sorted.map((t) => t.id)).toEqual([
        't-earlier-due-shorter-older',
        't-earlier-due-shorter-newer',
        't-earlier-due-longer',
        't-later-due',
      ]);
    });

    it('deve elevar tarefas vencidas com prioridade Alta ou Crítica (GUT >= 40) acima de tarefas em dia na fila de execução', () => {
      const onTimeCritical = createBaseTask({
        id: 'on-time-100',
        gutScore: 100,
        dueDate: '2099-12-31',
        status: 'todo',
      });
      const overdueHigh = createBaseTask({
        id: 'overdue-64',
        gutScore: 64,
        dueDate: '2020-01-15',
        status: 'todo',
      });

      const sorted = sortTasksDeterministic([onTimeCritical, overdueHigh]);
      expect(sorted[0].id).toBe('overdue-64');
      expect(sorted[1].id).toBe('on-time-100');
    });

    it('deve respeitar a prioridade manual definida pelo usuário sobre o cálculo automático', () => {
      const autoCritical = createBaseTask({
        id: 'auto-125',
        gutScore: 125,
        isManualPriority: false,
      });
      const manualModerate = createBaseTask({
        id: 'manual-27',
        gutScore: 27,
        isManualPriority: true,
        manualOrderIndex: 0,
      });

      const sorted = sortTasksDeterministic([autoCritical, manualModerate]);
      expect(sorted[0].id).toBe('manual-27');
      expect(sorted[1].id).toBe('auto-125');
    });
  });

  describe('3. Regras de Bloqueios e Dependências', () => {
    it('não deve considerar pronta para execução imediata uma tarefa bloqueada ou com dependência pendente', () => {
      const depPending = createBaseTask({
        id: 'task-dep-pending',
        title: 'Aprovação jurídica',
        status: 'in_progress',
        gutScore: 64,
      });
      const depDone = createBaseTask({
        id: 'task-dep-done',
        title: 'Coleta de requisitos',
        status: 'done',
        gutScore: 64,
      });
      const dependentTask = createBaseTask({
        id: 'task-dependent',
        status: 'todo',
        gutScore: 80,
      });
      const blockedTask = createBaseTask({
        id: 'task-blocked',
        status: 'blocked',
        gutScore: 100,
        blockReason: 'Aguardando token de homologação do cliente',
      });

      const allTasks = [depPending, depDone, dependentTask, blockedTask];
      const dependencies: TaskDependency[] = [
        {
          id: 'dep-1',
          workspaceId: 'ws-test',
          taskId: 'task-dependent',
          dependsOnTaskId: 'task-dep-pending',
          createdAt: '2026-03-01T09:00:00',
          updatedAt: '2026-03-01T09:00:00',
        },
        {
          id: 'dep-2',
          workspaceId: 'ws-test',
          taskId: 'task-dependent',
          dependsOnTaskId: 'task-dep-done',
          createdAt: '2026-03-01T09:00:00',
          updatedAt: '2026-03-01T09:00:00',
        },
      ];

      const readinessDependent = evaluateTaskReadiness(
        dependentTask,
        allTasks,
        dependencies
      );
      expect(readinessDependent.isReadyForExecution).toBe(false);
      expect(readinessDependent.hasUnfinishedDependencies).toBe(true);
      expect(readinessDependent.unresolvedDependencyTitles).toEqual([
        'Aprovação jurídica',
      ]);

      const readinessBlocked = evaluateTaskReadiness(
        blockedTask,
        allTasks,
        dependencies
      );
      expect(readinessBlocked.isReadyForExecution).toBe(false);
      expect(readinessBlocked.isBlockedStatus).toBe(true);
    });
  });

  describe('4. Cálculo Determinístico de Capacidade Diária e Semanal', () => {
    it('deve aplicar a fórmula: Capacidade planejável = Math.max(0, disponibilidadeDiaria - compromissosFixos) * (1 - percentualReserva)', () => {
      // Segunda-feira (dayOfWeek = 1) 2026-03-02: disponibilidade 360 min, compromisso fixo 60 min, reserva 20%
      // Líquido antes da reserva = 300 min. Com reserva de 20% = 300 * 0.8 = 240 min planejáveis.
      const availability = createBaseAvailability({
        bufferPercentage: 20,
      });
      const commitments: Commitment[] = [
        {
          id: 'comm-1',
          workspaceId: 'ws-test',
          userId: 'user-test',
          title: 'Reunião de alinhamento',
          dayOfWeek: 1,
          date: '2026-03-02',
          isRecurring: false,
          startTime: '09:00',
          endTime: '10:00',
          durationMinutes: 60,
          category: 'meeting',
          createdAt: '2026-03-01T09:00:00',
          updatedAt: '2026-03-01T09:00:00',
        },
      ];
      const tasks: Task[] = [
        createBaseTask({
          id: 't-1',
          plannedDate: '2026-03-02',
          remainingMinutes: 180,
          status: 'todo',
        }),
      ];

      const breakdown = calculateDateCapacityBreakdown(
        '2026-03-02',
        1,
        availability,
        commitments,
        tasks
      );

      expect(breakdown.disponibilidadeDiaria).toBe(360);
      expect(breakdown.compromissosFixos).toBe(60);
      expect(breakdown.capacidadePlanejavel).toBe(240);
      expect(breakdown.cargaPlanejada).toBe(180);
      expect(breakdown.tempoRestanteDisponivel).toBe(60);
      expect(breakdown.isOverloaded).toBe(false);
    });

    it('deve detectar excesso de demandas (overload) quando carga planejada > capacidade planejável', () => {
      const availability = createBaseAvailability({ bufferPercentage: 20 });
      const tasks: Task[] = [
        createBaseTask({
          id: 't-over',
          plannedDate: '2026-03-02',
          remainingMinutes: 310, // > 288 min (360 * 0.8)
          status: 'todo',
        }),
      ];

      const breakdown = calculateDateCapacityBreakdown(
        '2026-03-02',
        1,
        availability,
        [],
        tasks
      );

      expect(breakdown.capacidadePlanejavel).toBe(288);
      expect(breakdown.cargaPlanejada).toBe(310);
      expect(breakdown.isOverloaded).toBe(true);
      expect(breakdown.excessoMinutos).toBe(22);
    });
  });

  describe('5. Sugestão Determinística de Planejamento Semanal', () => {
    it('deve alocar apenas tarefas elegíveis respeitando capacidade diária, sem dividir tarefas e listando excedentes', () => {
      const todayStr = getLocalTodayDateString();
      // Criamos dias da semana a partir de hoje para serem elegíveis (dateStr >= todayStr)
      const weekDays = [
        {
          dateStr: todayStr,
          dayOfWeek: 1,
          shortName: 'Seg',
          fullName: 'Segunda-feira',
          dayMonthLabel: '01/12',
          isPast: false,
        },
        {
          dateStr: '2099-12-02',
          dayOfWeek: 2,
          shortName: 'Ter',
          fullName: 'Terça-feira',
          dayMonthLabel: '02/12',
          isPast: false,
        },
        {
          dateStr: '2099-12-03',
          dayOfWeek: 3,
          shortName: 'Qua',
          fullName: 'Quarta-feira',
          dayMonthLabel: '03/12',
          isPast: false,
        },
      ];

      // Disponibilidade: 150 min na segunda (1), 150 min na terça (2), 0 na quarta (3). Reserva 20% -> 120 min planejáveis/dia
      const availability = createBaseAvailability({
        dailyMinutesByDay: {
          0: 0,
          1: 150,
          2: 150,
          3: 0,
          4: 0,
          5: 0,
          6: 0,
        },
        bufferPercentage: 20,
      });

      const taskCriticalFitsMonday = createBaseTask({
        id: 't-crit-100',
        title: 'Entrega crítica 100m',
        gutScore: 100,
        remainingMinutes: 100,
        status: 'backlog',
      });
      const taskHighFitsTuesday = createBaseTask({
        id: 't-high-90',
        title: 'Entrega alta 90m',
        gutScore: 64,
        remainingMinutes: 90,
        status: 'backlog',
      });
      const taskTooLargeToFitWithoutSplitting = createBaseTask({
        id: 't-large-180',
        title: 'Projeto 180m que não deve ser dividido sem autorização',
        gutScore: 80,
        remainingMinutes: 180, // > 120 min de qualquer dia
        status: 'backlog',
      });
      const taskBlockedIgnored = createBaseTask({
        id: 't-blocked',
        title: 'Bloqueada',
        gutScore: 125,
        remainingMinutes: 30,
        status: 'blocked',
        blockReason: 'Dependência externa',
      });

      const suggestion = generateDeterministicWeeklyPlanSuggestion(
        weekDays,
        availability,
        [],
        [
          taskCriticalFitsMonday,
          taskHighFitsTuesday,
          taskTooLargeToFitWithoutSplitting,
          taskBlockedIgnored,
        ],
        []
      );

      // t-crit-100 vai para o primeiro dia (100 <= 120)
      // t-large-180 não cabe em nenhum dia sem dividir -> vai para unallocated
      // t-high-90 vai para o segundo dia (90 <= 120)
      // t-blocked é ignorada por estar bloqueada
      expect(suggestion.allocations).toHaveLength(2);
      expect(suggestion.allocations[0].task.id).toBe('t-crit-100');
      expect(suggestion.allocations[0].suggestedDateStr).toBe(todayStr);
      expect(suggestion.allocations[1].task.id).toBe('t-high-90');
      expect(suggestion.allocations[1].suggestedDateStr).toBe('2099-12-02');

      expect(suggestion.unallocated).toHaveLength(1);
      expect(suggestion.unallocated[0].task.id).toBe('t-large-180');
    });
  });

  describe('6. Revisão Semanal (Snapshot) e Privacidade B2B (Mínimo 5 Participantes)', () => {
    it('deve preservar a taxa de cumprimento semanal via snapshot mesmo que uma tarefa seja remarcada depois', () => {
      const weekDays = [
        { dateStr: '2026-03-02', dayOfWeek: 1 },
        { dateStr: '2026-03-03', dayOfWeek: 2 },
        { dateStr: '2026-03-04', dayOfWeek: 3 },
        { dateStr: '2026-03-05', dayOfWeek: 4 },
        { dateStr: '2026-03-06', dayOfWeek: 5 },
        { dateStr: '2026-03-07', dayOfWeek: 6 },
        { dateStr: '2026-03-08', dayOfWeek: 0 },
      ];
      const availability = createBaseAvailability();

      // Tarefa 1 foi concluída na semana
      const taskDone = createBaseTask({
        id: 't-done',
        plannedDate: '2026-03-03',
        estimatedMinutes: 60,
        remainingMinutes: 0,
        status: 'done',
        completedAt: '2026-03-03T16:00:00',
      });

      // Tarefa 2 estava no snapshot da semana, mas foi remarcada depois para a semana seguinte ('2026-03-09')
      const taskRescheduledLater = createBaseTask({
        id: 't-rescheduled',
        plannedDate: '2026-03-09',
        estimatedMinutes: 60,
        remainingMinutes: 60,
        status: 'todo',
      });

      const savedSnapshotReview: WeeklyReview = {
        id: 'rev-1',
        workspaceId: 'ws-test',
        userId: 'user-test',
        weekStartDate: '2026-03-02',
        plannedTasksCount: 2,
        completedTasksCount: 1,
        uncompletedTasksCount: 1,
        overdueTasksCount: 0,
        plannedTaskIdsSnapshot: ['t-done', 't-rescheduled'],
        plannedMinutesTotal: 120,
        focusMinutesTotal: 50,
        completedFocusSessionsCount: 2,
        daysWithPlanningCount: 2,
        overloadOccurrencesCount: 0,
        recordedBlockReasons: [],
        plannedVsExecutedRatio: 0.5,
        whatWorkedWell: 'Foco pela manhã',
        bottlenecksIdentified: 'Reunião extra',
        nextWeekAdjustment: 'Reservar 25%',
        demandsToRenegotiate: 't-rescheduled',
        sustainablePaceRating: 4,
        createdAt: '2026-03-08T18:00:00',
        updatedAt: '2026-03-08T18:00:00',
      };

      const focusSessions: FocusSession[] = [];
      const computed = calculateWeeklyReviewMetrics(
        weekDays,
        [taskDone, taskRescheduledLater],
        focusSessions,
        availability,
        [],
        savedSnapshotReview
      );

      // Mesmo com t-rescheduled tendo plannedDate '2026-03-09', o snapshot preserva 2 tarefas planejadas e 50% de cumprimento
      expect(computed.plannedTasksCount).toBe(2);
      expect(computed.completedPlannedTasksCount).toBe(1);
      expect(computed.completionRatePercentage).toBe(50);
    });

    it('deve bloquear a exibição de métricas agregadas B2B quando houver menos de 5 participantes compartilhando', () => {
      const fourMembers: Membership[] = [1, 2, 3, 4].map((idx) => ({
        id: `m-${idx}`,
        workspaceId: 'ws-b2b',
        userId: `u-${idx}`,
        memberName: `Colaborador ${idx}`,
        memberRole: 'Analista',
        department: 'Operações',
        accessLevel: 'member',
        shareAggregatedCapacity: true,
        sharedStats: {
          methodologyAdherencePct: 85,
          completedModulesCount: 5,
          weeklyReviewCompletedThisWeek: true,
          beforeTrainingFulfillmentPct: 55,
          currentPlanFulfillmentPct: 80,
          overloadOccurrencesThisWeek: 0,
          reportedBlocksThisWeek: 1,
        },
        createdAt: '2026-01-10T10:00:00',
        updatedAt: '2026-03-01T10:00:00',
      }));

      const blockedResult = calculateAggregatedB2BManagerMetrics(fourMembers, 'all');
      expect(blockedResult.meetsMinimumParticipantsThreshold).toBe(false);
      expect(blockedResult.participantCount).toBe(4);
      expect(blockedResult.adherencePercentage).toBeNull();
      expect(blockedResult.planFulfillmentAfterTrainingPercentage).toBeNull();

      // Ao adicionar o 5º participante ativo, as métricas agregadas são liberadas
      const fifthMember: Membership = {
        ...fourMembers[0],
        id: 'm-5',
        userId: 'u-5',
        memberName: 'Colaborador 5',
      };
      const allowedResult = calculateAggregatedB2BManagerMetrics(
        [...fourMembers, fifthMember],
        'all'
      );
      expect(allowedResult.meetsMinimumParticipantsThreshold).toBe(true);
      expect(allowedResult.participantCount).toBe(5);
      expect(allowedResult.planFulfillmentBeforeTrainingPercentage).toBe(55);
      expect(allowedResult.planFulfillmentAfterTrainingPercentage).toBe(80);
    });
  });

  describe('7. Auditoria de Qualidade — 9 Cenários Mandatórios de Verificação', () => {
    beforeEach(() => {
      // Garantir localStorage funcional no ambiente de execução do Vitest (Node)
      const memoryStorage = new Map<string, string>();
      const localStorageMock: Storage = {
        get length() {
          return memoryStorage.size;
        },
        clear() {
          memoryStorage.clear();
        },
        getItem(key: string) {
          return memoryStorage.has(key) ? memoryStorage.get(key)! : null;
        },
        key(index: number) {
          return Array.from(memoryStorage.keys())[index] ?? null;
        },
        removeItem(key: string) {
          memoryStorage.delete(key);
        },
        setItem(key: string, value: string) {
          memoryStorage.set(key, String(value));
        },
      };
      Object.defineProperty(globalThis, 'localStorage', {
        value: localStorageMock,
        configurable: true,
        writable: true,
      });
    });

    it('Cenário 1: Matriz GUT com notas 4, 5 e 3 deve resultar em 60', () => {
      const score = calculateDeterministicGUT(4, 5, 3);
      expect(score).toBe(60);
      expect(getGUTTierInfo(score).tier).toBe('high');
      expect(getGUTTierInfo(score).label).toBe('Alta');
    });

    it('Cenário 2: Matriz GUT com três notas 5 deve resultar em 125', () => {
      const score = calculateDeterministicGUT(5, 5, 5);
      expect(score).toBe(125);
      expect(getGUTTierInfo(score).tier).toBe('critical');
      expect(getGUTTierInfo(score).label).toBe('Crítica');
    });

    it('Cenário 3: Jornada de 8 horas, compromissos de 2 horas e reserva de 20% devem resultar em capacidade planejável de 4 horas e 48 minutos', () => {
      // 8h = 480 min, compromissos = 120 min (2h), reserva = 20%
      // Fórmula: Math.max(0, 480 - 120) * (1 - 0.20) = 360 * 0.8 = 288 minutos = 4h 48min
      const availability = createBaseAvailability({
        dailyGrossMinutes: 480,
        dailyMinutesByDay: {
          0: 0,
          1: 480,
          2: 480,
          3: 480,
          4: 480,
          5: 480,
          6: 0,
        },
        bufferPercentage: 20,
      });
      const commitments: Commitment[] = [
        {
          id: 'comm-2h',
          workspaceId: 'ws-test',
          userId: 'user-test',
          title: 'Reunião de 2 horas',
          dayOfWeek: 1,
          date: '2026-03-02',
          isRecurring: false,
          startTime: '09:00',
          endTime: '11:00',
          durationMinutes: 120,
          category: 'meeting',
          createdAt: '2026-03-01T09:00:00',
          updatedAt: '2026-03-01T09:00:00',
        },
      ];

      const breakdown = calculateDateCapacityBreakdown(
        '2026-03-02',
        1,
        availability,
        commitments,
        []
      );

      expect(breakdown.disponibilidadeDiaria).toBe(480);
      expect(breakdown.compromissosFixos).toBe(120);
      expect(breakdown.capacidadePlanejavel).toBe(288);
      expect(formatMinutesHuman(breakdown.capacidadePlanejavel)).toBe('4h 48min');
    });

    it('Cenário 4: Uma tarefa de 5 horas não deve ser automaticamente alocada em um dia com capacidade de 4 horas', () => {
      const todayStr = getLocalTodayDateString();
      const weekDays = [
        {
          dateStr: todayStr,
          dayOfWeek: 1,
          shortName: 'Seg',
          fullName: 'Segunda-feira',
          dayMonthLabel: '02/03',
          isPast: false,
        },
      ];
      // Para ter capacidade planejável exata de 4 horas (240 min) com reserva de 20%, disponibilidade bruta = 300 min (300 * 0.8 = 240 min)
      const availability = createBaseAvailability({
        dailyGrossMinutes: 300,
        dailyMinutesByDay: {
          0: 0,
          1: 300,
          2: 0,
          3: 0,
          4: 0,
          5: 0,
          6: 0,
        },
        bufferPercentage: 20,
      });

      const task5Hours = createBaseTask({
        id: 'task-5h',
        title: 'Demanda de 5 horas (300 min)',
        estimatedMinutes: 300,
        remainingMinutes: 300,
        gravity: 5,
        urgency: 5,
        tendency: 5,
        gutScore: 125,
        status: 'backlog',
      });

      const suggestion = generateDeterministicWeeklyPlanSuggestion(
        weekDays,
        availability,
        [],
        [task5Hours],
        []
      );

      expect(suggestion.allocations).toHaveLength(0);
      expect(suggestion.unallocated).toHaveLength(1);
      expect(suggestion.unallocated[0].task.id).toBe('task-5h');
    });

    it('Cenário 5: Uma tarefa bloqueada não deve ser recomendada para execução imediata', () => {
      const blockedCriticalTask = createBaseTask({
        id: 'blocked-125',
        title: 'Tarefa crítica mas bloqueada',
        gutScore: 125,
        status: 'blocked',
        blockReason: 'Aguardando aprovação externa',
      });
      const dependencyUnfinished = createBaseTask({
        id: 'dep-unfinished',
        title: 'Pré-requisito em andamento',
        gutScore: 27,
        status: 'todo',
      });
      const taskWithUnfinishedDep = createBaseTask({
        id: 'todo-100-dep',
        title: 'Tarefa 100 com dependência pendente',
        gutScore: 100,
        status: 'todo',
      });
      const readyHighTask = createBaseTask({
        id: 'ready-60',
        title: 'Tarefa pronta GUT 60',
        gutScore: 60,
        status: 'todo',
      });

      const dependencies: TaskDependency[] = [
        {
          id: 'dep-rel-1',
          workspaceId: 'ws-test',
          taskId: 'todo-100-dep',
          dependsOnTaskId: 'dep-unfinished',
          createdAt: '2026-03-01T09:00:00',
          updatedAt: '2026-03-01T09:00:00',
        },
      ];

      const allTasks = [
        blockedCriticalTask,
        taskWithUnfinishedDep,
        readyHighTask,
        dependencyUnfinished,
      ];

      const recommended = getNextRecommendedTask(allTasks, dependencies);
      expect(recommended).not.toBeNull();
      expect(recommended?.id).toBe('ready-60');

      // E se só existirem tarefas bloqueadas, nenhuma deve ser recomendada
      expect(getNextRecommendedTask([blockedCriticalTask], [])).toBeNull();
    });

    it('Cenário 6: Uma tarefa concluída no Kanban deve atualizar o dashboard e os indicadores', () => {
      const todayStr = getLocalTodayDateString();
      const availability = createBaseAvailability({
        availableDaysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        dailyGrossMinutes: 480,
        dailyMinutesByDay: {
          0: 480,
          1: 480,
          2: 480,
          3: 480,
          4: 480,
          5: 480,
          6: 480,
        },
        bufferPercentage: 20,
      });

      const taskActive = createBaseTask({
        id: 'task-kanban-1',
        title: 'Implementar relatório mensal',
        plannedDate: todayStr,
        estimatedMinutes: 120,
        remainingMinutes: 120,
        gutScore: 100,
        status: 'in_progress',
      });

      const weekDays = [
        {
          dateStr: todayStr,
          dayOfWeek: new Date(`${todayStr}T12:00:00`).getDay(),
        },
      ];

      // Antes de concluir no Kanban:
      const dashCapacityBefore = calculateDailyCapacity(availability, [], [taskActive]);
      const recommendedBefore = getNextRecommendedTask([taskActive], []);
      const reviewBefore = calculateWeeklyReviewMetrics(
        weekDays,
        [taskActive],
        [],
        availability,
        []
      );

      expect(dashCapacityBefore.plannedTodayMinutes).toBe(120);
      expect(recommendedBefore?.id).toBe('task-kanban-1');
      expect(reviewBefore.completedPlannedTasksCount).toBe(0);
      expect(reviewBefore.completionRatePercentage).toBe(0);

      // Ao concluir a tarefa no Kanban (status -> 'done', remainingMinutes -> 0, completedAt preenchido):
      const taskCompletedInKanban: Task = {
        ...taskActive,
        status: 'done',
        remainingMinutes: 0,
        completedAt: `${todayStr}T15:30:00`,
      };

      const dashCapacityAfter = calculateDailyCapacity(
        availability,
        [],
        [taskCompletedInKanban]
      );
      const recommendedAfter = getNextRecommendedTask([taskCompletedInKanban], []);
      const reviewAfter = calculateWeeklyReviewMetrics(
        weekDays,
        [taskCompletedInKanban],
        [],
        availability,
        []
      );

      // Carga pendente do dia cai para 0, tarefa sai da recomendação imediata e taxa de cumprimento sobe para 100%
      expect(dashCapacityAfter.plannedTodayMinutes).toBe(0);
      expect(recommendedAfter).toBeNull();
      expect(reviewAfter.completedPlannedTasksCount).toBe(1);
      expect(reviewAfter.completionRatePercentage).toBe(100);
    });

    it('Cenário 7: O recarregamento da página não deve eliminar os registros', () => {
      // Criamos ambiente pessoal vazio, adicionamos uma tarefa e salvamos no repositório (localStorage)
      paceRepository.setActiveEnvironmentMode('personal');
      const initialStore = paceRepository.resetStore('personal');
      expect(initialStore.tasks).toHaveLength(0);

      const createdTask = createBaseTask({
        id: 'persisted-task-1',
        title: 'Tarefa que deve sobreviver ao reload',
        gravity: 4,
        urgency: 5,
        tendency: 3,
        gutScore: 60,
        status: 'todo',
      });

      paceRepository.saveStore({
        ...initialStore,
        tasks: [createdTask],
      });

      // Simulamos recarregamento completo da página lendo o ambiente ativo e o store correspondente do localStorage
      const activeModeAfterReload = paceRepository.getActiveEnvironmentMode();
      const reloadedStore = paceRepository.loadStore(activeModeAfterReload);
      expect(reloadedStore.mode).toBe('personal');
      expect(reloadedStore.tasks).toHaveLength(1);
      expect(reloadedStore.tasks[0].id).toBe('persisted-task-1');
      expect(reloadedStore.tasks[0].title).toBe('Tarefa que deve sobreviver ao reload');
      expect(reloadedStore.tasks[0].gutScore).toBe(60);
    });

    it('Cenário 8: O temporizador deve permanecer consistente após pausas e recarregamentos', () => {
      const baseTimer: ActiveFocusTimerState = {
        selectedTaskId: 'task-focus-1',
        phase: 'focus',
        status: 'idle',
        targetDurationMinutes: 25,
        startedAtISO: null,
        lastResumedAtEpochMs: null,
        accumulatedElapsedSeconds: 0,
        completedFocusCyclesCount: 0,
      };

      // 1. Inicia em t = 1_000_000 ms para ciclo de 25 min
      const running1 = startFocusTimerState(
        baseTimer,
        1_000_000,
        '2026-03-02T10:00:00',
        25
      );
      expect(running1.status).toBe('running');
      expect(calculateFocusTimerElapsedSeconds(running1, 1_000_000)).toBe(0);

      // 2. Passam 75 segundos (t = 1_075_000 ms) -> pausa o temporizador
      expect(calculateFocusTimerElapsedSeconds(running1, 1_075_000)).toBe(75);
      const pausedState = pauseFocusTimerState(running1, 1_075_000);
      expect(pausedState.status).toBe('paused');
      expect(pausedState.accumulatedElapsedSeconds).toBe(75);
      expect(pausedState.lastResumedAtEpochMs).toBeNull();

      // 3. Mesmo que passem 10 minutos com o timer pausado (t = 1_675_000 ms), o tempo decorrido permanece 75s
      expect(calculateFocusTimerElapsedSeconds(pausedState, 1_675_000)).toBe(75);

      // 4. Retoma o temporizador em t = 2_000_000 ms e persiste no localStorage (simulando reload com timer rodando)
      const resumedState = resumeFocusTimerState(pausedState, 2_000_000);
      const store = paceRepository.resetStore('personal');
      paceRepository.saveStore({
        ...store,
        activeFocusTimer: resumedState,
      });

      // 5. Recarrega a página 45 segundos depois (t = 2_045_000 ms)
      const reloadedStore = paceRepository.loadStore('personal');
      expect(reloadedStore.activeFocusTimer).toBeDefined();
      const elapsedAfterReload = calculateFocusTimerElapsedSeconds(
        reloadedStore.activeFocusTimer!,
        2_045_000
      );

      // 75s acumulados antes da pausa + 45s após retomar = 120 segundos exatos
      expect(elapsedAfterReload).toBe(120);
    });

    it('Cenário 9: Indicadores sem dados devem apresentar estado vazio adequado', () => {
      const emptyStore = createEmptyPersonalStore();

      // Capacidade diária sem disponibilidade configurada -> hasAvailabilityConfig = false e utilizationPercentage = null
      const capacityMetrics = calculateDailyCapacity(
        emptyStore.availability,
        emptyStore.commitments,
        emptyStore.tasks
      );
      expect(capacityMetrics.hasAvailabilityConfig).toBe(false);
      expect(capacityMetrics.netAvailableTodayMinutes).toBe(0);
      expect(capacityMetrics.utilizationPercentage).toBeNull();

      // Próxima ação recomendada sem tarefas -> null
      const nextTask = getNextRecommendedTask(
        emptyStore.tasks,
        emptyStore.taskDependencies
      );
      expect(nextTask).toBeNull();

      // Revisão semanal sem tarefas planejadas e sem sessões -> completionRatePercentage = null ("Sem dados")
      const weekDays = [
        { dateStr: '2026-03-02', dayOfWeek: 1 },
        { dateStr: '2026-03-03', dayOfWeek: 2 },
        { dateStr: '2026-03-04', dayOfWeek: 3 },
        { dateStr: '2026-03-05', dayOfWeek: 4 },
        { dateStr: '2026-03-06', dayOfWeek: 5 },
        { dateStr: '2026-03-07', dayOfWeek: 6 },
        { dateStr: '2026-03-08', dayOfWeek: 0 },
      ];
      const reviewMetrics = calculateWeeklyReviewMetrics(
        weekDays,
        emptyStore.tasks,
        emptyStore.focusSessions,
        emptyStore.availability,
        emptyStore.commitments
      );
      expect(reviewMetrics.plannedTasksCount).toBe(0);
      expect(reviewMetrics.completionRatePercentage).toBeNull();
      expect(reviewMetrics.focusMinutesTotal).toBe(0);
      expect(reviewMetrics.completedFocusSessionsCount).toBe(0);
    });

    it('Sistema de Guias Interativos Expandível: deve incluir Passo 0 modal centralizado de saudação, organizar os 3 guias por perfil e acionar o gatilho automático inteligente', () => {
      // 1. Verificar saudação personalizada do Passo 0 de Primeiros Passos
      expect(formatOnboardingWelcomeTitle('')).toBe('Boas-vindas à Pacewise! 👋');
      expect(formatOnboardingWelcomeTitle('Lucas Andrade')).toBe(
        'Olá, Lucas Andrade! Boas-vindas à Pacewise 👋'
      );

      // 2. Verificar Passo 0 (modal centralizado sem element/selector) + divisão sequencial em Passo A (task-filters-bar) e Passo B (gut-trigger)
      // Guia A: Passo 0 + 6 passos = 7 itens
      expect(ONBOARDING_GUIDE_STEPS).toHaveLength(7);
      expect(ONBOARDING_GUIDE_STEPS[0].isCenteredModal).toBe(true);
      expect(ONBOARDING_GUIDE_STEPS[0].selector).toBeNull();
      expect(ONBOARDING_GUIDE_STEPS[0].primaryBtnText).toBe('Começar configuração');
      expect(ONBOARDING_GUIDE_STEPS[0].secondaryBtnText).toBe('Agora não');
      expect(ONBOARDING_GUIDE_STEPS[2].selector).toBe('[data-tour="quick-add-task"]');
      expect(ONBOARDING_GUIDE_STEPS[3].selector).toBe('[data-tour="task-filters-bar"]');
      expect(ONBOARDING_GUIDE_STEPS[3].title).toBe('Filtre o estado das suas demandas');
      expect(ONBOARDING_GUIDE_STEPS[4].selector).toBe('[data-tour="gut-trigger"]');
      expect(ONBOARDING_GUIDE_STEPS[4].fallbackSelector).toBe('[data-tour="quick-add-task"]');
      expect(ONBOARDING_GUIDE_STEPS[4].title).toBe('Defina a prioridade com a Matriz GUT');
      expect(
        ONBOARDING_GUIDE_STEPS[ONBOARDING_GUIDE_STEPS.length - 1].primaryBtnText
      ).toBe('Tudo pronto! Agora é com você.');
      expect(ONBOARDING_GUIDE_STEPS.map((s) => s.tab)).toEqual([
        'settings',
        'settings',
        'backlog',
        'backlog',
        'backlog',
        'planning',
        'pace_method',
      ]);

      // Guia B: Passo 0 + 7 passos = 8 itens
      expect(ROUTINE_GUIDE_STEPS).toHaveLength(8);
      expect(ROUTINE_GUIDE_STEPS[0].isCenteredModal).toBe(true);
      expect(ROUTINE_GUIDE_STEPS[0].selector).toBeNull();
      expect(ROUTINE_GUIDE_STEPS[0].title).toBe('Como organizar seu dia na Pacewise');
      expect(ROUTINE_GUIDE_STEPS[0].primaryBtnText).toBe('Iniciar tour da rotina');
      expect(ROUTINE_GUIDE_STEPS[0].secondaryBtnText).toBe('Pular');
      expect(ROUTINE_GUIDE_STEPS[2].selector).toBe('[data-tour="task-filters-bar"]');
      expect(ROUTINE_GUIDE_STEPS[2].title).toBe('Filtre o estado das suas demandas');
      expect(ROUTINE_GUIDE_STEPS[3].selector).toBe('[data-tour="gut-trigger"]');
      expect(ROUTINE_GUIDE_STEPS[3].fallbackSelector).toBe('[data-tour="quick-add-task"]');
      expect(ROUTINE_GUIDE_STEPS[3].title).toBe('Defina a prioridade com a Matriz GUT');
      expect(
        ROUTINE_GUIDE_STEPS[ROUTINE_GUIDE_STEPS.length - 1].primaryBtnText
      ).toBe('Tudo pronto! Agora é com você.');
      expect(ROUTINE_GUIDE_STEPS.map((s) => s.tab)).toEqual([
        'overview',
        'overview',
        'backlog',
        'backlog',
        'planning',
        'kanban',
        'focus',
        'review',
      ]);

      // Verificar fallback seguro quando o backlog estiver vazio (sem [data-tour="gut-trigger"] no DOM)
      const gutStep = ONBOARDING_GUIDE_STEPS[4];
      const fakeQuickAddEl = {} as Element;
      const fakeGutBtnEl = {} as Element;

      const resolvedWhenEmpty = resolveTourStepTarget(gutStep, {
        querySelector: (sel: string) =>
          sel === '[data-tour="quick-add-task"]' ? fakeQuickAddEl : null,
      });
      expect(resolvedWhenEmpty.usedFallback).toBe(true);
      expect(resolvedWhenEmpty.element).toBe(fakeQuickAddEl);
      expect(resolvedWhenEmpty.activeSelector).toBe('[data-tour="quick-add-task"]');
      expect(resolvedWhenEmpty.activeDescription).toBe(GUT_FALLBACK_DESCRIPTION);

      const resolvedWithTasks = resolveTourStepTarget(gutStep, {
        querySelector: (sel: string) =>
          sel === '[data-tour="gut-trigger"]' ? fakeGutBtnEl : fakeQuickAddEl,
      });
      expect(resolvedWithTasks.usedFallback).toBe(false);
      expect(resolvedWithTasks.element).toBe(fakeGutBtnEl);
      expect(resolvedWithTasks.activeSelector).toBe('[data-tour="gut-trigger"]');
      expect(resolvedWithTasks.activeDescription).toBe(gutStep.description);

      // Guia C: Passo 0 + 5 passos = 6 itens
      expect(MANAGER_GUIDE_STEPS).toHaveLength(6);
      expect(MANAGER_GUIDE_STEPS[0].isCenteredModal).toBe(true);
      expect(MANAGER_GUIDE_STEPS[0].selector).toBeNull();
      expect(MANAGER_GUIDE_STEPS[0].title).toBe('Boas-vindas à Visão de Gestão');
      expect(MANAGER_GUIDE_STEPS[0].primaryBtnText).toBe('Conhecer painel');
      expect(MANAGER_GUIDE_STEPS[0].secondaryBtnText).toBe('Pular');
      expect(
        MANAGER_GUIDE_STEPS[MANAGER_GUIDE_STEPS.length - 1].primaryBtnText
      ).toBe('Tudo pronto! Agora é com você.');
      expect(MANAGER_GUIDE_STEPS.every((s) => s.tab === 'team_view')).toBe(true);

      // 3. Verificar filtragem de guias por perfil no popover "Guias"
      const b2cOrCollaboratorGuides = getAvailableGuidesForProfile(false);
      expect(b2cOrCollaboratorGuides.map((g) => g.id)).toEqual([
        'onboarding',
        'routine',
      ]);

      const managerGuides = getAvailableGuidesForProfile(true);
      expect(managerGuides.map((g) => g.id)).toEqual(['manager']);

      // 4. Verificar chaves de persistência no localStorage e gatilho automático inteligente
      expect(GUIDE_STORAGE_KEYS.onboarding).toBe('pacewise_tour_onboarding_done');
      expect(GUIDE_STORAGE_KEYS.routine).toBe('pacewise_tour_routine_done');
      expect(GUIDE_STORAGE_KEYS.manager).toBe('pacewise_tour_manager_done');

      resetGuideCompletion('onboarding');
      resetGuideCompletion('routine');
      resetGuideCompletion('manager');

      // Backlog vazio (0 tarefas) para B2C/Colaborador -> dispara "Primeiros passos" ('onboarding')
      expect(
        getAutoTriggerGuideId({ isManagerB2B: false, tasksCount: 0 })
      ).toBe('onboarding');

      markGuideCompleted('onboarding');
      expect(isGuideCompleted('onboarding')).toBe(true);
      expect(
        getAutoTriggerGuideId({ isManagerB2B: false, tasksCount: 0 })
      ).toBeNull();

      // Backlog com tarefas (> 0) para B2C/Colaborador -> dispara "Rotina diária e semanal" ('routine')
      expect(
        getAutoTriggerGuideId({ isManagerB2B: false, tasksCount: 6 })
      ).toBe('routine');

      markGuideCompleted('routine');
      expect(isGuideCompleted('routine')).toBe(true);
      expect(
        getAutoTriggerGuideId({ isManagerB2B: false, tasksCount: 6 })
      ).toBeNull();

      // Perfil Gestor B2B -> dispara "Guia de gestão da equipe" ('manager')
      expect(
        getAutoTriggerGuideId({ isManagerB2B: true, tasksCount: 6 })
      ).toBe('manager');

      markGuideCompleted('manager');
      expect(isGuideCompleted('manager')).toBe(true);
      expect(
        getAutoTriggerGuideId({ isManagerB2B: true, tasksCount: 6 })
      ).toBeNull();
    });

    it('Cenário 11: Camada de Repositório Dual e isolamento estrito de métricas agregadas B2B (sem vazar tarefas privadas ou Ikigai/CHA)', async () => {
      const store = paceRepository.loadStore('demo_b2c');
      store.userProfile.ikigai = {
        whatYouLove: 'Arquitetura distribuída privada',
        whatYouAreGoodAt: 'Sistemas resilientes',
        whatTheWorldNeeds: 'Software confiável',
        whatYouCanBePaidFor: 'Engenharia de plataforma',
        corePurposeStatement: 'Propósito estritamente confidencial',
      };
      store.tasks = [
        createBaseTask({
          id: 't-priv',
          title: 'Consulta médica confidencial',
          visibility: 'private',
          status: 'blocked',
          blockReason: 'Motivo pessoal privado',
          gutScore: 100,
        }),
        createBaseTask({
          id: 't-ws',
          title: 'Implantação ERP',
          visibility: 'workspace',
          status: 'blocked',
          blockReason: 'Aguardando homologação do cliente',
          gutScore: 80,
        }),
      ];

      const aggregated = buildAggregatedSharedMetricsForMember({
        uid: 'user_123',
        workspaceId: 'ws_vertice',
        department: 'Engenharia',
        memberName: 'Lucas Andrade',
        memberRole: 'Arquiteto',
        shareAggregatedCapacity: true,
        store,
      });

      expect(aggregated.uid).toBe('user_123');
      expect(aggregated.workspaceId).toBe('ws_vertice');
      expect(aggregated.activeDemandsCount).toBe(2);
      expect(aggregated.blockedDemandsCount).toBe(2);
      expect(aggregated.criticalGutCount).toBe(2);
      // Nunca deve conter o motivo de bloqueio de tarefa privada nem dados de Ikigai/CHA
      expect(aggregated.topReportedBlocks).toEqual([
        'Trabalho: Aguardando homologação do cliente',
      ]);
      const serialized = JSON.stringify(aggregated);
      expect(serialized).not.toContain('Consulta médica confidencial');
      expect(serialized).not.toContain('Motivo pessoal privado');
      expect(serialized).not.toContain('Propósito estritamente confidencial');

      // Verifica paridade de métodos entre LocalRepository e FirestoreRepository
      const profile = await localRepository.getUserProfile('demo_b2c');
      expect(profile.name).toBeTruthy();
      expect(typeof firestoreRepository.getGoals).toBe('function');
      expect(typeof firestoreRepository.getTasks).toBe('function');
      expect(typeof firestoreRepository.getAvailability).toBe('function');
      expect(typeof firestoreRepository.getCommitments).toBe('function');
      expect(typeof firestoreRepository.getWeeklyPlans).toBe('function');
      expect(typeof firestoreRepository.getFocusSessions).toBe('function');
      expect(typeof firestoreRepository.getWeeklyReviews).toBe('function');
      expect(typeof firestoreRepository.getLessonProgress).toBe('function');
      expect(typeof firestoreRepository.getAchievements).toBe('function');
      expect(typeof firestoreRepository.getWorkspaceTutoringSessions).toBe('function');
      expect(typeof firestoreRepository.getWorkspaceSharedMetricsForManager).toBe('function');
    });
  });
});


