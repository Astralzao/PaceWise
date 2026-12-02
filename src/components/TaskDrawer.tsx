import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Link2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  DeadlineRenegotiationEntry,
  Goal,
  GUTValue,
  Subtask,
  Task,
  TaskDependency,
  TaskStatus,
  TaskVisibility,
} from '../types';
import {
  calculateDeterministicGUT,
  explainTaskPosition,
  getGUTTierInfo,
  GUT_SCALE_DESCRIPTORS,
  sortTasksDeterministic,
} from '../services/gutEngine';
import { formatLocalDateShort, getLocalNowISO } from '../utils/dateUtils';

interface TaskDrawerProps {
  isOpen: boolean;
  task: Task | null; // null quando criando nova demanda detalhada
  allTasks: Task[];
  goals: Goal[];
  dependencies: TaskDependency[];
  workspaceId: string;
  userId: string;
  isCorporate: boolean;
  onClose: () => void;
  onSaveTask: (task: Task, updatedDependencyTargetIds: string[]) => void;
  onDeleteTask?: (taskId: string) => void;
  onCreateQuickGoal?: (title: string, category: string) => Goal;
}

const DEFAULT_CATEGORIES = [
  'Trabalho',
  'Estudos',
  'Pessoal',
  'Entrega Cliente',
  'Processos Internos',
  'Governança & Contratos',
  'Saúde & Ritmo',
];

