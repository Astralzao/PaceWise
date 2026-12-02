import {
  Achievement,
  ActiveFocusTimerState,
  Availability,
  Commitment,
  DiagnosticResponse,
  FocusSession,
  GUTTier,
  GUTValue,
  LessonProgress,
  Membership,
  Task,
  TaskDependency,
  WeeklyPlan,
  WeeklyReview,
} from '../types';
import {
  formatLocalDateShort,
  formatMinutesHuman,
  getLocalNowISO,
  getLocalTodayDateString,
  isTaskDueWithin24h,
  isTaskOverdue,
  parseLocalDate,
} from '../utils/dateUtils';

export interface GUTScaleDescriptor {
  value: 1 | 2 | 3 | 4 | 5;
  label: string;
  gravityDesc: string;
  urgencyDesc: string;
  tendencyDesc: string;
}

export const GUT_SCALE_DESCRIPTORS: GUTScaleDescriptor[] = [
  {
    value: 1,
    label: '1 — Muito baixa',
    gravityDesc: 'Sem dano real; impacto apenas estético ou pontual.',
    urgencyDesc: 'Pode aguardar semanas sem prejuízo ao fluxo.',
    tendencyDesc: 'Não irá piorar se ficar parado por enquanto.',
  },
  {
    value: 2,
    label: '2 — Baixa',
    gravityDesc: 'Dano leve e facilmente reversível internamente.',
    urgencyDesc: 'Prazo confortável (próximas 1 a 2 semanas).',
    tendencyDesc: 'Evolui lentamente; piora apenas no longo prazo.',
  },
  {
    value: 3,
    label: '3 — Moderada',
    gravityDesc: 'Impacto perceptível na rotina, entrega ou cliente.',
    urgencyDesc: 'Deve ser resolvida nesta semana para evitar gargalo.',
    tendencyDesc: 'Vai acumular retrabalho moderado nos próximos dias.',
  },
  {
    value: 4,
    label: '4 — Alta',
    gravityDesc: 'Impacto sério em resultado, receita, prova ou SLA.',
    urgencyDesc: 'Prazo muito próximo (24h a 72h); exige ação breve.',
    tendencyDesc: 'Piora rapidamente e pode travar outras entregas.',
  },
  {
    value: 5,
    label: '5 — Crítica / Extrema',
    gravityDesc: 'Dano severo, bloqueio operacional ou perda crítica.',
    urgencyDesc: 'Ação imediata necessária (prazo vencendo hoje/agora).',
    tendencyDesc: 'Se não agir imediatamente, o problema se agrava drasticamente.',
  },
];

export interface GUTTierInfo {
  tier: GUTTier;
  label: string;
  rangeLabel: string;
  guidance: string;
}

/**
 * Calcula deterministicamente G × U × T (1 a 125).
 * Nunca inventa notas: se qualquer dimensão for null, retorna null ("A priorizar").
 */
export function calculateDeterministicGUT(
  gravity: GUTValue,
  urgency: GUTValue,
  tendency: GUTValue
): number | null {
  if (gravity === null || urgency === null || tendency === null) {
    return null;
  }
  return gravity * urgency * tendency;
}

/**
 * Classifica o score GUT nas faixas determinísticas exigidas:
 * 1–14 (baixa), 15–39 (moderada), 40–79 (alta), 80–125 (crítica), null (A priorizar).
 */
export function getGUTTierInfo(score: number | null): GUTTierInfo {
  if (score === null || score === undefined) {
    return {
      tier: 'unscored',
      label: 'A priorizar',
      rangeLabel: 'Sem nota GUT',
      guidance: 'Avalie Gravidade, Urgência e Tendência para posicionar esta demanda na fila.',
    };
  }
  if (score >= 80) {
    return {
      tier: 'critical',
      label: 'Crítica',
      rangeLabel: '80–125',
      guidance: 'Prioridade máxima de execução. Aloque no primeiro bloco de foco disponível.',
    };
  }
  if (score >= 40) {
    return {
      tier: 'high',
      label: 'Alta',
      rangeLabel: '40–79',
      guidance: 'Importante para a semana atual. Proteja capacidade na agenda.',
    };
  }
  if (score >= 15) {
    return {
      tier: 'moderate',
      label: 'Moderada',
      rangeLabel: '15–39',
      guidance: 'Planeje após concluir entregas críticas e altas.',
    };
  }
  return {
    tier: 'low',
    label: 'Baixa',
    rangeLabel: '1–14',
    guidance: 'Baixo impacto imediato. Mantenha no backlog ou simplifique/delegue.',
  };
}

export interface TaskReadinessEvaluation {
  isReadyForExecution: boolean;
  isBlockedStatus: boolean;
  hasUnfinishedDependencies: boolean;
  unresolvedDependencyTitles: string[];
  isOverdue: boolean;
  isDueWithin24h: boolean;
  isUnscored: boolean;
  readinessLabel: string;
}

/**
 * Avalia se uma tarefa está pronta para execução.
 * Regra obrigatória: Tarefas bloqueadas ou com dependências não concluídas NÃO entram como prontas para execução.
 */
