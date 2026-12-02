import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  Lock,
  Save,
  Sparkles,
} from 'lucide-react';
import {
  LearningModule,
  LessonProgress,
  NavigationTab,
  UserProfile,
} from '../types';

interface PaceMethodViewProps {
  modules: LearningModule[];
  lessonProgress: LessonProgress[];
  userProfile: UserProfile;
  onSaveLessonProgress: (
    moduleId: string,
    completed: boolean,
    reflectionNote: string
  ) => void;
  onUpdateProfileReflection: (updated: {
    corePurposeStatement: string;
    whatYouLove: string;
    whatYouAreGoodAt: string;
    knowledge: string[];
    skills: string[];
    attitudes: string[];
  }) => void;
  onNavigateTab: (tab: NavigationTab) => void;
}

export const PaceMethodView: React.FC<PaceMethodViewProps> = ({
  modules,
  lessonProgress,
  userProfile,
  onSaveLessonProgress,
  onUpdateProfileReflection,
  onNavigateTab,
}) => {
  const [selectedModuleId, setSelectedModuleId] = useState<string>(
    modules[0]?.id || 'mod-pace-1'
  );
  const [reflectionDrafts, setReflectionDrafts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const lp of lessonProgress) {
      map[lp.moduleId] = lp.reflectionNote || '';
    }
    return map;
  });
  const [savedFeedbackId, setSavedFeedbackId] = useState<string | null>(null);

  // Estado para o painel privado de Ikigai + CHA (Pilar P)
  const [showIkigaiEditor, setShowIkigaiEditor] = useState<boolean>(false);
  const [purposeDraft, setPurposeDraft] = useState<string>(
    userProfile.ikigai?.corePurposeStatement || ''
  );
  const [loveDraft, setLoveDraft] = useState<string>(
    userProfile.ikigai?.whatYouLove || ''
  );
  const [goodAtDraft, setGoodAtDraft] = useState<string>(
    userProfile.ikigai?.whatYouAreGoodAt || ''
  );
  const [knowledgeDraft, setKnowledgeDraft] = useState<string>(
    userProfile.cha?.knowledge.join(', ') || ''
  );
  const [skillsDraft, setSkillsDraft] = useState<string>(
    userProfile.cha?.skills.join(', ') || ''
  );
  const [attitudesDraft, setAttitudesDraft] = useState<string>(
    userProfile.cha?.attitudes.join(', ') || ''
  );
  const [ikigaiSavedToast, setIkigaiSavedToast] = useState<boolean>(false);

  useEffect(() => {
    setPurposeDraft(userProfile.ikigai?.corePurposeStatement || '');
    setLoveDraft(userProfile.ikigai?.whatYouLove || '');
    setGoodAtDraft(userProfile.ikigai?.whatYouAreGoodAt || '');
    setKnowledgeDraft(userProfile.cha?.knowledge.join(', ') || '');
    setSkillsDraft(userProfile.cha?.skills.join(', ') || '');
    setAttitudesDraft(userProfile.cha?.attitudes.join(', ') || '');
  }, [userProfile]);

  useEffect(() => {
    const map: Record<string, string> = {};
    for (const lp of lessonProgress) {
      map[lp.moduleId] = lp.reflectionNote || '';
    }
    setReflectionDrafts(map);
  }, [lessonProgress]);

  const completedCount = modules.filter((m) =>
    lessonProgress.some((lp) => lp.moduleId === m.id && lp.completed)
  ).length;
  const totalCount = modules.length;
  const completionPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const activeModule =
    modules.find((m) => m.id === selectedModuleId) || modules[0];
  const activeProgress = lessonProgress.find(
    (lp) => lp.moduleId === activeModule?.id
  );
  const isCompleted = !!activeProgress?.completed;
  const currentReflection =
    reflectionDrafts[activeModule?.id || ''] ??
    activeProgress?.reflectionNote ??
    '';

  const handleToggleModuleComplete = (mod: LearningModule) => {
    const existing = lessonProgress.find((lp) => lp.moduleId === mod.id);
    const nextCompleted = !existing?.completed;
    const note =
      reflectionDrafts[mod.id] ?? existing?.reflectionNote ?? '';
    onSaveLessonProgress(mod.id, nextCompleted, note);
    setSavedFeedbackId(mod.id);
    window.setTimeout(() => setSavedFeedbackId(null), 2000);
  };

  const handleSaveExerciseOnly = (mod: LearningModule) => {
    const existing = lessonProgress.find((lp) => lp.moduleId === mod.id);
    const note = reflectionDrafts[mod.id] ?? '';
    onSaveLessonProgress(mod.id, existing?.completed ?? false, note);
    setSavedFeedbackId(mod.id);
    window.setTimeout(() => setSavedFeedbackId(null), 2000);
  };

  const handleSaveIkigaiCha = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfileReflection({
      corePurposeStatement: purposeDraft.trim(),
      whatYouLove: loveDraft.trim(),
      whatYouAreGoodAt: goodAtDraft.trim(),
      knowledge: knowledgeDraft
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      skills: skillsDraft
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      attitudes: attitudesDraft
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setIkigaiSavedToast(true);
    window.setTimeout(() => setIkigaiSavedToast(false), 2500);
    setShowIkigaiEditor(false);
  };

  return (
    <div data-tour="onboarding-step-5-pace-method" className="space-y-6 pb-12">
      {/* Cabeçalho e Barra de Progresso da Trilha */}
      <section className="bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="text-xs tabular-nums text-[#D2F0AC]">
              PILARES P · A · C · E — TRILHA DE APRENDIZAGEM APLICADA
            </div>
            <h1 className="font-display text-2xl font-bold text-white">
              Método PACE: Do Propósito à Evolução Contínua
            </h1>
            <p className="text-xs text-[#A7B8B2] mt-1 max-w-3xl">
              6 módulos práticos que conectam conceito, exemplo realista, exercício aplicado e ação imediata dentro da plataforma.
            </p>
          </div>

          <div className="bg-[#0F1112] border border-white/10 rounded-xl px-4 py-3 min-w-[230px]">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-[#94A39E]">Progresso da trilha</span>
              <span className="tabular-nums font-bold text-[#D2F0AC] tabular-nums">
                {completedCount}/{totalCount} ({completionPct}%)
              </span>
            </div>
            <div className="w-full h-2 bg-[#1C2023] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#D2F0AC] transition-all duration-200"
                style={{ width: `${completionPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Painel Privado de Propósito (Ikigai) e Mapa CHA */}
      <section className="bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-[#D2F0AC] shrink-0" />
            <div>
              <div className="text-xs tabular-nums text-[#D2F0AC]">
                REGISTRO PRIVADO · PILAR P (IKIGAI & COMPETÊNCIAS CHA)
              </div>
              <h2 className="font-display text-base font-bold text-white">
                Seu Direcionador de Propósito e Autogestão
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {ikigaiSavedToast && (
              <span className="text-xs tabular-nums text-[#D2F0AC]">
                Reflexão privada atualizada!
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowIkigaiEditor(!showIkigaiEditor)}
              className="px-3.5 py-2 rounded-xl bg-[#1C2023] hover:bg-[#262B2F] border border-white/10 text-xs font-medium text-[#D1DDD8] cursor-pointer"
            >
              {showIkigaiEditor ? 'Fechar edição' : 'Editar Propósito & CHA'}
            </button>
          </div>
        </div>

        {!showIkigaiEditor ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-[#0F1112] border border-white/10">
              <div className="text-[11px] tabular-nums text-[#D2F0AC] mb-1">
                DECLARAÇÃO DE PROPÓSITO (IKIGAI)
              </div>
              <p className="text-xs text-white leading-relaxed">
                {userProfile.ikigai?.corePurposeStatement ||
                  'Sem dados — Clique em "Editar Propósito & CHA" para registrar seu direcionador pessoal.'}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#0F1112] border border-white/10">
              <div className="text-[11px] tabular-nums text-[#398B80] mb-1">
                C — CONHECIMENTOS
              </div>
              <p className="text-xs text-[#D1DDD8]">
                {userProfile.cha && userProfile.cha.knowledge.length > 0
                  ? userProfile.cha.knowledge.join(' · ')
                  : 'Sem dados'}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#0F1112] border border-white/10">
              <div className="text-[11px] tabular-nums text-[#398B80] mb-1">
                H — HABILIDADES PRÁTICAS
              </div>
              <p className="text-xs text-[#D1DDD8]">
                {userProfile.cha && userProfile.cha.skills.length > 0
                  ? userProfile.cha.skills.join(' · ')
                  : 'Sem dados'}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#0F1112] border border-white/10">
              <div className="text-[11px] tabular-nums text-[#398B80] mb-1">
                A — ATITUDES SUSTENTÁVEIS
              </div>
              <p className="text-xs text-[#D1DDD8]">
                {userProfile.cha && userProfile.cha.attitudes.length > 0
                  ? userProfile.cha.attitudes.join(' · ')
                  : 'Sem dados'}
              </p>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSaveIkigaiCha}
            className="p-4 rounded-xl bg-[#0F1112] border border-white/10 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[#A7B8B2] mb-1">
                  Declaração central de Propósito (Ikigai)
                </label>
                <input
                  type="text"
                  value={purposeDraft}
                  onChange={(e) => setPurposeDraft(e.target.value)}
                  placeholder="Ex.: Entregar excelência técnica com tranquilidade mental"
                  className="w-full px-3 py-2 rounded-lg bg-[#16191B] border border-white/10 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A7B8B2] mb-1">
                  O que te energiza
                </label>
                <input
                  type="text"
                  value={loveDraft}
                  onChange={(e) => setLoveDraft(e.target.value)}
                  placeholder="Ex.: Resolver problemas complexos e ensinar"
                  className="w-full px-3 py-2 rounded-lg bg-[#16191B] border border-white/10 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A7B8B2] mb-1">
                  Seus pontos fortes
                </label>
                <input
                  type="text"
                  value={goodAtDraft}
                  onChange={(e) => setGoodAtDraft(e.target.value)}
                  placeholder="Ex.: Clareza analítica e organização"
                  className="w-full px-3 py-2 rounded-lg bg-[#16191B] border border-white/10 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[#A7B8B2] mb-1">
                  C — Conhecimentos (separados por vírgula)
                </label>
                <input
                  type="text"
                  value={knowledgeDraft}
                  onChange={(e) => setKnowledgeDraft(e.target.value)}
                  placeholder="Ex.: Arquitetura de software, Gestão financeira"
                  className="w-full px-3 py-2 rounded-lg bg-[#16191B] border border-white/10 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A7B8B2] mb-1">
                  H — Habilidades (separadas por vírgula)
                </label>
                <input
                  type="text"
                  value={skillsDraft}
                  onChange={(e) => setSkillsDraft(e.target.value)}
                  placeholder="Ex.: Estimativa realista, Negociação de escopo"
                  className="w-full px-3 py-2 rounded-lg bg-[#16191B] border border-white/10 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A7B8B2] mb-1">
                  A — Atitudes (separadas por vírgula)
                </label>
                <input
                  type="text"
                  value={attitudesDraft}
                  onChange={(e) => setAttitudesDraft(e.target.value)}
                  placeholder="Ex.: Respeitar pausas, Finalizar antes de abrir nova frente"
                  className="w-full px-3 py-2 rounded-lg bg-[#16191B] border border-white/10 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowIkigaiEditor(false)}
                className="px-3.5 py-2 rounded-lg bg-[#262B2F] text-xs text-[#D1DDD8] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#D2F0AC] text-[#202B29] text-xs font-bold cursor-pointer"
              >
                Salvar reflexão privada
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Navegação Lateral dos 6 Módulos + Conteúdo Completo do Módulo Selecionado */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Lista dos 6 Módulos (4 cols) */}
        <div className="lg:col-span-4 space-y-2.5">
          {modules.map((mod, idx) => {
            const prog = lessonProgress.find((lp) => lp.moduleId === mod.id);
            const done = !!prog?.completed;
            const active = activeModule?.id === mod.id;

            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => setSelectedModuleId(mod.id)}
                className={`w-full text-left p-4 rounded-2xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#164E48]/60 border-[#D2F0AC]'
                    : 'bg-[#16191B] border-white/10 hover:border-[#398B80]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums mb-1">
                  <span className="text-[#D2F0AC]">
                    {mod.code || `MÓDULO 0${idx + 1} · PILAR ${mod.pacePillar}`}
                  </span>
                  <span className="text-[#94A39E] tabular-nums">
                    {mod.estimatedReadMinutes} min · {done ? 'Concluído' : 'Pendente'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-white">
                    {mod.title}
                  </h3>
                  {done && (
                    <CheckCircle2 className="w-4 h-4 text-[#D2F0AC] shrink-0" />
                  )}
                </div>
                <p className="text-xs text-[#94A39E] mt-1 line-clamp-2">
                  {mod.summary}
                </p>
              </button>
            );
          })}
        </div>

        {/* Detalhe do Módulo Selecionado (8 cols) */}
        {activeModule && (
          <div className="lg:col-span-8 bg-[#16191B] border border-white/10 rounded-2xl p-6 sm:p-8 space-y-6">
            {/* Topo do Módulo */}
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-white/10">
              <div>
                <div className="flex items-center gap-2 text-xs tabular-nums text-[#D2F0AC] mb-1">
                  <span>{activeModule.code}</span>
                  <span>·</span>
                  <span>Leitura e prática: {activeModule.estimatedReadMinutes} min</span>
                </div>
                <h2 className="font-display text-2xl font-bold text-white">
                  {activeModule.title}
                </h2>
                <p className="text-sm text-[#A7B8B2] mt-1">
                  {activeModule.summary}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleToggleModuleComplete(activeModule)}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isCompleted
                    ? 'bg-[#164E48] text-[#D2F0AC] border border-[#D2F0AC]'
                    : 'bg-[#D2F0AC] text-[#202B29] hover:bg-[#c3e896]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isCompleted ? 'Módulo Concluído' : 'Marcar como Concluído'}
                </span>
              </button>
            </div>

            {/* 1. Explicação Conceitual Breve */}
            <div className="space-y-2">
              <div className="text-xs tabular-nums text-[#D2F0AC]">
                1. FUNDAMENTAÇÃO CONCEITUAL
              </div>
              <p className="text-sm text-[#E2ECE9] leading-relaxed">
                {activeModule.conceptualExplanation || activeModule.summary}
              </p>
            </div>

            {/* 2. Exemplo Prático Realista */}
            <div className="p-4 rounded-xl bg-[#0F1112] border border-white/10 space-y-2">
              <div className="text-xs tabular-nums text-[#398B80]">
                2. EXEMPLO PRÁTICO NA ROTINA REAL
              </div>
              <p className="text-xs text-[#D1DDD8] leading-relaxed">
                {activeModule.practicalExample}
              </p>
            </div>

            {/* 3. Exercício Aplicado Interativo */}
            <div className="p-5 rounded-xl bg-[#1C2023] border border-[#398B80]/40 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs tabular-nums text-[#D2F0AC]">
                  3. EXERCÍCIO APLICADO (REGISTRO PESSOAL)
                </div>
                {savedFeedbackId === activeModule.id && (
                  <span className="text-xs tabular-nums text-[#D2F0AC]">
                    Salvo no repositório!
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-white leading-relaxed">
                {activeModule.practicalExercisePrompt}
              </p>
              <textarea
                rows={3}
                value={currentReflection}
                onChange={(e) =>
                  setReflectionDrafts((prev) => ({
                    ...prev,
                    [activeModule.id]: e.target.value,
                  }))
                }
                placeholder="Escreva aqui sua aplicação prática deste módulo..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F1112] border border-white/10 focus:border-[#D2F0AC] focus:outline-none text-xs text-white"
              />
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => handleSaveExerciseOnly(activeModule)}
                  className="px-3.5 py-2 rounded-xl bg-[#262B2F] hover:bg-[#2a3836] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-[#D2F0AC]" />
                  <span>Salvar resposta do exercício</span>
                </button>

                {/* 4. Botão de Ação Direta para a Funcionalidade Correspondente */}
                <button
                  type="button"
                  onClick={() =>
                    onNavigateTab(activeModule.targetTab || 'backlog')
                  }
                  className="px-4 py-2 rounded-xl bg-[#D2F0AC] hover:bg-[#c3e896] text-[#202B29] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <span>
                    {activeModule.actionButtonLabel ||
                      'Aplicar agora na plataforma'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
