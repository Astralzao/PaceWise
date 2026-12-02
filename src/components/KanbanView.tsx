import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  GripVertical,
  Lock,
  Play,
  Plus,
  Sliders,
  X,
} from 'lucide-react';
import {
  Task,
  TaskDependency,
  TaskStatus,
} from '../types';
import {
  evaluateTaskReadiness,
  getGUTTierInfo,
  sortTasksDeterministic,
} from '../services/gutEngine';
import {
  formatLocalDateShort,
  formatMinutesHuman,
} from '../utils/dateUtils';

interface KanbanViewProps {
  tasks: Task[];
  dependencies: TaskDependency[];
  wipLimit: number;
  onUpdateWipLimit: (newLimit: number) => void;
  onMoveTaskStatus: (
    taskId: string,
    targetStatus: TaskStatus,
    blockReason?: string
  ) => void;
  onSelectTaskForEdit: (task: Task) => void;
  onStartFocusOnTask: (taskId: string) => void;
  onOpenNewTask: () => void;
}

const KANBAN_COLUMNS: {
  status: TaskStatus;
  title: string;
  subtitle: string;
}[] = [
  {
    status: 'backlog',
    title: '1. Backlog',
    subtitle: 'Demandas capturadas aguardando priorização ou alocação',
  },
  {
    status: 'todo',
    title: '2. A fazer',
    subtitle: 'Priorizadas e prontas para entrar em execução',
  },
  {
    status: 'in_progress',
    title: '3. Em andamento',
    subtitle: 'Execução ativa protegida por limite WIP',
  },
  {
    status: 'blocked',
    title: '4. Bloqueado',
    subtitle: 'Retidas por impedimento externo ou dependência',
  },
  {
    status: 'done',
    title: '5. Concluído',
    subtitle: 'Entregas finalizadas com timestamp registrado',
  },
];