export function evaluateTaskReadiness(
  task: Task,
  allTasks: Task[],
  dependencies: TaskDependency[]
): TaskReadinessEvaluation {
  const taskDeps = dependencies.filter((d) => d.taskId === task.id);
  const unresolvedDeps: Task[] = [];

  for (const dep of taskDeps) {
    const predecessor = allTasks.find((t) => t.id === dep.dependsOnTaskId);
    if (predecessor && predecessor.status !== 'done') {
      unresolvedDeps.push(predecessor);
    }
  }

  const isBlockedStatus = task.status === 'blocked';
  const hasUnfinishedDependencies = unresolvedDeps.length > 0;
  const isOverdue = isTaskOverdue(task.dueDate, task.status);
  const isDueWithin24h = isTaskDueWithin24h(task.dueDate, task.status);
  const isUnscored = task.gutScore === null;

  const isReadyForExecution =
    task.status !== 'done' &&
    !isBlockedStatus &&
    !hasUnfinishedDependencies &&
    !isUnscored;

  let readinessLabel = 'Pronta para execução';
  if (task.status === 'done') {
    readinessLabel = 'Concluída';
  } else if (isBlockedStatus) {
    readinessLabel = task.blockReason
      ? `Bloqueada: ${task.blockReason}`
      : 'Bloqueada manualmente';
  } else if (hasUnfinishedDependencies) {
    readinessLabel = `Aguarda conclusão de: ${unresolvedDeps.map((u) => u.title).join(', ')}`;
  } else if (isUnscored) {
    readinessLabel = 'Aguardando avaliação GUT (A priorizar)';
  }

  return {
    isReadyForExecution,
    isBlockedStatus,
    hasUnfinishedDependencies,
    unresolvedDependencyTitles: unresolvedDeps.map((t) => t.title),
    isOverdue,
    isDueWithin24h,
    isUnscored,
    readinessLabel,
  };
}

/**
 * Seleciona a próxima tarefa recomendada para execução imediata.
 * Regra determinística: Tarefas concluídas, bloqueadas (status === 'blocked') ou com dependências
 * não concluídas NUNCA são recomendadas para execução imediata.
 */
export function getNextRecommendedTask(
  tasks: Task[],
  dependencies: TaskDependency[]
): Task | null {
  const activeTasks = tasks.filter((t) => t.status !== 'done');
  const sortedActive = sortTasksDeterministic(activeTasks, true);

  const readyTasks = sortedActive.filter(
    (t) => evaluateTaskReadiness(t, tasks, dependencies).isReadyForExecution
  );
  if (readyTasks.length > 0) {
    return readyTasks[0];
  }

  // Fallback apenas para tarefas "A priorizar" que NÃO estejam bloqueadas nem com dependências pendentes
  return (
    sortedActive.find((t) => {
      const r = evaluateTaskReadiness(t, tasks, dependencies);
      return !r.isBlockedStatus && !r.hasUnfinishedDependencies;
    }) || null
  );
}

/**
 * Comparador determinístico padrão do Pacewise:
 * 1. Ajuste manual do usuário (quando aplicável e ativo no modo recomendado)
 * 2. Tarefas vencidas com prioridade Alta ou Crítica (GUT >= 40) têm peso prioritário na fila de execução imediata, nunca ficando escondidas atrás de tarefas em dia
 * 3. Maior GUT (tarefas avaliadas antes das "A priorizar")
 * 4. Prazo mais próximo (tarefas com prazo antes das sem prazo)
 * 5. Menor duração restante (remainingMinutes)
 * 6. Data de criação mais antiga (createdAt)
 */
export function sortTasksDeterministic(
  tasks: Task[],
  respectManualOverride = true
): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.status === 'done' && b.status !== 'done') return 1;
    if (a.status !== 'done' && b.status === 'done') return -1;

    if (respectManualOverride) {
      const aHasManual = a.isManualPriority && a.manualOrderIndex !== null;
      const bHasManual = b.isManualPriority && b.manualOrderIndex !== null;
      if (aHasManual && bHasManual) {
        return (a.manualOrderIndex as number) - (b.manualOrderIndex as number);
      }
      if (aHasManual && !bHasManual) return -1;
      if (!aHasManual && bHasManual) return 1;
    }

    // Peso prioritário para tarefas vencidas com prioridade Alta ou Crítica (GUT >= 40)
    const aOverdueHighOrCrit =
      isTaskOverdue(a.dueDate, a.status) && (a.gutScore ?? 0) >= 40;
    const bOverdueHighOrCrit =
      isTaskOverdue(b.dueDate, b.status) && (b.gutScore ?? 0) >= 40;
    if (aOverdueHighOrCrit && !bOverdueHighOrCrit) return -1;
    if (!aOverdueHighOrCrit && bOverdueHighOrCrit) return 1;

    // 1. Maior GUT (avaliadas primeiro)
    const aGut = a.gutScore ?? -1;
    const bGut = b.gutScore ?? -1;
    if (aGut !== bGut) {
      return bGut - aGut;
    }

    // 2. Prazo mais próximo
    const aDue = parseLocalDate(a.dueDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bDue = parseLocalDate(b.dueDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    if (aDue !== bDue) {
      return aDue - bDue;
    }

    // 3. Menor duração restante
    const aRem = a.remainingMinutes ?? a.estimatedMinutes ?? 0;
    const bRem = b.remainingMinutes ?? b.estimatedMinutes ?? 0;
    if (aRem !== bRem) {
      return aRem - bRem;
    }

    // 4. Data de criação
    return a.createdAt.localeCompare(b.createdAt);
  });
}

/**
 * Explica de maneira transparente ao usuário o motivo exato da posição de cada tarefa na fila.
 */