export const TaskDrawer: React.FC<TaskDrawerProps> = ({
  isOpen,
  task,
  allTasks,
  goals,
  dependencies,
  workspaceId,
  userId,
  isCorporate,
  onClose,
  onSaveTask,
  onDeleteTask,
  onCreateQuickGoal,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Trabalho');
  const [goalId, setGoalId] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState<string>('');
  const [plannedDate, setPlannedDate] = useState<string>('');
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(30);
  const [remainingMinutes, setRemainingMinutes] = useState<number>(30);
  const [gravity, setGravity] = useState<GUTValue>(null);
  const [urgency, setUrgency] = useState<GUTValue>(null);
  const [tendency, setTendency] = useState<GUTValue>(null);
  const [status, setStatus] = useState<TaskStatus>('backlog');
  const [nextAction, setNextAction] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [visibility, setVisibility] = useState<TaskVisibility>(
    isCorporate ? 'workspace' : 'private'
  );
  const [assigneeName, setAssigneeName] = useState('');
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [selectedDependencyIds, setSelectedDependencyIds] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newGoalTitle, setNewGoalTitle] = useState('');
  const [showNewGoalInput, setShowNewGoalInput] = useState(false);
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setConfirmDelete(false);
    setValidationError('');
    setShowNewGoalInput(false);

    if (task) {
      setTitle(task.title);
      setDescription(task.description || '');
      setCategory(task.category || 'Trabalho');
      setGoalId(task.goalId || null);
      setDueDate(task.dueDate ? task.dueDate.split('T')[0] : '');
      setPlannedDate(task.plannedDate ? task.plannedDate.split('T')[0] : '');
      setEstimatedMinutes(task.estimatedMinutes ?? 30);
      setRemainingMinutes(task.remainingMinutes ?? task.estimatedMinutes ?? 30);
      setGravity(task.gravity);
      setUrgency(task.urgency);
      setTendency(task.tendency);
      setStatus(task.status);
      setNextAction(task.nextAction || '');
      setBlockReason(task.blockReason || '');
      setVisibility(task.visibility || (isCorporate ? 'workspace' : 'private'));
      setAssigneeName(task.assigneeName || '');
      setSubtasks(task.subtasks || []);

      const existingDeps = dependencies
        .filter((d) => d.taskId === task.id)
        .map((d) => d.dependsOnTaskId);
      setSelectedDependencyIds(existingDeps);
    } else {
      setTitle('');
      setDescription('');
      setCategory(isCorporate ? 'Entrega Cliente' : 'Trabalho');
      setGoalId(null);
      setDueDate('');
      setPlannedDate('');
      setEstimatedMinutes(45);
      setRemainingMinutes(45);
      setGravity(null);
      setUrgency(null);
      setTendency(null);
      setStatus('backlog');
      setNextAction('');
      setBlockReason('');
      setVisibility(isCorporate ? 'workspace' : 'private');
      setAssigneeName('');
      setSubtasks([]);
      setSelectedDependencyIds([]);
    }
  }, [isOpen, task, dependencies, isCorporate]);

  const positionExplanation = useMemo(() => {
    if (!task) return null;
    const sortedActive = sortTasksDeterministic(
      allTasks.filter((t) => t.status !== 'done'),
      true
    );
    const idx = sortedActive.findIndex((t) => t.id === task.id);
    return explainTaskPosition(
      task,
      idx >= 0 ? idx : 0,
      allTasks,
      dependencies
    );
  }, [task, allTasks, dependencies]);

  if (!isOpen) return null;

  const liveGutScore = calculateDeterministicGUT(gravity, urgency, tendency);
  const tierInfo = getGUTTierInfo(liveGutScore);
  const hasPartialGut =
    (gravity !== null || urgency !== null || tendency !== null) && liveGutScore === null;

  const availableDependencyCandidates = allTasks.filter(
    (candidate) => candidate.id !== task?.id
  );

  const handleAddSubtask = () => {
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed) return;
    setSubtasks([
      ...subtasks,
      {
        id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: trimmed,
        completed: false,
      },
    ]);
    setNewSubtaskTitle('');
  };

  const handleToggleSubtask = (id: string) => {
    setSubtasks(
      subtasks.map((st) => (st.id === id ? { ...st, completed: !st.completed } : st))
    );
  };

  const handleRemoveSubtask = (id: string) => {
    setSubtasks(subtasks.filter((st) => st.id !== id));
  };

  const handleToggleDependency = (targetTaskId: string) => {
    if (selectedDependencyIds.includes(targetTaskId)) {
      setSelectedDependencyIds(selectedDependencyIds.filter((id) => id !== targetTaskId));
    } else {
      setSelectedDependencyIds([...selectedDependencyIds, targetTaskId]);
    }
  };

  const handleClearGUT = () => {
    setGravity(null);
    setUrgency(null);
    setTendency(null);
  };

  const handleQuickCreateGoal = () => {
    if (!newGoalTitle.trim() || !onCreateQuickGoal) return;
    const created = onCreateQuickGoal(newGoalTitle.trim(), category);
    setGoalId(created.id);
    setNewGoalTitle('');
    setShowNewGoalInput(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setValidationError('Informe o título da demanda para salvar.');
      return;
    }

    const now = getLocalNowISO();
    const finalStatus: TaskStatus = status;
    const finalRemaining =
      finalStatus === 'done' ? 0 : Math.max(0, Number(remainingMinutes) || 0);
    const finalEstimated = Math.max(1, Number(estimatedMinutes) || 30);

    const prevDueDate = task?.dueDate ? task.dueDate.split('T')[0] : null;
    const nextDueDate = dueDate || null;

    let renegotiatedCount = task?.renegotiatedCount || 0;
    let renegotiationHistory: DeadlineRenegotiationEntry[] =
      task?.renegotiationHistory || [];

    if (task && prevDueDate && nextDueDate && prevDueDate !== nextDueDate) {
      renegotiatedCount += 1;
      renegotiationHistory = [
        {
          previousDueDate: prevDueDate,
          newDueDate: nextDueDate,
          renegotiatedAt: now,
        },
        ...renegotiationHistory,
      ];
    }

    const savedTask: Task = {
      id: task?.id || `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      workspaceId,
      userId,
      assigneeName: assigneeName.trim() || undefined,
      title: title.trim(),
      description: description.trim(),
      category: category.trim() || 'Geral',
      goalId,
      dueDate: nextDueDate,
      plannedDate: plannedDate || null,
      estimatedMinutes: finalEstimated,
      remainingMinutes: finalRemaining,
      gravity,
      urgency,
      tendency,
      gutScore: liveGutScore,
      status: finalStatus,
      subtasks,
      nextAction: nextAction.trim(),
      blockReason: blockReason.trim(),
      isManualPriority: task?.isManualPriority ?? false,
      manualOrderIndex: task?.manualOrderIndex ?? null,
      visibility,
      completedAt: finalStatus === 'done' ? task?.completedAt || now : null,
      renegotiatedCount,
      renegotiationHistory,
      prioritizedForToday: task?.prioritizedForToday ?? null,
      createdAt: task?.createdAt || now,
      updatedAt: now,
    };

    onSaveTask(savedTask, selectedDependencyIds);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex justify-end">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 w-full max-w-2xl bg-[#16191B] border-l border-white/10 h-full flex flex-col justify-between overflow-hidden">
        {/* Cabeçalho Limpo Estilo Linear */}
        <div className="px-6 py-4 bg-[#16191B] border-b border-white/10 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-[#94A39E]">
              {task ? 'Detalhes da demanda' : 'Nova demanda'}
            </div>
            <h2 className="font-display text-lg font-semibold text-white">
              {task ? task.title : 'Cadastrar demanda estruturada'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#94A39E] hover:text-white hover:bg-[#1C2023] transition-colors cursor-pointer"
            aria-label="Fechar painel lateral"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Formulário com rolagem interna */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {validationError && (
            <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/30 text-xs text-red-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Explicação detalhada da posição na fila (movida da lista para o Drawer) */}
          {task && positionExplanation && (
            <div className="px-4 py-3 rounded-lg bg-[#1C2023] border border-white/10 text-xs text-[#A7B8B2] space-y-1">
              <div className="text-[11px] font-medium text-[#ECEFED]">
                Posição na fila recomendada
              </div>
              <p className="text-xs text-[#94A39E] leading-relaxed">
                {positionExplanation}
              </p>
              {task.renegotiationHistory && task.renegotiationHistory.length > 0 && (
                <div className="pt-2 mt-2 border-t border-white/10 flex items-center gap-2 text-[11px] text-amber-300/90 tabular-nums">
                  <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Prazo renegociado {task.renegotiationHistory.length}x (última alteração:{' '}
                    {formatLocalDateShort(task.renegotiationHistory[0].previousDueDate)} →{' '}
                    {formatLocalDateShort(task.renegotiationHistory[0].newDueDate)})
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Título, Próxima Ação e Descrição */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                Título da demanda *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (validationError) setValidationError('');
                }}
                placeholder="Ex.: Homologar módulo de pagamento com cliente"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F1112] border border-white/10 focus:border-[#398B80] focus:outline-none text-sm font-medium text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                Próxima ação concreta (passo físico imediato)
              </label>
              <input
                type="text"
                value={nextAction}
                onChange={(e) => setNextAction(e.target.value)}
                placeholder="Ex.: Abrir arquivo config.ts e testar rota /health em ambiente local"
                className="w-full px-3.5 py-2 rounded-lg bg-[#0F1112] border border-white/10 focus:border-[#398B80] focus:outline-none text-xs text-white"
              />
              <p className="text-[11px] text-[#7C8C87] mt-1">
                Definir o próximo passo concreto reduz o atrito ao iniciar uma sessão de foco.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                Descrição e contexto
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Critérios de aceite, links úteis ou observações..."
                className="w-full px-3.5 py-2 rounded-lg bg-[#0F1112] border border-white/10 focus:border-[#398B80] focus:outline-none text-xs text-white"
              />
            </div>
          </div>

          {/* Matriz GUT Determinística */}
          <div className="pt-4 border-t border-white/10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-white">
                  Priorização GUT (Gravidade × Urgência × Tendência)
                </h3>
                <p className="text-xs text-[#94A39E] mt-0.5">
                  Notas de 1 a 5. Sem as 3 notas, a demanda permanece como "A priorizar".
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="px-3 py-1.5 rounded-lg bg-[#1C2023] border border-white/10 text-right">
                  <div className="text-[11px] text-[#94A39E]">Prioridade calculada</div>
                  <div className="text-xs font-semibold text-[#ECEFED] tabular-nums">
                    {liveGutScore !== null
                      ? `${tierInfo.label} · ${liveGutScore}`
                      : 'A priorizar'}
                  </div>
                </div>
                {(gravity !== null || urgency !== null || tendency !== null) && (
                  <button
                    type="button"
                    onClick={handleClearGUT}
                    title="Limpar notas e deixar como A priorizar"
                    className="p-2 rounded-lg bg-[#1C2023] hover:bg-white/10 text-xs text-[#94A39E] hover:text-white transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {hasPartialGut && (
              <div className="p-2.5 rounded-lg bg-amber-950/30 border border-amber-500/30 text-xs text-amber-200">
                Selecione as 3 dimensões (G, U e T) para calcular a prioridade final, ou limpe para manter como "A priorizar".
              </div>
            )}

            <div className="space-y-3">
              {/* Gravidade */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-white">G — Gravidade (impacto)</span>
                  <span className="text-[#94A39E] text-[11px]">
                    {gravity
                      ? GUT_SCALE_DESCRIPTORS.find((d) => d.value === gravity)?.gravityDesc
                      : 'Não avaliada'}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {GUT_SCALE_DESCRIPTORS.map((desc) => (
                    <button
                      key={`g-${desc.value}`}
                      type="button"
                      onClick={() => setGravity(desc.value)}
                      className={`py-1.5 px-2 rounded-lg tabular-nums text-xs font-semibold border transition-colors cursor-pointer ${
                        gravity === desc.value
                          ? 'bg-[#164E48] text-[#D2F0AC] border-[#398B80]'
                          : 'bg-[#0F1112] text-[#94A39E] border-white/10 hover:border-white/25'
                      }`}
                    >
                      {desc.value}
                    </button>
                  ))}
                </div>
              </div>

              {/* Urgência */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-white">U — Urgência (prazo)</span>
                  <span className="text-[#94A39E] text-[11px]">
                    {urgency
                      ? GUT_SCALE_DESCRIPTORS.find((d) => d.value === urgency)?.urgencyDesc
                      : 'Não avaliada'}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {GUT_SCALE_DESCRIPTORS.map((desc) => (
                    <button
                      key={`u-${desc.value}`}
                      type="button"
                      onClick={() => setUrgency(desc.value)}
                      className={`py-1.5 px-2 rounded-lg tabular-nums text-xs font-semibold border transition-colors cursor-pointer ${
                        urgency === desc.value
                          ? 'bg-[#164E48] text-[#D2F0AC] border-[#398B80]'
                          : 'bg-[#0F1112] text-[#94A39E] border-white/10 hover:border-white/25'
                      }`}
                    >
                      {desc.value}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tendência */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-white">T — Tendência (agravamento)</span>
                  <span className="text-[#94A39E] text-[11px]">
                    {tendency
                      ? GUT_SCALE_DESCRIPTORS.find((d) => d.value === tendency)?.tendencyDesc
                      : 'Não avaliada'}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {GUT_SCALE_DESCRIPTORS.map((desc) => (
                    <button
                      key={`t-${desc.value}`}
                      type="button"
                      onClick={() => setTendency(desc.value)}
                      className={`py-1.5 px-2 rounded-lg tabular-nums text-xs font-semibold border transition-colors cursor-pointer ${
                        tendency === desc.value
                          ? 'bg-[#164E48] text-[#D2F0AC] border-[#398B80]'
                          : 'bg-[#0F1112] text-[#94A39E] border-white/10 hover:border-white/25'
                      }`}
                    >
                      {desc.value}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Classificação, Projeto/Objetivo, Status e Visibilidade */}
          <div className="pt-4 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs text-white focus:border-[#398B80] focus:outline-none"
              >
                {DEFAULT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[#A7B8B2]">
                  Projeto / Objetivo
                </label>
                {onCreateQuickGoal && (
                  <button
                    type="button"
                    onClick={() => setShowNewGoalInput(!showNewGoalInput)}
                    className="text-[11px] text-[#398B80] hover:text-[#D2F0AC] cursor-pointer"
                  >
                    {showNewGoalInput ? 'Cancelar' : '+ Novo objetivo'}
                  </button>
                )}
              </div>
              {showNewGoalInput ? (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newGoalTitle}
                    onChange={(e) => setNewGoalTitle(e.target.value)}
                    placeholder="Nome do objetivo..."
                    className="flex-1 px-2.5 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleQuickCreateGoal}
                    className="px-3 py-2 rounded-lg bg-[#164E48] text-white text-xs font-medium cursor-pointer"
                  >
                    Criar
                  </button>
                </div>
              ) : (
                <select
                  value={goalId || ''}
                  onChange={(e) => setGoalId(e.target.value || null)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs text-white focus:border-[#398B80] focus:outline-none"
                >
                  <option value="">Sem objetivo específico</option>
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title} ({g.category})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs text-white focus:border-[#398B80] focus:outline-none"
              >
                <option value="backlog">Backlog</option>
                <option value="todo">A fazer</option>
                <option value="in_progress">Em andamento</option>
                <option value="blocked">Bloqueada</option>
                <option value="done">Concluída</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                Visibilidade
              </label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as TaskVisibility)}
                className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs text-white focus:border-[#398B80] focus:outline-none"
              >
                <option value="private">Privada</option>
                <option value="workspace">Compartilhada no Workspace</option>
              </select>
            </div>
          </div>

          {/* Motivo de Bloqueio */}
          {(status === 'blocked' || blockReason.trim().length > 0) && (
            <div className="p-3.5 rounded-lg bg-amber-950/25 border border-amber-500/30 space-y-1.5">
              <label className="block text-xs font-medium text-amber-300">
                Motivo do bloqueio / impedimento externo
              </label>
              <input
                type="text"
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                placeholder="Ex.: Aguardando liberação de credencial ou aprovação do cliente..."
                className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-amber-500/30 text-xs text-white focus:outline-none"
              />
            </div>
          )}

          {/* Datas Locais e Tempo Estimado / Restante */}
          <div className="pt-4 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                Prazo
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs tabular-nums text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                Data planejada
              </label>
              <input
                type="date"
                value={plannedDate}
                onChange={(e) => setPlannedDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs tabular-nums text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                Estimado (min)
              </label>
              <input
                type="number"
                min={5}
                max={2400}
                step={5}
                value={estimatedMinutes}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10) || 0;
                  setEstimatedMinutes(val);
                  if (!task) setRemainingMinutes(val);
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs tabular-nums text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                Restante (min)
              </label>
              <input
                type="number"
                min={0}
                max={2400}
                step={5}
                value={remainingMinutes}
                onChange={(e) => setRemainingMinutes(parseInt(e.target.value, 10) || 0)}
                className="w-full px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs tabular-nums text-white"
              />
            </div>
          </div>

          {/* Subtarefas / Checklist */}
          <div className="pt-4 border-t border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">
                Subtarefas ({subtasks.filter((s) => s.completed).length}/{subtasks.length})
              </span>
            </div>

            {subtasks.length > 0 && (
              <div className="space-y-1.5">
                {subtasks.map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleSubtask(st.id)}
                      className="flex items-center gap-2.5 text-left text-xs text-white flex-1 cursor-pointer"
                    >
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center border ${
                          st.completed
                            ? 'bg-[#398B80] border-[#398B80] text-[#0F1112]'
                            : 'border-white/25'
                        }`}
                      >
                        {st.completed && <Check className="w-3 h-3" />}
                      </div>
                      <span className={st.completed ? 'line-through text-[#7C8C87]' : ''}>
                        {st.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveSubtask(st.id)}
                      className="text-[#7C8C87] hover:text-red-400 p-1 cursor-pointer"
                      aria-label="Remover subtarefa"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                onKeyDown={(e) =>
                  e.key === 'Enter' && (e.preventDefault(), handleAddSubtask())
                }
                placeholder="Adicionar subtarefa..."
                className="flex-1 px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10 text-xs text-white focus:border-[#398B80] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddSubtask}
                className="px-3 py-2 rounded-lg bg-[#1C2023] hover:bg-white/10 border border-white/10 text-xs font-medium text-white transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Incluir</span>
              </button>
            </div>
          </div>

          {/* Dependências entre Tarefas */}
          <div className="pt-4 border-t border-white/10 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Link2 className="w-3.5 h-3.5 text-[#398B80]" />
              <span>Dependências (predecessoras necessárias)</span>
            </div>

            {availableDependencyCandidates.length === 0 ? (
              <div className="text-xs text-[#7C8C87]">
                Nenhuma outra demanda cadastrada para vincular como dependência.
              </div>
            ) : (
              <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                {availableDependencyCandidates.map((cand) => {
                  const isSelected = selectedDependencyIds.includes(cand.id);
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => handleToggleDependency(cand.id)}
                      className={`w-full text-left px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#164E48]/50 border-[#398B80] text-white'
                          : 'bg-[#0F1112] border-white/10 text-[#A7B8B2] hover:border-white/20'
                      }`}
                    >
                      <div className="truncate">
                        <span className="font-medium">{cand.title}</span>
                        <span className="text-[11px] text-[#7C8C87] ml-2">
                          ({cand.status === 'done' ? 'Concluída' : 'Pendente'})
                        </span>
                      </div>
                      {isSelected && (
                        <span className="text-[11px] text-[#D2F0AC] shrink-0">
                          Pré-requisito
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </form>

        {/* Rodapé do Drawer */}
        <div className="px-6 py-4 bg-[#16191B] border-t border-white/10 flex items-center justify-between gap-3">
          {task && onDeleteTask ? (
            confirmDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onDeleteTask(task.id);
                    onClose();
                  }}
                  className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Confirmar exclusão
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-2 rounded-lg bg-[#1C2023] text-xs text-[#A7B8B2] hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="px-3 py-2 rounded-lg bg-[#1C2023] hover:bg-red-950/50 text-xs font-medium text-[#A7B8B2] hover:text-red-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Excluir</span>
              </button>
            )
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[#1C2023] hover:bg-white/10 text-xs font-medium text-[#D1DDD8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="px-5 py-2 rounded-lg bg-[#164E48] hover:bg-[#1e665e] border border-[#398B80]/50 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-[#D2F0AC]" />
              <span>Salvar demanda</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