export const KanbanView: React.FC<KanbanViewProps> = ({
  tasks,
  dependencies,
  wipLimit,
  onUpdateWipLimit,
  onMoveTaskStatus,
  onSelectTaskForEdit,
  onStartFocusOnTask,
  onOpenNewTask,
}) => {
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);

  // Estado para confirmação explícita de exceção de Limite WIP
  const [wipWarningRequest, setWipWarningRequest] = useState<{
    task: Task;
    currentInProgressCount: number;
    hasUnfinishedDeps: boolean;
    unresolvedDepTitles: string[];
  } | null>(null);

  // Estado para modal obrigatório de motivo de bloqueio ao mover para "Bloqueado"
  const [blockReasonRequest, setBlockReasonRequest] = useState<{
    task: Task;
    reasonDraft: string;
    error: string;
  } | null>(null);

  const tasksByColumn = useMemo(() => {
    const grouped: Record<TaskStatus, Task[]> = {
      backlog: [],
      todo: [],
      in_progress: [],
      blocked: [],
      done: [],
    };
    const sorted = sortTasksDeterministic(tasks, true);
    for (const t of sorted) {
      grouped[t.status].push(t);
    }
    return grouped;
  }, [tasks]);

  const inProgressCount = tasksByColumn.in_progress.length;

  /**
   * Ponto central de validação ao tentar mover uma tarefa para qualquer coluna
   * (seja via Drag-and-Drop ou via seletor acessível no cartão).
   */
  const requestStatusTransition = (taskId: string, targetStatus: TaskStatus) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status === targetStatus) return;

    // Regra 1: Mover para "Bloqueado" exige obrigatoriamente informar o motivo de bloqueio
    if (targetStatus === 'blocked') {
      setBlockReasonRequest({
        task,
        reasonDraft: task.blockReason || '',
        error: '',
      });
      return;
    }

    // Regra 2: Mover para "Em andamento" verifica o limite WIP (padrão 2) e dependências pendentes
    if (targetStatus === 'in_progress') {
      const readiness = evaluateTaskReadiness(task, tasks, dependencies);
      if (inProgressCount >= wipLimit || readiness.hasUnfinishedDependencies) {
        setWipWarningRequest({
          task,
          currentInProgressCount: inProgressCount,
          hasUnfinishedDeps: readiness.hasUnfinishedDependencies,
          unresolvedDepTitles: readiness.unresolvedDependencyTitles,
        });
        return;
      }
    }

    onMoveTaskStatus(task.id, targetStatus);
  };

  const handleConfirmWipException = () => {
    if (!wipWarningRequest) return;
    onMoveTaskStatus(wipWarningRequest.task.id, 'in_progress');
    setWipWarningRequest(null);
  };

  const handleConfirmBlockReason = (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockReasonRequest) return;
    const trimmed = blockReasonRequest.reasonDraft.trim();
    if (!trimmed) {
      setBlockReasonRequest({
        ...blockReasonRequest,
        error: 'Descreva obrigatoriamente o motivo do bloqueio antes de mover a demanda.',
      });
      return;
    }
    onMoveTaskStatus(blockReasonRequest.task.id, 'blocked', trimmed);
    setBlockReasonRequest(null);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Cabeçalho do Kanban & Configuração de Limite WIP */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs tabular-nums text-[#D2F0AC]">
            PILAR C · CONCRETIZAÇÃO COM FOCO E CONTROLE DE FLUXO
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            Quadro Kanban & Limite WIP
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Controle Configurável de Limite WIP (Valor inicial padrão: 2 tarefas) */}
          <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#16191B] border border-white/10">
            <Sliders className="w-3.5 h-3.5 text-[#D2F0AC]" />
            <span className="text-xs text-[#A7B8B2]">
              Limite WIP (Em andamento):
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onUpdateWipLimit(Math.max(1, wipLimit - 1))}
                className="w-6 h-6 rounded bg-[#1C2023] hover:bg-[#262B2F] text-xs tabular-nums font-bold text-white cursor-pointer"
                aria-label="Reduzir limite WIP"
              >
                -
              </button>
              <span className="tabular-nums text-xs font-bold text-[#D2F0AC] px-2 tabular-nums">
                {wipLimit} {wipLimit === 1 ? 'tarefa' : 'tarefas'}
              </span>
              <button
                type="button"
                onClick={() => onUpdateWipLimit(Math.min(10, wipLimit + 1))}
                className="w-6 h-6 rounded bg-[#1C2023] hover:bg-[#262B2F] text-xs tabular-nums font-bold text-white cursor-pointer"
                aria-label="Aumentar limite WIP"
              >
                +
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenNewTask}
            className="px-4 py-2 rounded-xl bg-[#D2F0AC] hover:bg-[#c3e896] text-[#202B29] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nova demanda</span>
          </button>
        </div>
      </div>

      {/* Banner de Status WIP */}
      <div
        className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
          inProgressCount > wipLimit
            ? 'bg-red-950/30 border-red-500/40 text-red-200'
            : inProgressCount === wipLimit
            ? 'bg-amber-950/25 border-amber-500/35 text-amber-200'
            : 'bg-[#16191B] border-white/10 text-[#A7B8B2]'
        }`}
      >
        <div className="flex items-center gap-2">
          {inProgressCount >= wipLimit && (
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
          )}
          <span>
            Ocupação atual de <strong>Em andamento</strong>:{' '}
            <strong className="tabular-nums text-white">
              {inProgressCount} / {wipLimit}
            </strong>
            .{' '}
            {inProgressCount > wipLimit
              ? 'Você ultrapassou o limite WIP configurado via confirmação de exceção. Conclua ou retorne itens para "A fazer" para evitar perda por troca de contexto.'
              : inProgressCount === wipLimit
              ? 'Limite WIP atingido. Novas entradas em "Em andamento" exigirão confirmação explícita de exceção.'
              : 'Fluxo saudável. Você pode mover demandas pelo arrastar e soltar ou pelo seletor de status em cada cartão.'}
          </span>
        </div>
      </div>

      {/* As 5 Colunas do Kanban */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-stretch">
        {KANBAN_COLUMNS.map((col) => {
          const colTasks = tasksByColumn[col.status];
          const isWipCol = col.status === 'in_progress';
          const isOverWip = isWipCol && colTasks.length > wipLimit;
          const isAtWip = isWipCol && colTasks.length === wipLimit;
          const isDropTarget = dragOverColumn === col.status;

          return (
            <div
              key={col.status}
              data-tour={isWipCol ? 'step-5-kanban-wip' : undefined}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverColumn !== col.status) {
                  setDragOverColumn(col.status);
                }
              }}
              onDragLeave={() => {
                if (dragOverColumn === col.status) {
                  setDragOverColumn(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverColumn(null);
                if (draggedTaskId) {
                  requestStatusTransition(draggedTaskId, col.status);
                  setDraggedTaskId(null);
                }
              }}
              className={`rounded-2xl p-4 bg-[#16191B] border flex flex-col justify-between min-h-[420px] transition-colors ${
                isDropTarget
                  ? 'border-[#D2F0AC] bg-[#1C2023]'
                  : isOverWip
                  ? 'border-red-500/50'
                  : isAtWip
                  ? 'border-amber-500/40'
                  : 'border-white/10'
              }`}
            >
              <div className="space-y-3">
                {/* Cabeçalho da Coluna */}
                <div className="pb-3 border-b border-white/10">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-white">
                      {col.title}
                    </h2>
                    <span
                      className={`tabular-nums text-xs font-bold tabular-nums ${
                        isOverWip
                          ? 'text-red-400'
                          : isWipCol
                          ? 'text-[#D2F0AC]'
                          : 'text-[#94A39E]'
                      }`}
                    >
                      {isWipCol ? `${colTasks.length}/${wipLimit}` : colTasks.length}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#7C8C87] mt-0.5">{col.subtitle}</p>
                </div>

                {/* Lista de Cartões da Coluna */}
                <div className="space-y-2.5">
                  {colTasks.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#7C8C87] border border-dashed border-white/10 rounded-xl">
                      {tasks.length === 0 ? 'Sem dados' : 'Nenhuma demanda'}
                    </div>
                  ) : (
                    colTasks.map((task) => {
                      const tier = getGUTTierInfo(task.gutScore);
                      const readiness = evaluateTaskReadiness(
                        task,
                        tasks,
                        dependencies
                      );

                      const dueLabel = task.dueDate
                        ? readiness.isOverdue
                          ? `Vencida ${formatLocalDateShort(task.dueDate)}`
                          : `Prazo ${formatLocalDateShort(task.dueDate)}`
                        : 'Sem prazo';

                      return (
                        <div
                          key={task.id}
                          draggable
                          onDragStart={() => setDraggedTaskId(task.id)}
                          onDragEnd={() => {
                            setDraggedTaskId(null);
                            setDragOverColumn(null);
                          }}
                          className={`p-3 rounded-lg bg-[#0F1112] border transition-colors space-y-2 ${
                            readiness.isOverdue && task.status !== 'done'
                              ? 'border-amber-500/35 hover:border-amber-400/60'
                              : col.status === 'blocked'
                              ? 'border-amber-500/30 hover:border-amber-400/50'
                              : 'border-white/10 hover:border-white/25'
                          }`}
                        >
                          {/* Linha 1: Título da tarefa + Badge compacto de prioridade */}
                          <div className="flex items-start justify-between gap-2">
                            <div
                              onClick={() => onSelectTaskForEdit(task)}
                              className={`text-xs font-medium cursor-pointer hover:text-[#D2F0AC] leading-snug flex-1 ${
                                task.status === 'done'
                                  ? 'line-through text-[#7C8C87]'
                                  : 'text-[#ECEFED]'
                              }`}
                            >
                              {task.title}
                            </div>
                            <span
                              onClick={() => onSelectTaskForEdit(task)}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium tabular-nums shrink-0 cursor-pointer ${
                                task.gutScore === null
                                  ? 'bg-[#1C2023] text-[#94A39E] border border-white/10'
                                  : task.gutScore >= 80
                                  ? 'bg-[#164E48] text-[#D2F0AC]'
                                  : task.gutScore >= 40
                                  ? 'bg-[#164E48]/40 text-[#ECEFED]'
                                  : 'bg-[#1C2023] text-[#A7B8B2]'
                              }`}
                            >
                              {task.gutScore !== null
                                ? `${tier.label} · ${task.gutScore}`
                                : 'A priorizar'}
                            </span>
                          </div>

                          {/* Linha 2: Categoria + Prazo + Tempo restante (em uma única linha discreta) */}
                          <div className="text-[11px] text-[#94A39E] flex flex-wrap items-center gap-1.5 tabular-nums">
                            <span>{task.category}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                readiness.isOverdue && task.status !== 'done'
                                  ? 'text-amber-300 font-medium'
                                  : ''
                              }
                            >
                              {dueLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatMinutesHuman(task.remainingMinutes)}</span>
                          </div>

                          {/* Motivo de Bloqueio (quando bloqueada) */}
                          {task.status === 'blocked' && task.blockReason && (
                            <div className="text-[11px] text-amber-300/90 truncate">
                              Bloqueio: {task.blockReason}
                            </div>
                          )}

                          {/* Seletor Acessível de Status + Ação de Foco */}
                          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                            <select
                              value={task.status}
                              onChange={(e) =>
                                requestStatusTransition(
                                  task.id,
                                  e.target.value as TaskStatus
                                )
                              }
                              aria-label={`Mudar status de ${task.title}`}
                              className="flex-1 bg-[#16191B] border border-white/10 rounded px-2 py-1 text-[11px] text-[#D1DDD8] focus:outline-none"
                            >
                              <option value="backlog">Backlog</option>
                              <option value="todo">A fazer</option>
                              <option value="in_progress">Em andamento</option>
                              <option value="blocked">Bloqueado</option>
                              <option value="done">Concluído</option>
                            </select>

                            {task.status !== 'done' && task.status !== 'blocked' && (
                              <button
                                type="button"
                                onClick={() => onStartFocusOnTask(task.id)}
                                title="Iniciar Modo Foco nesta demanda"
                                className="px-2 py-1 rounded bg-[#164E48] hover:bg-[#1e665e] text-white text-[11px] font-medium flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                <Play className="w-3 h-3 text-[#D2F0AC]" />
                                <span>Focar</span>
                              </button>
                            )}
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
      </section>

      {/* Modal 1: Alerta de Limite WIP / Dependência e Confirmação Explícita de Exceção */}
      {wipWarningRequest && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#16191B] border border-amber-500/50 rounded-2xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 bg-amber-950/40 border-b border-amber-500/30 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                <div>
                  <div className="text-xs tabular-nums text-amber-300 font-bold">
                    ALERTA DE LIMITE WIP (TRABALHO EM ANDAMENTO)
                  </div>
                  <h3 className="font-display text-base font-bold text-white">
                    Risco de Sobrecarga e Troca de Contexto
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWipWarningRequest(null)}
                className="p-1.5 rounded-lg bg-[#262B2F] text-[#A7B8B2] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs text-[#D1DDD8] leading-relaxed">
              <p>
                Você está tentando mover{' '}
                <strong className="text-white">"{wipWarningRequest.task.title}"</strong>{' '}
                para a coluna <strong>Em andamento</strong>.
              </p>

              {wipWarningRequest.currentInProgressCount >= wipLimit && (
                <div className="p-3.5 rounded-xl bg-[#0F1112] border border-white/10">
                  Seu limite WIP configurado é de{' '}
                  <strong className="tabular-nums text-[#D2F0AC]">{wipLimit} tarefas</strong>,
                  e você já possui{' '}
                  <strong className="tabular-nums text-amber-300">
                    {wipWarningRequest.currentInProgressCount}
                  </strong>{' '}
                  em andamento. Iniciar múltiplas frentes simultâneas aumenta o tempo de conclusão e o desgaste cognitivo.
                </div>
              )}

              {wipWarningRequest.hasUnfinishedDeps && (
                <div className="p-3.5 rounded-xl bg-red-950/30 border border-red-500/40 text-red-200">
                  <strong>Atenção à dependência não concluída:</strong> Esta demanda depende de{' '}
                  <strong>{wipWarningRequest.unresolvedDepTitles.join(', ')}</strong>, que ainda não foi concluída.
                </div>
              )}

              <p className="text-[#94A39E]">
                Recomendação do Método PACE: Conclua ou pause uma das tarefas atuais antes de puxar uma nova. Deseja prosseguir mesmo assim como exceção?
              </p>
            </div>

            <div className="px-6 py-4 bg-[#1C2023] border-t border-white/10 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setWipWarningRequest(null)}
                className="px-4 py-2 rounded-xl bg-[#262B2F] hover:bg-[#2b3937] text-xs font-semibold text-white cursor-pointer"
              >
                Cancelar (Respeitar limite WIP)
              </button>
              <button
                type="button"
                onClick={handleConfirmWipException}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#202B29] text-xs font-bold cursor-pointer"
              >
                Confirmar exceção e mover
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Formulário Obrigatório de Motivo de Bloqueio */}
      {blockReasonRequest && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#16191B] border border-white/10 rounded-2xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 bg-[#1C2023] border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-400" />
                <div>
                  <div className="text-xs tabular-nums text-amber-300">
                    REGISTRO OBRIGATÓRIO DE IMPEDIMENTO
                  </div>
                  <h3 className="font-display text-base font-bold text-white">
                    Informar Motivo de Bloqueio
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBlockReasonRequest(null)}
                className="p-1.5 rounded-lg bg-[#262B2F] text-[#A7B8B2] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmBlockReason} className="p-6 space-y-4">
              <p className="text-xs text-[#A7B8B2]">
                Para mover <strong className="text-white">"{blockReasonRequest.task.title}"</strong>{' '}
                para a coluna <strong>Bloqueado</strong>, registre claramente o que está impedindo o avanço e o que precisa acontecer para destravá-la:
              </p>

              {blockReasonRequest.error && (
                <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200">
                  {blockReasonRequest.error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#D1DDD8] mb-1.5">
                  Descrição do motivo de bloqueio *
                </label>
                <textarea
                  rows={3}
                  autoFocus
                  value={blockReasonRequest.reasonDraft}
                  onChange={(e) =>
                    setBlockReasonRequest({
                      ...blockReasonRequest,
                      reasonDraft: e.target.value,
                      error: '',
                    })
                  }
                  placeholder="Ex.: Aguardando aprovação do orçamento pelo cliente ou liberação de acesso ao servidor..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F1112] border border-white/10 focus:border-[#D2F0AC] focus:outline-none text-xs text-white"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setBlockReasonRequest(null)}
                  className="px-4 py-2 rounded-xl bg-[#262B2F] text-xs font-medium text-[#D1DDD8] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#D2F0AC] text-[#202B29] text-xs font-bold cursor-pointer"
                >
                  Confirmar bloqueio
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