export function explainTaskPosition(
  task: Task,
  rankIndex: number,
  allTasks: Task[],
  dependencies: TaskDependency[]
): string {
  const readiness = evaluateTaskReadiness(task, allTasks, dependencies);
  const tierInfo = getGUTTierInfo(task.gutScore);

  if (task.status === 'done') {
    return 'Demanda concluída e arquivada no histórico.';
  }

  if (readiness.isBlockedStatus || readiness.hasUnfinishedDependencies) {
    return `Fora da fila de execução imediata (${readiness.readinessLabel}).`;
  }

  if (task.isManualPriority && task.manualOrderIndex !== null) {
    const scorePart =
      task.gutScore !== null
        ? `GUT original ${task.gutScore} (${tierInfo.label})`
        : 'Ainda sem nota GUT';
    return `Posição #${rankIndex + 1} definida manualmente pelo usuário · ${scorePart}.`;
  }

  if (task.gutScore === null) {
    return `Aguardando avaliação GUT ("A priorizar") · Prazo: ${formatLocalDateShort(task.dueDate)} · Restam ${formatMinutesHuman(task.remainingMinutes)}.`;
  }

  const parts: string[] = [
    `#${rankIndex + 1} na fila recomendada`,
    `GUT ${task.gutScore} (${tierInfo.label}: G${task.gravity}×U${task.urgency}×T${task.tendency})`,
  ];

  if (readiness.isOverdue) {
    parts.push(
      (task.gutScore ?? 0) >= 40
        ? `Prioridade crítica/alta com prazo vencido (${formatLocalDateShort(task.dueDate)}) — elevada ao topo para decisão imediata`
        : `Prazo vencido (${formatLocalDateShort(task.dueDate)})`
    );
  } else if (readiness.isDueWithin24h) {
    parts.push(`Vence em menos de 24h (${formatLocalDateShort(task.dueDate)})`);
  } else if (task.dueDate) {
    parts.push(`Prazo ${formatLocalDateShort(task.dueDate)}`);
  }

  parts.push(`Duração restante ${formatMinutesHuman(task.remainingMinutes)}`);

  return parts.join(' · ');
}

/**
 * Obtém a disponibilidade bruta configurada (em minutos) para um dia específico da semana (0..6).
 */
export function getGrossMinutesForDayOfWeek(
  availability: Availability | null,
  dayOfWeek: number
): number {
  if (!availability) return 0;
  if (
    availability.dailyMinutesByDay &&
    typeof availability.dailyMinutesByDay[dayOfWeek] === 'number'
  ) {
    return Math.max(0, availability.dailyMinutesByDay[dayOfWeek]);
  }
  const isAvailable = availability.availableDaysOfWeek.includes(dayOfWeek);
  return isAvailable ? Math.max(0, availability.dailyGrossMinutes) : 0;
}

export interface DayCapacityBreakdown {
  dateStr: string;
  dayOfWeek: number;
  disponibilidadeDiaria: number;
  compromissosFixos: number;
  bufferPercentage: number;
  bufferMinutes: number;
  capacidadePlanejavel: number;
  cargaPlanejada: number;
  tempoRestanteDisponivel: number;
  excessoMinutos: number;
  isOverloaded: boolean;
  commitmentsForDay: Commitment[];
  tasksForDay: Task[];
}

/**
 * Calcula exatamente a capacidade de uma data específica aplicando a fórmula determinística obrigatória:
 * Capacidade planejável = Math.max(0, disponibilidadeDiaria - compromissosFixos) * (1 - percentualReserva)
 * Carga planejada = soma da duração restante (remainingMinutes) das tarefas atribuídas ao dia.
 */
export function calculateDateCapacityBreakdown(
  dateStr: string,
  dayOfWeek: number,
  availability: Availability | null,
  commitments: Commitment[],
  tasks: Task[],
  includeTodayFallback = false
): DayCapacityBreakdown {
  const disponibilidadeDiaria = getGrossMinutesForDayOfWeek(availability, dayOfWeek);
  const bufferPercentage = availability?.bufferPercentage ?? 20;
  const percentualReserva = Math.min(100, Math.max(0, bufferPercentage)) / 100;

  const commitmentsForDay = commitments.filter((c) => {
    if (c.date && !c.isRecurring) {
      return c.date === dateStr;
    }
    return c.dayOfWeek === dayOfWeek;
  });

  const compromissosFixos = commitmentsForDay.reduce(
    (acc, c) => acc + (c.durationMinutes || 0),
    0
  );

  const afterCommitments = Math.max(0, disponibilidadeDiaria - compromissosFixos);
  const capacidadePlanejavel = Math.round(afterCommitments * (1 - percentualReserva));
  const bufferMinutes = Math.max(0, afterCommitments - capacidadePlanejavel);

  const tasksForDay = tasks.filter((t) => {
    if (t.status === 'done') return false;
    if (t.plannedDate === dateStr) return true;
    if (includeTodayFallback && !t.plannedDate && t.dueDate === dateStr) return true;
    return false;
  });

  const cargaPlanejada = tasksForDay.reduce(
    (acc, t) => acc + (t.remainingMinutes ?? t.estimatedMinutes ?? 0),
    0
  );

  const tempoRestanteDisponivel = Math.max(0, capacidadePlanejavel - cargaPlanejada);
  const isOverloaded = cargaPlanejada > capacidadePlanejavel && cargaPlanejada > 0;
  const excessoMinutos = isOverloaded ? cargaPlanejada - capacidadePlanejavel : 0;

  return {
    dateStr,
    dayOfWeek,
    disponibilidadeDiaria,
    compromissosFixos,
    bufferPercentage,
    bufferMinutes,
    capacidadePlanejavel,
    cargaPlanejada,
    tempoRestanteDisponivel,
    excessoMinutos,
    isOverloaded,
    commitmentsForDay,
    tasksForDay,
  };
}

export interface DailyCapacitySummary {
  hasAvailabilityConfig: boolean;
  isTodayAvailableDay: boolean;
  grossDailyMinutes: number;
  bufferPercentage: number;
  bufferMinutes: number;
  commitmentsTodayMinutes: number;
  netAvailableTodayMinutes: number;
  plannedTodayMinutes: number;
  remainingCapacityTodayMinutes: number;
  utilizationPercentage: number | null;
  isOverloadedToday: boolean;
  overloadMinutes: number;
}

