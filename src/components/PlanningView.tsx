import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  GripVertical,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import {
  Availability,
  Commitment,
  Task,
  TaskDependency,
} from '../types';
import {
  calculateDateCapacityBreakdown,
  evaluateTaskReadiness,
  generateDeterministicWeeklyPlanSuggestion,
  getGrossMinutesForDayOfWeek,
  getGUTTierInfo,
  sortTasksDeterministic,
  WeeklyPlanSuggestionResult,
} from '../services/gutEngine';
import {
  checkRestHourOverlap,
  formatLocalDateShort,
  formatMinutesHuman,
  getWeekDaysMondayToSunday,
  timeStringToMinutes,
} from '../utils/dateUtils';

interface PlanningViewProps {
  tasks: Task[];
  dependencies: TaskDependency[];
  availability: Availability;
  commitments: Commitment[];
  onAssignTaskToDate: (taskId: string, plannedDate: string | null) => void;
  onApplySuggestedPlan: (allocations: { taskId: string; plannedDate: string }[]) => void;
  onUpdateAvailability: (updated: Availability) => void;
  onAddCommitment: (
    commitment: Omit<Commitment, 'id' | 'createdAt' | 'updatedAt' | 'workspaceId' | 'userId'>
  ) => void;
  onDeleteCommitment: (commitmentId: string) => void;
  onSelectTaskForEdit: (task: Task) => void;
}

const WEEKDAY_ORDER = [
  { dow: 1, short: 'Seg', full: 'Segunda-feira' },
  { dow: 2, short: 'Ter', full: 'Terça-feira' },
  { dow: 3, short: 'Qua', full: 'Quarta-feira' },
  { dow: 4, short: 'Qui', full: 'Quinta-feira' },
  { dow: 5, short: 'Sex', full: 'Sexta-feira' },
  { dow: 6, short: 'Sáb', full: 'Sábado' },
  { dow: 0, short: 'Dom', full: 'Domingo' },
];

