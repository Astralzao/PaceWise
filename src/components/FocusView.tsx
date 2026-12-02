import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Square,
  Timer,
  X,
} from 'lucide-react';
import {
  ActiveFocusTimerState,
  FocusSession,
  FocusTimerPhase,
  Subtask,
  Task,
  TaskDependency,
  UserProfile,
} from '../types';
import {
  calculateFocusTimerElapsedSeconds,
  evaluateTaskReadiness,
  getGUTTierInfo,
  pauseFocusTimerState,
  resumeFocusTimerState,
  sortTasksDeterministic,
  startFocusTimerState,
} from '../services/gutEngine';
import {
  formatLocalDateShort,
  formatMinutesHuman,
  getLocalNowISO,
  getLocalTodayDateString,
  pad2,
} from '../utils/dateUtils';

interface FocusViewProps {
  tasks: Task[];
  dependencies: TaskDependency[];
  userProfile: UserProfile;
  focusSessions: FocusSession[];
  activeTimer: ActiveFocusTimerState;
  onUpdateActiveTimer: (nextState: ActiveFocusTimerState) => void;
  onUpdateFocusSettings: (settings: {
    focusCycleMinutes: number;
    shortBreakMinutes: number;
    longBreakMinutes: number;
    cyclesBeforeLongBreak: number;
  }) => void;
  onRecordFocusSessionAndTaskUpdate: (payload: {
    session: Omit<FocusSession, 'id' | 'createdAt' | 'updatedAt' | 'workspaceId' | 'userId'>;
    taskUpdate?: {
      taskId: string;
      remainingMinutes: number;
      markAsDone: boolean;
      updatedSubtasks: Subtask[];
      moveToInProgress?: boolean;
    };
  }) => void;
  onToggleTaskSubtaskDirect: (taskId: string, subtaskId: string) => void;
}