export function calculateDailyCapacity(
  availability: Availability | null,
  commitments: Commitment[],
  tasks: Task[]
): DailyCapacitySummary {
  const hasConfig =
    !!availability &&
    (availability.dailyGrossMinutes > 0 ||
      (availability.dailyMinutesByDay &&
        Object.values(availability.dailyMinutesByDay).some((v) => v > 0)));

  if (!hasConfig || !availability) {
    return {
      hasAvailabilityConfig: false,
      isTodayAvailableDay: false,
      grossDailyMinutes: 0,
      bufferPercentage: 20,
      bufferMinutes: 0,
      commitmentsTodayMinutes: 0,
      netAvailableTodayMinutes: 0,
      plannedTodayMinutes: 0,
      remainingCapacityTodayMinutes: 0,
      utilizationPercentage: null,
      isOverloadedToday: false,
      overloadMinutes: 0,
    };
  }

  const todayDow = new Date().getDay();
  const todayStr = getLocalTodayDateString();
  const breakdown = calculateDateCapacityBreakdown(
    todayStr,
    todayDow,
    availability,
    commitments,
    tasks,
    true
  );

  const utilizationPercentage =
    breakdown.capacidadePlanejavel > 0
      ? Math.round((breakdown.cargaPlanejada / breakdown.capacidadePlanejavel) * 100)
      : breakdown.cargaPlanejada > 0
      ? 100
      : 0;

  return {
    hasAvailabilityConfig: true,
    isTodayAvailableDay: breakdown.disponibilidadeDiaria > 0,
    grossDailyMinutes: breakdown.disponibilidadeDiaria,
    bufferPercentage: breakdown.bufferPercentage,
    bufferMinutes: breakdown.bufferMinutes,
    commitmentsTodayMinutes: breakdown.compromissosFixos,
    netAvailableTodayMinutes: breakdown.capacidadePlanejavel,
    plannedTodayMinutes: breakdown.cargaPlanejada,
    remainingCapacityTodayMinutes: breakdown.tempoRestanteDisponivel,
    utilizationPercentage,
    isOverloadedToday: breakdown.isOverloaded,
    overloadMinutes: breakdown.excessoMinutos,
  };
}

export interface SuggestedAllocationItem {
  task: Task;
  suggestedDateStr: string;
  dayLabel: string;
  taskMinutes: number;
  reason: string;
}

export interface UnallocatedSuggestionItem {
  task: Task;
  taskMinutes: number;
  reason: string;
  actionableAdvice: string;
}

export interface WeeklyPlanSuggestionResult {
  allocations: SuggestedAllocationItem[];
  unallocated: UnallocatedSuggestionItem[];
  daysPreview: {
    dateStr: string;
    shortName: string;
    dayMonthLabel: string;
    capacidadePlanejavel: number;
    existingLoad: number;
    suggestedAddedLoad: number;
    finalLoad: number;
    remainingAfterSuggestion: number;
  }[];
}

/**
 * Motor Determinístico "Sugerir planejamento"
 */
export function generateDeterministicWeeklyPlanSuggestion(
  weekDays: {
    dateStr: string;
    dayOfWeek: number;
    shortName: string;
    fullName: string;
    dayMonthLabel: string;
    isPast: boolean;
  }[],
  availability: Availability | null,
  commitments: Commitment[],
  allTasks: Task[],
  dependencies: TaskDependency[]
): WeeklyPlanSuggestionResult {
  const weekDateSet = new Set(weekDays.map((d) => d.dateStr));
  const todayStr = getLocalTodayDateString();

  const daySimulations = weekDays.map((wd) => {
    const bd = calculateDateCapacityBreakdown(
      wd.dateStr,
      wd.dayOfWeek,
      availability,
      commitments,
      allTasks,
      false
    );
    return {
      ...wd,
      capacidadePlanejavel: bd.capacidadePlanejavel,
      existingLoad: bd.cargaPlanejada,
      suggestedAddedLoad: 0,
      remainingCapacity: bd.tempoRestanteDisponivel,
    };
  });

  const plannedTaskDates = new Map<string, string>();
  for (const t of allTasks) {
    if (t.status !== 'done' && t.plannedDate && weekDateSet.has(t.plannedDate)) {
      plannedTaskDates.set(t.id, t.plannedDate);
    }
  }

  const unplannedCandidates = allTasks.filter((t) => {
    if (t.status === 'done') return false;
    if (t.status === 'blocked') return false;
    if (t.plannedDate && weekDateSet.has(t.plannedDate)) return false;
    if (t.plannedDate && !weekDateSet.has(t.plannedDate)) return false;
    return true;
  });

  const sortedCandidates = sortTasksDeterministic(unplannedCandidates, true);

  const allocations: SuggestedAllocationItem[] = [];
  const unallocated: UnallocatedSuggestionItem[] = [];

  for (const task of sortedCandidates) {
    const taskMinutes = Math.max(1, task.remainingMinutes ?? task.estimatedMinutes ?? 30);
    const taskDeps = dependencies.filter((d) => d.taskId === task.id);

    let blockedByUnfinishedDep = false;
    let earliestAllowedDateStr = todayStr;

    for (const dep of taskDeps) {
      const pred = allTasks.find((p) => p.id === dep.dependsOnTaskId);
      if (pred && pred.status !== 'done') {
        const predPlannedDate = plannedTaskDates.get(pred.id);
        if (predPlannedDate) {
          if (predPlannedDate > earliestAllowedDateStr) {
            earliestAllowedDateStr = predPlannedDate;
          }
        } else {
          blockedByUnfinishedDep = true;
        }
      }
    }

    if (blockedByUnfinishedDep) {
      continue;
    }

    const dueDatePart = task.dueDate ? task.dueDate.split('T')[0] : null;

    const candidateDays = daySimulations.filter(
      (d) => d.dateStr >= todayStr && d.dateStr >= earliestAllowedDateStr
    );

    let chosenDay = candidateDays.find(
      (d) =>
        d.remainingCapacity >= taskMinutes &&
        (!dueDatePart || d.dateStr <= dueDatePart)
    );

    let allocatedAfterDueDate = false;

    if (!chosenDay && dueDatePart) {
      chosenDay = candidateDays.find((d) => d.remainingCapacity >= taskMinutes);
      if (chosenDay) {
        allocatedAfterDueDate = true;
      }
    }

    if (chosenDay) {
      chosenDay.suggestedAddedLoad += taskMinutes;
      chosenDay.remainingCapacity = Math.max(
        0,
        chosenDay.remainingCapacity - taskMinutes
      );
      plannedTaskDates.set(task.id, chosenDay.dateStr);

      const tierInfo = getGUTTierInfo(task.gutScore);
      const gutLabel =
        task.gutScore !== null
          ? `GUT ${task.gutScore} (${tierInfo.label})`
          : 'A priorizar';

      const reasonParts = [gutLabel];
      if (task.isManualPriority) {
        reasonParts.push('Prioridade ajustada pelo usuário');
      }
      if (dueDatePart) {
        if (allocatedAfterDueDate) {
          reasonParts.push(
            `Atenção: prazo original (${formatLocalDateShort(dueDatePart)}) sem capacidade livre anterior; sugerido no 1º dia viável sem alterar seu prazo`
          );
        } else {
          reasonParts.push(`Respeita o prazo (${formatLocalDateShort(dueDatePart)})`);
        }
      }
      reasonParts.push(
        `Cabe na capacidade líquida de ${chosenDay.shortName} (${chosenDay.dayMonthLabel})`
      );

      allocations.push({
        task,
        suggestedDateStr: chosenDay.dateStr,
        dayLabel: `${chosenDay.shortName} (${chosenDay.dayMonthLabel})`,
        taskMinutes,
        reason: reasonParts.join(' · '),
      });
    } else {
      const maxRemainingDay = candidateDays.reduce(
        (max, d) => (d.remainingCapacity > max ? d.remainingCapacity : max),
        0
      );

      const reason =
        maxRemainingDay === 0
          ? 'Todos os dias úteis restantes da semana já atingiram o limite de capacidade líquida planejável.'
          : `A tarefa exige ${formatMinutesHuman(taskMinutes)} contínuos, mas o maior bloco livre em um único dia desta semana é de ${formatMinutesHuman(maxRemainingDay)} (o Pacewise não divide tarefas automaticamente sem sua autorização).`;

      const actionableAdvice = dueDatePart
        ? `Sugestão PACE: Negocie a prorrogação do prazo (${formatLocalDateShort(dueDatePart)}), redistribua tarefas de GUT mais baixo já agendadas nesta semana ou divida manualmente esta entrega em subtarefas menores.`
        : 'Sugestão PACE: Mantenha para a próxima semana ou redistribua demandas de GUT moderado/baixo caso esta entrega seja prioritária.';

      unallocated.push({
        task,
        taskMinutes,
        reason,
        actionableAdvice,
      });
    }
  }

  return {
    allocations,
    unallocated,
    daysPreview: daySimulations.map((d) => ({
      dateStr: d.dateStr,
      shortName: d.shortName,
      dayMonthLabel: d.dayMonthLabel,
      capacidadePlanejavel: d.capacidadePlanejavel,
      existingLoad: d.existingLoad,
      suggestedAddedLoad: d.suggestedAddedLoad,
      finalLoad: d.existingLoad + d.suggestedAddedLoad,
      remainingAfterSuggestion: d.remainingCapacity,
    })),
  };
}