export const PlanningView: React.FC<PlanningViewProps> = ({
  tasks,
  dependencies,
  availability,
  commitments,
  onAssignTaskToDate,
  onApplySuggestedPlan,
  onUpdateAvailability,
  onAddCommitment,
  onDeleteCommitment,
  onSelectTaskForEdit,
}) => {
  const [weekOffset, setWeekOffset] = useState<number>(0);
  const [showCapacityConfig, setShowCapacityConfig] = useState<boolean>(false);
  const [showCommitmentModal, setShowCommitmentModal] = useState<boolean>(false);
  const [suggestionPreview, setSuggestionPreview] =
    useState<WeeklyPlanSuggestionResult | null>(null);

  // Estado Drag-and-Drop para o quadro interativo
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null); // dateStr ('YYYY-MM-DD') ou 'unplanned'

  // Estado local para edição de disponibilidade por dia da semana e reserva
  const [dailyMinutesDraft, setDailyMinutesDraft] = useState<Record<number, number>>(() => {
    const map: Record<number, number> = {};
    for (const wd of WEEKDAY_ORDER) {
      map[wd.dow] = getGrossMinutesForDayOfWeek(availability, wd.dow);
    }
    return map;
  });
  const [bufferDraft, setBufferDraft] = useState<number>(
    availability.bufferPercentage ?? 20
  );
  const [restStartDraft, setRestStartDraft] = useState<string>(
    availability.restStartHour || '12:00'
  );
  const [restEndDraft, setRestEndDraft] = useState<string>(
    availability.restEndHour || '13:30'
  );
  const [cutoffDraft, setCutoffDraft] = useState<string>(
    availability.eveningCutoffHour || '18:30'
  );

  // Estado local para novo compromisso fixo
  const [commTitle, setCommTitle] = useState('');
  const [commMode, setCommMode] = useState<'recurring' | 'specific_date'>('recurring');
  const [commDayOfWeek, setCommDayOfWeek] = useState<number>(1);
  const [commDate, setCommDate] = useState<string>('');
  const [commStartTime, setCommStartTime] = useState<string>('09:00');
  const [commEndTime, setCommEndTime] = useState<string>('10:00');
  const [commCategory, setCommCategory] = useState<
    'meeting' | 'class' | 'routine' | 'personal'
  >('meeting');
  const [commError, setCommError] = useState<string>('');

  const weekInfo = useMemo(
    () => getWeekDaysMondayToSunday(weekOffset),
    [weekOffset]
  );

  // Breakdown de capacidade e carga para cada um dos 7 dias (Segunda a Domingo)
  const dayBreakdowns = useMemo(() => {
    return weekInfo.days.map((day) => {
      const bd = calculateDateCapacityBreakdown(
        day.dateStr,
        day.dayOfWeek,
        availability,
        commitments,
        tasks,
        false
      );
      return {
        ...day,
        ...bd,
      };
    });
  }, [weekInfo, availability, commitments, tasks]);

  // Totais consolidados da semana
  const weekTotals = useMemo(() => {
    return dayBreakdowns.reduce(
      (acc, d) => {
        acc.grossMinutes += d.disponibilidadeDiaria;
        acc.commitmentsMinutes += d.compromissosFixos;
        acc.bufferMinutes += d.bufferMinutes;
        acc.planableCapacityMinutes += d.capacidadePlanejavel;
        acc.plannedLoadMinutes += d.cargaPlanejada;
        acc.remainingCapacityMinutes += d.tempoRestanteDisponivel;
        if (d.isOverloaded) acc.overloadedDaysCount += 1;
        return acc;
      },
      {
        grossMinutes: 0,
        commitmentsMinutes: 0,
        bufferMinutes: 0,
        planableCapacityMinutes: 0,
        plannedLoadMinutes: 0,
        remainingCapacityMinutes: 0,
        overloadedDaysCount: 0,
      }
    );
  }, [dayBreakdowns]);

  // Tarefas ainda não planejadas (exibidas na gaveta/coluna lateral)
  const unplannedActiveTasks = useMemo(() => {
    const active = tasks.filter((t) => t.status !== 'done' && !t.plannedDate);
    return sortTasksDeterministic(active, true);
  }, [tasks]);

  // Tarefa atualmente sendo arrastada (para prévia em tempo real da barra de capacidade do dia)
  const draggedTask = useMemo(
    () => (draggedTaskId ? tasks.find((t) => t.id === draggedTaskId) || null : null),
    [draggedTaskId, tasks]
  );

  const handleOpenCapacityConfig = () => {
    const map: Record<number, number> = {};
    for (const wd of WEEKDAY_ORDER) {
      map[wd.dow] = getGrossMinutesForDayOfWeek(availability, wd.dow);
    }
    setDailyMinutesDraft(map);
    setBufferDraft(availability.bufferPercentage ?? 20);
    setRestStartDraft(availability.restStartHour || '12:00');
    setRestEndDraft(availability.restEndHour || '13:30');
    setCutoffDraft(availability.eveningCutoffHour || '18:30');
    setShowCapacityConfig(true);
  };

  const handleSaveCapacityConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const activeDows = Object.entries(dailyMinutesDraft)
      .filter(([, mins]) => mins > 0)
      .map(([dow]) => Number(dow));

    const maxDaily = Math.max(...Object.values(dailyMinutesDraft), 0);

    onUpdateAvailability({
      ...availability,
      availableDaysOfWeek: activeDows,
      dailyGrossMinutes: maxDaily,
      dailyMinutesByDay: dailyMinutesDraft,
      bufferPercentage: bufferDraft,
      restStartHour: restStartDraft,
      restEndHour: restEndDraft,
      eveningCutoffHour: cutoffDraft,
    });
    setShowCapacityConfig(false);
  };

  const handleCreateCommitment = (e: React.FormEvent) => {
    e.preventDefault();
    setCommError('');
    if (!commTitle.trim()) {
      setCommError('Informe o título do compromisso fixo.');
      return;
    }

    const startMin = timeStringToMinutes(commStartTime);
    const endMin = timeStringToMinutes(commEndTime);
    if (endMin <= startMin) {
      setCommError('O horário de término deve ser posterior ao horário de início.');
      return;
    }

    const overlap = checkRestHourOverlap(
      commStartTime,
      commEndTime,
      availability.restStartHour,
      availability.restEndHour,
      availability.eveningCutoffHour
    );

    if (overlap.hasOverlap) {
      setCommError(
        `Horário inválido: ${overlap.reason} O Método PACE protege seus períodos de descanso.`
      );
      return;
    }

    const durationMinutes = endMin - startMin;
    let targetDow = commDayOfWeek;
    if (commMode === 'specific_date') {
      if (!commDate) {
        setCommError('Selecione a data do compromisso.');
        return;
      }
      const [y, m, d] = commDate.split('-').map(Number);
      targetDow = new Date(y, m - 1, d, 12, 0, 0).getDay();
    }

    onAddCommitment({
      title: commTitle.trim(),
      dayOfWeek: targetDow,
      date: commMode === 'specific_date' ? commDate : undefined,
      isRecurring: commMode === 'recurring',
      startTime: commStartTime,
      endTime: commEndTime,
      durationMinutes,
      category: commCategory,
    });

    setCommTitle('');
    setShowCommitmentModal(false);
  };

  const handleGenerateSuggestion = () => {
    const result = generateDeterministicWeeklyPlanSuggestion(
      weekInfo.days,
      availability,
      commitments,
      tasks,
      dependencies
    );
    setSuggestionPreview(result);
  };

  const handleConfirmSuggestion = () => {
    if (!suggestionPreview) return;
    onApplySuggestedPlan(
      suggestionPreview.allocations.map((a) => ({
        taskId: a.task.id,
        plannedDate: a.suggestedDateStr,
      }))
    );
    setSuggestionPreview(null);
  };

  // Handlers de Drag and Drop entre a gaveta "Não planejadas" e as colunas dos dias
  const handleDragStartTask = (e: React.DragEvent, taskId: string) => {
    setDraggedTaskId(taskId);
    e.dataTransfer.setData('text/plain', taskId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEndTask = () => {
    setDraggedTaskId(null);
    setDragOverTarget(null);
  };

  const handleDropOnTarget = (
    e: React.DragEvent,
    targetDateStr: string | null
  ) => {
    e.preventDefault();
    const taskId = draggedTaskId || e.dataTransfer.getData('text/plain');
    setDraggedTaskId(null);
    setDragOverTarget(null);
    if (!taskId) return;
    onAssignTaskToDate(taskId, targetDateStr);
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Cabeçalho e Controles da Semana */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white">
            Planejamento semanal
          </h1>
          <p className="text-xs text-[#94A39E] mt-0.5 tabular-nums">
            Semana de {formatLocalDateShort(weekInfo.monday)} a{' '}
            {formatLocalDateShort(weekInfo.sunday)} · Arraste demandas para os dias ou use a sugestão determinística.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Navegação entre semanas */}
          <div className="flex items-center bg-[#16191B] border border-white/10 rounded-lg p-1">
            <button
              type="button"
              onClick={() => setWeekOffset((prev) => prev - 1)}
              className="px-2.5 py-1 rounded-md text-xs text-[#A7B8B2] hover:text-white hover:bg-[#1C2023] transition-colors flex items-center gap-1 cursor-pointer"
              title="Semana anterior"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Anterior</span>
            </button>
            <button
              type="button"
              onClick={() => setWeekOffset(0)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                weekOffset === 0
                  ? 'bg-[#1C2023] text-white'
                  : 'text-[#94A39E] hover:text-white'
              }`}
            >
              Atual
            </button>
            <button
              type="button"
              onClick={() => setWeekOffset((prev) => prev + 1)}
              className="px-2.5 py-1 rounded-md text-xs text-[#A7B8B2] hover:text-white hover:bg-[#1C2023] transition-colors flex items-center gap-1 cursor-pointer"
              title="Próxima semana"
            >
              <span>Próxima</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenCapacityConfig}
            className="px-3 py-1.5 rounded-lg bg-[#1C2023] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#D1DDD8] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5 text-[#398B80]" />
            <span>Disponibilidade ({availability.bufferPercentage}% reserva)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCommError('');
              setCommDate(weekInfo.days[0].dateStr);
              setShowCommitmentModal(true);
            }}
            className="px-3 py-1.5 rounded-lg bg-[#1C2023] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#D1DDD8] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5 text-[#398B80]" />
            <span>+ Compromisso fixo</span>
          </button>

          <button
            type="button"
            onClick={handleGenerateSuggestion}
            className="px-3.5 py-1.5 rounded-lg bg-[#164E48] hover:bg-[#1e665e] border border-[#398B80]/50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#D2F0AC]" />
            <span>Sugerir planejamento</span>
          </button>
        </div>
      </div>

      {/* Bloco de Capacidade e Quadro Semanal Drag-and-Drop (Tour Passo 4) */}
      <div data-tour="step-4-planning-capacity-board" className="space-y-4">
      {/* Resumo Compacto da Capacidade Semanal */}
      <section className="bg-[#16191B] border border-white/10 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-6 tabular-nums">
          <div>
            <span className="text-[#94A39E]">Disponibilidade bruta:</span>{' '}
            <span className="font-semibold text-white">
              {weekTotals.grossMinutes > 0
                ? formatMinutesHuman(weekTotals.grossMinutes)
                : 'Sem dados'}
            </span>
          </div>
          <div>
            <span className="text-[#94A39E]">Compromissos fixos:</span>{' '}
            <span className="font-semibold text-white">
              {formatMinutesHuman(weekTotals.commitmentsMinutes)}
            </span>
          </div>
          <div>
            <span className="text-[#94A39E]">Capacidade planejável:</span>{' '}
            <span className="font-semibold text-[#398B80]">
              {weekTotals.grossMinutes > 0
                ? formatMinutesHuman(weekTotals.planableCapacityMinutes)
                : 'Sem dados'}
            </span>
          </div>
          <div>
            <span className="text-[#94A39E]">Carga planejada:</span>{' '}
            <span
              className={`font-semibold ${
                weekTotals.plannedLoadMinutes > weekTotals.planableCapacityMinutes &&
                weekTotals.plannedLoadMinutes > 0
                  ? 'text-red-400'
                  : 'text-[#ECEFED]'
              }`}
            >
              {formatMinutesHuman(weekTotals.plannedLoadMinutes)}
            </span>
          </div>
          <div>
            <span className="text-[#94A39E]">Livre na semana:</span>{' '}
            <span className="font-semibold text-white">
              {weekTotals.grossMinutes > 0
                ? formatMinutesHuman(weekTotals.remainingCapacityMinutes)
                : 'Sem dados'}
            </span>
          </div>
        </div>

        <div className="text-[11px] text-[#7C8C87] tabular-nums">
          Descanso protegido: {availability.restStartHour}–{availability.restEndHour} · Limite{' '}
          {availability.eveningCutoffHour}
        </div>
      </section>

      {/* QUADRO INTERATIVO DRAG-AND-DROP: Gaveta Lateral "Não Planejadas" + 7 Colunas dos Dias */}
      <section className="flex flex-col xl:flex-row gap-4 items-stretch">
        {/* Gaveta / Coluna Lateral: Tarefas Não Planejadas */}
        <aside
          onDragOver={(e) => {
            e.preventDefault();
            if (dragOverTarget !== 'unplanned') setDragOverTarget('unplanned');
          }}
          onDragLeave={() => {
            if (dragOverTarget === 'unplanned') setDragOverTarget(null);
          }}
          onDrop={(e) => handleDropOnTarget(e, null)}
          className={`w-full xl:w-72 shrink-0 rounded-xl bg-[#16191B] border p-4 flex flex-col justify-between transition-colors ${
            dragOverTarget === 'unplanned'
              ? 'border-[#398B80] bg-[#1C2023]/70'
              : 'border-white/10'
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-white/10">
              <div>
                <h2 className="font-display text-sm font-semibold text-white">
                  Não planejadas
                </h2>
                <p className="text-[11px] text-[#94A39E]">
                  Arraste para um dia da semana
                </p>
              </div>
              <span className="px-2 py-0.5 rounded bg-[#1C2023] text-xs font-medium text-[#D1DDD8] tabular-nums">
                {unplannedActiveTasks.length}
              </span>
            </div>

            {unplannedActiveTasks.length === 0 ? (
              <div className="py-10 px-3 text-center text-xs text-[#7C8C87] border border-dashed border-white/10 rounded-lg">
                {tasks.length === 0
                  ? 'Sem dados — Nenhuma demanda cadastrada.'
                  : 'Todas as demandas abertas já estão alocadas. Arraste um cartão para cá se quiser remover do dia.'}
              </div>
            ) : (
              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                {unplannedActiveTasks.map((t) => {
                  const tier = getGUTTierInfo(t.gutScore);
                  const readiness = evaluateTaskReadiness(t, tasks, dependencies);
                  return (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={(e) => handleDragStartTask(e, t.id)}
                      onDragEnd={handleDragEndTask}
                      className="group p-3 rounded-lg bg-[#0F1112] border border-white/10 hover:border-white/25 transition-colors cursor-grab active:cursor-grabbing space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div
                          onClick={() => onSelectTaskForEdit(t)}
                          className="text-xs font-medium text-[#ECEFED] hover:text-[#D2F0AC] cursor-pointer leading-snug flex-1"
                        >
                          {t.title}
                        </div>
                        <GripVertical className="w-3.5 h-3.5 text-[#7C8C87] opacity-60 group-hover:opacity-100 shrink-0 mt-0.5" />
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#94A39E] tabular-nums">
                        <span>
                          {t.gutScore !== null
                            ? `${tier.label} · ${t.gutScore}`
                            : 'A priorizar'}
                        </span>
                        <span>{formatMinutesHuman(t.remainingMinutes)}</span>
                      </div>

                      {!readiness.isReadyForExecution && (
                        <div className="text-[10px] text-amber-300/90 truncate">
                          {readiness.readinessLabel}
                        </div>
                      )}

                      {/* Menu rápido de seleção de dia (Acessibilidade / Mobile) */}
                      <div className="pt-1.5 border-t border-white/10">
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              onAssignTaskToDate(t.id, e.target.value);
                            }
                          }}
                          className="w-full bg-[#16191B] border border-white/10 rounded px-2 py-1 text-[11px] text-[#D1DDD8] focus:outline-none"
                          aria-label={`Alocar ${t.title} em um dia da semana`}
                        >
                          <option value="">Alocar no dia...</option>
                          {weekInfo.days.map((wd) => (
                            <option key={wd.dateStr} value={wd.dateStr}>
                              {wd.shortName} ({wd.dayMonthLabel})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Quadro Visual Interativo de 7 Colunas (Segunda a Domingo) */}
        <div className="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7 gap-3 items-stretch">
          {dayBreakdowns.map((day) => {
            const isHoveredDropTarget = dragOverTarget === day.dateStr;

            // Se o usuário está arrastando uma tarefa sobre este dia e ela ainda não pertence a este dia,
            // calculamos em tempo real a carga projetada para atualizar a barra de capacidade ao vivo
            const previewAddedMinutes =
              isHoveredDropTarget &&
              draggedTask &&
              draggedTask.plannedDate !== day.dateStr
                ? draggedTask.remainingMinutes ?? draggedTask.estimatedMinutes ?? 30
                : 0;

            const effectivePlannedLoad = day.cargaPlanejada + previewAddedMinutes;
            const effectiveIsOverloaded =
              effectivePlannedLoad > day.capacidadePlanejavel &&
              effectivePlannedLoad > 0;
            const effectiveOverloadMinutes = effectiveIsOverloaded
              ? effectivePlannedLoad - day.capacidadePlanejavel
              : 0;

            const utilizationPct =
              day.capacidadePlanejavel > 0
                ? Math.min(
                    100,
                    Math.round((effectivePlannedLoad / day.capacidadePlanejavel) * 100)
                  )
                : effectivePlannedLoad > 0
                ? 100
                : 0;

            return (
              <div
                key={day.dateStr}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverTarget !== day.dateStr) setDragOverTarget(day.dateStr);
                }}
                onDragLeave={() => {
                  if (dragOverTarget === day.dateStr) setDragOverTarget(null);
                }}
                onDrop={(e) => handleDropOnTarget(e, day.dateStr)}
                className={`rounded-xl p-3.5 bg-[#16191B] border flex flex-col justify-between transition-colors min-h-[380px] ${
                  isHoveredDropTarget
                    ? effectiveIsOverloaded
                      ? 'border-red-400 bg-[#1C2023]'
                      : 'border-[#398B80] bg-[#1C2023]'
                    : effectiveIsOverloaded
                    ? 'border-red-500/40'
                    : day.isToday
                    ? 'border-[#398B80]/60'
                    : 'border-white/10'
                }`}
              >
                <div className="space-y-3">
                  {/* Cabeçalho do Dia + Barra de Progresso de Capacidade em Tempo Real */}
                  <div className="space-y-2 pb-2.5 border-b border-white/10">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="font-display font-semibold text-sm text-white">
                          {day.shortName}
                        </span>
                        <span className="text-xs text-[#94A39E] tabular-nums">
                          {day.dayMonthLabel}
                        </span>
                        {day.isToday && (
                          <span className="text-[10px] font-medium text-[#D2F0AC] ml-0.5">
                            Hoje
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-medium tabular-nums ${
                          effectiveIsOverloaded ? 'text-red-400' : 'text-[#94A39E]'
                        }`}
                      >
                        {formatMinutesHuman(effectivePlannedLoad)} /{' '}
                        {formatMinutesHuman(day.capacidadePlanejavel)}
                      </span>
                    </div>

                    {/* Barra de progresso da capacidade diária atualizada em tempo real */}
                    <div className="w-full h-1.5 bg-[#0F1112] rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-150 ${
                          effectiveIsOverloaded
                            ? 'bg-red-500'
                            : utilizationPct >= 85
                            ? 'bg-[#D2F0AC]'
                            : 'bg-[#398B80]'
                        }`}
                        style={{ width: `${utilizationPct}%` }}
                      />
                    </div>

                    {/* Alerta discreto de excesso de capacidade */}
                    {effectiveIsOverloaded ? (
                      <div className="text-[11px] text-red-300 flex items-center gap-1 tabular-nums">
                        <AlertTriangle className="w-3 h-3 text-red-400 shrink-0" />
                        <span>
                          +{formatMinutesHuman(effectiveOverloadMinutes)} acima da capacidade
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between text-[11px] text-[#7C8C87] tabular-nums">
                        <span>
                          Livre:{' '}
                          {formatMinutesHuman(
                            Math.max(0, day.capacidadePlanejavel - effectivePlannedLoad)
                          )}
                        </span>
                        {day.compromissosFixos > 0 && (
                          <span>Fixos: {formatMinutesHuman(day.compromissosFixos)}</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Compromissos Fixos do Dia (Compactos) */}
                  {day.commitmentsForDay.length > 0 && (
                    <div className="space-y-1">
                      {day.commitmentsForDay.map((c) => (
                        <div
                          key={c.id}
                          className="px-2.5 py-1.5 rounded-lg bg-[#1C2023]/60 border border-white/10 text-[11px] flex items-center justify-between gap-1"
                        >
                          <div className="min-w-0">
                            <div className="text-[#D1DDD8] font-medium truncate">
                              {c.title}
                            </div>
                            <div className="text-[10px] text-[#7C8C87] tabular-nums">
                              {c.startTime}–{c.endTime} ({c.durationMinutes}m)
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteCommitment(c.id)}
                            title="Remover compromisso fixo"
                            className="text-[#7C8C87] hover:text-red-400 p-0.5 shrink-0 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Cartões de Tarefas Planejadas no Dia (Draggables) */}
                  <div className="space-y-2">
                    {day.tasksForDay.length === 0 ? (
                      <div className="py-8 text-center text-[11px] text-[#7C8C87] border border-dashed border-white/10 rounded-lg">
                        Arraste demandas para {day.shortName}
                      </div>
                    ) : (
                      day.tasksForDay.map((t) => {
                        const tier = getGUTTierInfo(t.gutScore);
                        return (
                          <div
                            key={t.id}
                            draggable
                            onDragStart={(e) => handleDragStartTask(e, t.id)}
                            onDragEnd={handleDragEndTask}
                            className="group p-2.5 rounded-lg bg-[#0F1112] border border-white/10 hover:border-white/25 space-y-1.5 transition-colors cursor-grab active:cursor-grabbing"
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <div
                                onClick={() => onSelectTaskForEdit(t)}
                                className="text-xs font-medium text-[#ECEFED] hover:text-[#D2F0AC] cursor-pointer line-clamp-2 flex-1"
                              >
                                {t.title}
                              </div>
                              <button
                                type="button"
                                onClick={() => onAssignTaskToDate(t.id, null)}
                                title="Mover de volta para Não planejadas"
                                className="text-[#7C8C87] hover:text-white opacity-0 group-hover:opacity-100 transition-opacity p-0.5 shrink-0 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>

                            <div className="flex items-center justify-between gap-1 text-[11px] text-[#94A39E] tabular-nums">
                              <span>
                                {t.gutScore !== null
                                  ? `${tier.label} · ${t.gutScore}`
                                  : 'A priorizar'}
                              </span>
                              <span>{formatMinutesHuman(t.remainingMinutes)}</span>
                            </div>

                            {/* Seletor rápido de dia para acessibilidade/mobile */}
                            <div className="pt-1 border-t border-white/10 flex items-center justify-between gap-1">
                              <select
                                value={day.dateStr}
                                onChange={(e) => {
                                  const newDate = e.target.value;
                                  onAssignTaskToDate(
                                    t.id,
                                    newDate === 'unplanned' ? null : newDate
                                  );
                                }}
                                className="w-full bg-[#16191B] border border-white/10 rounded px-1.5 py-0.5 text-[10px] text-[#94A39E] focus:text-white focus:outline-none"
                                aria-label="Mover demanda para outro dia"
                              >
                                {weekInfo.days.map((wd) => (
                                  <option key={wd.dateStr} value={wd.dateStr}>
                                    {wd.shortName} ({wd.dayMonthLabel})
                                  </option>
                                ))}
                                <option value="unplanned">Não planejada</option>
                              </select>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      </div>

      {/* Modal: Configurar Disponibilidade Diária por Dia da Semana e Reserva */}
      {showCapacityConfig && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#16191B] border border-white/10 rounded-xl max-w-2xl w-full overflow-hidden my-8">
            <div className="px-6 py-4 bg-[#16191B] border-b border-white/10 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Disponibilidade diária e reserva para imprevistos
                </h3>
                <p className="text-xs text-[#94A39E] mt-0.5">
                  Configure os minutos disponíveis em cada dia e o percentual protegido para imprevistos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCapacityConfig(false)}
                className="p-1.5 rounded-lg text-[#94A39E] hover:text-white hover:bg-[#1C2023] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCapacityConfig} className="p-6 space-y-5">
              <div>
                <label className="block text-xs font-medium text-[#A7B8B2] mb-2">
                  Disponibilidade bruta por dia da semana (em minutos)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                  {WEEKDAY_ORDER.map((wd) => {
                    const mins = dailyMinutesDraft[wd.dow] ?? 0;
                    return (
                      <div
                        key={wd.dow}
                        className="p-2.5 rounded-lg bg-[#0F1112] border border-white/10 space-y-1.5"
                      >
                        <div className="text-xs font-medium text-white">{wd.short}</div>
                        <input
                          type="number"
                          min={0}
                          max={720}
                          step={15}
                          value={mins}
                          onChange={(e) =>
                            setDailyMinutesDraft((prev) => ({
                              ...prev,
                              [wd.dow]: Math.max(0, parseInt(e.target.value, 10) || 0),
                            }))
                          }
                          className="w-full px-2 py-1 rounded bg-[#16191B] border border-white/10 tabular-nums text-xs text-white focus:border-[#398B80] focus:outline-none"
                        />
                        <div className="text-[10px] text-[#7C8C87] tabular-nums">
                          {formatMinutesHuman(mins)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[#0F1112] border border-white/10 rounded-lg p-4">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-white">
                    Reserva para imprevistos (recomendado: 20%)
                  </label>
                  <span className="text-sm font-semibold text-[#D2F0AC] tabular-nums">
                    {bufferDraft}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={5}
                  value={bufferDraft}
                  onChange={(e) => setBufferDraft(parseInt(e.target.value, 10))}
                  className="w-full accent-[#398B80] cursor-pointer"
                />
                <p className="text-[11px] text-[#94A39E] mt-1 tabular-nums">
                  Capacidade planejável = Math.max(0, disponibilidadeDiaria - compromissosFixos) × (1 -{' '}
                  {bufferDraft / 100})
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                    Início do descanso
                  </label>
                  <input
                    type="time"
                    value={restStartDraft}
                    onChange={(e) => setRestStartDraft(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                    Fim do descanso
                  </label>
                  <input
                    type="time"
                    value={restEndDraft}
                    onChange={(e) => setRestEndDraft(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                    Limite do expediente
                  </label>
                  <input
                    type="time"
                    value={cutoffDraft}
                    onChange={(e) => setCutoffDraft(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowCapacityConfig(false)}
                  className="px-4 py-2 rounded-lg bg-[#1C2023] text-xs font-medium text-[#D1DDD8] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#164E48] hover:bg-[#1e665e] border border-[#398B80]/50 text-white text-xs font-semibold cursor-pointer"
                >
                  Salvar disponibilidade
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Cadastrar Compromisso Fixo */}
      {showCommitmentModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#16191B] border border-white/10 rounded-xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 bg-[#16191B] border-b border-white/10 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-white">
                Novo compromisso fixo
              </h3>
              <button
                type="button"
                onClick={() => setShowCommitmentModal(false)}
                className="p-1.5 rounded-lg text-[#94A39E] hover:text-white hover:bg-[#1C2023] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCommitment} className="p-6 space-y-4">
              {commError && (
                <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/30 text-xs text-red-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{commError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                  Título do compromisso *
                </label>
                <input
                  type="text"
                  value={commTitle}
                  onChange={(e) => setCommTitle(e.target.value)}
                  placeholder="Ex.: Reunião semanal de alinhamento / Aula"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs text-white focus:border-[#398B80] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                    Recorrência
                  </label>
                  <select
                    value={commMode}
                    onChange={(e) =>
                      setCommMode(e.target.value as 'recurring' | 'specific_date')
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs text-white"
                  >
                    <option value="recurring">Semanal (dia fixo)</option>
                    <option value="specific_date">Data específica</option>
                  </select>
                </div>

                {commMode === 'recurring' ? (
                  <div>
                    <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                      Dia da semana
                    </label>
                    <select
                      value={commDayOfWeek}
                      onChange={(e) => setCommDayOfWeek(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs text-white"
                    >
                      {WEEKDAY_ORDER.map((wd) => (
                        <option key={wd.dow} value={wd.dow}>
                          {wd.full}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                      Data
                    </label>
                    <input
                      type="date"
                      value={commDate}
                      onChange={(e) => setCommDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                    Início
                  </label>
                  <input
                    type="time"
                    value={commStartTime}
                    onChange={(e) => setCommStartTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                    Término
                  </label>
                  <input
                    type="time"
                    value={commEndTime}
                    onChange={(e) => setCommEndTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                    Categoria
                  </label>
                  <select
                    value={commCategory}
                    onChange={(e) =>
                      setCommCategory(
                        e.target.value as 'meeting' | 'class' | 'routine' | 'personal'
                      )
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs text-white"
                  >
                    <option value="meeting">Reunião</option>
                    <option value="class">Aula / Estudo</option>
                    <option value="routine">Rotina</option>
                    <option value="personal">Pessoal</option>
                  </select>
                </div>
              </div>

              <div className="text-[11px] text-[#94A39E] bg-[#0F1112] border border-white/10 rounded-lg p-3 tabular-nums">
                Horários de descanso protegidos: {availability.restStartHour} às{' '}
                {availability.restEndHour} e após {availability.eveningCutoffHour}.
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowCommitmentModal(false)}
                  className="px-4 py-2 rounded-lg bg-[#1C2023] text-xs font-medium text-[#D1DDD8] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#164E48] hover:bg-[#1e665e] border border-[#398B80]/50 text-white text-xs font-semibold cursor-pointer"
                >
                  Adicionar compromisso
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Prévia Determinística de "Sugerir Planejamento" */}
      {suggestionPreview && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#16191B] border border-white/10 rounded-xl max-w-4xl w-full overflow-hidden my-8">
            <div className="px-6 py-4 bg-[#16191B] border-b border-white/10 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Sugestão determinística de distribuição semanal
                </h3>
                <p className="text-xs text-[#94A39E] mt-0.5">
                  Respeita prazos, GUT, dependências e capacidade líquida sem dividir tarefas sem sua autorização.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSuggestionPreview(null)}
                className="p-1.5 rounded-lg text-[#94A39E] hover:text-white hover:bg-[#1C2023] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
              {/* Resumo de Ocupação por Dia após a Sugestão */}
              <div>
                <h4 className="text-xs font-medium text-[#A7B8B2] mb-2.5">
                  Projeção de capacidade por dia da semana
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                  {suggestionPreview.daysPreview.map((dp) => (
                    <div
                      key={dp.dateStr}
                      className="p-2.5 rounded-lg bg-[#0F1112] border border-white/10 text-xs tabular-nums"
                    >
                      <div className="font-semibold text-white">
                        {dp.shortName} ({dp.dayMonthLabel})
                      </div>
                      <div className="text-[11px] text-[#94A39E] mt-1">
                        Cap.: {formatMinutesHuman(dp.capacidadePlanejavel)}
                      </div>
                      <div className="text-[11px] text-[#D2F0AC]">
                        Final: {formatMinutesHuman(dp.finalLoad)}
                      </div>
                      <div className="text-[10px] text-[#7C8C87]">
                        Livre: {formatMinutesHuman(dp.remainingAfterSuggestion)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Lista de Tarefas Alocadas na Sugestão */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold text-white">
                  Demandas sugeridas para alocação ({suggestionPreview.allocations.length})
                </h4>

                {suggestionPreview.allocations.length === 0 ? (
                  <div className="p-4 rounded-lg bg-[#0F1112] border border-white/10 text-xs text-[#94A39E]">
                    Nenhuma demanda elegível pôde ser alocada automaticamente na capacidade disponível desta semana.
                  </div>
                ) : (
                  <div className="divide-y divide-white/10 bg-[#0F1112] border border-white/10 rounded-lg">
                    {suggestionPreview.allocations.map((item) => (
                      <div
                        key={item.task.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="text-xs font-medium text-white">
                            {item.task.title}
                          </div>
                          <div className="text-[11px] text-[#94A39E]">
                            {item.reason}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className="text-xs text-[#94A39E]">
                            {formatMinutesHuman(item.taskMinutes)}
                          </span>
                          <span className="px-2.5 py-1 rounded bg-[#164E48] text-[#D2F0AC] text-xs font-medium">
                            → {item.dayLabel}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tarefas que Não Couberam na Semana */}
              {suggestionPreview.unallocated.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <h4 className="text-xs font-semibold text-amber-300">
                      Demandas que excedem a capacidade da semana ({suggestionPreview.unallocated.length})
                    </h4>
                  </div>

                  <div className="space-y-2">
                    {suggestionPreview.unallocated.map((u) => (
                      <div
                        key={u.task.id}
                        className="p-3.5 rounded-lg bg-amber-950/20 border border-amber-500/30 space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-white">{u.task.title}</span>
                          <span className="tabular-nums text-amber-300">
                            {formatMinutesHuman(u.taskMinutes)}
                          </span>
                        </div>
                        <p className="text-[11px] text-amber-200/90">{u.reason}</p>
                        <p className="text-[11px] text-[#D2F0AC]">{u.actionableAdvice}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-[#16191B] border-t border-white/10 flex items-center justify-between gap-3">
              <div className="text-[11px] text-[#94A39E]">
                Compromissos fixos e tarefas já planejadas são integralmente preservados.
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setSuggestionPreview(null)}
                  className="px-4 py-2 rounded-lg bg-[#1C2023] text-xs font-medium text-[#D1DDD8] cursor-pointer"
                >
                  Fechar
                </button>
                {suggestionPreview.allocations.length > 0 && (
                  <button
                    type="button"
                    onClick={handleConfirmSuggestion}
                    className="px-5 py-2 rounded-lg bg-[#164E48] hover:bg-[#1e665e] border border-[#398B80]/50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 text-[#D2F0AC]" />
                    <span>Aplicar planejamento sugerido</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