export const FocusView: React.FC<FocusViewProps> = ({
  tasks,
  dependencies,
  userProfile,
  focusSessions,
  activeTimer,
  onUpdateActiveTimer,
  onUpdateFocusSettings,
  onRecordFocusSessionAndTaskUpdate,
  onToggleTaskSubtaskDirect,
}) => {
  const focusCycleMinutes = userProfile.focusCycleMinutes || 25;
  const shortBreakMinutes = userProfile.shortBreakMinutes || 5;
  const longBreakMinutes = userProfile.longBreakMinutes || 15;
  const cyclesBeforeLongBreak = userProfile.cyclesBeforeLongBreak || 4;

  // Relógio local reativo para calcular diferença real de timestamp (Date.now())
  const [nowEpochMs, setNowEpochMs] = useState<number>(() => Date.now());
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [showInterruptModal, setShowInterruptModal] = useState<boolean>(false);
  const [interruptionNote, setInterruptionNote] = useState<string>('');

  // Rascunhos do modal de configuração
  const [focusMinDraft, setFocusMinDraft] = useState<number>(focusCycleMinutes);
  const [shortBreakDraft, setShortBreakDraft] = useState<number>(shortBreakMinutes);
  const [longBreakDraft, setLongBreakDraft] = useState<number>(longBreakMinutes);
  const [cyclesDraft, setCyclesDraft] = useState<number>(cyclesBeforeLongBreak);

  // Rascunhos do Fechamento Estruturado de Ciclo (Checkout)
  const [checkoutProgressNote, setCheckoutProgressNote] = useState<string>('');
  const [checkoutRemainingMinutes, setCheckoutRemainingMinutes] = useState<number>(0);
  const [checkoutMarkTaskDone, setCheckoutMarkTaskDone] = useState<boolean>(false);
  const [checkoutSubtasks, setCheckoutSubtasks] = useState<Subtask[]>([]);

  const todayStr = getLocalTodayDateString();

  // Tarefas ativas elegíveis para seleção no Modo Foco (exclui tarefas bloqueadas)
  const selectableTasks = useMemo(() => {
    const active = tasks.filter(
      (t) => t.status !== 'done' && t.status !== 'blocked'
    );
    return sortTasksDeterministic(active, true);
  }, [tasks]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === activeTimer.selectedTaskId) || null,
    [tasks, activeTimer.selectedTaskId]
  );

  // Cálculo preciso do tempo decorrido por diferença real de relógio (Date.now())
  const elapsedSeconds = useMemo(
    () => calculateFocusTimerElapsedSeconds(activeTimer, nowEpochMs),
    [activeTimer, nowEpochMs]
  );

  const targetTotalSeconds = Math.max(60, activeTimer.targetDurationMinutes * 60);
  const remainingSeconds = Math.max(0, targetTotalSeconds - elapsedSeconds);
  const actualEffectiveMinutes = Math.max(1, Math.round(elapsedSeconds / 60));

  // Prepara os campos do Fechamento Estruturado sempre que entrar no status 'checkout'
  useEffect(() => {
    if (activeTimer.status === 'checkout') {
      if (selectedTask) {
        const currentRem =
          selectedTask.remainingMinutes ?? selectedTask.estimatedMinutes ?? 30;
        const suggestedRemaining = Math.max(0, currentRem - actualEffectiveMinutes);
        setCheckoutRemainingMinutes(suggestedRemaining);
        setCheckoutMarkTaskDone(suggestedRemaining === 0);
        setCheckoutSubtasks(selectedTask.subtasks ? [...selectedTask.subtasks] : []);
      } else {
        setCheckoutRemainingMinutes(0);
        setCheckoutMarkTaskDone(false);
        setCheckoutSubtasks([]);
      }
    }
  }, [activeTimer.status, selectedTask, actualEffectiveMinutes]);

  // Ticker de 250ms baseado em Date.now() — funciona mesmo se a aba ficar em segundo plano ou recarregar
  useEffect(() => {
    if (activeTimer.status !== 'running') return;

    const checkClock = () => {
      const currentNow = Date.now();
      setNowEpochMs(currentNow);

      if (activeTimer.lastResumedAtEpochMs !== null) {
        const deltaSec = Math.max(
          0,
          Math.floor((currentNow - activeTimer.lastResumedAtEpochMs) / 1000)
        );
        const totalElapsed = activeTimer.accumulatedElapsedSeconds + deltaSec;
        const targetSec = Math.max(60, activeTimer.targetDurationMinutes * 60);

        if (totalElapsed >= targetSec) {
          if (activeTimer.phase === 'focus') {
            // Ciclo de foco concluído -> entra no fechamento estruturado (checkout)
            onUpdateActiveTimer({
              ...activeTimer,
              status: 'checkout',
              lastResumedAtEpochMs: null,
              accumulatedElapsedSeconds: targetSec,
            });
          } else {
            // Intervalo curto ou longo concluído -> retorna pronto para novo ciclo de foco
            onUpdateActiveTimer({
              ...activeTimer,
              phase: 'focus',
              status: 'idle',
              startedAtISO: null,
              lastResumedAtEpochMs: null,
              accumulatedElapsedSeconds: 0,
              targetDurationMinutes: focusCycleMinutes,
            });
          }
        }
      }
    };

    checkClock();
    const intervalId = window.setInterval(checkClock, 250);
    return () => window.clearInterval(intervalId);
  }, [activeTimer, focusCycleMinutes, onUpdateActiveTimer]);

  const handleSelectTask = (taskId: string) => {
    onUpdateActiveTimer({
      ...activeTimer,
      selectedTaskId: taskId || null,
    });
  };

  const handleSwitchPhaseIdle = (phase: FocusTimerPhase) => {
    if (activeTimer.status === 'running' || activeTimer.status === 'paused') return;
    const duration =
      phase === 'focus'
        ? focusCycleMinutes
        : phase === 'short_break'
        ? shortBreakMinutes
        : longBreakMinutes;

    onUpdateActiveTimer({
      ...activeTimer,
      phase,
      status: 'idle',
      startedAtISO: null,
      lastResumedAtEpochMs: null,
      accumulatedElapsedSeconds: 0,
      targetDurationMinutes: duration,
    });
  };

  // Iniciar sessão com timestamp real
  const handleStartSession = () => {
    const nowMs = Date.now();
    const nowIso = getLocalNowISO();
    const duration =
      activeTimer.phase === 'focus'
        ? focusCycleMinutes
        : activeTimer.phase === 'short_break'
        ? shortBreakMinutes
        : longBreakMinutes;

    setNowEpochMs(nowMs);
    onUpdateActiveTimer(
      startFocusTimerState(activeTimer, nowMs, nowIso, duration)
    );
  };

  // Pausar sessão preservando segundos acumulados exatos
  const handlePauseSession = () => {
    if (activeTimer.status !== 'running') return;
    const currentNow = Date.now();
    setNowEpochMs(currentNow);
    onUpdateActiveTimer(pauseFocusTimerState(activeTimer, currentNow));
  };

  // Retomar sessão com novo timestamp real
  const handleResumeSession = () => {
    if (activeTimer.status !== 'paused') return;
    const currentNow = Date.now();
    setNowEpochMs(currentNow);
    onUpdateActiveTimer(resumeFocusTimerState(activeTimer, currentNow));
  };

  // Abrir fechamento estruturado manualmente ("Concluir sessão")
  const handleTriggerManualFinish = () => {
    const currentNow = Date.now();
    const deltaSec =
      activeTimer.status === 'running' && activeTimer.lastResumedAtEpochMs !== null
        ? Math.max(
            0,
            Math.floor((currentNow - activeTimer.lastResumedAtEpochMs) / 1000)
          )
        : 0;
    const totalSec = Math.max(60, activeTimer.accumulatedElapsedSeconds + deltaSec);

    if (activeTimer.phase !== 'focus') {
      // Se estava em intervalo, encerra intervalo e volta para foco
      onUpdateActiveTimer({
        ...activeTimer,
        phase: 'focus',
        status: 'idle',
        startedAtISO: null,
        lastResumedAtEpochMs: null,
        accumulatedElapsedSeconds: 0,
        targetDurationMinutes: focusCycleMinutes,
      });
      return;
    }

    onUpdateActiveTimer({
      ...activeTimer,
      status: 'checkout',
      lastResumedAtEpochMs: null,
      accumulatedElapsedSeconds: totalSec,
    });
  };

  // Confirmar interrupção de ciclo antes do fim
  const handleConfirmInterruption = (e: React.FormEvent) => {
    e.preventDefault();
    const actualMins = Math.max(1, Math.round(elapsedSeconds / 60));
    const nowIso = getLocalNowISO();

    if (activeTimer.phase === 'focus' && elapsedSeconds >= 30) {
      onRecordFocusSessionAndTaskUpdate({
        session: {
          taskId: activeTimer.selectedTaskId,
          startedAt: activeTimer.startedAtISO || nowIso,
          endedAt: nowIso,
          plannedDurationMinutes: activeTimer.targetDurationMinutes,
          actualDurationMinutes: actualMins,
          completedCycle: false,
          interruptionNote:
            interruptionNote.trim() || 'Sessão interrompida manualmente pelo usuário',
        },
        taskUpdate: selectedTask
          ? {
              taskId: selectedTask.id,
              remainingMinutes: Math.max(
                0,
                (selectedTask.remainingMinutes ?? selectedTask.estimatedMinutes) -
                  actualMins
              ),
              markAsDone: false,
              updatedSubtasks: selectedTask.subtasks,
            }
          : undefined,
      });
    }

    setInterruptionNote('');
    setShowInterruptModal(false);
    onUpdateActiveTimer({
      ...activeTimer,
      status: 'idle',
      startedAtISO: null,
      lastResumedAtEpochMs: null,
      accumulatedElapsedSeconds: 0,
      targetDurationMinutes:
        activeTimer.phase === 'focus' ? focusCycleMinutes : shortBreakMinutes,
    });
  };

  // Salvar Fechamento Estruturado do Ciclo de Foco e decidir próximo passo (Intervalo ou Novo Ciclo)
  const handleCompleteStructuredCheckout = (
    nextActionChoice: 'start_recommended_break' | 'start_new_focus_cycle' | 'finish_idle'
  ) => {
    const nowIso = getLocalNowISO();
    const newCompletedCount = activeTimer.completedFocusCyclesCount + 1;
    const isLongBreakDue = newCompletedCount % cyclesBeforeLongBreak === 0;
    const nextBreakPhase: FocusTimerPhase = isLongBreakDue
      ? 'long_break'
      : 'short_break';
    const nextBreakMinutes = isLongBreakDue ? longBreakMinutes : shortBreakMinutes;

    onRecordFocusSessionAndTaskUpdate({
      session: {
        taskId: activeTimer.selectedTaskId,
        startedAt: activeTimer.startedAtISO || nowIso,
        endedAt: nowIso,
        plannedDurationMinutes: activeTimer.targetDurationMinutes,
        actualDurationMinutes: actualEffectiveMinutes,
        completedCycle: true,
        interruptionNote: '',
        progressNote: checkoutProgressNote.trim() || undefined,
      },
      taskUpdate: selectedTask
        ? {
            taskId: selectedTask.id,
            remainingMinutes: checkoutMarkTaskDone
              ? 0
              : Math.max(0, Number(checkoutRemainingMinutes) || 0),
            markAsDone: checkoutMarkTaskDone,
            updatedSubtasks: checkoutSubtasks,
            moveToInProgress: !checkoutMarkTaskDone,
          }
        : undefined,
    });

    setCheckoutProgressNote('');

    const nowMs = Date.now();
    setNowEpochMs(nowMs);

    if (nextActionChoice === 'start_recommended_break') {
      onUpdateActiveTimer({
        ...activeTimer,
        phase: nextBreakPhase,
        status: 'running',
        startedAtISO: nowIso,
        lastResumedAtEpochMs: nowMs,
        accumulatedElapsedSeconds: 0,
        targetDurationMinutes: nextBreakMinutes,
        completedFocusCyclesCount: newCompletedCount,
      });
    } else if (nextActionChoice === 'start_new_focus_cycle') {
      onUpdateActiveTimer({
        ...activeTimer,
        phase: 'focus',
        status: 'running',
        startedAtISO: nowIso,
        lastResumedAtEpochMs: nowMs,
        accumulatedElapsedSeconds: 0,
        targetDurationMinutes: focusCycleMinutes,
        completedFocusCyclesCount: newCompletedCount,
      });
    } else {
      onUpdateActiveTimer({
        ...activeTimer,
        phase: nextBreakPhase,
        status: 'idle',
        startedAtISO: null,
        lastResumedAtEpochMs: null,
        accumulatedElapsedSeconds: 0,
        targetDurationMinutes: nextBreakMinutes,
        completedFocusCyclesCount: newCompletedCount,
      });
    }
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanFocus = Math.min(120, Math.max(5, Number(focusMinDraft) || 25));
    const cleanShort = Math.min(30, Math.max(1, Number(shortBreakDraft) || 5));
    const cleanLong = Math.min(60, Math.max(5, Number(longBreakDraft) || 15));
    const cleanCycles = Math.min(10, Math.max(2, Number(cyclesDraft) || 4));

    onUpdateFocusSettings({
      focusCycleMinutes: cleanFocus,
      shortBreakMinutes: cleanShort,
      longBreakMinutes: cleanLong,
      cyclesBeforeLongBreak: cleanCycles,
    });

    if (activeTimer.status === 'idle') {
      onUpdateActiveTimer({
        ...activeTimer,
        targetDurationMinutes:
          activeTimer.phase === 'focus'
            ? cleanFocus
            : activeTimer.phase === 'short_break'
            ? cleanShort
            : cleanLong,
      });
    }

    setShowSettingsModal(false);
  };

  const displayMM = pad2(Math.floor(remainingSeconds / 60));
  const displaySS = pad2(remainingSeconds % 60);
  const progressPercentage = Math.min(
    100,
    Math.round((elapsedSeconds / targetTotalSeconds) * 100)
  );

  // Estatísticas reais de sessões para distinguir Tempo Registrado vs. Produtividade Efetiva
  const sessionMetrics = useMemo(() => {
    const totalMinutes = focusSessions.reduce(
      (acc, s) => acc + (s.actualDurationMinutes || 0),
      0
    );
    const completedCycles = focusSessions.filter((s) => s.completedCycle).length;
    const interruptedCycles = focusSessions.filter((s) => !s.completedCycle).length;
    const linkedToPriorityTasksMinutes = focusSessions
      .filter((s) => {
        if (!s.taskId) return false;
        const t = tasks.find((tk) => tk.id === s.taskId);
        return t && t.gutScore !== null && t.gutScore >= 40;
      })
      .reduce((acc, s) => acc + (s.actualDurationMinutes || 0), 0);

    return {
      totalMinutes,
      completedCycles,
      interruptedCycles,
      linkedToPriorityTasksMinutes,
    };
  }, [focusSessions, tasks]);

  const nextCycleWillTriggerLongBreak =
    (activeTimer.completedFocusCyclesCount + 1) % cyclesBeforeLongBreak === 0;

  return (
    <div className="space-y-6 pb-12">
      {/* Cabeçalho do Modo Foco */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs tabular-nums text-[#D2F0AC]">
            PILAR C · EXECUÇÃO FOCADA COM PRECISÃO POR TIMESTAMPS REAIS
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            Modo Foco & Sessões Pomodoro PACE
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="px-3.5 py-2 rounded-xl bg-[#16191B] border border-white/10 text-xs tabular-nums text-[#A7B8B2] tabular-nums">
            Ciclos no turno:{' '}
            <strong className="text-[#D2F0AC]">
              {activeTimer.completedFocusCyclesCount}
            </strong>{' '}
            (Pausa longa a cada {cyclesBeforeLongBreak})
          </div>
          <button
            type="button"
            onClick={() => {
              setFocusMinDraft(focusCycleMinutes);
              setShortBreakDraft(shortBreakMinutes);
              setLongBreakDraft(longBreakMinutes);
              setCyclesDraft(cyclesBeforeLongBreak);
              setShowSettingsModal(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-[#1C2023] hover:bg-[#262B2F] border border-white/10 text-xs font-medium text-[#D1DDD8] flex items-center gap-1.5 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5 text-[#D2F0AC]" />
            <span>Configurar durações ({focusCycleMinutes}/{shortBreakMinutes}/{longBreakMinutes}m)</span>
          </button>
        </div>
      </div>

      {/* Layout Principal: Temporizador Real (7 cols) + Contexto da Tarefa e Histórico (5 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Coluna Esquerda: Cronômetro com Precisão Date.now() (Tour Passo 6) */}
        <div
          data-tour="step-6-focus-block"
          className="lg:col-span-7 bg-[#16191B] border border-white/10 rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6"
        >
          {/* Seletor de Fase (Foco | Intervalo Curto | Intervalo Longo) */}
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/10">
            <div className="flex items-center gap-1.5 bg-[#0F1112] p-1 rounded-xl border border-white/10">
              {(
                [
                  {
                    id: 'focus',
                    label: `Foco (${focusCycleMinutes}m)`,
                  },
                  {
                    id: 'short_break',
                    label: `Pausa Curta (${shortBreakMinutes}m)`,
                  },
                  {
                    id: 'long_break',
                    label: `Pausa Longa (${longBreakMinutes}m)`,
                  },
                ] as const
              ).map((ph) => {
                const isCurrent = activeTimer.phase === ph.id;
                const isLocked =
                  activeTimer.status === 'running' || activeTimer.status === 'paused';
                return (
                  <button
                    key={ph.id}
                    type="button"
                    disabled={isLocked && !isCurrent}
                    onClick={() => handleSwitchPhaseIdle(ph.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isCurrent
                        ? 'bg-[#164E48] text-[#D2F0AC]'
                        : 'text-[#94A39E] hover:text-white disabled:opacity-35'
                    }`}
                  >
                    {ph.label}
                  </button>
                );
              })}
            </div>

            <span className="text-[11px] tabular-nums text-[#7C8C87] hidden sm:inline">
              Sincronizado via Date.now()
            </span>
          </div>

          {/* Seletor da Demanda Vinculada */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#A7B8B2]">
              Demanda ativa vinculada a esta sessão de foco:
            </label>
            <select
              value={activeTimer.selectedTaskId || ''}
              disabled={activeTimer.status === 'running'}
              onChange={(e) => handleSelectTask(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F1112] border border-white/10 focus:border-[#D2F0AC] focus:outline-none text-xs text-white disabled:opacity-60"
            >
              <option value="">
                Selecionar demanda do backlog / planejamento...
              </option>
              {selectableTasks.map((t) => {
                const tier = getGUTTierInfo(t.gutScore);
                const isToday = t.plannedDate === todayStr || t.dueDate === todayStr;
                return (
                  <option key={t.id} value={t.id}>
                    {isToday ? '[HOJE] ' : ''}
                    {t.gutScore !== null
                      ? `[GUT ${t.gutScore} · ${tier.label}] `
                      : '[A priorizar] '}
                    {t.title} — Restam {formatMinutesHuman(t.remainingMinutes)}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Mostrador Digital Tabular do Cronômetro */}
          <div className="py-6 text-center space-y-4">
            <div className="inline-block px-3 py-1 rounded-lg bg-[#0F1112] border border-white/10 text-[11px] tabular-nums text-[#D2F0AC]">
              {activeTimer.phase === 'focus'
                ? activeTimer.status === 'running'
                  ? 'EM EXECUÇÃO FOCADA · TIMESTAMPS REAIS ATIVOS'
                  : activeTimer.status === 'paused'
                  ? 'SESSÃO PAUSADA'
                  : 'PRONTO PARA INICIAR CICLO DE FOCO'
                : 'INTERVALO DE RECUPERAÇÃO COGNITIVA'}
            </div>

            <div className="tabular-nums text-6xl sm:text-7xl font-bold tracking-tight text-white tabular-nums">
              {displayMM}:{displaySS}
            </div>

            <div className="max-w-md mx-auto space-y-1.5">
              <div className="w-full h-2 bg-[#0F1112] border border-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#D2F0AC] transition-all duration-200"
                  style={{ width: `${progressPercentage}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] tabular-nums text-[#94A39E] tabular-nums">
                <span>Decorrido: {formatMinutesHuman(Math.floor(elapsedSeconds / 60))} ({elapsedSeconds}s)</span>
                <span>Alvo: {activeTimer.targetDurationMinutes} min</span>
              </div>
            </div>
          </div>

          {/* Botões de Controle do Cronômetro (Iniciar, Pausar, Retomar, Interromper, Concluir) */}
          <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-center gap-3">
            {activeTimer.status === 'idle' && (
              <button
                type="button"
                onClick={handleStartSession}
                className="px-6 py-3 rounded-xl bg-[#D2F0AC] hover:bg-[#c3e896] text-[#202B29] text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>
                  {activeTimer.phase === 'focus'
                    ? 'Iniciar sessão de foco'
                    : 'Iniciar intervalo'}
                </span>
              </button>
            )}

            {activeTimer.status === 'running' && (
              <>
                <button
                  type="button"
                  onClick={handlePauseSession}
                  className="px-5 py-2.5 rounded-xl bg-[#164E48] hover:bg-[#1e665e] text-white border border-[#398B80]/50 text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  <Pause className="w-4 h-4 text-[#D2F0AC]" />
                  <span>Pausar</span>
                </button>

                <button
                  type="button"
                  onClick={handleTriggerManualFinish}
                  className="px-5 py-2.5 rounded-xl bg-[#D2F0AC] hover:bg-[#c3e896] text-[#202B29] text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Concluir ciclo agora</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowInterruptModal(true)}
                  className="px-4 py-2.5 rounded-xl bg-[#1C2023] hover:bg-red-950/50 text-[#A7B8B2] hover:text-red-300 border border-white/10 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Interromper</span>
                </button>
              </>
            )}

            {activeTimer.status === 'paused' && (
              <>
                <button
                  type="button"
                  onClick={handleResumeSession}
                  className="px-6 py-2.5 rounded-xl bg-[#D2F0AC] hover:bg-[#c3e896] text-[#202B29] text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>Retomar sessão</span>
                </button>

                <button
                  type="button"
                  onClick={handleTriggerManualFinish}
                  className="px-4 py-2.5 rounded-xl bg-[#164E48] hover:bg-[#1e665e] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#D2F0AC]" />
                  <span>Concluir ciclo com tempo atual</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowInterruptModal(true)}
                  className="px-4 py-2.5 rounded-xl bg-[#1C2023] hover:bg-red-950/50 text-[#A7B8B2] hover:text-red-300 border border-white/10 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Interromper</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Coluna Direita: Próximo Passo Físico da Tarefa Selecionada + Diferença entre Tempo Registrado vs. Produtividade Efetiva */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-6">
          {/* Card da Demanda Selecionada */}
          <div className="bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-4">
            <div className="text-xs tabular-nums text-[#D2F0AC]">
              GUIA DE EXECUÇÃO DA DEMANDA SELECIONADA
            </div>

            {selectedTask ? (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs text-[#94A39E] mb-1">
                    <span className="tabular-nums font-bold text-[#D2F0AC]">
                      {selectedTask.gutScore !== null
                        ? `GUT ${selectedTask.gutScore} (${getGUTTierInfo(selectedTask.gutScore).label})`
                        : 'A priorizar'}
                    </span>
                    <span className="tabular-nums">
                      Restam {formatMinutesHuman(selectedTask.remainingMinutes)}
                    </span>
                  </div>
                  <h2 className="font-display text-lg font-bold text-white">
                    {selectedTask.title}
                  </h2>
                </div>

                <div className="p-3.5 rounded-xl bg-[#1C2023] border border-[#398B80]/40">
                  <div className="text-[10px] tabular-nums text-[#D2F0AC] mb-1">
                    PRÓXIMA AÇÃO CONCRETA:
                  </div>
                  <div className="text-xs font-medium text-white">
                    {selectedTask.nextAction ||
                      'Nenhuma próxima ação específica cadastrada. Concentre-se no primeiro entregável concreto.'}
                  </div>
                </div>

                {/* Checklist de Subtarefas ao vivo durante o foco */}
                {selectedTask.subtasks && selectedTask.subtasks.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#D1DDD8]">
                      Subtarefas ({selectedTask.subtasks.filter((s) => s.completed).length}/
                      {selectedTask.subtasks.length})
                    </div>
                    <div className="space-y-1.5">
                      {selectedTask.subtasks.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() =>
                            onToggleTaskSubtaskDirect(selectedTask.id, st.id)
                          }
                          className="w-full text-left px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 hover:border-[#398B80] flex items-center gap-2.5 text-xs text-white cursor-pointer"
                        >
                          <div
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                              st.completed
                                ? 'bg-[#D2F0AC] border-[#D2F0AC] text-[#202B29]'
                                : 'border-[#398B80]'
                            }`}
                          >
                            {st.completed && <Check className="w-3 h-3" />}
                          </div>
                          <span
                            className={
                              st.completed ? 'line-through text-[#7C8C87]' : ''
                            }
                          >
                            {st.title}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-6 text-center space-y-2">
                <div className="tabular-nums text-xs text-[#7C8C87]">
                  Nenhuma demanda selecionada
                </div>
                <p className="text-xs text-[#94A39E]">
                  Selecione uma demanda ativa no menu ao lado para vincular os minutos de foco e abater automaticamente seu tempo restante.
                </p>
              </div>
            )}
          </div>

          {/* Card Educacional & Métrico: Tempo Registrado vs. Produtividade Efetiva */}
          <div className="bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#D2F0AC] shrink-0" />
              <span className="text-xs tabular-nums text-[#D2F0AC]">
                TEMPO REGISTRADO VS. PRODUTIVIDADE EFETIVA
              </span>
            </div>

            <p className="text-xs text-[#A7B8B2] leading-relaxed">
              No Método PACE, <strong>tempo cronometrado não é sinônimo de resultado</strong>.
              Acumular horas de tela sem clareza gera fadiga. A produtividade efetiva mede
              quanto do seu foco foi direcionado a entregas de alta prioridade GUT e à redução
              real do passivo de demandas.
            </p>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-3 rounded-xl bg-[#0F1112] border border-white/10">
                <div className="text-[11px] text-[#94A39E]">Tempo bruto registrado</div>
                <div className="tabular-nums text-lg font-bold text-white tabular-nums mt-0.5">
                  {focusSessions.length > 0
                    ? formatMinutesHuman(sessionMetrics.totalMinutes)
                    : 'Sem dados'}
                </div>
                <div className="text-[10px] tabular-nums text-[#7C8C87] tabular-nums">
                  {sessionMetrics.completedCycles} ciclos completos ·{' '}
                  {sessionMetrics.interruptedCycles} interrompidos
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#0F1112] border border-white/10">
                <div className="text-[11px] text-[#94A39E]">Foco em prioridades GUT ≥ 40</div>
                <div className="tabular-nums text-lg font-bold text-[#D2F0AC] tabular-nums mt-0.5">
                  {focusSessions.length > 0
                    ? formatMinutesHuman(sessionMetrics.linkedToPriorityTasksMinutes)
                    : 'Sem dados'}
                </div>
                <div className="text-[10px] text-[#7C8C87]">
                  Alavancagem real em entregas críticas/altas
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Histórico Recente de Sessões de Foco Registradas */}
      <section className="bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-white">
            Histórico de Sessões de Foco ({focusSessions.length})
          </h2>
          <span className="text-xs text-[#94A39E]">
            Registros persistidos com duração efetiva vinculada à tarefa
          </span>
        </div>

        {focusSessions.length === 0 ? (
          <div className="py-6 text-center text-xs tabular-nums text-[#7C8C87]">
            Sem dados — Nenhuma sessão de foco registrada neste ambiente ainda.
          </div>
        ) : (
          <div className="space-y-2">
            {focusSessions.slice(0, 8).map((sess) => {
              const linkedTask = tasks.find((t) => t.id === sess.taskId);
              return (
                <div
                  key={sess.id}
                  className="p-3.5 rounded-xl bg-[#0F1112] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-semibold text-white">
                      {linkedTask ? linkedTask.title : 'Sessão de foco livre (Sem demanda vinculada)'}
                    </div>
                    <div className="text-[11px] text-[#94A39E]">
                      {sess.completedCycle ? 'Ciclo concluído' : 'Ciclo interrompido'}
                      {sess.progressNote && ` · Progresso: "${sess.progressNote}"`}
                      {sess.interruptionNote && ` · Motivo: "${sess.interruptionNote}"`}
                    </div>
                  </div>
                  <div className="tabular-nums text-xs text-[#D2F0AC] tabular-nums shrink-0">
                    {sess.actualDurationMinutes} min efetivos (Planejado: {sess.plannedDurationMinutes}m)
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal: Fechamento Estruturado de Ciclo de Foco (Checkout) */}
      {activeTimer.status === 'checkout' && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#16191B] border border-[#D2F0AC]/60 rounded-2xl max-w-xl w-full overflow-hidden my-8">
            <div className="px-6 py-4 bg-[#164E48] border-b border-[#398B80]/40 flex items-center justify-between">
              <div>
                <div className="text-xs tabular-nums text-[#D2F0AC]">
                  FECHAMENTO ESTRUTURADO DO CICLO DE FOCO
                </div>
                <h3 className="font-display text-lg font-bold text-white">
                  Ciclo Concluído ({actualEffectiveMinutes} min efetivos)
                </h3>
              </div>
              <CheckCircle2 className="w-6 h-6 text-[#D2F0AC]" />
            </div>

            <div className="p-6 space-y-5">
              {/* 1. Registro do progresso realizado */}
              <div>
                <label className="block text-xs font-semibold text-white mb-1.5">
                  1. O que você avançou concretamente neste ciclo?
                </label>
                <input
                  type="text"
                  value={checkoutProgressNote}
                  onChange={(e) => setCheckoutProgressNote(e.target.value)}
                  placeholder="Ex.: Finalizei a validação do endpoint e escrevi 2 testes..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F1112] border border-white/10 focus:border-[#D2F0AC] focus:outline-none text-xs text-white"
                />
              </div>

              {/* 2. Atualização da Tarefa Vinculada (Tempo Restante, Subtarefas e Conclusão) */}
              {selectedTask && (
                <div className="p-4 rounded-xl bg-[#0F1112] border border-white/10 space-y-4">
                  <div className="text-xs font-semibold text-[#D2F0AC]">
                    2. Atualização da Demanda: "{selectedTask.title}"
                  </div>

                  {/* Checklist de Subtarefas no Fechamento */}
                  {checkoutSubtasks.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] text-[#94A39E]">
                        Marque as subtarefas concluídas durante a sessão:
                      </div>
                      {checkoutSubtasks.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() =>
                            setCheckoutSubtasks((prev) =>
                              prev.map((item) =>
                                item.id === st.id
                                  ? { ...item, completed: !item.completed }
                                  : item
                              )
                            )
                          }
                          className="w-full text-left px-3 py-2 rounded-lg bg-[#16191B] border border-white/10 flex items-center gap-2 text-xs text-white cursor-pointer"
                        >
                          <div
                            className={`w-4 h-4 rounded flex items-center justify-center border ${
                              st.completed
                                ? 'bg-[#D2F0AC] border-[#D2F0AC] text-[#202B29]'
                                : 'border-[#398B80]'
                            }`}
                          >
                            {st.completed && <Check className="w-3 h-3" />}
                          </div>
                          <span
                            className={
                              st.completed ? 'line-through text-[#7C8C87]' : ''
                            }
                          >
                            {st.title}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div>
                      <label className="block text-[11px] text-[#94A39E] mb-1">
                        Tempo restante estimado (min)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={2400}
                        step={5}
                        disabled={checkoutMarkTaskDone}
                        value={checkoutMarkTaskDone ? 0 : checkoutRemainingMinutes}
                        onChange={(e) =>
                          setCheckoutRemainingMinutes(
                            Math.max(0, parseInt(e.target.value, 10) || 0)
                          )
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#16191B] border border-white/10 tabular-nums text-xs text-white tabular-nums disabled:opacity-40"
                      />
                    </div>

                    <div className="pt-4">
                      <button
                        type="button"
                        onClick={() =>
                          setCheckoutMarkTaskDone(!checkoutMarkTaskDone)
                        }
                        className={`w-full py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                          checkoutMarkTaskDone
                            ? 'bg-[#D2F0AC] text-[#202B29] border-[#D2F0AC]'
                            : 'bg-[#16191B] text-[#D1DDD8] border-white/10 hover:border-[#398B80]'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {checkoutMarkTaskDone
                            ? 'Demanda marcada como Concluída!'
                            : 'Concluir demanda agora'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 3. Escolha do Próximo Passo (Intervalo Recomendado ou Novo Ciclo) */}
              <div className="space-y-2.5 pt-2">
                <div className="text-xs font-semibold text-white">
                  3. Como deseja prosseguir?
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      handleCompleteStructuredCheckout('start_recommended_break')
                    }
                    className="p-3.5 rounded-xl bg-[#D2F0AC] hover:bg-[#c3e896] text-[#202B29] text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 font-bold text-xs">
                      <Coffee className="w-4 h-4" />
                      <span>
                        Iniciar{' '}
                        {nextCycleWillTriggerLongBreak
                          ? `Intervalo Longo (${longBreakMinutes} min)`
                          : `Intervalo Curto (${shortBreakMinutes} min)`}
                      </span>
                    </div>
                    <div className="text-[11px] opacity-80 mt-1">
                      Recomendado pelo Método PACE para preservar energia cognitiva.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleCompleteStructuredCheckout('start_new_focus_cycle')
                    }
                    className="p-3.5 rounded-xl bg-[#164E48] hover:bg-[#1e665e] text-white border border-[#398B80]/50 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 font-bold text-xs text-[#D2F0AC]">
                      <Play className="w-4 h-4" />
                      <span>Continuar para novo ciclo ({focusCycleMinutes} min)</span>
                    </div>
                    <div className="text-[11px] text-[#D1DDD8] mt-1">
                      Inicia imediatamente um novo bloco de foco.
                    </div>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleCompleteStructuredCheckout('finish_idle')}
                  className="w-full py-2 rounded-xl bg-[#1C2023] hover:bg-[#262B2F] text-xs text-[#A7B8B2] hover:text-white transition-colors cursor-pointer"
                >
                  Apenas salvar registro e encerrar cronômetro
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Interromper Sessão */}
      {showInterruptModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#16191B] border border-white/10 rounded-2xl max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 bg-[#1C2023] border-b border-white/10 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                Interromper Sessão Atual
              </h3>
              <button
                type="button"
                onClick={() => setShowInterruptModal(false)}
                className="p-1 rounded-lg bg-[#262B2F] text-[#A7B8B2] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmInterruption} className="p-6 space-y-4">
              <p className="text-xs text-[#A7B8B2]">
                O tempo efetivamente decorrido até agora (
                <strong className="tabular-nums text-white">
                  {Math.max(1, Math.round(elapsedSeconds / 60))} min
                </strong>
                ) será registrado como sessão parcial. Deseja anotar o motivo da interrupção?
              </p>

              <input
                type="text"
                value={interruptionNote}
                onChange={(e) => setInterruptionNote(e.target.value)}
                placeholder="Ex.: Chamado urgente de produção / Ligação de cliente"
                className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white focus:border-[#D2F0AC] focus:outline-none"
              />

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInterruptModal(false)}
                  className="px-4 py-2 rounded-xl bg-[#262B2F] text-xs text-[#D1DDD8] cursor-pointer"
                >
                  Voltar à sessão
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white cursor-pointer"
                >
                  Confirmar interrupção
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Configurar Durações do Temporizador Pomodoro PACE */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#16191B] border border-white/10 rounded-2xl max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 bg-[#1C2023] border-b border-white/10 flex items-center justify-between">
              <div>
                <div className="text-xs tabular-nums text-[#D2F0AC]">
                  PARÂMETROS DO TEMPORIZADOR
                </div>
                <h3 className="font-display text-base font-bold text-white">
                  Configurar Ciclos de Foco e Intervalos
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="p-1 rounded-lg bg-[#262B2F] text-[#A7B8B2] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSettings} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#A7B8B2] mb-1">
                    Foco (min) — Padrão: 25
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={focusMinDraft}
                    onChange={(e) =>
                      setFocusMinDraft(parseInt(e.target.value, 10) || 25)
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B8B2] mb-1">
                    Intervalo curto (min) — Padrão: 5
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={shortBreakDraft}
                    onChange={(e) =>
                      setShortBreakDraft(parseInt(e.target.value, 10) || 5)
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B8B2] mb-1">
                    Intervalo longo (min) — Padrão: 15
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={longBreakDraft}
                    onChange={(e) =>
                      setLongBreakDraft(parseInt(e.target.value, 10) || 15)
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B8B2] mb-1">
                    Ciclos até pausa longa — Padrão: 4
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={10}
                    value={cyclesDraft}
                    onChange={(e) =>
                      setCyclesDraft(parseInt(e.target.value, 10) || 4)
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white tabular-nums"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="px-4 py-2 rounded-xl bg-[#262B2F] text-xs text-[#D1DDD8] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#D2F0AC] text-[#202B29] text-xs font-bold cursor-pointer"
                >
                  Salvar configurações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
