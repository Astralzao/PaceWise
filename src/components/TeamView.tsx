import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  Calendar,
  Check,
  Eye,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  FixedUserRole,
  Membership,
  SharedMetrics,
  Task,
  TutoringSession,
  UserProfile,
  Workspace,
} from '../types';
import { calculateAggregatedB2BManagerMetrics } from '../services/gutEngine';
import {
  formatLocalDateShort,
  getLocalTodayDateString,
} from '../utils/dateUtils';

interface TeamViewProps {
  workspace: Workspace;
  userProfile: UserProfile;
  memberships: Membership[];
  sharedMetrics: SharedMetrics[];
  tasks: Task[];
  tutoringSessions: TutoringSession[];
  onAddTutoringSession: (
    session: Omit<TutoringSession, 'id' | 'createdAt' | 'updatedAt' | 'workspaceId' | 'userId'>
  ) => void;
  onToggleUserShareAggregated: (share: boolean) => void;
  perspective?: 'manager' | 'collaborator';
  onChangePerspective?: (perspective: 'manager' | 'collaborator') => void;
  isAuthenticated?: boolean;
  fixedRole?: FixedUserRole;
}

export const TeamView: React.FC<TeamViewProps> = ({
  workspace,
  userProfile,
  memberships,
  sharedMetrics,
  tasks,
  tutoringSessions,
  onAddTutoringSession,
  onToggleUserShareAggregated,
  perspective: controlledPerspective,
  onChangePerspective,
  isAuthenticated = false,
  fixedRole,
}) => {
  const [internalPerspective, setInternalPerspective] = useState<'manager' | 'collaborator'>('manager');
  const lockedPerspective: 'manager' | 'collaborator' | null = isAuthenticated
    ? fixedRole === 'b2b_manager'
      ? 'manager'
      : 'collaborator'
    : null;
  const perspective = lockedPerspective ?? controlledPerspective ?? internalPerspective;
  const setPerspective = (next: 'manager' | 'collaborator') => {
    if (isAuthenticated) return;
    setInternalPerspective(next);
    onChangePerspective?.(next);
  };
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');

  // Formulário de Encontros de Tutoria Coletiva (sem videoconferência)
  const [showTutoringModal, setShowTutoringModal] = useState<boolean>(false);
  const [tutTopic, setTutTopic] = useState<string>('');
  const [tutMentor, setTutMentor] = useState<string>(
    userProfile.name || 'Facilitação Coletiva PACE'
  );
  const [tutDate, setTutDate] = useState<string>(getLocalTodayDateString());
  const [tutDuration, setTutDuration] = useState<number>(45);
  const [tutGuidelinesText, setTutGuidelinesText] = useState<string>('');
  const [tutError, setTutError] = useState<string>('');

  // Cálculo dinâmico dos indicadores agregados a partir dos registros compartilhados (respeitando mín. 5 participantes)
  const aggregatedMetrics = useMemo(
    () => calculateAggregatedB2BManagerMetrics(memberships, departmentFilter),
    [memberships, departmentFilter]
  );

  // Comparativo Antes e Depois da Capacitação (apenas quando há >= 5 participantes)
  const beforeAfterChartData = useMemo(() => {
    if (!aggregatedMetrics.meetsMinimumParticipantsThreshold) return [];
    return [
      {
        indicador: 'Cumprimento do Planejamento',
        antesCapacitacao:
          aggregatedMetrics.planFulfillmentBeforeTrainingPercentage ?? 0,
        aposCapacitacao:
          aggregatedMetrics.planFulfillmentAfterTrainingPercentage ?? 0,
      },
      {
        indicador: 'Adesão à Metodologia PACE',
        antesCapacitacao: 45,
        aposCapacitacao: aggregatedMetrics.adherencePercentage ?? 0,
      },
      {
        indicador: 'Realização de Revisão Semanal',
        antesCapacitacao: 30,
        aposCapacitacao: aggregatedMetrics.weeklyReviewRatePercentage ?? 0,
      },
    ];
  }, [aggregatedMetrics]);

  // Bloqueios reportados de forma agregada (apenas de tarefas com visibilidade 'workspace', nunca privadas)
  const aggregatedReportedBlocks = useMemo(() => {
    const workspaceTasksBlocks = tasks
      .filter(
        (t) =>
          t.visibility === 'workspace' &&
          t.blockReason &&
          t.blockReason.trim().length > 0
      )
      .map((t) => `${t.category}: ${t.blockReason.trim()}`);

    const deptBlocks = sharedMetrics.flatMap((sm) => sm.topReportedBlocks || []);
    return Array.from(new Set([...workspaceTasksBlocks, ...deptBlocks]));
  }, [tasks, sharedMetrics]);

  const currentMemberRecord = memberships.find(
    (m) => m.userId === userProfile.id
  );
  const isSharingAggregated = currentMemberRecord?.shareAggregatedCapacity ?? true;

  const workspaceSharedTasks = tasks.filter((t) => t.visibility === 'workspace');
  const privateTasksCount = tasks.filter((t) => t.visibility === 'private').length;

  const handleCreateTutoringSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tutTopic.trim()) {
      setTutError('Informe o tema do encontro de tutoria coletiva.');
      return;
    }
    const guidelines = tutGuidelinesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    onAddTutoringSession({
      mentorName: tutMentor.trim() || 'Facilitação PACE',
      topic: tutTopic.trim(),
      scheduledDate: tutDate || getLocalTodayDateString(),
      durationMinutes: Math.max(15, Number(tutDuration) || 45),
      status: 'scheduled',
      actionItems:
        guidelines.length > 0
          ? guidelines
          : ['Revisar aplicação da reserva de 20% para imprevistos nas áreas.'],
    });

    setTutTopic('');
    setTutGuidelinesText('');
    setTutError('');
    setShowTutoringModal(false);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Aviso Explícito de Simulação Demonstrativa Corporativa (exibido apenas no Modo Apresentação) */}
      {!isAuthenticated && (
        <section className="bg-amber-950/30 border border-amber-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-100 leading-relaxed">
              <strong className="tabular-nums text-amber-300">
                AVISO DE SIMULAÇÃO DEMONSTRATIVA B2B:
              </strong>{' '}
              Você está explorando a empresa fictícia <strong>{workspace.name}</strong> ({memberships.length} colaboradores fictícios). A alternância abaixo entre{' '}
              <strong>Visão de Colaborador</strong> e <strong>Visão de Gestor</strong> está habilitada exclusivamente para demonstração comercial.
            </div>
          </div>
        </section>
      )}

      {/* Cabeçalho e Seletor de Perspectiva (oculto e bloqueado para usuários autenticados) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs tabular-nums text-[#D2F0AC]">
            GOVERNANÇA PME ÉTICA · SEM RANKING DE HORAS OU VIGILÂNCIA INDIVIDUAL
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            {workspace.name} — Visão da Equipe
          </h1>
        </div>

        {!isAuthenticated ? (
          <div className="flex items-center gap-1.5 bg-[#16191B] p-1.5 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => setPerspective('collaborator')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                perspective === 'collaborator'
                  ? 'bg-[#D2F0AC] text-[#202B29]'
                  : 'text-[#A7B8B2] hover:text-white'
              }`}
            >
              Visão de Colaborador
            </button>
            <button
              type="button"
              onClick={() => setPerspective('manager')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                perspective === 'manager'
                  ? 'bg-[#D2F0AC] text-[#202B29]'
                  : 'text-[#A7B8B2] hover:text-white'
              }`}
            >
              Visão de Gestor (Agregada)
            </button>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#16191B] border border-white/10 text-xs text-[#D1DDD8]">
            <Lock className="w-3.5 h-3.5 text-[#398B80]" />
            <span>
              Papel autenticado fixo:{' '}
              <strong className="text-white">
                {fixedRole === 'b2b_manager' ? 'Gestor B2B' : 'Colaborador B2B'}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* =====================================================================
          PERSPECTIVA 1: VISÃO DO GESTOR (EXCLUSIVAMENTE INDICADORES AGREGADOS)
         ===================================================================== */}
      {perspective === 'manager' && (
        <div className="space-y-6">
          {/* Barra de Filtro de Escopo e Verificação da Regra de Mínimo 5 Participantes */}
          <section
            data-tour="manager-step-1-privacy-panel"
            className="bg-[#16191B] border border-white/10 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs tabular-nums text-[#D2F0AC]">
                <ShieldCheck className="w-4 h-4 text-[#D2F0AC]" />
                <span>
                  TRAVA DE PRIVACIDADE B2B: MÍNIMO DE 5 PARTICIPANTES ATIVOS
                </span>
              </div>
              <p className="text-xs text-[#94A39E]">
                O Painel do Gestor exibe exclusivamente médias e somas coletivas. Nunca são exibidas tarefas pessoais, reflexões Ikigai/CHA, sessões de foco individuais ou rankings entre colaboradores.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label className="text-xs text-[#A7B8B2]">Recorte:</label>
              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#0F1112] border border-[#398B80]/50 text-xs text-white focus:border-[#D2F0AC] focus:outline-none"
              >
                <option value="all">
                  Toda a empresa ({memberships.filter((m) => m.shareAggregatedCapacity).length} participantes · Elegível ≥ 5)
                </option>
                <option value="Operações & Delivery">
                  Apenas Operações & Delivery (3 participantes · Testa trava &lt; 5)
                </option>
                <option value="Engenharia de Soluções">
                  Apenas Engenharia de Soluções (3 participantes · Testa trava &lt; 5)
                </option>
                <option value="Sucesso do Cliente (CS)">
                  Apenas Sucesso do Cliente (1 participante · Testa trava &lt; 5)
                </option>
              </select>
            </div>
          </section>

          {/* Caso o filtro selecionado tenha menos de 5 participantes -> Bloqueia exibição para proteger anonimato */}
          {!aggregatedMetrics.meetsMinimumParticipantsThreshold ? (
            <section
              data-tour="manager-privacy-lock-fallback"
              className="bg-[#16191B] border border-amber-500/40 rounded-2xl p-8 text-center space-y-3"
            >
              <Lock className="w-8 h-8 text-amber-400 mx-auto" />
              <div className="tabular-nums text-xs text-amber-300 font-bold">
                EXIBIÇÃO BLOQUEADA POR PROTEÇÃO DE PRIVACIDADE ({aggregatedMetrics.participantCount} DE {aggregatedMetrics.minimumRequiredParticipants} PARTICIPANTES MÍNIMOS)
              </div>
              <p className="text-xs text-[#D1DDD8] max-w-xl mx-auto leading-relaxed">
                O recorte selecionado possui apenas{' '}
                <strong>{aggregatedMetrics.participantCount} participantes</strong> com compartilhamento ativo. Para impedir que gestores deduzam o desempenho individual de colaboradores em grupos pequenos, o Pacewise exige no mínimo{' '}
                <strong>{aggregatedMetrics.minimumRequiredParticipants} participantes</strong> para calcular indicadores agregados.
              </p>
              <button
                type="button"
                onClick={() => setDepartmentFilter('all')}
                className="px-4 py-2 rounded-xl bg-[#D2F0AC] text-[#202B29] text-xs font-bold cursor-pointer"
              >
                Voltar para Toda a Empresa ({memberships.length} colaboradores)
              </button>
            </section>
          ) : (
            <>
              {/* Strip de Indicadores Agregados Dinâmicos (Calculados sobre os 7 participantes) */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
                <div
                  data-tour="manager-step-2-adherence-reviews"
                  className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-3.5"
                >
                  <div className="bg-[#16191B] border border-white/10 rounded-2xl p-4">
                    <div className="text-[11px] text-[#94A39E] mb-1">
                      Participantes agregados
                    </div>
                    <div className="tabular-nums text-2xl font-bold text-white tabular-nums">
                      {aggregatedMetrics.participantCount}
                    </div>
                    <div className="text-[11px] text-[#398B80] mt-1">
                      Mínimo ético (≥ 5) atendido
                    </div>
                  </div>

                  <div className="bg-[#16191B] border border-white/10 rounded-2xl p-4">
                    <div className="text-[11px] text-[#94A39E] mb-1">
                      Adesão à metodologia
                    </div>
                    <div className="tabular-nums text-2xl font-bold text-[#D2F0AC] tabular-nums">
                      {aggregatedMetrics.adherencePercentage}%
                    </div>
                    <div className="text-[11px] text-[#7C8C87] mt-1">
                      Uso ativo de GUT e capacidade
                    </div>
                  </div>

                  <div className="bg-[#16191B] border border-white/10 rounded-2xl p-4">
                    <div className="text-[11px] text-[#94A39E] mb-1">
                      Trilha de aprendizagem
                    </div>
                    <div className="tabular-nums text-2xl font-bold text-white tabular-nums">
                      {aggregatedMetrics.learningTrackParticipationPercentage}%
                    </div>
                    <div className="text-[11px] text-[#7C8C87] mt-1">
                      Média dos 6 módulos PACE
                    </div>
                  </div>

                  <div className="bg-[#16191B] border border-white/10 rounded-2xl p-4">
                    <div className="text-[11px] text-[#94A39E] mb-1">
                      Revisões semanais
                    </div>
                    <div className="tabular-nums text-2xl font-bold text-[#D2F0AC] tabular-nums">
                      {aggregatedMetrics.weeklyReviewRatePercentage}%
                    </div>
                    <div className="text-[11px] text-[#7C8C87] mt-1">
                      Taxa de realização na semana
                    </div>
                  </div>
                </div>

                <div
                  data-tour="manager-step-3-overload-fulfillment"
                  className="lg:col-span-4 grid grid-cols-2 gap-3.5"
                >
                  <div className="bg-[#16191B] border border-white/10 rounded-2xl p-4">
                    <div className="text-[11px] text-[#94A39E] mb-1">
                      Cumprimento do plano
                    </div>
                    <div className="tabular-nums text-2xl font-bold text-[#398B80] tabular-nums">
                      {aggregatedMetrics.planFulfillmentAfterTrainingPercentage}%
                    </div>
                    <div className="text-[11px] text-[#7C8C87] mt-1">
                      Antes da capacitação: {aggregatedMetrics.planFulfillmentBeforeTrainingPercentage}%
                    </div>
                  </div>

                  <div className="bg-[#16191B] border border-white/10 rounded-2xl p-4">
                    <div className="text-[11px] text-[#94A39E] mb-1">
                      Sobrecargas & Bloqueios
                    </div>
                    <div className="tabular-nums text-lg font-bold text-amber-300 tabular-nums">
                      {aggregatedMetrics.totalOverloadOccurrences} exc. ·{' '}
                      {aggregatedMetrics.totalReportedBlocks} bloq.
                    </div>
                    <div className="text-[11px] text-[#7C8C87] mt-1">
                      Reportados na semana
                    </div>
                  </div>
                </div>
              </section>

              {/* Comparativo Antes e Depois da Capacitação + Bloqueios Reportados de Forma Agregada */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                {/* Gráfico Comparativo Antes vs. Depois da Capacitação (7 cols) */}
                <div className="lg:col-span-7 bg-[#16191B] border border-white/10 rounded-2xl p-6 flex flex-col justify-between">
                  <div>
                    <div className="text-xs tabular-nums text-[#D2F0AC] mb-1">
                      IMPACTO ORGANIZACIONAL · ANTES VS. DEPOIS DA CAPACITAÇÃO PACE
                    </div>
                    <h2 className="font-display text-lg font-bold text-white mb-4">
                      Evolução Coletiva de Previsibilidade e Ritmo
                    </h2>

                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={beforeAfterChartData}
                          margin={{ top: 8, right: 16, left: -12, bottom: 4 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#202B29" />
                          <XAxis
                            dataKey="indicador"
                            tick={{ fill: '#A7B8B2', fontSize: 11 }}
                          />
                          <YAxis
                            domain={[0, 100]}
                            tick={{ fill: '#A7B8B2', fontSize: 11 }}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#16191B',
                              borderColor: '#202B29',
                              borderRadius: '10px',
                              fontSize: '12px',
                              color: '#ECEFED',
                            }}
                            formatter={(val: unknown, name: unknown) => [
                              `${typeof val === 'number' ? val : Number(val) || 0}%`,
                              String(name),
                            ]}
                          />
                          <Legend wrapperStyle={{ fontSize: '11px' }} />
                          <Bar
                            dataKey="antesCapacitacao"
                            name="Antes da Capacitação (%)"
                            fill="#202B29"
                            radius={[4, 4, 0, 0]}
                            barSize={24}
                          />
                          <Bar
                            dataKey="aposCapacitacao"
                            name="Após Capacitação PACE (%)"
                            fill="#D2F0AC"
                            radius={[4, 4, 0, 0]}
                            barSize={24}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="pt-3 mt-3 border-t border-white/10 text-xs text-[#94A39E]">
                    Ganho médio de{' '}
                    <strong className="tabular-nums text-[#D2F0AC]">
                      +
                      {(aggregatedMetrics.planFulfillmentAfterTrainingPercentage ?? 0) -
                        (aggregatedMetrics.planFulfillmentBeforeTrainingPercentage ?? 0)}
                      %
                    </strong>{' '}
                    no cumprimento dos planejamentos semanais após a adoção da reserva de 20%–25% para imprevistos e do limite WIP = 2.
                  </div>
                </div>

                {/* Bloqueios Sistêmicos e Ocorrências de Sobrecarga Agregadas (5 cols) */}
                <div
                  data-tour="manager-step-4-systemic-blocks"
                  className="lg:col-span-5 bg-[#16191B] border border-white/10 rounded-2xl p-6 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="text-xs tabular-nums text-amber-300">
                      GARGALOS SISTÊMICOS REPORTADOS DE FORMA AGREGADA
                    </div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Impedimentos para Atuação da Liderança
                    </h2>
                    <p className="text-xs text-[#94A39E]">
                      O papel do gestor no Método PACE não é vigiar o relógio individual, mas remover os bloqueios estruturais que travam o fluxo da equipe:
                    </p>

                    <div className="space-y-2 pt-1">
                      {aggregatedReportedBlocks.map((blk, i) => (
                        <div
                          key={i}
                          className="p-3 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-[#D1DDD8]"
                        >
                          · {blk}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#1C2023] border border-white/10 text-[11px] text-[#A7B8B2]">
                    <strong className="text-[#D2F0AC]">Garantia de Privacidade Estrita:</strong>{' '}
                    {privateTasksCount}{' '}
                    {privateTasksCount === 1
                      ? 'demanda pessoal privada foi ocultada'
                      : 'demandas pessoais privadas foram ocultadas'}{' '}
                    automaticamente desta visão gerencial, juntamente com todas as reflexões de Ikigai/CHA e sessões individuais de cronômetro.
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      )}

      {/* =====================================================================
          PERSPECTIVA 2: VISÃO DE COLABORADOR (TRANSPARÊNCIA E CONTROLE)
         ===================================================================== */}
      {perspective === 'collaborator' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs tabular-nums text-[#D2F0AC]">
                  SUAS ENTREGAS COMPARTILHADAS COM O WORKSPACE ({workspaceSharedTasks.length})
                </div>
                <h2 className="font-display text-lg font-bold text-white">
                  Demandas com Visibilidade "Workspace"
                </h2>
              </div>
            </div>

            <div className="space-y-2.5">
              {workspaceSharedTasks.map((t) => (
                <div
                  key={t.id}
                  className="p-3.5 rounded-xl bg-[#0F1112] border border-white/10 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-white">{t.title}</div>
                    <div className="text-[11px] text-[#94A39E] mt-0.5">
                      {t.category} · Status: {t.status} · Prazo: {formatLocalDateShort(t.dueDate)}
                    </div>
                  </div>
                  <span className="tabular-nums text-xs text-[#D2F0AC] shrink-0">
                    {t.gutScore !== null ? `GUT ${t.gutScore}` : 'A priorizar'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-xs tabular-nums text-[#D2F0AC]">
              <Lock className="w-4 h-4" />
              <span>CONTROLE DE PRIVACIDADE DO COLABORADOR</span>
            </div>
            <h2 className="font-display text-lg font-bold text-white">
              O que nunca é exibido ao Gestor
            </h2>
            <ul className="space-y-2 text-xs text-[#D1DDD8]">
              <li>· Suas demandas marcadas com visibilidade <strong>Privada</strong> ({privateTasksCount} no momento).</li>
              <li>· Seu mapeamento pessoal de <strong>Ikigai (Propósito)</strong> e <strong>CHA</strong>.</li>
              <li>· Suas notas de exercícios da Trilha PACE e seu diagnóstico individual.</li>
              <li>· Seus horários exatos de início/pausa de cronômetro Pomodoro.</li>
            </ul>

            <div className="pt-4 border-t border-white/10">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-xs text-[#A7B8B2]">
                  Contribuir com meus indicadores anonimizados para a média agregada da equipe (mín. 5 participantes)
                </span>
                <input
                  type="checkbox"
                  checked={isSharingAggregated}
                  onChange={(e) => onToggleUserShareAggregated(e.target.checked)}
                  className="accent-[#D2F0AC] w-4 h-4 cursor-pointer"
                />
              </label>
            </div>
          </div>
        </section>
      )}

      {/* Encontros de Tutoria Coletiva (Sem Videoconferência) */}
      <section
        data-tour="manager-step-5-tutoring-evolution"
        className="bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs tabular-nums text-[#D2F0AC]">
              APRENDIZAGEM ORGANIZACIONAL · ENCONTROS DE TUTORIA COLETIVA
            </div>
            <h2 className="font-display text-lg font-bold text-white">
              Registro de Tutorias e Orientações Coletivas ({tutoringSessions.length})
            </h2>
            <p className="text-xs text-[#94A39E]">
              Registro estruturado de data, tema e orientações práticas pactuadas pela equipe (sem módulo de videoconferência acoplado).
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setTutError('');
              setShowTutoringModal(true);
            }}
            className="px-4 py-2 rounded-xl bg-[#D2F0AC] hover:bg-[#c3e896] text-[#202B29] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar encontro de tutoria</span>
          </button>
        </div>

        {tutoringSessions.length === 0 ? (
          <div className="py-8 text-center tabular-nums text-xs text-[#7C8C87]">
            Sem dados — Nenhum encontro de tutoria coletiva registrado ainda.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tutoringSessions.map((tut) => (
              <div
                key={tut.id}
                className="p-4 rounded-xl bg-[#0F1112] border border-white/10 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                  <span className="text-[#D2F0AC]">
                    Data: {formatLocalDateShort(tut.scheduledDate)} · {tut.durationMinutes} min
                  </span>
                  <span className="text-[#398B80]">
                    {tut.status === 'completed' ? 'Realizado' : 'Agendado'}
                  </span>
                </div>
                <div>
                  <h3 className="font-display text-sm font-bold text-white">
                    {tut.topic}
                  </h3>
                  <div className="text-xs text-[#94A39E] mt-0.5">
                    Facilitação: {tut.mentorName}
                  </div>
                </div>
                <div className="pt-2 border-t border-white/10 space-y-1">
                  <div className="text-[11px] tabular-nums text-[#94A39E]">
                    ORIENTAÇÕES COLETIVAS PACTUADAS:
                  </div>
                  <ul className="space-y-1 text-xs text-[#D1DDD8]">
                    {tut.actionItems.map((item, idx) => (
                      <li key={idx}>· {item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal: Registrar Encontro de Tutoria Coletiva */}
      {showTutoringModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#16191B] border border-white/10 rounded-2xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 bg-[#1C2023] border-b border-white/10 flex items-center justify-between">
              <div>
                <div className="text-xs tabular-nums text-[#D2F0AC]">
                  TUTORIA COLETIVA PACE (REGISTRO DE PAUTA E ORIENTAÇÕES)
                </div>
                <h3 className="font-display text-base font-bold text-white">
                  Novo Encontro de Tutoria Coletiva
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowTutoringModal(false)}
                className="p-1.5 rounded-lg bg-[#262B2F] text-[#A7B8B2] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTutoringSession} className="p-6 space-y-4">
              {tutError && (
                <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200">
                  {tutError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                  Tema do encontro *
                </label>
                <input
                  type="text"
                  value={tutTopic}
                  onChange={(e) => setTutTopic(e.target.value)}
                  placeholder="Ex.: Revisão de limites WIP e desbloqueio de fornecedores"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                    Facilitador(a)
                  </label>
                  <input
                    type="text"
                    value={tutMentor}
                    onChange={(e) => setTutMentor(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                    Data
                  </label>
                  <input
                    type="date"
                    value={tutDate}
                    onChange={(e) => setTutDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                    Duração (min)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={180}
                    step={5}
                    value={tutDuration}
                    onChange={(e) => setTutDuration(parseInt(e.target.value, 10) || 45)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                  Orientações coletivas (uma por linha)
                </label>
                <textarea
                  rows={3}
                  value={tutGuidelinesText}
                  onChange={(e) => setTutGuidelinesText(e.target.value)}
                  placeholder={'Manter reserva de 20% em todas as agendas técnicas\nPriorizar desbloqueio de homologação até quarta-feira'}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowTutoringModal(false)}
                  className="px-4 py-2 rounded-xl bg-[#262B2F] text-xs text-[#D1DDD8] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#D2F0AC] text-[#202B29] text-xs font-bold cursor-pointer"
                >
                  Salvar encontro
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