/**
 * Calcula indicadores reais da semana para a Revisão Semanal (Aba 7),
 * respeitando a preservação histórica de snapshot para impedir que remarcações posteriores distorçam a taxa de cumprimento.
 */
export interface WeeklyReviewComputedMetrics {
  hasAnyData: boolean;
  weekStartDate: string;
  weekEndDate: string;
  plannedTasksCount: number;
  completedPlannedTasksCount: number;
  uncompletedTasksCount: number;
  overdueTasksCount: number;
  completionRatePercentage: number | null; // null quando não há tarefas planejadas ("Sem dados")
  plannedVsExecutedRatio: number;
  plannedMinutesTotal: number;
  focusMinutesTotal: number;
  completedFocusSessionsCount: number;
  daysWithPlanningCount: number;
  overloadOccurrencesCount: number;
  recordedBlockReasons: string[];
  plannedTaskIdsSnapshot: string[];
  pendingTasksInWeek: Task[];
}

export function calculateWeeklyReviewMetrics(
  weekDays: { dateStr: string; dayOfWeek: number }[],
  tasks: Task[],
  focusSessions: FocusSession[],
  availability: Availability | null,
  commitments: Commitment[],
  existingReviewSnapshot?: WeeklyReview | null
): WeeklyReviewComputedMetrics {
  const weekStartDate = weekDays[0]?.dateStr || '';
  const weekEndDate = weekDays[weekDays.length - 1]?.dateStr || weekStartDate;
  const weekDateSet = new Set(weekDays.map((d) => d.dateStr));

  // Se já existe um snapshot salvo na revisão desta semana, preserva os IDs planejados históricos + novas tarefas planejadas ou concluídas na semana (ex.: via Kanban)
  const snapshotIdSet = new Set(existingReviewSnapshot?.plannedTaskIdsSnapshot || []);

  const plannedTasksForWeek = tasks.filter((t) => {
    const plannedInWeek =
      !!t.plannedDate && weekDateSet.has(t.plannedDate.split('T')[0]);
    const completedInWeek =
      t.status === 'done' &&
      !!t.completedAt &&
      weekDateSet.has(t.completedAt.split('T')[0]);
    return plannedInWeek || completedInWeek || snapshotIdSet.has(t.id);
  });

  const plannedTasksCount =
    existingReviewSnapshot?.plannedTasksCount !== undefined &&
    plannedTasksForWeek.length < existingReviewSnapshot.plannedTasksCount
      ? existingReviewSnapshot.plannedTasksCount
      : plannedTasksForWeek.length;

  const completedPlannedTasks = plannedTasksForWeek.filter((t) => {
    if (t.status !== 'done') return false;
    if (!t.completedAt) return true;
    const completedDateStr = t.completedAt.split('T')[0];
    return completedDateStr <= weekEndDate;
  });

  const completedPlannedTasksCount = Math.max(
    completedPlannedTasks.length,
    existingReviewSnapshot?.completedTasksCount &&
      plannedTasksForWeek.length < (existingReviewSnapshot.plannedTasksCount || 0)
      ? existingReviewSnapshot.completedTasksCount
      : 0
  );

  const pendingTasksInWeek = plannedTasksForWeek.filter((t) => t.status !== 'done');
  const uncompletedTasksCount = Math.max(
    0,
    plannedTasksCount - completedPlannedTasksCount
  );

  const overdueTasksCount = tasks.filter((t) =>
    isTaskOverdue(t.dueDate, t.status)
  ).length;

  const completionRatePercentage =
    plannedTasksCount > 0
      ? Math.min(100, Math.round((completedPlannedTasksCount / plannedTasksCount) * 100))
      : null;

  const plannedVsExecutedRatio =
    plannedTasksCount > 0
      ? Math.min(1, Number((completedPlannedTasksCount / plannedTasksCount).toFixed(2)))
      : 0;

  const plannedMinutesTotal = plannedTasksForWeek.reduce(
    (acc, t) => acc + (t.estimatedMinutes || t.remainingMinutes || 0),
    0
  );

  // Sessões de foco registradas estritamente dentro da semana avaliada
  const weekFocusSessions = focusSessions.filter((s) => {
    const datePart = s.startedAt ? s.startedAt.split('T')[0] : '';
    return weekDateSet.has(datePart);
  });

  const focusMinutesTotal = weekFocusSessions.reduce(
    (acc, s) => acc + (s.actualDurationMinutes || 0),
    0
  );
  const completedFocusSessionsCount = weekFocusSessions.filter(
    (s) => s.completedCycle
  ).length;

  let daysWithPlanningCount = 0;
  let overloadOccurrencesCount = 0;

  for (const wd of weekDays) {
    const bd = calculateDateCapacityBreakdown(
      wd.dateStr,
      wd.dayOfWeek,
      availability,
      commitments,
      tasks,
      false
    );
    if (bd.tasksForDay.length > 0 || plannedTasksForWeek.some((t) => t.plannedDate === wd.dateStr)) {
      daysWithPlanningCount++;
    }
    if (bd.isOverloaded) {
      overloadOccurrencesCount++;
    }
  }

  const recordedBlockReasons = tasks
    .filter((t) => t.blockReason && t.blockReason.trim().length > 0)
    .map((t) => `${t.title}: ${t.blockReason.trim()}`);

  const hasAnyData =
    tasks.length > 0 ||
    focusSessions.length > 0 ||
    !!existingReviewSnapshot;

  return {
    hasAnyData,
    weekStartDate,
    weekEndDate,
    plannedTasksCount,
    completedPlannedTasksCount,
    uncompletedTasksCount,
    overdueTasksCount,
    completionRatePercentage,
    plannedVsExecutedRatio,
    plannedMinutesTotal,
    focusMinutesTotal,
    completedFocusSessionsCount,
    daysWithPlanningCount,
    overloadOccurrencesCount,
    recordedBlockReasons,
    plannedTaskIdsSnapshot: plannedTasksForWeek.map((t) => t.id),
    pendingTasksInWeek,
  };
}

