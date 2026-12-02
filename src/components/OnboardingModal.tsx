import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Compass,
  HeartHandshake,
  ShieldAlert,
  Sliders,
  User,
  X,
} from 'lucide-react';
import {
  Availability,
  DiagnosticResponse,
  PaceEnvironmentStore,
  ProfileCategory,
  UserProfile,
} from '../types';
import { generateEducationalDiagnosticGuidance } from '../services/gutEngine';
import { getLocalNowISO } from '../utils/dateUtils';

interface OnboardingModalProps {
  store: PaceEnvironmentStore;
  onSaveOnboarding: (updated: {
    userProfile: UserProfile;
    availability: Availability;
    diagnostic: DiagnosticResponse;
  }) => void;
  onSkip: () => void;
}

const DAYS_OF_WEEK = [
  { value: 0, short: 'Dom', full: 'Domingo' },
  { value: 1, short: 'Seg', full: 'Segunda' },
  { value: 2, short: 'Ter', full: 'Terça' },
  { value: 3, short: 'Qua', full: 'Quarta' },
  { value: 4, short: 'Qui', full: 'Quinta' },
  { value: 5, short: 'Sex', full: 'Sexta' },
  { value: 6, short: 'Sáb', full: 'Sábado' },
];

const COMMON_GOALS = [
  'Organizar prioridades com clareza sem sobrecarga',
  'Parar de adiar entregas complexas ou importantes',
  'Cumprir prazos mantendo rotina de descanso saudável',
  'Equilibrar trabalho, estudos e projetos pessoais',
  'Ter previsibilidade de capacidade na equipe',
];

