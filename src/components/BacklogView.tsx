import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  Flame,
  GripVertical,
  HelpCircle,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Goal,
  GUTTier,
  GUTValue,
  Task,
  TaskDependency,
  TaskStatus,
} from '../types';
import {
  calculateDeterministicGUT,
  evaluateTaskReadiness,
  getGUTTierInfo,
  sortTasksDeterministic,
} from '../services/gutEngine';
import {
  addDaysToLocalDateString,
  formatLocalDateShort,
  formatMinutesHuman,
  getLocalTodayDateString,
  isTaskOverdue,
} from '../utils/dateUtils';

interface BacklogViewProps {
  tasks: Task[];
  goals: Goal[];
  dependencies: TaskDependency[];
  onQuickCreateTask: (title: string) => void;
  onOpenDetailedNewTask: () => void;
  onSelectTaskForEdit: (task: Task) => void;
  onToggleTaskDone: (taskId: string) => void;
  onReorderManual: (reorderedActiveTaskIds: string[], movedTaskId: string) => void;
  onResetManualPriorities: () => void;
  onPrioritizeTaskToday: (taskId: string) => void;
  onRenegotiateTaskDueDate: (taskId: string, newDueDate: string) => void;
  onReclassifyTaskGUT: (
    taskId: string,
    gravity: GUTValue,
    urgency: GUTValue,
    tendency: GUTValue
  ) => void;
}

type SortCriterion =
  | 'recommended_pace'
  | 'strict_gut_auto'
  | 'due_date'
  | 'goal'
  | 'status';

type QuickHighlightFilter =
  | 'all'
  | 'ready'
  | 'overdue'
  | 'due_24h'
  | 'blocked'
  | 'unscored';

