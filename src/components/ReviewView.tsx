import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  RotateCcw,
  Save,
  ShieldCheck,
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
  Achievement,
  Availability,
  Commitment,
  FocusSession,
  NavigationTab,
  Task,
  WeeklyReview,
} from '../types';
import { calculateWeeklyReviewMetrics } from '../services/gutEngine';
import {
  addDaysToLocalDateString,
  formatLocalDateShort,
  formatMinutesHuman,
  getLocalNowISO,
  getWeekDaysMondayToSunday,
} from '../utils/dateUtils';

interface ReviewViewProps {
  tasks: Task[];
  focusSessions: FocusSession[];
  availability: Availability;
  commitments: Commitment[];
  weeklyReviews: WeeklyReview[];
  achievements: Achievement[];
  onSaveWeeklyReview: (review: Omit<WeeklyReview, 'id' | 'createdAt' | 'updatedAt' | 'workspaceId' | 'userId'>) => void;
  onCarryOverPendingTasks: (taskIds: string[], targetMondayDateStr: string) => void;
  onNavigateTab: (tab: NavigationTab) => void;
}

export const ReviewView: React.FC<ReviewViewProps> = ({
  tasks,
  focusSessions,
  availability,
  commitments,
  weeklyReviews,
  achievements,
  onSaveWeeklyReview,
  onCarryOverPendingTasks,
  onNavigateTab,
}) => {
  const currentWeek = useMemo(() => getWeekDaysMondayToSunday(0), []);
  const nextWeek = useMemo(() => getWeekDaysMondayToSunday(1), []);

  // Verifica se já existe revisão salva para a semana atual
  const existingCurrentWeekReview = useMemo(
    () =>
      weeklyReviews.find((r) => r.weekStartDate === currentWeek.monday) || null,
    [weeklyReviews, currentWeek.monday]
  );

  // Calcula indicadores reais da semana atual com preservação histórica de snapshot
  const liveMetrics = useMemo(
    () =>
      calculateWeeklyReviewMetrics(
        currentWeek.days,
        tasks,
        focusSessions,
        availability,
        commitments,
        existingCurrentWeekReview
      ),
    [
      currentWeek.days,
      tasks,
      focusSessions,
      availability,
      commitments,
      existingCurrentWeekReview,
    ]
  );

  // As 4 perguntas estruturadas de revisão
  const [whatWorkedWell, setWhatWorkedWell] = useState<string>(
    existingCurrentWeekReview?.whatWorkedWell || ''
  );
  const [bottlenecksIdentified, setBottlenecksIdentified] = useState<string>(
    existingCurrentWeekReview?.bottlenecksIdentified || ''
  );
  const [nextWeekAdjustment, setNextWeekAdjustment] = useState<string>(
    existingCurrentWeekReview?.nextWeekAdjustment || ''
  );
  const [demandsToRenegotiate, setDemandsToRenegotiate] = useState<string>(
    existingCurrentWeekReview?.demandsToRenegotiate || ''
  );
  const [sustainablePaceRating, setSustainablePaceRating] = useState<1 | 2 | 3 | 4 | 5>(
    existingCurrentWeekReview?.sustainablePaceRating || 4
  );
  const [reviewSavedToast, setReviewSavedToast] = useState<boolean>(false);

  useEffect(() => {
    setWhatWorkedWell(existingCurrentWeekReview?.whatWorkedWell || '');
    setBottlenecksIdentified(existingCurrentWeekReview?.bottlenecksIdentified || '');
    setNextWeekAdjustment(existingCurrentWeekReview?.nextWeekAdjustment || '');
    setDemandsToRenegotiate(existingCurrentWeekReview?.demandsToRenegotiate || '');
    setSustainablePaceRating(existingCurrentWeekReview?.sustainablePaceRating || 4);
  }, [existingCurrentWeekReview]);

  // Modal de Confirmação Explícita para Transportar Tarefas Pendentes para a Próxima Semana
  const [showCarryOverModal, setShowCarryOverModal] = useState<boolean>(false);
  const [selectedCarryOverIds, setSelectedCarryOverIds] = useState<string[]>([]);
  const [carryOverSuccessToast, setCarryOverSuccessToast] = useState<boolean>(false);

  const handleOpenCarryOverModal = () => {
    setSelectedCarryOverIds(liveMetrics.pendingTasksInWeek.map((t) => t.id));
    setShowCarryOverModal(true);
  };

  const handleConfirmCarryOver = () => {
    if (selectedCarryOverIds.length === 0) {
      setShowCarryOverModal(false);
      return;
    }
    onCarryOverPendingTasks(selectedCarryOverIds, nextWeek.monday);
    setShowCarryOverModal(false);
    setCarryOverSuccessToast(true);
    window.setTimeout(() => setCarryOverSuccessToast(false), 3000);
  };

  const handleSaveReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveWeeklyReview({
      weekStartDate: currentWeek.monday,
      weekEndDate: currentWeek.sunday,
      plannedTasksCount: liveMetrics.plannedTasksCount,
      completedTasksCount: liveMetrics.completedPlannedTasksCount,
      uncompletedTasksCount: liveMetrics.uncompletedTasksCount,
      overdueTasksCount: liveMetrics.overdueTasksCount,
      plannedMinutesTotal: liveMetrics.plannedMinutesTotal,
      focusMinutesTotal: liveMetrics.focusMinutesTotal,
      completedFocusSessionsCount: liveMetrics.completedFocusSessionsCount,
      daysWithPlanningCount: liveMetrics.daysWithPlanningCount,
      overloadOccurrencesCount: liveMetrics.overloadOccurrencesCount,
      recordedBlockReasons: liveMetrics.recordedBlockReasons,
      plannedTaskIdsSnapshot: liveMetrics.plannedTaskIdsSnapshot,
      plannedVsExecutedRatio: liveMetrics.plannedVsExecutedRatio,
      whatWorkedWell: whatWorkedWell.trim() || 'Registro salvo sem observações adicionais.',
      bottlenecksIdentified: bottlenecksIdentified.trim() || 'Sem bloqueios adicionais relatados.',
      nextWeekAdjustment: nextWeekAdjustment.trim() || 'Manter reserva de capacidade para imprevistos.',
      demandsToRenegotiate: demandsToRenegotiate.trim() || 'Nenhuma renegociação pendente.',
      sustainablePaceRating,
    });
    setReviewSavedToast(true);
    window.setTimeout(() => setReviewSavedToast(false), 3000);
  };

  // Dados reais para os gráficos de evolução Recharts (Somente registros reais salvos ou semana ativa se houver dados)
  const evolutionChartData = useMemo(() => {
    const sortedReviews = [...weeklyReviews].sort((a, b) =>
      a.weekStartDate.localeCompare(b.weekStartDate)
    );

    const points = sortedReviews.map((rev) => ({
      semana: formatLocalDateShort(rev.weekStartDate),
      cumprimentoPct: Math.round((rev.plannedVsExecutedRatio || 0) * 100),
      minutosPlanejados: rev.plannedMinutesTotal ?? rev.focusMinutesTotal,
      minutosFoco: rev.focusMinutesTotal,
    }));

    // Se a semana atual possui dados reais e ainda não foi salva em weeklyReviews, adiciona como ponto "Atual"
    if (
      !existingCurrentWeekReview &&
      (liveMetrics.plannedTasksCount > 0 || liveMetrics.focusMinutesTotal > 0)
    ) {
      points.push({
        semana: `Atual (${formatLocalDateShort(currentWeek.monday)})`,
        cumprimentoPct: liveMetrics.completionRatePercentage ?? 0,
        minutosPlanejados: liveMetrics.plannedMinutesTotal,
        minutosFoco: liveMetrics.focusMinutesTotal,
      });
    }

    return points;
  }, [weeklyReviews, existingCurrentWeekReview, liveMetrics, currentWeek.monday]);

  const unlockedAchievementsCount = achievements.filter((a) => !!a.unlockedAt).length;

  return (
    <div data-tour="step-7-review-evolution" className="space-y-6 pb-12">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs tabular-nums text-[#D2F0AC]">
            PILAR E · EVOLUÇÃO CONTÍNUA, SNAPSHOT HISTÓRICO E INDICADORES REAIS
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            Revisão Semanal & Evolução ({formatLocalDateShort(currentWeek.monday)} a{' '}
            {formatLocalDateShort(currentWeek.sunday)})
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('pace_method')}
            className="px-3.5 py-2 rounded-xl bg-[#1C2023] hover:bg-white/10 text-[#D1DDD8] hover:text-white border border-white/10 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <span>Trilha Método PACE</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#398B80]" />
          </button>
          {carryOverSuccessToast && (
            <span className="px-3 py-1.5 rounded-xl bg-[#164E48] text-xs tabular-nums text-[#D2F0AC]">
              Pendências transportadas para a próxima semana!
            </span>
          )}
          {liveMetrics.pendingTasksInWeek.length > 0 && (
            <button
              type="button"
              onClick={handleOpenCarryOverModal}
              className="px-4 py-2 rounded-xl bg-[#164E48] hover:bg-[#1e665e] text-[#D2F0AC] border border-[#398B80]/50 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <span>
                Transportar pendentes ({liveMetrics.pendingTasksInWeek.length}) para próxima semana
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Painel de Indicadores Reais da Semana (Exibe "Sem dados" no Ambiente Pessoal quando vazio) */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {/* 1. Taxa de Cumprimento do Planejamento */}
        <div className="bg-[#16191B] border border-white/10 rounded-2xl p-4">
          <div className="text-[11px] text-[#94A39E] mb-1">Taxa de cumprimento</div>
          {liveMetrics.completionRatePercentage !== null ? (
            <>
              <div className="tabular-nums text-2xl font-bold text-[#D2F0AC] tabular-nums">
                {liveMetrics.completionRatePercentage}%
              </div>
              <div className="text-[11px] text-[#7C8C87] tabular-nums mt-1">
                {liveMetrics.completedPlannedTasksCount}/{liveMetrics.plannedTasksCount} planejadas
              </div>
            </>
          ) : (
            <>
              <div className="tabular-nums text-lg font-semibold text-[#7C8C87] py-1">
                Sem dados
              </div>
              <div className="text-[11px] text-[#7C8C87]">0 tarefas planejadas</div>
            </>
          )}
        </div>

        {/* 2. Planejadas / Concluídas / Não Concluídas */}
        <div className="bg-[#16191B] border border-white/10 rounded-2xl p-4">
          <div className="text-[11px] text-[#94A39E] mb-1">Entregas da semana</div>
          {liveMetrics.hasAnyData && liveMetrics.plannedTasksCount > 0 ? (
            <>
              <div className="tabular-nums text-lg font-bold text-white tabular-nums">
                {liveMetrics.completedPlannedTasksCount} concl. ·{' '}
                {liveMetrics.uncompletedTasksCount} pend.
              </div>
              <div className="text-[11px] text-[#7C8C87] tabular-nums mt-1">
                Total planejado: {liveMetrics.plannedTasksCount}
              </div>
            </>
          ) : (
            <>
              <div className="tabular-nums text-lg font-semibold text-[#7C8C87] py-1">
                Sem dados
              </div>
              <div className="text-[11px] text-[#7C8C87]">Sem entregas alocadas</div>
            </>
          )}
        </div>

        {/* 3. Tarefas Vencidas */}
        <div className="bg-[#16191B] border border-white/10 rounded-2xl p-4">
          <div className="text-[11px] text-[#94A39E] mb-1">Demandas vencidas</div>
          {tasks.length > 0 ? (
            <>
              <div
                className={`tabular-nums text-2xl font-bold tabular-nums ${
                  liveMetrics.overdueTasksCount > 0 ? 'text-red-400' : 'text-white'
                }`}
              >
                {liveMetrics.overdueTasksCount}
              </div>
              <div className="text-[11px] text-[#7C8C87] mt-1">
                {liveMetrics.overdueTasksCount > 0
                  ? 'Renegociar na pergunta 4'
                  : 'Nenhuma entrega vencida'}
              </div>
            </>
          ) : (
            <>
              <div className="tabular-nums text-lg font-semibold text-[#7C8C87] py-1">
                Sem dados
              </div>
              <div className="text-[11px] text-[#7C8C87]">Backlog vazio</div>
            </>
          )}
        </div>

        {/* 4. Tempo Planejado vs. Foco Registrado */}
        <div className="bg-[#16191B] border border-white/10 rounded-2xl p-4">
          <div className="text-[11px] text-[#94A39E] mb-1">Planejado vs. Foco</div>
          {liveMetrics.plannedMinutesTotal > 0 || liveMetrics.focusMinutesTotal > 0 ? (
            <>
              <div className="tabular-nums text-base font-bold text-white tabular-nums">
                {formatMinutesHuman(liveMetrics.plannedMinutesTotal)} /{' '}
                <span className="text-[#D2F0AC]">
                  {formatMinutesHuman(liveMetrics.focusMinutesTotal)}
                </span>
              </div>
              <div className="text-[11px] text-[#7C8C87] tabular-nums mt-1">
                {liveMetrics.completedFocusSessionsCount} sessões concluídas
              </div>
            </>
          ) : (
            <>
              <div className="tabular-nums text-lg font-semibold text-[#7C8C87] py-1">
                Sem dados
              </div>
              <div className="text-[11px] text-[#7C8C87]">Sem tempo registrado</div>
            </>
          )}
        </div>

        {/* 5. Dias Planejados & Ocorrências de Excesso */}
        <div className="bg-[#16191B] border border-white/10 rounded-2xl p-4">
          <div className="text-[11px] text-[#94A39E] mb-1">Dias c/ plano & Excesso</div>
          {liveMetrics.daysWithPlanningCount > 0 || tasks.length > 0 ? (
            <>
              <div className="tabular-nums text-lg font-bold text-white tabular-nums">
                {liveMetrics.daysWithPlanningCount} dias
              </div>
              <div className="text-[11px] tabular-nums mt-1">
                {liveMetrics.overloadOccurrencesCount > 0 ? (
                  <span className="text-red-400">
                    {liveMetrics.overloadOccurrencesCount} dias c/ sobrecarga
                  </span>
                ) : (
                  <span className="text-[#398B80]">0 excessos de capacidade</span>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="tabular-nums text-lg font-semibold text-[#7C8C87] py-1">
                Sem dados
              </div>
              <div className="text-[11px] text-[#7C8C87]">Nenhum dia planejado</div>
            </>
          )}
        </div>

        {/* 6. Principais Bloqueios Registrados */}
        <div className="bg-[#16191B] border border-white/10 rounded-2xl p-4">
          <div className="text-[11px] text-[#94A39E] mb-1">Bloqueios reportados</div>
          {tasks.length > 0 ? (
            <>
              <div className="tabular-nums text-2xl font-bold text-amber-300 tabular-nums">
                {liveMetrics.recordedBlockReasons.length}
              </div>
              <div className="text-[11px] text-[#7C8C87] truncate mt-1">
                {liveMetrics.recordedBlockReasons[0] || 'Nenhum bloqueio ativo'}
              </div>
            </>
          ) : (
            <>
              <div className="tabular-nums text-lg font-semibold text-[#7C8C87] py-1">
                Sem dados
              </div>
              <div className="text-[11px] text-[#7C8C87]">Sem registros</div>
            </>
          )}
        </div>
      </section>

      {/* Seção Principal: Formulário das 4 Perguntas de Revisão (7 cols) + Gráficos Recharts (5 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Coluna Esquerda: Roteiro Guiado com as 4 Perguntas e Preservação de Snapshot */}
        <form
          onSubmit={handleSaveReviewSubmit}
          className="lg:col-span-7 bg-[#16191B] border border-white/10 rounded-2xl p-6 flex flex-col justify-between space-y-5"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
              <div>
                <div className="text-xs tabular-nums text-[#D2F0AC]">
                  ROTEIRO GUIADO DE FECHAMENTO SEMANAL (COM SNAPSHOT HISTÓRICO)
                </div>
                <h2 className="font-display text-lg font-bold text-white">
                  As 4 Perguntas de Evolução Contínua
                </h2>
              </div>
              {reviewSavedToast && (
                <span className="px-3 py-1 rounded-lg bg-[#164E48] text-xs tabular-nums text-[#D2F0AC]">
                  Revisão e snapshot salvos!
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-white mb-1.5">
                1. O que funcionou nesta semana?
              </label>
              <textarea
                rows={2}
                value={whatWorkedWell}
                onChange={(e) => setWhatWorkedWell(e.target.value)}
                placeholder="Ex.: Respeitar a reserva de 20% para imprevistos e iniciar o dia pela demanda GUT mais alta..."
                className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 focus:border-[#D2F0AC] focus:outline-none text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-white mb-1.5">
                2. O que dificultou minhas entregas?
              </label>
              <textarea
                rows={2}
                value={bottlenecksIdentified}
                onChange={(e) => setBottlenecksIdentified(e.target.value)}
                placeholder="Ex.: Dependências externas demoraram a responder ou subestimei o tempo de homologação..."
                className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 focus:border-[#D2F0AC] focus:outline-none text-xs text-white"
              />
              {liveMetrics.recordedBlockReasons.length > 0 && (
                <div className="text-[11px] text-amber-300 mt-1">
                  Bloqueios detectados na semana:{' '}
                  {liveMetrics.recordedBlockReasons.join(' | ')}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-white mb-1.5">
                3. O que devo modificar na próxima semana?
              </label>
              <textarea
                rows={2}
                value={nextWeekAdjustment}
                onChange={(e) => setNextWeekAdjustment(e.target.value)}
                placeholder="Ex.: Cobrar pré-requisitos técnicos já na segunda-feira e limitar WIP em 2 tarefas..."
                className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 focus:border-[#D2F0AC] focus:outline-none text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-white mb-1.5">
                4. Quais demandas precisam ser renegociadas?
              </label>
              <textarea
                rows={2}
                value={demandsToRenegotiate}
                onChange={(e) => setDemandsToRenegotiate(e.target.value)}
                placeholder="Ex.: Renegociar prazo das tarefas que não couberam na capacidade líquida desta semana..."
                className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 focus:border-[#D2F0AC] focus:outline-none text-xs text-white"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <div>
                <div className="text-xs font-semibold text-white">
                  Percepção de ritmo sustentável nesta semana (1 a 5)
                </div>
                <div className="text-[11px] text-[#7C8C87]">
                  1 = Exaustivo · 5 = Ritmo equilibrado e saudável
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {([1, 2, 3, 4, 5] as const).map((rating) => (
                  <button
                    key={rating}
                    type="button"
                    onClick={() => setSustainablePaceRating(rating)}
                    className={`w-8 h-8 rounded-lg tabular-nums text-xs font-bold border transition-colors cursor-pointer ${
                      sustainablePaceRating === rating
                        ? 'bg-[#D2F0AC] text-[#202B29] border-[#D2F0AC]'
                        : 'bg-[#0F1112] text-[#94A39E] border-white/10'
                    }`}
                  >
                    {rating}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-[#7C8C87]">
              Ao salvar, o snapshot do planejamento desta semana é preservado no histórico.
            </span>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#D2F0AC] hover:bg-[#c3e896] text-[#202B29] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Salvar revisão semanal</span>
            </button>
          </div>
        </form>

        {/* Coluna Direita: Gráficos de Evolução (Recharts) — Apenas Dados Reais */}
        <div className="lg:col-span-5 bg-[#16191B] border border-white/10 rounded-2xl p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs tabular-nums text-[#D2F0AC]">
                EVOLUÇÃO HISTÓRICA (DADOS EFETIVAMENTE REGISTRADOS)
              </span>
            </div>

            {evolutionChartData.length === 0 ? (
              <div className="py-16 text-center space-y-2 border border-dashed border-white/10 rounded-xl">
                <div className="tabular-nums text-sm text-[#7C8C87]">Sem dados</div>
                <p className="text-xs text-[#94A39E] max-w-xs mx-auto">
                  Nenhum registro histórico de revisão ou planejamento encontrado neste ambiente. O Pacewise nunca exibe gráficos com números inventados.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Gráfico 1: Taxa de Cumprimento (%) */}
                <div>
                  <div className="text-xs font-semibold text-white mb-2">
                    Taxa de Cumprimento Semanal (%)
                  </div>
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={evolutionChartData}
                        margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#202B29" />
                        <XAxis
                          dataKey="semana"
                          tick={{ fill: '#94A39E', fontSize: 11 }}
                        />
                        <YAxis
                          domain={[0, 100]}
                          tick={{ fill: '#94A39E', fontSize: 11 }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#16191B',
                            borderColor: '#202B29',
                            borderRadius: '10px',
                            fontSize: '12px',
                            color: '#ECEFED',
                          }}
                          formatter={(val: unknown) => [
                            `${typeof val === 'number' ? val : Number(val) || 0}%`,
                            'Taxa de cumprimento',
                          ]}
                        />
                        <Bar
                          dataKey="cumprimentoPct"
                          name="Cumprimento (%)"
                          fill="#D2F0AC"
                          radius={[6, 6, 0, 0]}
                          barSize={28}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Gráfico 2: Tempo Planejado vs. Foco Efetivo (min) */}
                <div>
                  <div className="text-xs font-semibold text-white mb-2">
                    Tempo Planejado vs. Foco Efetivamente Registrado (min)
                  </div>
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={evolutionChartData}
                        margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#202B29" />
                        <XAxis
                          dataKey="semana"
                          tick={{ fill: '#94A39E', fontSize: 11 }}
                        />
                        <YAxis tick={{ fill: '#94A39E', fontSize: 11 }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#16191B',
                            borderColor: '#202B29',
                            borderRadius: '10px',
                            fontSize: '12px',
                            color: '#ECEFED',
                          }}
                          formatter={(val: unknown, name: unknown) => [
                            `${typeof val === 'number' ? val : Number(val) || 0} min`,
                            String(name),
                          ]}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar
                          dataKey="minutosPlanejados"
                          name="Planejado (min)"
                          fill="#398B80"
                          radius={[4, 4, 0, 0]}
                          barSize={18}
                        />
                        <Bar
                          dataKey="minutosFoco"
                          name="Foco Efetivo (min)"
                          fill="#D2F0AC"
                          radius={[4, 4, 0, 0]}
                          barSize={18}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-white/10 text-[11px] text-[#7C8C87]">
            Fórmula da taxa de cumprimento: tarefas planejadas para a semana e concluídas até o encerramento ÷ total de tarefas planejadas para aquela semana.
          </div>
        </div>
      </section>

      {/* Gamificação Discreta (Marcos Baseados em Ações Reais — Sem Ranking ou Horas Extras) */}
      <section className="bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="text-xs tabular-nums text-[#D2F0AC]">
              RECONHECIMENTO DE CONSISTÊNCIA · GAMIFICAÇÃO DISCRETA ({unlockedAchievementsCount}/{achievements.length})
            </div>
            <h2 className="font-display text-lg font-bold text-white">
              Marcos de Autogestão e Ritmo Sustentável
            </h2>
          </div>
          <span className="text-xs text-[#94A39E]">
            Sem rankings competitivos, sem recompensas por horas extras e sem punições por descanso
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {achievements.map((ach) => {
            const isUnlocked = !!ach.unlockedAt;
            return (
              <div
                key={ach.code}
                className={`p-4 rounded-xl border flex flex-col justify-between gap-3 transition-colors ${
                  isUnlocked
                    ? 'bg-[#164E48]/35 border-[#D2F0AC]'
                    : 'bg-[#0F1112] border-white/10 opacity-65'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] tabular-nums">
                    <span className="text-[#D2F0AC]">PILAR {ach.pacePillar}</span>
                    <span className={isUnlocked ? 'text-[#D2F0AC]' : 'text-[#7C8C87]'}>
                      {isUnlocked ? 'ALCANÇADO' : 'PENDENTE'}
                    </span>
                  </div>
                  <div className="font-display text-xs font-bold text-white">
                    {ach.title}
                  </div>
                  <p className="text-[11px] text-[#94A39E] leading-relaxed">
                    {ach.description}
                  </p>
                </div>
                <div className="text-[10px] tabular-nums text-[#7C8C87] pt-2 border-t border-white/10">
                  {isUnlocked
                    ? `Registrado em ${formatLocalDateShort(ach.unlockedAt)}`
                    : 'Realize a ação correspondente na plataforma'}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Histórico de Revisões Semanais Concluídas */}
      <section className="bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-white">
            Histórico de Revisões Concluídas ({weeklyReviews.length})
          </h2>
          <span className="text-xs text-[#94A39E]">
            Snapshots imutáveis preservados por semana
          </span>
        </div>

        {weeklyReviews.length === 0 ? (
          <div className="py-8 text-center tabular-nums text-xs text-[#7C8C87]">
            Sem dados — Nenhuma revisão semanal fechada ainda neste ambiente.
          </div>
        ) : (
          <div className="space-y-3">
            {weeklyReviews.map((rev) => (
              <div
                key={rev.id}
                className="p-4 rounded-xl bg-[#0F1112] border border-white/10 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                  <div className="font-display text-sm font-bold text-white">
                    Semana de {formatLocalDateShort(rev.weekStartDate)}
                    {rev.weekEndDate ? ` a ${formatLocalDateShort(rev.weekEndDate)}` : ''}
                  </div>
                  <div className="flex items-center gap-3 text-xs tabular-nums">
                    <span className="text-[#D2F0AC] font-bold">
                      Cumprimento: {Math.round((rev.plannedVsExecutedRatio || 0) * 100)}%
                    </span>
                    <span>·</span>
                    <span className="text-[#94A39E]">
                      Concluídas: {rev.completedTasksCount}
                      {rev.plannedTasksCount !== undefined
                        ? `/${rev.plannedTasksCount}`
                        : ''}
                    </span>
                    <span>·</span>
                    <span className="text-[#94A39E]">
                      Foco: {formatMinutesHuman(rev.focusMinutesTotal)}
                    </span>
                    <span>·</span>
                    <span className="text-[#398B80]">
                      Ritmo: {rev.sustainablePaceRating}/5
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="font-semibold text-[#D2F0AC]">1. O que funcionou:</span>{' '}
                    <span className="text-[#D1DDD8]">{rev.whatWorkedWell}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-amber-300">2. Dificuldades/Bloqueios:</span>{' '}
                    <span className="text-[#D1DDD8]">{rev.bottlenecksIdentified}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-[#398B80]">3. Ajuste para próxima semana:</span>{' '}
                    <span className="text-[#D1DDD8]">{rev.nextWeekAdjustment}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-white">4. Demandas a renegociar:</span>{' '}
                    <span className="text-[#D1DDD8]">
                      {rev.demandsToRenegotiate || 'Nenhuma registrada'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal de Confirmação Explícita para Transportar Tarefas Pendentes */}
      {showCarryOverModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#16191B] border border-white/10 rounded-2xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 bg-[#1C2023] border-b border-white/10 flex items-center justify-between">
              <div>
                <div className="text-xs tabular-nums text-[#D2F0AC]">
                  TRANSPORTE CONSCIENTE DE PENDÊNCIAS
                </div>
                <h3 className="font-display text-base font-bold text-white">
                  Confirmar Transporte para a Próxima Semana
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCarryOverModal(false)}
                className="p-1.5 rounded-lg bg-[#262B2F] text-[#A7B8B2] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-[#A7B8B2] leading-relaxed">
                Selecione as demandas não concluídas desta semana que você deseja transportar para o início da próxima semana (
                <strong className="tabular-nums text-white">
                  Segunda-feira, {formatLocalDateShort(nextWeek.monday)}
                </strong>
                ). O snapshot histórico da semana atual será preservado antes da transferência.
              </p>

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {liveMetrics.pendingTasksInWeek.map((t) => {
                  const checked = selectedCarryOverIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setSelectedCarryOverIds((prev) =>
                          prev.includes(t.id)
                            ? prev.filter((id) => id !== t.id)
                            : [...prev, t.id]
                        )
                      }
                      className={`w-full text-left p-3 rounded-xl border text-xs flex items-center justify-between gap-2 cursor-pointer ${
                        checked
                          ? 'bg-[#164E48]/60 border-[#D2F0AC] text-white'
                          : 'bg-[#0F1112] border-white/10 text-[#94A39E]'
                      }`}
                    >
                      <div className="truncate">
                        <div className="font-semibold">{t.title}</div>
                        <div className="text-[11px] tabular-nums text-[#94A39E]">
                          Restam {formatMinutesHuman(t.remainingMinutes)} ·{' '}
                          {t.gutScore !== null ? `GUT ${t.gutScore}` : 'A priorizar'}
                        </div>
                      </div>
                      {checked && <Check className="w-4 h-4 text-[#D2F0AC] shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowCarryOverModal(false)}
                  className="px-4 py-2 rounded-xl bg-[#262B2F] text-xs text-[#D1DDD8] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={selectedCarryOverIds.length === 0}
                  onClick={handleConfirmCarryOver}
                  className="px-5 py-2 rounded-xl bg-[#D2F0AC] hover:bg-[#c3e896] disabled:opacity-40 text-[#202B29] text-xs font-bold cursor-pointer"
                >
                  Confirmar transporte ({selectedCarryOverIds.length})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
