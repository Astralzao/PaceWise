import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Flame,
  HelpCircle,
  Play,
  Plus,
  Sliders,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  GUTValue,
  NavigationTab,
  PaceEnvironmentStore,
  Task,
} from '../types';
import {
  calculateDailyCapacity,
  calculateDeterministicGUT,
  evaluateTaskReadiness,
  generateRealDataRecommendations,
  getGUTTierInfo,
  getNextRecommendedTask,
  sortTasksDeterministic,
} from '../services/gutEngine';
import {
  addDaysToLocalDateString,
  formatLocalDateShort,
  formatMinutesHuman,
  getGreetingByLocalTime,
  getLocalTodayDateString,
  isTaskDueWithin24h,
  isTaskOverdue,
} from '../utils/dateUtils';

interface DashboardViewProps {
  store: PaceEnvironmentStore;
  onNavigateTab: (tab: NavigationTab) => void;
  onOpenNewTask: () => void;
  onSelectTaskForEdit: (task: Task) => void;
  onCompleteTask: (taskId: string) => void;
  onOpenOnboarding: () => void;
  onStartRoutineTour?: () => void;
  onStartFocusOnTask?: (taskId: string) => void;
  onPrioritizeTaskToday: (taskId: string) => void;
  onRenegotiateTaskDueDate: (taskId: string, newDueDate: string) => void;
  onReclassifyTaskGUT: (
    taskId: string,
    gravity: GUTValue,
    urgency: GUTValue,
    tendency: GUTValue
  ) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  store,
  onNavigateTab,
  onOpenNewTask,
  onSelectTaskForEdit,
  onCompleteTask,
  onOpenOnboarding,
  onStartRoutineTour,
  onStartFocusOnTask,
  onPrioritizeTaskToday,
  onRenegotiateTaskDueDate,
  onReclassifyTaskGUT,
}) => {
  const todayStr = getLocalTodayDateString();
  const greeting = getGreetingByLocalTime();
  const userName = store.userProfile.name?.trim() || 'Visitante';

  // Estados rápidos para decisão em tarefas vencidas
  const [renegotiatingTaskId, setRenegotiatingTaskId] = useState<string | null>(null);
  const [renegotiateDateDraft, setRenegotiateDateDraft] = useState<string>('');
  const [reclassifyingTaskId, setReclassifyingTaskId] = useState<string | null>(null);
  const [gutDraft, setGutDraft] = useState<{
    g: GUTValue;
    u: GUTValue;
    t: GUTValue;
  }>({ g: 3, u: 3, t: 3 });

  const allTasks = store.tasks;
  const activeTasks = allTasks.filter((t) => t.status !== 'done');
  const completedTasks = allTasks.filter((t) => t.status === 'done');

  // Ordenação determinística calibrada (vencidas altas/críticas + GUT + manual)
  const sortedActiveTasks = sortTasksDeterministic(activeTasks, true);

  // Próxima ação recomendada nº 1 (nunca recomenda tarefas bloqueadas ou com dependências pendentes)
  const nextRecommendedTask: Task | null = getNextRecommendedTask(
    allTasks,
    store.taskDependencies
  );

  // Tarefas prioritárias do dia
  const todayPriorityTasks = sortedActiveTasks
    .filter(
      (t) =>
        t.plannedDate === todayStr ||
        t.dueDate === todayStr ||
        t.status === 'in_progress' ||
        (t.gutScore !== null && t.gutScore >= 40)
    )
    .slice(0, 6);

  const overdueTasks = sortedActiveTasks.filter((t) =>
    isTaskOverdue(t.dueDate, t.status)
  );
  const dueWithin24hTasks = sortedActiveTasks.filter(
    (t) => !isTaskOverdue(t.dueDate, t.status) && isTaskDueWithin24h(t.dueDate, t.status)
  );
  const inProgressTasks = sortedActiveTasks.filter((t) => t.status === 'in_progress');
  const blockedOrDependentTasks = sortedActiveTasks.filter((t) => {
    const r = evaluateTaskReadiness(t, allTasks, store.taskDependencies);
    return r.isBlockedStatus || r.hasUnfinishedDependencies;
  });
  const upcomingDeliveries = sortedActiveTasks
    .filter((t) => t.dueDate && !isTaskOverdue(t.dueDate, t.status))
    .slice(0, 5);

  const capacity = calculateDailyCapacity(
    store.availability,
    store.commitments,
    allTasks
  );

  const latestDiagnostic = store.diagnostics[0] || null;
  const recommendations = generateRealDataRecommendations(
    allTasks,
    store.taskDependencies,
    capacity,
    latestDiagnostic
  );

  const totalTasksCount = allTasks.length;
  const weeklyCompletionRate =
    totalTasksCount > 0
      ? Math.round((completedTasks.length / totalTasksCount) * 100)
      : null;
  const totalFocusMinutesExecuted = store.focusSessions.reduce(
    (acc, s) => acc + (s.actualDurationMinutes || 0),
    0
  );

  const capacityChartData = capacity.hasAvailabilityConfig
    ? [
        {
          name: 'Capacidade líquida',
          minutos: capacity.netAvailableTodayMinutes,
          color: '#398B80',
        },
        {
          name: 'Planejado hoje',
          minutos: capacity.plannedTodayMinutes,
          color: capacity.isOverloadedToday ? '#EF4444' : '#D2F0AC',
        },
        {
          name: `Reserva (${capacity.bufferPercentage}%)`,
          minutos: capacity.bufferMinutes,
          color: '#164E48',
        },
      ]
    : [];

  return (
    <div className="space-y-6 pb-10">
      {/* Cabeçalho Limpo e Natural */}
      <section className="bg-[#16191B] border border-white/10 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A39E]">
            <span className="text-[#398B80] font-medium">
              {store.workspace.isDemo
                ? store.workspace.isCorporate
                  ? 'Ambiente Demonstrativo Corporativo'
                  : 'Ambiente Demonstrativo Individual'
                : 'Ambiente Pessoal'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{store.workspace.name}</span>
            {store.userProfile.roleTitle && (
              <>
                <span aria-hidden="true">·</span>
                <span>{store.userProfile.roleTitle}</span>
              </>
            )}
          </div>
          <h1 className="font-display text-2xl font-semibold text-white">
            {greeting}, {userName}
          </h1>
          <p className="text-xs text-[#94A39E] max-w-2xl">
            {store.userProfile.ikigai?.corePurposeStatement
              ? `Propósito ativo: "${store.userProfile.ikigai.corePurposeStatement}"`
              : 'Prioridades claras, capacidade protegida para imprevistos e execução focada em uma entrega por vez.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenNewTask}
            className="px-3.5 py-2 rounded-lg bg-[#164E48] hover:bg-[#1e665e] border border-[#398B80]/50 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#D2F0AC]" />
            <span>Nova demanda</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('focus')}
            className="px-3.5 py-2 rounded-lg bg-[#1C2023] hover:bg-white/10 text-white border border-white/10 text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 text-[#D2F0AC]" />
            <span>Iniciar foco</span>
          </button>
          <button
            type="button"
            onClick={onOpenOnboarding}
            className="px-3 py-2 rounded-lg bg-[#1C2023] hover:bg-white/10 text-[#A7B8B2] hover:text-white border border-white/10 text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Calibrar ritmo</span>
          </button>
        </div>
      </section>

      {/* Bloco Retrato do Dia (Tour Passo 1: Capacidade vs. Planejado e Alerta de Demandas Vencidas) */}
      <div data-tour="step-1-overview-portrait" className="space-y-4">
      {/* SEÇÃO CRÍTICA NO TOPO DO DASHBOARD: Atenção: Demandas Vencidas (Decisão Necessária) */}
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
            <button
              type="button"
              onClick={() => onNavigateTab('backlog')}
              className="text-xs text-[#94A39E] hover:text-white cursor-pointer"
            >
              Ver todas no Backlog →
            </button>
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
                <div key={`dash-overdue-${task.id}`} className="py-3 first:pt-1 last:pb-1 space-y-2.5">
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
                            <span>Renegociado {task.renegotiatedCount}x</span>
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

      {/* Alerta Discreto de Excesso de Capacidade Diária */}
      {capacity.hasAvailabilityConfig && capacity.isOverloadedToday && (
        <section className="bg-[#16191B] border border-red-500/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="text-xs text-[#D1DDD8]">
              <span className="font-semibold text-red-300">
                Carga diária acima da capacidade planejável (+{formatMinutesHuman(capacity.overloadMinutes)}):
              </span>{' '}
              As demandas de hoje somam{' '}
              <span className="tabular-nums font-medium text-white">
                {formatMinutesHuman(capacity.plannedTodayMinutes)}
              </span>{' '}
              para uma capacidade líquida de{' '}
              <span className="tabular-nums font-medium text-white">
                {formatMinutesHuman(capacity.netAvailableTodayMinutes)}
              </span>
              .
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('planning')}
            className="px-3 py-1.5 rounded-lg bg-[#1C2023] hover:bg-white/10 border border-white/10 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ajustar no Planejamento
          </button>
        </section>
      )}

      {/* Strip de Indicadores Reais */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#16191B] border border-white/10 rounded-xl p-4">
          <div className="text-xs text-[#94A39E] mb-1">Capacidade líquida hoje</div>
          {capacity.hasAvailabilityConfig ? (
            <>
              <div className="text-2xl font-semibold text-white tabular-nums">
                {formatMinutesHuman(capacity.netAvailableTodayMinutes)}
              </div>
              <div className="text-xs text-[#94A39E] mt-1 flex items-center gap-1.5 tabular-nums">
                <span>Planejado:</span>
                <span
                  className={`font-medium ${
                    capacity.isOverloadedToday ? 'text-red-400' : 'text-[#ECEFED]'
                  }`}
                >
                  {formatMinutesHuman(capacity.plannedTodayMinutes)}
                </span>
                <span>·</span>
                <span>Reserva {capacity.bufferPercentage}%</span>
              </div>
            </>
          ) : (
            <>
              <div className="text-lg font-medium text-[#7C8C87] py-1">Sem dados</div>
              <button
                type="button"
                onClick={onOpenOnboarding}
                className="text-xs text-[#398B80] hover:text-[#D2F0AC] cursor-pointer"
              >
                Configurar disponibilidade →
              </button>
            </>
          )}
        </div>

        <div className="bg-[#16191B] border border-white/10 rounded-xl p-4">
          <div className="text-xs text-[#94A39E] mb-1">Em andamento (WIP)</div>
          {allTasks.length > 0 ? (
            <>
              <div className="text-2xl font-semibold text-white tabular-nums">
                {inProgressTasks.length}{' '}
                <span className="text-xs font-normal text-[#7C8C87]">
                  / limite {store.workspace.wipLimitDefault}
                </span>
              </div>
              <div className="text-xs text-[#94A39E] mt-1">
                {inProgressTasks.length > store.workspace.wipLimitDefault
                  ? 'Acima do limite simultâneo'
                  : 'Dentro do limite saudável'}
              </div>
            </>
          ) : (
            <>
              <div className="text-lg font-medium text-[#7C8C87] py-1">Sem dados</div>
              <div className="text-xs text-[#7C8C87]">Nenhuma demanda registrada</div>
            </>
          )}
        </div>

        <div className="bg-[#16191B] border border-white/10 rounded-xl p-4">
          <div className="text-xs text-[#94A39E] mb-1">Atenção a prazos</div>
          {allTasks.length > 0 ? (
            <>
              <div className="flex items-baseline gap-3 tabular-nums">
                <div>
                  <span
                    className={`text-2xl font-semibold ${
                      overdueTasks.length > 0 ? 'text-amber-300' : 'text-white'
                    }`}
                  >
                    {overdueTasks.length}
                  </span>
                  <span className="text-xs text-[#94A39E] ml-1">vencidas</span>
                </div>
                <span className="text-white/20">·</span>
                <div>
                  <span className="text-2xl font-semibold text-white">
                    {dueWithin24hTasks.length}
                  </span>
                  <span className="text-xs text-[#94A39E] ml-1">&lt; 24h</span>
                </div>
              </div>
              <div className="text-xs text-[#94A39E] mt-1 tabular-nums">
                {blockedOrDependentTasks.length} com bloqueio ou dependência
              </div>
            </>
          ) : (
            <>
              <div className="text-lg font-medium text-[#7C8C87] py-1">Sem dados</div>
              <div className="text-xs text-[#7C8C87]">Sem prazos cadastrados</div>
            </>
          )}
        </div>

        <div className="bg-[#16191B] border border-white/10 rounded-xl p-4">
          <div className="text-xs text-[#94A39E] mb-1">Progresso e execução</div>
          {weeklyCompletionRate !== null ? (
            <>
              <div className="text-2xl font-semibold text-white tabular-nums">
                {weeklyCompletionRate}%{' '}
                <span className="text-xs font-normal text-[#94A39E]">
                  ({completedTasks.length}/{totalTasksCount})
                </span>
              </div>
              <div className="text-xs text-[#94A39E] mt-1 tabular-nums">
                Foco registrado:{' '}
                {totalFocusMinutesExecuted > 0
                  ? formatMinutesHuman(totalFocusMinutesExecuted)
                  : 'Sem sessões'}
              </div>
            </>
          ) : (
            <>
              <div className="text-lg font-medium text-[#7C8C87] py-1">Sem dados</div>
              <div className="text-xs text-[#7C8C87]">Nenhuma entrega concluída</div>
            </>
          )}
        </div>
      </section>
      </div>

      {/* Próxima Ação Recomendada + Balanço Visual de Capacidade */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-[#16191B] border border-white/10 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-xs font-medium text-[#94A39E]">
                Próxima entrega recomendada para execução imediata
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab('backlog')}
                className="text-xs text-[#94A39E] hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <span>Ver fila</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {nextRecommendedTask ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div
                    onClick={() => onSelectTaskForEdit(nextRecommendedTask)}
                    className="cursor-pointer"
                  >
                    <h2 className="font-display text-lg font-semibold text-white hover:text-[#D2F0AC] transition-colors">
                      {nextRecommendedTask.title}
                    </h2>
                    <div className="text-xs text-[#94A39E] flex flex-wrap items-center gap-1.5 mt-1 tabular-nums">
                      <span>{nextRecommendedTask.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Prazo {formatLocalDateShort(nextRecommendedTask.dueDate)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatMinutesHuman(nextRecommendedTask.remainingMinutes)} restantes
                      </span>
                    </div>
                  </div>

                  <span className="px-2.5 py-1 rounded-md bg-[#164E48] text-[#D2F0AC] border border-[#398B80]/40 text-xs font-medium tabular-nums shrink-0">
                    {nextRecommendedTask.gutScore !== null
                      ? `${getGUTTierInfo(nextRecommendedTask.gutScore).label} · ${nextRecommendedTask.gutScore}`
                      : 'A priorizar'}
                  </span>
                </div>

                {nextRecommendedTask.nextAction && (
                  <div className="text-xs text-[#A7B8B2] pt-2 border-t border-white/10">
                    <span className="text-[#94A39E]">Próximo passo:</span>{' '}
                    <span className="text-[#ECEFED]">{nextRecommendedTask.nextAction}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-8 text-center space-y-2">
                <div className="text-sm text-[#7C8C87]">Sem dados</div>
                <p className="text-xs text-[#94A39E] max-w-md mx-auto">
                  Não há demandas prontas para execução no momento. Cadastre uma demanda e classifique sua matriz GUT.
                </p>
              </div>
            )}
          </div>

          <div className="pt-4 mt-4 border-t border-white/10 flex flex-wrap items-center gap-2">
            {nextRecommendedTask ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onStartFocusOnTask
                      ? onStartFocusOnTask(nextRecommendedTask.id)
                      : onNavigateTab('focus')
                  }
                  className="px-3.5 py-2 rounded-lg bg-[#164E48] hover:bg-[#1e665e] border border-[#398B80]/50 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 text-[#D2F0AC]" />
                  <span>Focar agora</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTaskForEdit(nextRecommendedTask)}
                  className="px-3 py-2 rounded-lg bg-[#1C2023] hover:bg-white/10 text-white border border-white/10 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ver detalhes
                </button>
                <button
                  type="button"
                  onClick={() => onCompleteTask(nextRecommendedTask.id)}
                  className="px-3 py-2 rounded-lg bg-[#1C2023] hover:bg-white/10 text-[#A7B8B2] hover:text-white border border-white/10 text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#398B80]" />
                  <span>Concluir</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenNewTask}
                className="px-3.5 py-2 rounded-lg bg-[#164E48] text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#D2F0AC]" />
                <span>Criar primeira demanda</span>
              </button>
            )}
          </div>
        </div>

        {/* Coluna Direita (5 cols): Balanço de Capacidade */}
        <div className="lg:col-span-5 bg-[#16191B] border border-white/10 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-[#94A39E]">
                Balanço de capacidade do dia
              </span>
              <span className="text-xs text-[#94A39E] tabular-nums">
                {capacity.hasAvailabilityConfig
                  ? `${capacity.utilizationPercentage ?? 0}% ocupação`
                  : 'Sem dados'}
              </span>
            </div>

            {capacity.hasAvailabilityConfig ? (
              <div className="h-40 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={capacityChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 0, bottom: 4 }}
                  >
                    <XAxis type="number" hide />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={130}
                      tick={{ fill: '#A7B8B2', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                      contentStyle={{
                        backgroundColor: '#16191B',
                        borderColor: 'rgba(255,255,255,0.1)',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#ECEFED',
                      }}
                      formatter={(val: unknown) => {
                        const numVal = typeof val === 'number' ? val : Number(val) || 0;
                        return [`${numVal} min (${formatMinutesHuman(numVal)})`, 'Duração'];
                      }}
                    />
                    <Bar dataKey="minutos" radius={[0, 4, 4, 0]} barSize={18}>
                      {capacityChartData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="py-10 text-center space-y-2">
                <div className="text-sm text-[#7C8C87]">Sem dados</div>
                <p className="text-xs text-[#94A39E]">
                  Configure sua disponibilidade diária para visualizar o balanço de capacidade.
                </p>
              </div>
            )}
          </div>

          <div className="pt-3 mt-3 border-t border-white/10">
            <ul className="space-y-1 text-xs text-[#94A39E]">
              {recommendations.slice(0, 2).map((rec, i) => (
                <li key={i} className="leading-relaxed">
                  · {rec}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Grade Operacional Limpa (2 Colunas: Prioridades do Dia vs. Próximas Entregas) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Coluna 1: Prioridades do Dia & Em Andamento */}
        <div className="bg-[#16191B] border border-white/10 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-sm font-semibold text-white">
                Prioridades do dia e em andamento
              </h3>
              <span className="text-xs text-[#94A39E] tabular-nums">
                {todayPriorityTasks.length}
              </span>
            </div>

            {todayPriorityTasks.length === 0 ? (
              <div className="py-8 text-center">
                <div className="text-xs text-[#7C8C87] mb-1">Sem dados</div>
                <p className="text-xs text-[#94A39E]">
                  Nenhuma demanda agendada ou em andamento para hoje.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/10">
                {todayPriorityTasks.map((t) => {
                  const tier = getGUTTierInfo(t.gutScore);
                  return (
                    <div
                      key={t.id}
                      onClick={() => onSelectTaskForEdit(t)}
                      className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3 hover:bg-[#1C2023]/50 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-[#ECEFED] truncate">
                          {t.title}
                        </div>
                        <div className="text-[11px] text-[#94A39E] flex items-center gap-1.5 mt-0.5 tabular-nums truncate">
                          <span>{t.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {t.dueDate
                              ? `Prazo ${formatLocalDateShort(t.dueDate)}`
                              : 'Sem prazo'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatMinutesHuman(t.remainingMinutes)}</span>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-[#1C2023] border border-white/10 text-[11px] font-medium text-[#D1DDD8] tabular-nums shrink-0">
                        {t.gutScore !== null
                          ? `${tier.label} · ${t.gutScore}`
                          : 'A priorizar'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('backlog')}
            className="mt-4 pt-3 border-t border-white/10 text-xs font-medium text-[#94A39E] hover:text-white text-left cursor-pointer"
          >
            Gerenciar todas as demandas →
          </button>
        </div>

        {/* Coluna 2: Próximas Entregas & Bloqueios */}
        <div className="bg-[#16191B] border border-white/10 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-sm font-semibold text-white">
                Próximas entregas e bloqueios
              </h3>
              <span className="text-xs text-[#94A39E] tabular-nums">
                {upcomingDeliveries.length}
              </span>
            </div>

            {upcomingDeliveries.length === 0 && blockedOrDependentTasks.length === 0 ? (
              <div className="py-8 text-center">
                <div className="text-xs text-[#7C8C87] mb-1">Sem dados</div>
                <p className="text-xs text-[#94A39E]">
                  Sem entregas futuras ou bloqueios registrados.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/10">
                {upcomingDeliveries.map((t) => {
                  const tier = getGUTTierInfo(t.gutScore);
                  const readiness = evaluateTaskReadiness(
                    t,
                    allTasks,
                    store.taskDependencies
                  );
                  return (
                    <div
                      key={t.id}
                      onClick={() => onSelectTaskForEdit(t)}
                      className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3 hover:bg-[#1C2023]/50 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-[#ECEFED] truncate">
                          {t.title}
                        </div>
                        <div className="text-[11px] text-[#94A39E] flex items-center gap-1.5 mt-0.5 tabular-nums truncate">
                          <span>{t.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>Prazo {formatLocalDateShort(t.dueDate)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatMinutesHuman(t.remainingMinutes)}</span>
                          {!readiness.isReadyForExecution && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-300">Bloqueada</span>
                            </>
                          )}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-[#1C2023] border border-white/10 text-[11px] font-medium text-[#D1DDD8] tabular-nums shrink-0">
                        {t.gutScore !== null
                          ? `${tier.label} · ${t.gutScore}`
                          : 'A priorizar'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('kanban')}
            className="mt-4 pt-3 border-t border-white/10 text-xs font-medium text-[#94A39E] hover:text-white text-left cursor-pointer"
          >
            Abrir quadro Kanban →
          </button>
        </div>
      </section>
    </div>
  );
};