/**
 * Avalia e sincroniza as 5 conquistas discretas do Método PACE baseadas em ações reais (sem ranking ou incentivo a horas extras).
 */
export function evaluateDiscreteAchievements(params: {
  workspaceId: string;
  userId: string;
  tasks: Task[];
  weeklyReviews: WeeklyReview[];
  lessonProgress: LessonProgress[];
  existingAchievements: Achievement[];
}): Achievement[] {
  const now = getLocalNowISO();
  const {
    workspaceId,
    userId,
    tasks,
    weeklyReviews,
    lessonProgress,
    existingAchievements,
  } = params;

  const hasOrganizedTask = tasks.some((t) => t.gutScore !== null);
  const hasPlannedTask = tasks.some((t) => !!t.plannedDate);
  const hasCompletedReview = weeklyReviews.length > 0;
  const completedLessonsCount = lessonProgress.filter((lp) => lp.completed).length;
  const hasCompletedLearningModules = completedLessonsCount >= 1;
  const hasConsistentWeeks =
    hasPlannedTask && hasCompletedReview && (weeklyReviews.length >= 2 || completedLessonsCount >= 2);

  const DEFINITIONS: {
    code: string;
    title: string;
    description: string;
    pacePillar: 'P' | 'A' | 'C' | 'E';
    isUnlocked: boolean;
  }[] = [
    {
      code: 'FIRST_TASK_ORGANIZED',
      title: 'Primeira demanda organizada',
      description: 'Capturou e avaliou uma demanda com Gravidade, Urgência e Tendência na Matriz GUT.',
      pacePillar: 'A',
      isUnlocked: hasOrganizedTask,
    },
    {
      code: 'FIRST_WEEKLY_PLAN',
      title: 'Primeiro planejamento semanal',
      description: 'Alocou demandas na semana respeitando a capacidade planejável e a reserva de imprevistos.',
      pacePillar: 'A',
      isUnlocked: hasPlannedTask,
    },
    {
      code: 'FIRST_REVIEW_COMPLETED',
      title: 'Primeira revisão concluída',
      description: 'Realizou o fechamento semanal analisando entregas, bloqueios e ajustes de rota.',
      pacePillar: 'E',
      isUnlocked: hasCompletedReview,
    },
    {
      code: 'LEARNING_MODULES_COMPLETED',
      title: 'Módulos educacionais concluídos',
      description: 'Estudou e aplicou exercícios práticos da trilha de aprendizagem do Método PACE.',
      pacePillar: 'P',
      isUnlocked: hasCompletedLearningModules,
    },
    {
      code: 'CONSISTENT_WEEKS_PACE',
      title: 'Semanas consistentes com planejamento e revisão',
      description: 'Manteve ciclo contínuo de planejamento realista e revisão semanal sem recorrer a jornadas excessivas.',
      pacePillar: 'E',
      isUnlocked: hasConsistentWeeks,
    },
  ];

  return DEFINITIONS.map((def, idx) => {
    const existing = existingAchievements.find((a) => a.code === def.code);
    const unlockedAt = def.isUnlocked
      ? existing?.unlockedAt || now
      : existing?.unlockedAt || null;

    return {
      id: existing?.id || `ach-${idx + 1}-${def.code.toLowerCase()}`,
      workspaceId,
      userId,
      code: def.code,
      title: def.title,
      description: def.description,
      pacePillar: def.pacePillar,
      unlockedAt,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
  });
}

/**
 * Calcula dinamicamente os indicadores agregados para o Painel do Gestor B2B
 * respeitando estritamente o mínimo de 5 participantes para exibição.
 */
export interface AggregatedB2BManagerMetrics {
  participantCount: number;
  meetsMinimumParticipantsThreshold: boolean; // true somente se participantCount >= 5
  minimumRequiredParticipants: number;
  adherencePercentage: number | null;
  learningTrackParticipationPercentage: number | null;
  weeklyReviewRatePercentage: number | null;
  planFulfillmentBeforeTrainingPercentage: number | null;
  planFulfillmentAfterTrainingPercentage: number | null;
  totalOverloadOccurrences: number | null;
  totalReportedBlocks: number | null;
}

export function calculateAggregatedB2BManagerMetrics(
  memberships: Membership[],
  departmentFilter = 'all'
): AggregatedB2BManagerMetrics {
  const MINIMUM_PARTICIPANTS = 5;

  const eligibleMembers = memberships.filter(
    (m) =>
      m.shareAggregatedCapacity &&
      m.sharedStats &&
      (departmentFilter === 'all' || m.department === departmentFilter)
  );

  const participantCount = eligibleMembers.length;

  if (participantCount < MINIMUM_PARTICIPANTS) {
    return {
      participantCount,
      meetsMinimumParticipantsThreshold: false,
      minimumRequiredParticipants: MINIMUM_PARTICIPANTS,
      adherencePercentage: null,
      learningTrackParticipationPercentage: null,
      weeklyReviewRatePercentage: null,
      planFulfillmentBeforeTrainingPercentage: null,
      planFulfillmentAfterTrainingPercentage: null,
      totalOverloadOccurrences: null,
      totalReportedBlocks: null,
    };
  }

  let sumAdherence = 0;
  let sumModulesPct = 0;
  let countReviews = 0;
  let sumBeforeFulfillment = 0;
  let sumCurrentFulfillment = 0;
  let totalOverload = 0;
  let totalBlocks = 0;

  for (const m of eligibleMembers) {
    const st = m.sharedStats!;
    sumAdherence += st.methodologyAdherencePct;
    sumModulesPct += Math.min(100, Math.round((st.completedModulesCount / 6) * 100));
    if (st.weeklyReviewCompletedThisWeek) countReviews++;
    sumBeforeFulfillment += st.beforeTrainingFulfillmentPct;
    sumCurrentFulfillment += st.currentPlanFulfillmentPct;
    totalOverload += st.overloadOccurrencesThisWeek;
    totalBlocks += st.reportedBlocksThisWeek;
  }

  return {
    participantCount,
    meetsMinimumParticipantsThreshold: true,
    minimumRequiredParticipants: MINIMUM_PARTICIPANTS,
    adherencePercentage: Math.round(sumAdherence / participantCount),
    learningTrackParticipationPercentage: Math.round(sumModulesPct / participantCount),
    weeklyReviewRatePercentage: Math.round((countReviews / participantCount) * 100),
    planFulfillmentBeforeTrainingPercentage: Math.round(
      sumBeforeFulfillment / participantCount
    ),
    planFulfillmentAfterTrainingPercentage: Math.round(
      sumCurrentFulfillment / participantCount
    ),
    totalOverloadOccurrences: totalOverload,
    totalReportedBlocks: totalBlocks,
  };
}

export function generateEducationalDiagnosticGuidance(scores: {
  clarityOfPriorities: 1 | 2 | 3 | 4 | 5;
  planningConsistency: 1 | 2 | 3 | 4 | 5;
  overloadLevel: 1 | 2 | 3 | 4 | 5;
  initiationDifficulty: 1 | 2 | 3 | 4 | 5;
  commitmentTracking: 1 | 2 | 3 | 4 | 5;
}): string[] {
  const guidance: string[] = [];

  if (scores.clarityOfPriorities <= 2) {
    guidance.push(
      'Pilar A (Avaliação): Evite decidir o que fazer no improviso. Capture todas as demandas no Backlog e aplique a Matriz GUT apenas nas 5 principais entregas da semana.'
    );
  }
  if (scores.planningConsistency <= 2) {
    guidance.push(
      'Pilar A (Planejamento): Comece planejando blocos curtos de 60 a 90 minutos do seu dia seguinte, em vez de tentar preencher a semana inteira de uma só vez.'
    );
  }
  if (scores.overloadLevel >= 4) {
    guidance.push(
      'Equilíbrio de Capacidade: Seu nível de sobrecarga percebida está alto. Mantenha pelo menos 20% a 25% de reserva diária para imprevistos e renegocie tarefas com GUT abaixo de 15.'
    );
  }
  if (scores.initiationDifficulty >= 4) {
    guidance.push(
      'Pilar C (Concretização): Para vencer o atrito de início, preencha sempre o campo "Próxima ação concreta" com um passo físico de menos de 10 minutos (ex.: "Abrir planilha e preencher 3 linhas").'
    );
  }
  if (scores.commitmentTracking <= 2) {
    guidance.push(
      'Pilar E (Evolução): Faça uma revisão rápida de 5 minutos ao final do expediente para atualizar o tempo restante das tarefas em andamento.'
    );
  }

  if (guidance.length === 0) {
    guidance.push(
      'Ritmo Consistente: Seus indicadores iniciais mostram boa organização. Utilize a Matriz GUT para proteger seu foco nas entregas de maior alavancagem e preservar seu descanso.'
    );
  }

  return guidance;
}

export function generateRealDataRecommendations(
  tasks: Task[],
  dependencies: TaskDependency[],
  capacity: DailyCapacitySummary,
  latestDiagnostic: DiagnosticResponse | null
): string[] {
  const recs: string[] = [];

  if (tasks.length === 0) {
    recs.push(
      'Seu backlog está vazio. Comece cadastrando suas demandas atuais na barra de captura rápida em "Minhas demandas" para calcular prioridades.'
    );
    return recs;
  }

  const activeTasks = tasks.filter((t) => t.status !== 'done');
  const unscoredCount = activeTasks.filter((t) => t.gutScore === null).length;
  const overdueTasks = activeTasks.filter((t) => isTaskOverdue(t.dueDate, t.status));
  const due24hTasks = activeTasks.filter((t) => isTaskDueWithin24h(t.dueDate, t.status));
  const inProgressTasks = activeTasks.filter((t) => t.status === 'in_progress');
  const blockedTasks = activeTasks.filter((t) => {
    const r = evaluateTaskReadiness(t, tasks, dependencies);
    return r.isBlockedStatus || r.hasUnfinishedDependencies;
  });

  if (capacity.isOverloadedToday) {
    recs.push(
      `Alerta de Capacidade: Você tem ${formatMinutesHuman(capacity.plannedTodayMinutes)} planejados para hoje, excedendo sua capacidade planejável (${formatMinutesHuman(capacity.netAvailableTodayMinutes)}, calculada descontando compromissos fixos e ${capacity.bufferPercentage}% de reserva) em ${formatMinutesHuman(capacity.overloadMinutes)}. Reagende tarefas na aba Planejamento.`
    );
  }

  if (overdueTasks.length > 0) {
    recs.push(
      `Atenção a Prazos: Há ${overdueTasks.length} ${overdueTasks.length === 1 ? 'demanda vencida' : 'demandas vencidas'}. Revise se o prazo deve ser renegociado ou se a tarefa deve assumir o topo do seu próximo ciclo de foco.`
    );
  }

  if (due24hTasks.length > 0) {
    recs.push(
      `Janela de 24h: ${due24hTasks.length} ${due24hTasks.length === 1 ? 'entrega vence' : 'entregas vencem'} nas próximas 24 horas (${due24hTasks.map((t) => t.title).slice(0, 2).join(', ')}).`
    );
  }

  if (inProgressTasks.length > 2) {
    recs.push(
      `Limite WIP (Trabalho em Progresso): Você possui ${inProgressTasks.length} demandas marcadas como "Em andamento" simultaneamente. Utilize o quadro Kanban para manter o foco em até 2 entregas por vez.`
    );
  }

  if (unscoredCount > 0) {
    recs.push(
      `Triagem GUT Pendente: ${unscoredCount} ${unscoredCount === 1 ? 'demanda está classificada' : 'demandas estão classificadas'} como "A priorizar" sem nota GUT. Avalie G, U e T para que entrem na recomendação automática.`
    );
  }

  if (blockedTasks.length > 0) {
    recs.push(
      `Desbloqueio de Fluxo: ${blockedTasks.length} ${blockedTasks.length === 1 ? 'demanda está retida' : 'demandas estão retidas'} por bloqueio ou dependência não concluída.`
    );
  }

  if (recs.length === 0 && latestDiagnostic && latestDiagnostic.educationalGuidance.length > 0) {
    recs.push(latestDiagnostic.educationalGuidance[0]);
  }

  if (recs.length === 0) {
    recs.push(
      'Planejamento equilibrado: Sua carga do dia está dentro da capacidade líquida disponível e não há demandas vencidas.'
    );
  }

  return recs;
}

/**
 * Funções determinísticas do Temporizador Pomodoro / Modo Foco baseadas em timestamps reais (Date.now()).
 * Garantem consistência exata após pausas, retomadas e recarregamentos de página (localStorage).
 */
export function calculateFocusTimerElapsedSeconds(
  activeTimer: ActiveFocusTimerState,
  nowEpochMs: number
): number {
  if (activeTimer.status === 'idle') return 0;
  if (
    activeTimer.status === 'running' &&
    activeTimer.lastResumedAtEpochMs !== null
  ) {
    const deltaSec = Math.max(
      0,
      Math.floor((nowEpochMs - activeTimer.lastResumedAtEpochMs) / 1000)
    );
    return activeTimer.accumulatedElapsedSeconds + deltaSec;
  }
  return activeTimer.accumulatedElapsedSeconds;
}

export function startFocusTimerState(
  activeTimer: ActiveFocusTimerState,
  nowEpochMs: number,
  nowISO: string,
  targetDurationMinutes: number
): ActiveFocusTimerState {
  return {
    ...activeTimer,
    status: 'running',
    startedAtISO: nowISO,
    lastResumedAtEpochMs: nowEpochMs,
    accumulatedElapsedSeconds: 0,
    targetDurationMinutes,
  };
}

export function pauseFocusTimerState(
  activeTimer: ActiveFocusTimerState,
  nowEpochMs: number
): ActiveFocusTimerState {
  if (activeTimer.status !== 'running') return activeTimer;
  const elapsed = calculateFocusTimerElapsedSeconds(activeTimer, nowEpochMs);
  return {
    ...activeTimer,
    status: 'paused',
    lastResumedAtEpochMs: null,
    accumulatedElapsedSeconds: elapsed,
  };
}

export function resumeFocusTimerState(
  activeTimer: ActiveFocusTimerState,
  nowEpochMs: number
): ActiveFocusTimerState {
  if (activeTimer.status !== 'paused') return activeTimer;
  return {
    ...activeTimer,
    status: 'running',
    lastResumedAtEpochMs: nowEpochMs,
  };
}