export const BacklogView: React.FC<BacklogViewProps> = ({
  tasks,
  goals,
  dependencies,
  onQuickCreateTask,
  onOpenDetailedNewTask,
  onSelectTaskForEdit,
  onToggleTaskDone,
  onReorderManual,
  onResetManualPriorities,
  onPrioritizeTaskToday,
  onRenegotiateTaskDueDate,
  onReclassifyTaskGUT,
}) => {
  const [quickTitle, setQuickTitle] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all_active');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [goalFilter, setGoalFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortCriterion>('recommended_pace');
  const [highlightFilter, setHighlightFilter] = useState<QuickHighlightFilter>('all');
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);
  const [showGutLegend, setShowGutLegend] = useState(false);

  // Estados rápidos para decisão em tarefas vencidas
  const [renegotiatingTaskId, setRenegotiatingTaskId] = useState<string | null>(null);
  const [renegotiateDateDraft, setRenegotiateDateDraft] = useState<string>('');
  const [reclassifyingTaskId, setReclassifyingTaskId] = useState<string | null>(null);
  const [gutDraft, setGutDraft] = useState<{
    g: GUTValue;
    u: GUTValue;
    t: GUTValue;
  }>({ g: 3, u: 3, t: 3 });

  const todayStr = getLocalTodayDateString();

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed) return;
    onQuickCreateTask(trimmed);
    setQuickTitle('');
  };

  // Tarefas vencidas não concluídas para o painel de decisão crítica no topo
  const overdueTasks = useMemo(() => {
    const activeOverdue = tasks.filter(
      (t) => t.status !== 'done' && isTaskOverdue(t.dueDate, t.status)
    );
    return sortTasksDeterministic(activeOverdue, true);
  }, [tasks]);

  // Contadores discretos de filtro
  const counters = useMemo(() => {
    const active = tasks.filter((t) => t.status !== 'done');
    let overdue = 0;
    let due24h = 0;
    let blockedOrDep = 0;
    let unscored = 0;
    let ready = 0;

    for (const t of active) {
      const r = evaluateTaskReadiness(t, tasks, dependencies);
      if (r.isOverdue) overdue++;
      if (!r.isOverdue && r.isDueWithin24h) due24h++;
      if (r.isBlockedStatus || r.hasUnfinishedDependencies) blockedOrDep++;
      if (r.isUnscored) unscored++;
      if (r.isReadyForExecution) ready++;
    }

    const hasManualOverrides = active.some((t) => t.isManualPriority);

    return {
      totalActive: active.length,
      overdue,
      due24h,
      blockedOrDep,
      unscored,
      ready,
      hasManualOverrides,
    };
  }, [tasks, dependencies]);

  // Filtragem e Ordenação Determinística
  const filteredAndSortedTasks = useMemo(() => {
    let list = [...tasks];

    if (highlightFilter !== 'all') {
      list = list.filter((t) => {
        if (t.status === 'done') return false;
        const r = evaluateTaskReadiness(t, tasks, dependencies);
        if (highlightFilter === 'ready') return r.isReadyForExecution;
        if (highlightFilter === 'overdue') return r.isOverdue;
        if (highlightFilter === 'due_24h') return !r.isOverdue && r.isDueWithin24h;
        if (highlightFilter === 'blocked')
          return r.isBlockedStatus || r.hasUnfinishedDependencies;
        if (highlightFilter === 'unscored') return r.isUnscored;
        return true;
      });
    }

    if (statusFilter === 'all_active') {
      list = list.filter((t) => t.status !== 'done');
    } else if (statusFilter !== 'all') {
      list = list.filter((t) => t.status === statusFilter);
    }

    if (tierFilter !== 'all') {
      list = list.filter((t) => getGUTTierInfo(t.gutScore).tier === (tierFilter as GUTTier));
    }

    if (goalFilter !== 'all') {
      if (goalFilter === 'none') {
        list = list.filter((t) => !t.goalId);
      } else {
        list = list.filter((t) => t.goalId === goalFilter);
      }
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.nextAction.toLowerCase().includes(q)
      );
    }

    if (sortBy === 'recommended_pace') {
      return sortTasksDeterministic(list, true);
    }
    if (sortBy === 'strict_gut_auto') {
      return sortTasksDeterministic(list, false);
    }
    if (sortBy === 'due_date') {
      return [...list].sort((a, b) => {
        const aDue = a.dueDate || '9999-12-31';
        const bDue = b.dueDate || '9999-12-31';
        if (aDue !== bDue) return aDue.localeCompare(bDue);
        return (b.gutScore ?? -1) - (a.gutScore ?? -1);
      });
    }
    if (sortBy === 'goal') {
      return [...list].sort((a, b) =>
        (a.goalId || 'zzz').localeCompare(b.goalId || 'zzz')
      );
    }
    if (sortBy === 'status') {
      return [...list].sort((a, b) => a.status.localeCompare(b.status));
    }

    return sortTasksDeterministic(list, true);
  }, [
    tasks,
    dependencies,
    highlightFilter,
    statusFilter,
    tierFilter,
    goalFilter,
    searchQuery,
    sortBy,
  ]);

  const handleMoveUpDown = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= filteredAndSortedTasks.length) return;

    const currentList = [...filteredAndSortedTasks];
    const movedTask = currentList[index];
    const [removed] = currentList.splice(index, 1);
    currentList.splice(targetIndex, 0, removed);

    onReorderManual(
      currentList.map((t) => t.id),
      movedTask.id
    );
  };

  const handleDragStart = (taskId: string) => {
    setDraggedTaskId(taskId);
  };

  const handleDragOver = (e: React.DragEvent, targetTaskId: string) => {
    e.preventDefault();
    if (draggedTaskId && draggedTaskId !== targetTaskId) {
      setDragOverTaskId(targetTaskId);
    }
  };

  const handleDrop = (e: React.DragEvent, targetTaskId: string) => {
    e.preventDefault();
    setDragOverTaskId(null);
    if (!draggedTaskId || draggedTaskId === targetTaskId) {
      setDraggedTaskId(null);
      return;
    }

    const currentList = [...filteredAndSortedTasks];
    const fromIndex = currentList.findIndex((t) => t.id === draggedTaskId);
    const toIndex = currentList.findIndex((t) => t.id === targetTaskId);
    if (fromIndex === -1 || toIndex === -1) {
      setDraggedTaskId(null);
      return;
    }

    const [moved] = currentList.splice(fromIndex, 1);
    currentList.splice(toIndex, 0, moved);

    onReorderManual(
      currentList.map((t) => t.id),
      draggedTaskId
    );
    setDraggedTaskId(null);
  };

  const getGoalTitle = (gId: string | null) => {
    if (!gId) return null;
    return goals.find((g) => g.id === gId)?.title || null;
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Cabeçalho Limpo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white">
            Minhas demandas
          </h1>
          <p className="text-xs text-[#94A39E] mt-0.5">
            Capture demandas, classifique prioridades com a Matriz GUT e clique em qualquer item para editar detalhes ou próxima ação.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGutLegend(!showGutLegend)}
            className="px-3 py-1.5 rounded-lg bg-[#1C2023] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#D1DDD8] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#398B80]" />
            <span>Critérios GUT</span>
          </button>
          {counters.hasManualOverrides && (
            <button
              type="button"
              onClick={onResetManualPriorities}
              className="px-3 py-1.5 rounded-lg bg-[#1C2023] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#D2F0AC] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar ordem automática</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenDetailedNewTask}
            className="px-3.5 py-1.5 rounded-lg bg-[#164E48] hover:bg-[#1e665e] border border-[#398B80]/50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#D2F0AC]" />
            <span>Nova demanda detalhada</span>
          </button>
        </div>
      </div>

      {/* Explicação sob demanda das faixas GUT */}
      {showGutLegend && (
        <div className="bg-[#16191B] border border-white/10 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">
              Faixas de priorização GUT (Gravidade × Urgência × Tendência)
            </span>
            <button
              type="button"
              onClick={() => setShowGutLegend(false)}
              className="text-[#94A39E] hover:text-white cursor-pointer"
            >
              Fechar
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-[#94A39E]">
            <div className="p-2.5 rounded-lg bg-[#0F1112] border border-white/10">
              <div className="font-semibold text-white tabular-nums">Baixa · 1–14</div>
              <div className="mt-0.5">Baixo impacto imediato.</div>
            </div>
            <div className="p-2.5 rounded-lg bg-[#0F1112] border border-white/10">
              <div className="font-semibold text-white tabular-nums">Moderada · 15–39</div>
              <div className="mt-0.5">Planejar após entregas altas.</div>
            </div>
            <div className="p-2.5 rounded-lg bg-[#0F1112] border border-white/10">
              <div className="font-semibold text-[#398B80] tabular-nums">Alta · 40–79</div>
              <div className="mt-0.5">Proteger capacidade na semana.</div>
            </div>
            <div className="p-2.5 rounded-lg bg-[#0F1112] border border-white/10">
              <div className="font-semibold text-[#D2F0AC] tabular-nums">Crítica · 80–125</div>
              <div className="mt-0.5">Topo da fila de execução.</div>
            </div>
          </div>
        </div>
      )}

      {/* Barra de Captura Rápida Limpa (Tour Passo 2 / Fallback GUT) */}
      <form
        onSubmit={handleQuickAddSubmit}
        data-tour="quick-add-task"
        className="bg-[#16191B] border border-white/10 focus-within:border-[#398B80] rounded-xl p-2.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 transition-colors"
      >
        <div className="flex items-center gap-2.5 flex-1 px-2">
          <Plus className="w-4 h-4 text-[#94A39E] shrink-0" />
          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder="Adicionar demanda rápida (nasce como 'A priorizar')..."
            className="w-full bg-transparent text-sm text-white placeholder-[#7C8C87] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={!quickTitle.trim()}
          className="px-3.5 py-1.5 rounded-lg bg-[#164E48] hover:bg-[#1e665e] disabled:opacity-40 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Adicionar
        </button>
      </form>

      {/* Bloco de Decisão de Vencidas e Barra de Filtros */}
      <div className="space-y-4">
      {/* SEÇÃO CRÍTICA: Atenção: Demandas Vencidas (Decisão Necessária) */}
      {overdueTasks.length > 0 && (
        <section className="bg-[#16191B] border border-amber-500/30 rounded-xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-white/10">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <h2 className="font-display text-sm font-semibold text-white">
                Atenção: Demandas Vencidas (Decisão Necessária)
              </h2>
              <span className="text-xs text-amber-300 tabular-nums">
                ({overdueTasks.length})
              </span>
            </div>
            <p className="text-xs text-[#94A39E]">
              Demandas com prazo expirado exigem ação imediata: priorize hoje, renegocie o prazo ou reclassifique o GUT.
            </p>
          </div>

          <div className="divide-y divide-white/10">
            {overdueTasks.map((task) => {
              const tier = getGUTTierInfo(task.gutScore);
              const isRenegotiating = renegotiatingTaskId === task.id;
              const isReclassifying = reclassifyingTaskId === task.id;
              const draftScore = calculateDeterministicGUT(
                gutDraft.g,
                gutDraft.u,
                gutDraft.t
              );

              return (
                <div key={`overdue-${task.id}`} className="py-3 first:pt-1 last:pb-1 space-y-2.5">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div
                      onClick={() => onSelectTaskForEdit(task)}
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-white hover:text-[#D2F0AC] transition-colors truncate">
                          {task.title}
                        </span>
                        <span className="text-xs text-[#94A39E] tabular-nums shrink-0">
                          {task.gutScore !== null
                            ? `${tier.label} · ${task.gutScore}`
                            : 'A priorizar'}
                        </span>
                      </div>
                      <div className="text-xs text-[#94A39E] flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                        <span>{task.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-300 font-medium">
                          Venceu em {formatLocalDateShort(task.dueDate)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatMinutesHuman(task.remainingMinutes)} restantes</span>
                        {task.renegotiatedCount && task.renegotiatedCount > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#94A39E]">
                              Renegociado {task.renegotiatedCount}x
                            </span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    {/* 3 Botões de Ação Rápida e Direta */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPrioritizeTaskToday(task.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#164E48] hover:bg-[#1e665e] border border-[#398B80]/50 text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Flame className="w-3.5 h-3.5 text-[#D2F0AC]" />
                        <span>Priorizar hoje</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setReclassifyingTaskId(null);
                          if (isRenegotiating) {
                            setRenegotiatingTaskId(null);
                          } else {
                            setRenegotiatingTaskId(task.id);
                            setRenegotiateDateDraft(
                              addDaysToLocalDateString(todayStr, 2)
                            );
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#1C2023] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#ECEFED] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Calendar className="w-3.5 h-3.5 text-[#94A39E]" />
                        <span>Renegociar prazo</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setRenegotiatingTaskId(null);
                          if (isReclassifying) {
                            setReclassifyingTaskId(null);
                          } else {
                            setReclassifyingTaskId(task.id);
                            setGutDraft({
                              g: task.gravity ?? 3,
                              u: task.urgency ?? 3,
                              t: task.tendency ?? 3,
                            });
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#1C2023] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#ECEFED] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 text-[#94A39E]" />
                        <span>Reclassificar prioridade</span>
                      </button>
                    </div>
                  </div>

                  {/* Painel Inline Rápido: Renegociar Prazo */}
                  {isRenegotiating && (
                    <div className="p-3 rounded-lg bg-[#0F1112] border border-white/10 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs text-[#A7B8B2]">
                        <span>Nova data acordada:</span>
                        <input
                          type="date"
                          value={renegotiateDateDraft}
                          min={todayStr}
                          onChange={(e) => setRenegotiateDateDraft(e.target.value)}
                          className="px-2.5 py-1 rounded bg-[#16191B] border border-white/10 text-xs text-white tabular-nums"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setRenegotiatingTaskId(null)}
                          className="px-2.5 py-1 rounded text-xs text-[#94A39E] hover:text-white cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={!renegotiateDateDraft}
                          onClick={() => {
                            if (!renegotiateDateDraft) return;
                            onRenegotiateTaskDueDate(task.id, renegotiateDateDraft);
                            setRenegotiatingTaskId(null);
                          }}
                          className="px-3 py-1 rounded-lg bg-[#164E48] hover:bg-[#1e665e] text-xs font-medium text-white flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5 text-[#D2F0AC]" />
                          <span>Confirmar novo prazo</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Painel Inline Rápido: Reclassificar Prioridade GUT */}
                  {isReclassifying && (
                    <div className="p-3 rounded-lg bg-[#0F1112] border border-white/10 flex flex-wrap items-center justify-between gap-4">
                      <div className="flex flex-wrap items-center gap-4 text-xs">
                        {(
                          [
                            { key: 'g', label: 'Gravidade', val: gutDraft.g },
                            { key: 'u', label: 'Urgência', val: gutDraft.u },
                            { key: 't', label: 'Tendência', val: gutDraft.t },
                          ] as const
                        ).map((dim) => (
                          <div key={dim.key} className="flex items-center gap-1.5">
                            <span className="text-[#94A39E]">{dim.label}:</span>
                            <div className="flex items-center gap-1">
                              {([1, 2, 3, 4, 5] as const).map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() =>
                                    setGutDraft((prev) => ({ ...prev, [dim.key]: n }))
                                  }
                                  className={`w-6 h-6 rounded text-xs font-medium tabular-nums border cursor-pointer ${
                                    dim.val === n
                                      ? 'bg-[#164E48] text-[#D2F0AC] border-[#398B80]'
                                      : 'bg-[#16191B] text-[#94A39E] border-white/10'
                                  }`}
                                >
                                  {n}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                        <span className="text-xs font-semibold text-[#D2F0AC] tabular-nums">
                          Novo GUT: {draftScore} ({getGUTTierInfo(draftScore).label})
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setReclassifyingTaskId(null)}
                          className="px-2.5 py-1 rounded text-xs text-[#94A39E] hover:text-white cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onReclassifyTaskGUT(
                              task.id,
                              gutDraft.g,
                              gutDraft.u,
                              gutDraft.t
                            );
                            setReclassifyingTaskId(null);
                          }}
                          className="px-3 py-1 rounded-lg bg-[#164E48] hover:bg-[#1e665e] text-xs font-medium text-white flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5 text-[#D2F0AC]" />
                          <span>Salvar GUT</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Barra Unificada de Filtros e Pesquisa Estilo Linear */}
      <div
        data-tour="task-filters-bar"
        className="flex flex-col lg:flex-row lg:items-center justify-between gap-3"
      >
        {/* Filtros segmentados discretos */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#16191B] border border-white/10 rounded-lg">
          {[
            { id: 'all' as const, label: 'Ativas', count: counters.totalActive },
            { id: 'ready' as const, label: 'Prontas', count: counters.ready },
            { id: 'overdue' as const, label: 'Vencidas', count: counters.overdue },
            { id: 'due_24h' as const, label: '< 24h', count: counters.due24h },
            { id: 'blocked' as const, label: 'Bloqueadas', count: counters.blockedOrDep },
            { id: 'unscored' as const, label: 'A priorizar', count: counters.unscored },
          ].map((tab) => {
            const active = highlightFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setHighlightFilter(tab.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#1C2023] text-white'
                    : 'text-[#94A39E] hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[11px] text-[#7C8C87] tabular-nums">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Busca e Seletores Compactos */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-52">
            <Search className="w-3.5 h-3.5 text-[#7C8C87] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar por texto..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#16191B] border border-white/10 text-xs text-white focus:border-[#398B80] focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-[#16191B] border border-white/10 text-xs text-[#D1DDD8] focus:outline-none"
          >
            <option value="all_active">Status: Em aberto</option>
            <option value="all">Status: Todas</option>
            <option value="backlog">Backlog</option>
            <option value="todo">A fazer</option>
            <option value="in_progress">Em andamento</option>
            <option value="blocked">Bloqueadas</option>
            <option value="done">Concluídas</option>
          </select>

          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-[#16191B] border border-white/10 text-xs text-[#D1DDD8] focus:outline-none"
          >
            <option value="all">Prioridade: Todas</option>
            <option value="critical">Crítica (80–125)</option>
            <option value="high">Alta (40–79)</option>
            <option value="moderate">Moderada (15–39)</option>
            <option value="low">Baixa (1–14)</option>
            <option value="unscored">A priorizar</option>
          </select>

          {goals.length > 0 && (
            <select
              value={goalFilter}
              onChange={(e) => setGoalFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#16191B] border border-white/10 text-xs text-[#D1DDD8] focus:outline-none"
            >
              <option value="all">Objetivo: Todos</option>
              <option value="none">Sem objetivo</option>
              {goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          )}

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortCriterion)}
            className="px-2.5 py-1.5 rounded-lg bg-[#16191B] border border-white/10 text-xs text-[#D1DDD8] focus:outline-none"
          >
            <option value="recommended_pace">Ordem: Recomendada PACE</option>
            <option value="strict_gut_auto">Ordem: GUT estrita</option>
            <option value="due_date">Ordem: Prazo</option>
            <option value="goal">Ordem: Objetivo</option>
            <option value="status">Ordem: Status</option>
          </select>
        </div>
      </div>
      </div>

      {/* Lista Escaneável Estilo Linear (Sem poluição textual; detalhes e explicação ficam no Drawer ao clicar) */}
      {filteredAndSortedTasks.length === 0 ? (
        <div className="bg-[#16191B] border border-white/10 rounded-xl p-10 text-center space-y-2">
          <div className="text-sm font-medium text-[#7C8C87]">
            {tasks.length === 0 ? 'Sem dados' : 'Nenhuma demanda encontrada'}
          </div>
          <p className="text-xs text-[#94A39E] max-w-md mx-auto">
            {tasks.length === 0
              ? 'Adicione sua primeira demanda na barra rápida acima ou clique em "Nova demanda detalhada".'
              : 'Altere os filtros selecionados para visualizar outras demandas.'}
          </p>
        </div>
      ) : (
        <div className="bg-[#16191B] border border-white/10 rounded-xl divide-y divide-white/10 overflow-hidden">
          {filteredAndSortedTasks.map((task, idx) => {
            const tierInfo = getGUTTierInfo(task.gutScore);
            const readiness = evaluateTaskReadiness(task, tasks, dependencies);
            const goalTitle = getGoalTitle(task.goalId);
            const isDone = task.status === 'done';
            const isBeingDraggedOver = dragOverTaskId === task.id;

            const projectOrCategory = goalTitle
              ? `${task.category} (${goalTitle})`
              : task.category;

            const dueLabel = task.dueDate
              ? readiness.isOverdue
                ? `Vencida ${formatLocalDateShort(task.dueDate)}`
                : `Prazo ${formatLocalDateShort(task.dueDate)}`
              : 'Sem prazo';

            return (
              <div
                key={task.id}
                draggable={!isDone}
                onDragStart={() => handleDragStart(task.id)}
                onDragOver={(e) => handleDragOver(e, task.id)}
                onDrop={(e) => handleDrop(e, task.id)}
                onDragEnd={() => {
                  setDraggedTaskId(null);
                  setDragOverTaskId(null);
                }}
                className={`group px-4 py-3 flex items-center justify-between gap-4 transition-colors ${
                  isBeingDraggedOver
                    ? 'bg-[#1C2023]'
                    : 'hover:bg-[#1C2023]/60'
                }`}
              >
                {/* Esquerda: Reordenação + Checkbox + Título + 1 Linha Discreta (Categoria + Prazo + Tempo restante) */}
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  {!isDone && (
                    <div className="flex items-center gap-0.5 text-[#7C8C87] opacity-60 group-hover:opacity-100 transition-opacity shrink-0">
                      <div
                        title="Arraste para reordenar"
                        className="cursor-grab active:cursor-grabbing p-0.5 hover:text-white"
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex flex-col">
                        <button
                          type="button"
                          onClick={() => handleMoveUpDown(idx, 'up')}
                          disabled={idx === 0}
                          title="Subir prioridade"
                          className="hover:text-white disabled:opacity-20 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveUpDown(idx, 'down')}
                          disabled={idx === filteredAndSortedTasks.length - 1}
                          title="Descer prioridade"
                          className="hover:text-white disabled:opacity-20 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleTaskDone(task.id)}
                    title={isDone ? 'Reabrir demanda' : 'Concluir demanda'}
                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                      isDone
                        ? 'bg-[#398B80] border-[#398B80] text-[#0F1112]'
                        : 'border-white/25 hover:border-[#398B80]'
                    }`}
                  >
                    {isDone && <CheckCircle2 className="w-3 h-3" />}
                  </button>

                  <div
                    onClick={() => onSelectTaskForEdit(task)}
                    className="flex-1 min-w-0 cursor-pointer"
                  >
                    {/* Linha 1: Título da tarefa */}
                    <div className="flex items-center gap-2">
                      <h3
                        className={`text-sm font-medium truncate ${
                          isDone ? 'line-through text-[#7C8C87]' : 'text-[#ECEFED]'
                        }`}
                      >
                        {task.title}
                      </h3>
                      {task.isManualPriority && !isDone && (
                        <span className="text-[11px] text-[#398B80] shrink-0">
                          Ajustada
                        </span>
                      )}
                    </div>

                    {/* Linha 2: Projeto/Categoria + Prazo + Tempo restante (em uma única linha discreta) */}
                    <div className="text-xs text-[#94A39E] flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums truncate">
                      <span>{projectOrCategory}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          readiness.isOverdue && !isDone
                            ? 'text-amber-300 font-medium'
                            : ''
                        }
                      >
                        {dueLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatMinutesHuman(task.remainingMinutes)} restantes</span>
                      {(readiness.isBlockedStatus ||
                        readiness.hasUnfinishedDependencies) &&
                        !isDone && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-300/90">Bloqueada</span>
                          </>
                        )}
                    </div>
                  </div>
                </div>

                {/* Direita: Indicador compacto da prioridade (ex.: Crítica · 125 ou A priorizar) */}
                <button
                  type="button"
                  data-tour={idx === 0 ? 'gut-trigger' : undefined}
                  onClick={() => onSelectTaskForEdit(task)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    task.gutScore === null
                      ? 'bg-[#1C2023] text-[#94A39E] hover:text-white border border-white/10'
                      : task.gutScore >= 80
                      ? 'bg-[#164E48] text-[#D2F0AC] border border-[#398B80]/40'
                      : task.gutScore >= 40
                      ? 'bg-[#164E48]/40 text-[#ECEFED] border border-[#398B80]/30'
                      : 'bg-[#1C2023] text-[#A7B8B2] border border-white/10'
                  }`}
                >
                  {task.gutScore !== null
                    ? `${tierInfo.label} · ${task.gutScore}`
                    : 'A priorizar'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