const COMMON_CHALLENGES = [
  'Tudo parece urgente ao mesmo tempo',
  'Subestimo o tempo das tarefas e planejo mais do que cabe no dia',
  'Imprevistos destroem meu planejamento logo pela manhã',
  'Dificuldade de iniciar tarefas grandes ou ambíguas',
  'Excesso de tarefas em andamento simultaneamente',
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  store,
  onSaveOnboarding,
  onSkip,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Passo 1: Perfil, objetivos e dificuldades
  const [name, setName] = useState(store.userProfile.name || '');
  const [roleTitle, setRoleTitle] = useState(store.userProfile.roleTitle || '');
  const [profileType, setProfileType] = useState<ProfileCategory>(
    store.userProfile.profileType || 'professional'
  );
  const [selectedGoals, setSelectedGoals] = useState<string[]>(
    store.userProfile.mainGoals.length > 0
      ? store.userProfile.mainGoals
      : [COMMON_GOALS[0]]
  );
  const [customGoalInput, setCustomGoalInput] = useState('');
  const [selectedChallenges, setSelectedChallenges] = useState<string[]>(
    store.userProfile.mainChallenges.length > 0
      ? store.userProfile.mainChallenges
      : [COMMON_CHALLENGES[0]]
  );

  // Passo 2: Disponibilidade, pausas, reserva de imprevistos e ciclo de foco
  const [availableDays, setAvailableDays] = useState<number[]>(
    store.availability.availableDaysOfWeek.length > 0
      ? store.availability.availableDaysOfWeek
      : [1, 2, 3, 4, 5]
  );
  const [dailyHours, setDailyHours] = useState<number>(
    store.availability.dailyGrossMinutes > 0
      ? Math.round((store.availability.dailyGrossMinutes / 60) * 10) / 10
      : 6
  );
  const [restStartHour, setRestStartHour] = useState(
    store.availability.restStartHour || '12:00'
  );
  const [restEndHour, setRestEndHour] = useState(
    store.availability.restEndHour || '13:30'
  );
  const [eveningCutoffHour, setEveningCutoffHour] = useState(
    store.availability.eveningCutoffHour || '18:30'
  );
  const [bufferPercentage, setBufferPercentage] = useState<number>(
    store.availability.bufferPercentage ?? 20
  );
  const [focusCycleMinutes, setFocusCycleMinutes] = useState<number>(
    store.userProfile.focusCycleMinutes || 25
  );
  const [shortBreakMinutes, setShortBreakMinutes] = useState<number>(
    store.userProfile.shortBreakMinutes || 5
  );

  // Passo 3: Diagnóstico (1 a 5)
  const existingDiag = store.diagnostics[0];
  const [clarityOfPriorities, setClarityOfPriorities] = useState<1 | 2 | 3 | 4 | 5>(
    existingDiag?.clarityOfPriorities || 3
  );
  const [planningConsistency, setPlanningConsistency] = useState<1 | 2 | 3 | 4 | 5>(
    existingDiag?.planningConsistency || 3
  );
  const [overloadLevel, setOverloadLevel] = useState<1 | 2 | 3 | 4 | 5>(
    existingDiag?.overloadLevel || 3
  );
  const [initiationDifficulty, setInitiationDifficulty] = useState<1 | 2 | 3 | 4 | 5>(
    existingDiag?.initiationDifficulty || 3
  );
  const [commitmentTracking, setCommitmentTracking] = useState<1 | 2 | 3 | 4 | 5>(
    existingDiag?.commitmentTracking || 3
  );

  // Passo 4: Reflexão Privada Opcional (Propósito / Ikigai + CHA)
  const [corePurpose, setCorePurpose] = useState(
    store.userProfile.ikigai?.corePurposeStatement || ''
  );
  const [whatYouLove, setWhatYouLove] = useState(
    store.userProfile.ikigai?.whatYouLove || ''
  );
  const [whatYouAreGoodAt, setWhatYouAreGoodAt] = useState(
    store.userProfile.ikigai?.whatYouAreGoodAt || ''
  );
  const [chaKnowledge, setChaKnowledge] = useState(
    store.userProfile.cha?.knowledge.join(', ') || ''
  );
  const [chaSkills, setChaSkills] = useState(
    store.userProfile.cha?.skills.join(', ') || ''
  );
  const [chaAttitudes, setChaAttitudes] = useState(
    store.userProfile.cha?.attitudes.join(', ') || ''
  );

  const liveGuidance = generateEducationalDiagnosticGuidance({
    clarityOfPriorities,
    planningConsistency,
    overloadLevel,
    initiationDifficulty,
    commitmentTracking,
  });

  const grossDailyMinutes = Math.round(dailyHours * 60);
  const netDailyMinutes = Math.max(
    0,
    Math.round(grossDailyMinutes * (1 - bufferPercentage / 100))
  );

  const toggleItemInList = (list: string[], item: string, setter: (v: string[]) => void) => {
    if (list.includes(item)) {
      setter(list.filter((i) => i !== item));
    } else {
      setter([...list, item]);
    }
  };

  const toggleDay = (dayVal: number) => {
    if (availableDays.includes(dayVal)) {
      if (availableDays.length > 1) {
        setAvailableDays(availableDays.filter((d) => d !== dayVal));
      }
    } else {
      setAvailableDays([...availableDays, dayVal].sort());
    }
  };

  const handleAddCustomGoal = () => {
    const trimmed = customGoalInput.trim();
    if (trimmed && !selectedGoals.includes(trimmed)) {
      setSelectedGoals([...selectedGoals, trimmed]);
      setCustomGoalInput('');
    }
  };

  const handleComplete = () => {
    const now = getLocalNowISO();
    const updatedProfile: UserProfile = {
      ...store.userProfile,
      name: name.trim() || 'Usuário Pacewise',
      roleTitle: roleTitle.trim() || undefined,
      profileType,
      mainGoals: selectedGoals,
      mainChallenges: selectedChallenges,
      focusCycleMinutes,
      shortBreakMinutes,
      longBreakMinutes: shortBreakMinutes * 3,
      onboardingCompleted: true,
      onboardingSkipped: false,
      ikigai:
        corePurpose.trim() || whatYouLove.trim() || whatYouAreGoodAt.trim()
          ? {
              whatYouLove: whatYouLove.trim(),
              whatYouAreGoodAt: whatYouAreGoodAt.trim(),
              whatTheWorldNeeds: store.userProfile.ikigai?.whatTheWorldNeeds || '',
              whatYouCanBePaidFor: store.userProfile.ikigai?.whatYouCanBePaidFor || '',
              corePurposeStatement: corePurpose.trim(),
            }
          : store.userProfile.ikigai,
      cha:
        chaKnowledge.trim() || chaSkills.trim() || chaAttitudes.trim()
          ? {
              knowledge: chaKnowledge
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
              skills: chaSkills
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
              attitudes: chaAttitudes
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            }
          : store.userProfile.cha,
      updatedAt: now,
    };

    const syncedDailyMap: Record<number, number> = {};
    for (let dow = 0; dow <= 6; dow++) {
      syncedDailyMap[dow] = availableDays.includes(dow) ? grossDailyMinutes : 0;
    }

    const updatedAvailability: Availability = {
      ...store.availability,
      availableDaysOfWeek: availableDays,
      dailyGrossMinutes: grossDailyMinutes,
      dailyMinutesByDay: syncedDailyMap,
      restStartHour,
      restEndHour,
      eveningCutoffHour,
      bufferPercentage,
      updatedAt: now,
    };

    const diagnostic: DiagnosticResponse = {
      id: existingDiag?.id || `diag-${Date.now()}`,
      workspaceId: store.workspace.id,
      userId: store.userProfile.id,
      clarityOfPriorities,
      planningConsistency,
      overloadLevel,
      initiationDifficulty,
      commitmentTracking,
      educationalGuidance: liveGuidance,
      createdAt: existingDiag?.createdAt || now,
      updatedAt: now,
    };

    onSaveOnboarding({
      userProfile: updatedProfile,
      availability: updatedAvailability,
      diagnostic,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#16191B] border border-white/10 rounded-2xl max-w-3xl w-full overflow-hidden my-8">
        {/* Cabeçalho do Onboarding */}
        <div className="px-6 py-5 bg-[#1C2023] border-b border-white/10 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs tabular-nums text-[#D2F0AC]">
              CALIBRAGEM INICIAL · MÉTODO PACE (PASSO {step} DE 4)
            </div>
            <h2 className="font-display text-xl font-bold text-white mt-0.5">
              {step === 1 && '1. Perfil, Objetivos e Desafios Atuais'}
              {step === 2 && '2. Capacidade Real, Descanso e Reserva de Imprevistos'}
              {step === 3 && '3. Diagnóstico de Ritmo (Orientações Educacionais)'}
              {step === 4 && '4. Propósito (Ikigai) e Competências CHA (Privado & Opcional)'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="px-3 py-1.5 rounded-lg bg-[#262B2F] hover:bg-[#2a3836] text-xs font-medium text-[#D1DDD8] hover:text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Pular por agora</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Barra de progresso em 4 segmentos */}
        <div className="grid grid-cols-4 gap-1 px-6 pt-4">
          {[1, 2, 3, 4].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStep(s as 1 | 2 | 3 | 4)}
              className={`h-1.5 rounded-full transition-colors cursor-pointer ${
                s <= step ? 'bg-[#D2F0AC]' : 'bg-[#262B2F]'
              }`}
              aria-label={`Ir para passo ${s}`}
            />
          ))}
        </div>

        {/* Corpo dos Passos */}
        <div className="p-6 max-h-[70vh] overflow-y-auto space-y-6">
          {step === 1 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                    Como você gostaria de ser chamado(a)?
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Mariana Silva"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F1112] border border-white/10 focus:border-[#D2F0AC] focus:outline-none text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                    Atuação ou contexto principal (opcional)
                  </label>
                  <input
                    type="text"
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="Ex.: Analista de Produto, Estudante de Direito"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F1112] border border-white/10 focus:border-[#D2F0AC] focus:outline-none text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A7B8B2] mb-2">
                  Qual perfil melhor representa seu momento?
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {(
                    [
                      { id: 'professional', label: 'Profissional' },
                      { id: 'student', label: 'Estudante' },
                      { id: 'personal', label: 'Pessoal' },
                      { id: 'corporate', label: 'Corporativo (B2B)' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setProfileType(p.id)}
                      className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        profileType === p.id
                          ? 'bg-[#164E48] border-[#D2F0AC] text-[#D2F0AC]'
                          : 'bg-[#0F1112] border-white/10 text-[#A7B8B2] hover:border-[#398B80]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A7B8B2] mb-2">
                  Principais objetivos com o Pacewise
                </label>
                <div className="space-y-2 mb-2.5">
                  {COMMON_GOALS.map((g) => {
                    const active = selectedGoals.includes(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => toggleItemInList(selectedGoals, g, setSelectedGoals)}
                        className={`w-full text-left px-3.5 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#164E48]/60 border-[#398B80] text-white'
                            : 'bg-[#0F1112] border-white/10 text-[#94A39E] hover:border-[#398B80]/50'
                        }`}
                      >
                        <span>{g}</span>
                        {active && <Check className="w-4 h-4 text-[#D2F0AC] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customGoalInput}
                    onChange={(e) => setCustomGoalInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddCustomGoal())}
                    placeholder="Adicionar outro objetivo específico..."
                    className="flex-1 px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white focus:border-[#D2F0AC] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomGoal}
                    className="px-3 py-2 rounded-xl bg-[#262B2F] hover:bg-[#398B80] text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Adicionar
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A7B8B2] mb-2">
                  Maiores dificuldades na sua rotina atual
                </label>
                <div className="space-y-2">
                  {COMMON_CHALLENGES.map((c) => {
                    const active = selectedChallenges.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() =>
                          toggleItemInList(selectedChallenges, c, setSelectedChallenges)
                        }
                        className={`w-full text-left px-3.5 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#164E48]/60 border-[#398B80] text-white'
                            : 'bg-[#0F1112] border-white/10 text-[#94A39E] hover:border-[#398B80]/50'
                        }`}
                      >
                        <span>{c}</span>
                        {active && <Check className="w-4 h-4 text-[#D2F0AC] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <label className="block text-xs font-medium text-[#A7B8B2] mb-2">
                  Dias disponíveis para execução planejada
                </label>
                <div className="grid grid-cols-7 gap-2">
                  {DAYS_OF_WEEK.map((d) => {
                    const active = availableDays.includes(d.value);
                    return (
                      <button
                        key={d.value}
                        type="button"
                        onClick={() => toggleDay(d.value)}
                        className={`py-2.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#164E48] border-[#D2F0AC] text-[#D2F0AC]'
                            : 'bg-[#0F1112] border-white/10 text-[#7C8C87]'
                        }`}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-[#0F1112] border border-white/10 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-medium text-[#A7B8B2]">
                      Disponibilidade bruta diária
                    </label>
                    <span className="tabular-nums text-sm font-bold text-[#D2F0AC] tabular-nums">
                      {dailyHours}h ({grossDailyMinutes} min)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    step={0.5}
                    value={dailyHours}
                    onChange={(e) => setDailyHours(parseFloat(e.target.value))}
                    className="w-full accent-[#D2F0AC] cursor-pointer"
                  />
                  <p className="text-[11px] text-[#7C8C87] mt-1.5">
                    Evite configurar mais de 8h/dia. O Pacewise prioriza constância sem exaustão.
                  </p>
                </div>

                <div className="bg-[#0F1112] border border-white/10 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-medium text-[#A7B8B2]">
                      Reserva para imprevistos (Padrão 20%)
                    </label>
                    <span className="tabular-nums text-sm font-bold text-[#D2F0AC] tabular-nums">
                      {bufferPercentage}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={40}
                    step={5}
                    value={bufferPercentage}
                    onChange={(e) => setBufferPercentage(parseInt(e.target.value, 10))}
                    className="w-full accent-[#D2F0AC] cursor-pointer"
                  />
                  <p className="text-[11px] text-[#7C8C87] mt-1.5">
                    Capacidade líquida planejável:{' '}
                    <strong className="text-white tabular-nums">
                      {netDailyMinutes} min/dia
                    </strong>{' '}
                    (protegendo {grossDailyMinutes - netDailyMinutes} min para urgências).
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                    Início do intervalo/almoço
                  </label>
                  <input
                    type="time"
                    value={restStartHour}
                    onChange={(e) => setRestStartHour(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-sm tabular-nums text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                    Retorno do intervalo
                  </label>
                  <input
                    type="time"
                    value={restEndHour}
                    onChange={(e) => setRestEndHour(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-sm tabular-nums text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                    Horário limite de encerramento
                  </label>
                  <input
                    type="time"
                    value={eveningCutoffHour}
                    onChange={(e) => setEveningCutoffHour(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-sm tabular-nums text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A7B8B2] mb-2">
                  Duração preferida dos ciclos de foco (Pomodoro PACE)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { focus: 25, rest: 5, title: '25 min foco / 5 min pausa', desc: 'Ideal para vencer resistência inicial' },
                    { focus: 50, rest: 10, title: '50 min foco / 10 min pausa', desc: 'Ideal para trabalho técnico profundo' },
                    { focus: 40, rest: 8, title: '40 min foco / 8 min pausa', desc: 'Cadência intermediária equilibrada' },
                  ].map((preset) => {
                    const active = focusCycleMinutes === preset.focus;
                    return (
                      <button
                        key={preset.focus}
                        type="button"
                        onClick={() => {
                          setFocusCycleMinutes(preset.focus);
                          setShortBreakMinutes(preset.rest);
                        }}
                        className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#164E48] border-[#D2F0AC] text-white'
                            : 'bg-[#0F1112] border-white/10 text-[#A7B8B2] hover:border-[#398B80]'
                        }`}
                      >
                        <div className="tabular-nums text-xs font-bold text-[#D2F0AC] mb-1">
                          {preset.title}
                        </div>
                        <div className="text-[11px] text-[#94A39E]">{preset.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="p-3.5 rounded-xl bg-[#1C2023] border border-white/10 text-xs text-[#A7B8B2]">
                Avalie de <strong>1 (Muito baixo)</strong> a <strong>5 (Muito alto)</strong> sua percepção atual.
                Este diagnóstico é estritamente educacional e metodológico (não clínico), utilizado para calibrar
                as recomendações do Método PACE.
              </div>

              {[
                {
                  label: 'Clareza de prioridades no dia a dia',
                  hint: '1 = Tudo parece urgente e confuso · 5 = Sei exatamente o que gera mais impacto',
                  val: clarityOfPriorities,
                  setter: setClarityOfPriorities,
                },
                {
                  label: 'Constância no planejamento semanal/diário',
                  hint: '1 = Planejo raramente · 5 = Planejo e reviso com regularidade',
                  val: planningConsistency,
                  setter: setPlanningConsistency,
                },
                {
                  label: 'Sensação atual de sobrecarga de demandas',
                  hint: '1 = Carga tranquila · 5 = Muito sobrecarregado(a) com prazos acumulando',
                  val: overloadLevel,
                  setter: setOverloadLevel,
                },
                {
                  label: 'Dificuldade de iniciar tarefas importantes',
                  hint: '1 = Inicio com facilidade · 5 = Adio frequentemente por bloqueio ou perfeccionismo',
                  val: initiationDifficulty,
                  setter: setInitiationDifficulty,
                },
                {
                  label: 'Acompanhamento de prazos e compromissos',
                  hint: '1 = Esqueço ou perco prazos · 5 = Controle confiável de todas as entregas',
                  val: commitmentTracking,
                  setter: setCommitmentTracking,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="bg-[#0F1112] border border-white/10 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-medium text-white">{item.label}</div>
                    <div className="text-xs text-[#7C8C87] mt-0.5">{item.hint}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {([1, 2, 3, 4, 5] as const).map((score) => (
                      <button
                        key={score}
                        type="button"
                        onClick={() => item.setter(score)}
                        className={`w-9 h-9 rounded-lg tabular-nums text-xs font-bold border transition-colors cursor-pointer ${
                          item.val === score
                            ? 'bg-[#D2F0AC] text-[#202B29] border-[#D2F0AC]'
                            : 'bg-[#16191B] text-[#94A39E] border-white/10 hover:border-[#398B80]'
                        }`}
                      >
                        {score}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              {/* Orientações Educacionais Geradas */}
              <div className="bg-[#164E48]/30 border border-[#398B80]/50 rounded-xl p-4">
                <div className="text-xs tabular-nums text-[#D2F0AC] mb-2">
                  ORIENTAÇÕES EDUCACIONAIS DO MÉTODO PACE PARA SEU PERFIL
                </div>
                <ul className="space-y-2 text-xs text-[#E2ECE9]">
                  {liveGuidance.map((g, i) => (
                    <li key={i} className="leading-relaxed">
                      · {g}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div className="p-3.5 rounded-xl bg-[#1C2023] border border-white/10 text-xs text-[#A7B8B2]">
                <strong>Pilar P — Propósito e Preparação (Opcional e Privado):</strong> Conectar suas demandas diárias ao seu propósito (Ikigai) e às competências que você está desenvolvendo (CHA) evita que sua rotina vire apenas uma lista mecânica de tarefas.
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                  Declaração de Propósito / Direcionador atual (Ikigai)
                </label>
                <input
                  type="text"
                  value={corePurpose}
                  onChange={(e) => setCorePurpose(e.target.value)}
                  placeholder="Ex.: Construir autonomia técnica e entregar valor com tranquilidade mental"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F1112] border border-white/10 focus:border-[#D2F0AC] focus:outline-none text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                    O que te energiza / O que você ama fazer
                  </label>
                  <input
                    type="text"
                    value={whatYouLove}
                    onChange={(e) => setWhatYouLove(e.target.value)}
                    placeholder="Ex.: Resolver problemas complexos e ensinar"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 focus:border-[#D2F0AC] focus:outline-none text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1.5">
                    Seus pontos fortes atuais
                  </label>
                  <input
                    type="text"
                    value={whatYouAreGoodAt}
                    onChange={(e) => setWhatYouAreGoodAt(e.target.value)}
                    placeholder="Ex.: Organização analítica e empatia com clientes"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 focus:border-[#D2F0AC] focus:outline-none text-xs text-white"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-white/10 space-y-3">
                <div className="text-xs tabular-nums text-[#D2F0AC]">
                  MAPEAMENTO CHA (SEPARADO POR VÍRGULAS · OPCIONAL)
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                    C — Conhecimentos teóricos ou técnicos a consolidar
                  </label>
                  <input
                    type="text"
                    value={chaKnowledge}
                    onChange={(e) => setChaKnowledge(e.target.value)}
                    placeholder="Ex.: Gestão financeira, Inglês técnico, Arquitetura de dados"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                    H — Habilidades práticas (saber fazer)
                  </label>
                  <input
                    type="text"
                    value={chaSkills}
                    onChange={(e) => setChaSkills(e.target.value)}
                    placeholder="Ex.: Negociação de prazos, Síntese executiva, Escrita clara"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A7B8B2] mb-1">
                    A — Atitudes e comportamentos no dia a dia
                  </label>
                  <input
                    type="text"
                    value={chaAttitudes}
                    onChange={(e) => setChaAttitudes(e.target.value)}
                    placeholder="Ex.: Proteger pausas, Não aceitar urgências sem avaliar GUT"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Rodapé de Navegação do Wizard */}
        <div className="px-6 py-4 bg-[#1C2023] border-t border-white/10 flex items-center justify-between gap-4">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((step - 1) as 1 | 2 | 3 | 4)}
              className="px-4 py-2 rounded-xl bg-[#262B2F] hover:bg-[#2b3937] text-xs font-semibold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Anterior</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSkip}
              className="px-4 py-2 rounded-xl text-xs font-medium text-[#94A39E] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Pular configuração inicial
            </button>
          )}

          {step < 4 ? (
            <button
              type="button"
              onClick={() => setStep((step + 1) as 1 | 2 | 3 | 4)}
              className="px-5 py-2.5 rounded-xl bg-[#D2F0AC] hover:bg-[#c3e896] text-[#202B29] text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Continuar</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleComplete}
              className="px-6 py-2.5 rounded-xl bg-[#D2F0AC] hover:bg-[#c3e896] text-[#202B29] text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Concluir e abrir Pacewise</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
