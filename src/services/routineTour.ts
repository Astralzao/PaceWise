import { driver, DriveStep, Driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import { NavigationTab } from '../types';

export type GuideId = 'onboarding' | 'routine' | 'manager';

export const GUIDE_STORAGE_KEYS: Record<GuideId, string> = {
  onboarding: 'pacewise_tour_onboarding_done',
  routine: 'pacewise_tour_routine_done',
  manager: 'pacewise_tour_manager_done',
};

// Compatibilidade retroativa
export const TOUR_STORAGE_KEY = GUIDE_STORAGE_KEYS.routine;

export interface RoutineTourStepConfig {
  id: string;
  tab: NavigationTab;
  /**
   * Se `selector` for null/undefined, o passo é renderizado como um modal centralizado
   * na tela (sem `element` definido no Driver.js).
   */
  selector?: string | null;
  /**
   * Se o `selector` principal não existir no DOM (ex.: backlog vazio sem `[data-tour="gut-trigger"]`),
   * destaca `fallbackSelector` com a `fallbackDescription`.
   */
  fallbackSelector?: string | null;
  fallbackDescription?: string;
  isCenteredModal?: boolean;
  title: string;
  description: string;
  primaryBtnText?: string;
  secondaryBtnText?: string;
  hideSecondaryBtn?: boolean;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
}

export interface GuideDefinition {
  id: GuideId;
  storageKey: string;
  title: string;
  subtitle: string;
  stepsCount: number;
  steps: RoutineTourStepConfig[];
}

export const GUT_FALLBACK_DESCRIPTION =
  "Adicione sua primeira tarefa acima e depois clique no botão 'A priorizar' dentro do cartão dela para definir Gravidade, Urgência e Tendência.";

export const MANAGER_PRIVACY_FALLBACK_DESCRIPTION =
  'O recorte atual possui menos de 5 participantes ativos e está protegido pela trava de anonimato. Selecione "Toda a empresa" no filtro acima para visualizar os indicadores agregados.';

/**
 * Resolve dinamicamente o seletor e a descrição do passo de acordo com o DOM atual:
 * - Se o elemento principal existir, retorna-o com a descrição padrão.
 * - Se não existir e houver `fallbackSelector` presente no DOM, retorna o elemento de fallback com `fallbackDescription`.
 * - Se nenhum elemento específico existir no DOM, retorna `element: null` para que o Driver.js exiba o balão centralizado
 *   (evitando que o balão fique preso no canto superior esquerdo de `document.body`).
 */
export function resolveTourStepTarget(
  step: RoutineTourStepConfig,
  queryRoot: Pick<Document, 'querySelector'> = document
): {
  element: Element | null;
  activeSelector: string | null;
  activeDescription: string;
  usedFallback: boolean;
} {
  if (step.isCenteredModal || !step.selector) {
    return {
      element: null,
      activeSelector: null,
      activeDescription: step.description,
      usedFallback: false,
    };
  }

  const primaryEl = queryRoot.querySelector(step.selector);
  if (primaryEl) {
    return {
      element: primaryEl,
      activeSelector: step.selector,
      activeDescription: step.description,
      usedFallback: false,
    };
  }

  if (step.fallbackSelector) {
    const fallbackEl = queryRoot.querySelector(step.fallbackSelector);
    return {
      element: fallbackEl,
      activeSelector: step.fallbackSelector,
      activeDescription: step.fallbackDescription || step.description,
      usedFallback: true,
    };
  }

  return {
    element: null,
    activeSelector: step.selector,
    activeDescription: step.description,
    usedFallback: false,
  };
}

/**
 * Formata o título de boas-vindas do Passo 0 do guia "Primeiros passos",
 * utilizando o nome do usuário caso esteja disponível no perfil.
 */
export function formatOnboardingWelcomeTitle(userName?: string | null): string {
  const clean = (userName || '').trim();
  if (
    clean.length > 0 &&
    clean.toLowerCase() !== 'visitante' &&
    clean.toLowerCase() !== 'usuário'
  ) {
    return `Olá, ${clean}! Boas-vindas à Pacewise 👋`;
  }
  return 'Boas-vindas à Pacewise! 👋';
}

/**
 * GUIA A: PRIMEIROS PASSOS (CONFIGURAÇÃO INICIAL — PASSO 0 + 6 PASSOS = 7 PASSOS)
 * Focado em quem acabou de entrar ou está no Ambiente Pessoal Vazio.
 */
export const ONBOARDING_GUIDE_STEPS: RoutineTourStepConfig[] = [
  {
    id: 'onboarding-step-0-welcome',
    tab: 'settings',
    selector: null,
    isCenteredModal: true,
    title: 'Boas-vindas à Pacewise! 👋',
    description:
      'Vamos preparar o seu espaço em menos de 1 minuto. Neste guia rápido, você vai configurar sua disponibilidade real, registrar sua primeira demanda e encaixá-la na semana sem sobrecarga. Vamos começar?',
    primaryBtnText: 'Começar configuração',
    secondaryBtnText: 'Agora não',
  },
  {
    id: 'onboarding-step-1-capacity',
    tab: 'settings',
    selector: '[data-tour="onboarding-step-1-capacity"]',
    title: 'Configure sua capacidade real (Configurações)',
    description:
      'Defina suas horas disponíveis por dia e mantenha a reserva de 20% para imprevistos. O Pacewise usa isso para impedir que você planeje mais do que cabe no seu dia.',
    secondaryBtnText: 'Agora não',
    side: 'top',
    align: 'start',
  },
  {
    id: 'onboarding-step-2-quick-capture',
    tab: 'backlog',
    selector: '[data-tour="quick-add-task"]',
    title: 'Capture sua primeira demanda (Minhas Demandas)',
    description:
      'Tire tudo da cabeça: digite uma tarefa na barra rápida e pressione Enter. Ela entra como "A priorizar" sem interromper seu fluxo.',
    secondaryBtnText: 'Agora não',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'onboarding-step-3-task-filters-bar',
    tab: 'backlog',
    selector: '[data-tour="task-filters-bar"]',
    title: 'Filtre o estado das suas demandas',
    description:
      'Use esta barra para alternar rapidamente entre o que está pronto para executar, o que venceu, o que está bloqueado ou o que ainda precisa de avaliação.',
    secondaryBtnText: 'Agora não',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'onboarding-step-4-gut-trigger',
    tab: 'backlog',
    selector: '[data-tour="gut-trigger"]',
    fallbackSelector: '[data-tour="quick-add-task"]',
    title: 'Defina a prioridade com a Matriz GUT',
    description:
      'Clique diretamente neste botão da tarefa para avaliar Gravidade, Urgência e Tendência (1 a 5). A Pacewise calcula a pontuação automaticamente e ordena sua fila sem achismos.',
    fallbackDescription: GUT_FALLBACK_DESCRIPTION,
    secondaryBtnText: 'Agora não',
    side: 'bottom',
    align: 'end',
  },
  {
    id: 'onboarding-step-5-planning',
    tab: 'planning',
    selector: '[data-tour="step-4-planning-capacity-board"]',
    title: 'Encaixe na sua semana (Planejamento)',
    description:
      'Cadastre seus compromissos fixos (reuniões/aulas) e distribua as tarefas nos dias da semana respeitando sua capacidade planejável.',
    secondaryBtnText: 'Agora não',
    side: 'top',
    align: 'start',
  },
  {
    id: 'onboarding-step-6-pace-method',
    tab: 'pace_method',
    selector: '[data-tour="onboarding-step-5-pace-method"]',
    title: 'Aprenda no seu ritmo (Método PACE)',
    description:
      'Sempre que quiser aprofundar como priorizar ou proteger seu foco, acesse os 6 módulos práticos com exercícios aplicados à sua própria rotina. Tudo pronto! Agora é com você.',
    primaryBtnText: 'Tudo pronto! Agora é com você.',
    hideSecondaryBtn: true,
    side: 'top',
    align: 'start',
  },
];

/**
 * GUIA B: ROTINA DIÁRIA E SEMANAL (FLUXO OPERACIONAL — PASSO 0 + 7 PASSOS = 8 PASSOS)
 * Focado na execução prática do dia a dia (B2C e Colaborador B2B).
 */
export const ROUTINE_GUIDE_STEPS: RoutineTourStepConfig[] = [
  {
    id: 'routine-step-0-welcome',
    tab: 'overview',
    selector: null,
    isCenteredModal: true,
    title: 'Como organizar seu dia na Pacewise',
    description:
      'Este guia mostra o fluxo prático para usar a plataforma no dia a dia: como decidir o que fazer com demandas vencidas, equilibrar sua semana, controlar tarefas simultâneas e fechar seu ciclo de evolução. Pronto para percorrer?',
    primaryBtnText: 'Iniciar tour da rotina',
    secondaryBtnText: 'Pular',
  },
  {
    id: 'routine-step-1-overview',
    tab: 'overview',
    selector: '[data-tour="step-1-overview-portrait"]',
    title: 'Retrato do dia (Visão Geral)',
    description:
      'Comece o dia conferindo sua capacidade líquida versus o que está planejado e veja se há demandas vencidas exigindo decisão.',
    secondaryBtnText: 'Pular',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'routine-step-2-task-filters-bar',
    tab: 'backlog',
    selector: '[data-tour="task-filters-bar"]',
    title: 'Filtre o estado das suas demandas',
    description:
      'Use esta barra para alternar rapidamente entre o que está pronto para executar, o que venceu, o que está bloqueado ou o que ainda precisa de avaliação.',
    secondaryBtnText: 'Pular',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'routine-step-3-gut-trigger',
    tab: 'backlog',
    selector: '[data-tour="gut-trigger"]',
    fallbackSelector: '[data-tour="quick-add-task"]',
    title: 'Defina a prioridade com a Matriz GUT',
    description:
      'Clique diretamente neste botão da tarefa para avaliar Gravidade, Urgência e Tendência (1 a 5). A Pacewise calcula a pontuação automaticamente e ordena sua fila sem achismos.',
    fallbackDescription: GUT_FALLBACK_DESCRIPTION,
    secondaryBtnText: 'Pular',
    side: 'bottom',
    align: 'end',
  },
  {
    id: 'routine-step-4-planning',
    tab: 'planning',
    selector: '[data-tour="step-4-planning-capacity-board"]',
    title: 'Ajuste fino da semana (Planejamento)',
    description:
      'Se um dia ficar sobrecarregado, o alerta visual avisa na hora para você redistribuir demandas antes que vire atraso.',
    secondaryBtnText: 'Pular',
    side: 'top',
    align: 'start',
  },
  {
    id: 'routine-step-5-kanban-wip',
    tab: 'kanban',
    selector: '[data-tour="step-5-kanban-wip"]',
    title: 'Execução com limite WIP (Kanban)',
    description:
      'Trabalhe em poucas frentes por vez. O limite WIP (padrão: 2 tarefas em andamento) evita a multitarefa. Conclua ou pause antes de puxar outra.',
    secondaryBtnText: 'Pular',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'routine-step-6-focus-mode',
    tab: 'focus',
    selector: '[data-tour="step-6-focus-block"]',
    title: 'Blocos de concentração (Modo Foco)',
    description:
      'Vincule a tarefa em andamento ao cronômetro (ex.: 25/5 min). O tempo focado desconta automaticamente da duração restante da tarefa.',
    secondaryBtnText: 'Pular',
    side: 'top',
    align: 'start',
  },
  {
    id: 'routine-step-7-review',
    tab: 'review',
    selector: '[data-tour="step-7-review-evolution"]',
    title: 'Fechamento e melhoria contínua (Revisão e Evolução)',
    description:
      'No fim da semana, compare o planejado vs. concluído, registre aprendizados e calibre sua capacidade para a semana seguinte. Tudo pronto! Agora é com você.',
    primaryBtnText: 'Tudo pronto! Agora é com você.',
    hideSecondaryBtn: true,
    side: 'top',
    align: 'start',
  },
];

// Export retrocompatível
export const ROUTINE_TOUR_STEPS = ROUTINE_GUIDE_STEPS;

/**
 * GUIA C: GUIA DE GESTÃO DA EQUIPE (PASSO 0 + 5 PASSOS = 6 PASSOS — VISÃO DO GESTOR B2B)
 * Focado exclusivamente na liderança ética e leitura de indicadores agregados.
 */
export const MANAGER_GUIDE_STEPS: RoutineTourStepConfig[] = [
  {
    id: 'manager-step-0-welcome',
    tab: 'team_view',
    selector: null,
    isCenteredModal: true,
    title: 'Boas-vindas à Visão de Gestão',
    description:
      'Aqui você acompanha a saúde do fluxo e a sobrecarga do time por indicadores coletivos, sem vigilância ou exposição de tarefas privadas. Vamos ver como usar cada indicador nas suas decisões e tutorias.',
    primaryBtnText: 'Conhecer painel',
    secondaryBtnText: 'Pular',
  },
  {
    id: 'manager-step-1-privacy-panel',
    tab: 'team_view',
    selector: '[data-tour="manager-step-1-privacy-panel"]',
    title: 'Indicadores coletivos sem vigilância (Visão da Equipe)',
    description:
      'Acompanhe a saúde operacional da equipe apenas com médias agregadas (mínimo de 5 participantes ativos), preservando a privacidade individual.',
    secondaryBtnText: 'Pular',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'manager-step-2-adherence-reviews',
    tab: 'team_view',
    selector: '[data-tour="manager-step-2-adherence-reviews"]',
    fallbackSelector: '[data-tour="manager-privacy-lock-fallback"]',
    fallbackDescription: MANAGER_PRIVACY_FALLBACK_DESCRIPTION,
    title: 'Constância de planejamento e revisão',
    description:
      'Verifique a taxa de adesão ao método e a realização das revisões semanais para saber se o ritual de organização está vivo na equipe.',
    secondaryBtnText: 'Pular',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'manager-step-3-overload-fulfillment',
    tab: 'team_view',
    selector: '[data-tour="manager-step-3-overload-fulfillment"]',
    fallbackSelector: '[data-tour="manager-privacy-lock-fallback"]',
    fallbackDescription: MANAGER_PRIVACY_FALLBACK_DESCRIPTION,
    title: 'Detecção precoce de sobrecarga',
    description:
      'Monitore o cumprimento médio dos planos e as ocorrências de sobrecarga para repactuar prazos ou redistribuir demandas do setor.',
    secondaryBtnText: 'Pular',
    side: 'bottom',
    align: 'end',
  },
  {
    id: 'manager-step-4-systemic-blocks',
    tab: 'team_view',
    selector: '[data-tour="manager-step-4-systemic-blocks"]',
    fallbackSelector: '[data-tour="manager-privacy-lock-fallback"]',
    fallbackDescription: MANAGER_PRIVACY_FALLBACK_DESCRIPTION,
    title: 'Bloqueios sistêmicos',
    description:
      'Identifique gargalos recorrentes reportados de forma agregada e atue para destravar dependências externas ou processos.',
    secondaryBtnText: 'Pular',
    side: 'top',
    align: 'start',
  },
  {
    id: 'manager-step-5-tutoring-evolution',
    tab: 'team_view',
    selector: '[data-tour="manager-step-5-tutoring-evolution"]',
    title: 'Tutorias coletivas e evolução',
    description:
      'Compare os resultados antes e depois da capacitação PACE e registre encontros de tutoria coletiva com orientações práticas para o time. Tudo pronto! Agora é com você.',
    primaryBtnText: 'Tudo pronto! Agora é com você.',
    hideSecondaryBtn: true,
    side: 'top',
    align: 'start',
  },
];

export const PACEWISE_GUIDES: Record<GuideId, GuideDefinition> = {
  onboarding: {
    id: 'onboarding',
    storageKey: GUIDE_STORAGE_KEYS.onboarding,
    title: 'Primeiros passos (Configuração inicial)',
    subtitle:
      'Para começar do zero: configure seu tempo, crie sua 1ª demanda e monte seu primeiro plano.',
    stepsCount: ONBOARDING_GUIDE_STEPS.length - 1,
    steps: ONBOARDING_GUIDE_STEPS,
  },
  routine: {
    id: 'routine',
    storageKey: GUIDE_STORAGE_KEYS.routine,
    title: 'Rotina diária e semanal',
    subtitle:
      'Para o dia a dia: trate atrasos, controle o limite WIP, use o Modo Foco e feche a semana.',
    stepsCount: ROUTINE_GUIDE_STEPS.length - 1,
    steps: ROUTINE_GUIDE_STEPS,
  },
  manager: {
    id: 'manager',
    storageKey: GUIDE_STORAGE_KEYS.manager,
    title: 'Guia de gestão da equipe',
    subtitle:
      'Como acompanhar a saúde do fluxo, detectar sobrecarga e conduzir tutorias sem vigilância.',
    stepsCount: MANAGER_GUIDE_STEPS.length - 1,
    steps: MANAGER_GUIDE_STEPS,
  },
};

export function isGuideCompleted(guideId: GuideId): boolean {
  try {
    return (
      globalThis.localStorage?.getItem(GUIDE_STORAGE_KEYS[guideId]) === 'true'
    );
  } catch {
    return false;
  }
}

export function markGuideCompleted(guideId: GuideId): void {
  try {
    globalThis.localStorage?.setItem(GUIDE_STORAGE_KEYS[guideId], 'true');
  } catch {
    // Fallback silencioso
  }
}

export function resetGuideCompletion(guideId: GuideId): void {
  try {
    globalThis.localStorage?.removeItem(GUIDE_STORAGE_KEYS[guideId]);
  } catch {
    // Fallback silencioso
  }
}

// Funções retrocompatíveis para o guia de rotina
export function hasCompletedRoutineTour(): boolean {
  return isGuideCompleted('routine');
}

export function markRoutineTourCompleted(): void {
  markGuideCompleted('routine');
}

export function resetRoutineTourCompletion(): void {
  resetGuideCompletion('routine');
}

/**
 * Retorna apenas os guias disponíveis para o perfil ativo:
 * - B2C ou Colaborador B2B (isManagerB2B = false) -> ['onboarding', 'routine']
 * - Gestor B2B (isManagerB2B = true) -> ['manager']
 */
export function getAvailableGuidesForProfile(
  isManagerB2B: boolean
): GuideDefinition[] {
  if (isManagerB2B) {
    return [PACEWISE_GUIDES.manager];
  }
  return [PACEWISE_GUIDES.onboarding, PACEWISE_GUIDES.routine];
}

/**
 * Gatilho automático inteligente na primeira entrada no painel principal:
 * - Se for Gestor B2B -> inicia automaticamente "Guia de gestão da equipe" (se ainda não concluído).
 * - Se for B2C ou Colaborador B2B e o backlog estiver vazio (0 tarefas) -> inicia "Primeiros passos".
 * - Se for B2C ou Colaborador B2B e já houver tarefas carregadas -> inicia "Rotina diária e semanal".
 */
export function getAutoTriggerGuideId(params: {
  isManagerB2B: boolean;
  tasksCount: number;
}): GuideId | null {
  if (params.isManagerB2B) {
    return isGuideCompleted('manager') ? null : 'manager';
  }
  if (params.tasksCount === 0) {
    return isGuideCompleted('onboarding') ? null : 'onboarding';
  }
  return isGuideCompleted('routine') ? null : 'routine';
}

let activeDriverInstance: Driver | null = null;
let activeGuideStepsConfig: RoutineTourStepConfig[] | null = null;
let pendingTransitionTimerId: number | null = null;
let cleanupActiveListeners: (() => void) | null = null;

function clearPendingTransitionTimer(): void {
  if (pendingTransitionTimerId !== null && typeof window !== 'undefined') {
    window.clearTimeout(pendingTransitionTimerId);
    pendingTransitionTimerId = null;
  }
}

/**
 * Informa se há um guia interativo ativo no momento.
 */
export function isPacewiseGuideActive(): boolean {
  return Boolean(activeDriverInstance && activeDriverInstance.isActive());
}

/**
 * Retorna a aba esperada pelo passo ativo do guia (ou null se não houver guia ativo).
 */
export function getActivePacewiseGuideTab(): NavigationTab | null {
  if (!activeDriverInstance || !activeGuideStepsConfig) return null;
  const idx = activeDriverInstance.getActiveIndex() ?? 0;
  return activeGuideStepsConfig[idx]?.tab ?? null;
}

/**
 * Encerra suavemente o guia ativo (ex.: quando o usuário abre um modal/drawer sobreposto
 * ou clica manualmente em outra aba do menu lateral), evitando conflitos de z-index ou balões órfãos.
 */
export function destroyActivePacewiseGuide(): void {
  clearPendingTransitionTimer();
  if (cleanupActiveListeners) {
    cleanupActiveListeners();
    cleanupActiveListeners = null;
  }
  if (activeDriverInstance) {
    const instance = activeDriverInstance;
    activeDriverInstance = null;
    activeGuideStepsConfig = null;
    try {
      instance.destroy();
    } catch {
      // Ignora caso já tenha sido destruído
    }
  }
}

export interface StartPacewiseGuideOptions {
  userName?: string | null;
  onNavigateTab: (tab: NavigationTab) => void;
  onEnsureManagerPerspective?: () => void;
  onCloseMobileMenu?: () => void;
  onStatusChange?: () => void;
}

/**
 * Inicia qualquer um dos 3 guias interativos usando Driver.js:
 * - Passo 0: modal centralizado (sem `element` definido) com saudação acolhedora e botões dedicados.
 * - Transição segura entre abas em `onNextClick` e `onPrevClick` com delay de 140ms + requestAnimationFrame.
 * - Encerramento suave automático se o usuário abrir um modal/drawer sobreposto durante um passo.
 */
export function startPacewiseGuide(
  guideId: GuideId,
  options: StartPacewiseGuideOptions
): Driver {
  destroyActivePacewiseGuide();

  // Garante que o menu mobile esteja fechado para não cobrir elementos da área principal
  options.onCloseMobileMenu?.();

  const guide = PACEWISE_GUIDES[guideId];
  const stepsConfig: RoutineTourStepConfig[] = guide.steps.map((step, idx) => {
    if (guideId === 'onboarding' && idx === 0) {
      return {
        ...step,
        title: formatOnboardingWelcomeTitle(options.userName),
      };
    }
    return step;
  });

  activeGuideStepsConfig = stepsConfig;

  if (guideId === 'manager' && options.onEnsureManagerPerspective) {
    options.onEnsureManagerPerspective();
  }

  // Navega para a aba inicial do guia
  const firstStep = stepsConfig[0];
  options.onNavigateTab(firstStep.tab);

  const totalActionSteps = stepsConfig.length - 1;

  const scheduleStepTransition = (
    targetTab: NavigationTab,
    currentTab: NavigationTab,
    moveFn: () => void
  ) => {
    clearPendingTransitionTimer();
    options.onCloseMobileMenu?.();

    if (targetTab !== currentTab) {
      options.onNavigateTab(targetTab);
      pendingTransitionTimerId = window.setTimeout(() => {
        pendingTransitionTimerId = null;
        window.requestAnimationFrame(() => {
          moveFn();
        });
      }, 140);
    } else {
      moveFn();
    }
  };

  const driveSteps: DriveStep[] = stepsConfig.map((step, idx) => {
    const isIntroModal = Boolean(step.isCenteredModal || !step.selector);
    const isLastStep = idx === stepsConfig.length - 1;
    const isMobileViewport =
      typeof window !== 'undefined' && window.innerWidth < 768;
    const effectiveSide = isIntroModal
      ? undefined
      : isMobileViewport && (step.side === 'left' || step.side === 'right')
      ? 'bottom'
      : step.side || 'bottom';

    const stepObj: DriveStep = {
      popover: {
        title: step.title,
        description: step.description,
        side: effectiveSide,
        align: isIntroModal ? 'center' : step.align || 'start',
        popoverClass: isIntroModal
          ? 'pacewise-tour-popover pacewise-tour-intro-modal'
          : 'pacewise-tour-popover',
        showButtons: isIntroModal
          ? ['next', 'close']
          : ['previous', 'next', 'close'],
        nextBtnText:
          step.primaryBtnText ||
          (isLastStep ? 'Tudo pronto! Agora é com você.' : 'Próximo'),
        prevBtnText: 'Anterior',
        progressText: isIntroModal
          ? 'Introdução'
          : `${idx} de ${totalActionSteps}`,
        onNextClick: () => {
          const nextIndex = idx + 1;
          if (nextIndex >= stepsConfig.length) {
            markGuideCompleted(guideId);
            options.onStatusChange?.();
            destroyActivePacewiseGuide();
            return;
          }
          const nextStep = stepsConfig[nextIndex];
          scheduleStepTransition(nextStep.tab, step.tab, () => {
            driverObj.moveNext();
          });
        },
        onPrevClick: () => {
          const prevIndex = idx - 1;
          if (prevIndex < 0) return;
          const prevStep = stepsConfig[prevIndex];
          scheduleStepTransition(prevStep.tab, step.tab, () => {
            driverObj.movePrevious();
          });
        },
        onCloseClick: () => {
          markGuideCompleted(guideId);
          options.onStatusChange?.();
          destroyActivePacewiseGuide();
        },
      },
    };

    // Passos com seletor apontam dinamicamente para o elemento (ou fallback seguro).
    // Se nem o seletor nem o fallback existirem no DOM, não define `element` para exibir centralizado.
    if (!isIntroModal && step.selector) {
      stepObj.element = () => {
        const resolved = resolveTourStepTarget(step, document);
        return resolved.element as Element;
      };
    }

    return stepObj;
  });

  // Injeta/atualiza o botão secundário ("Agora não" ou "Pular") e a descrição de fallback via callback nativo onPopoverRender
  const renderStepPopoverCustomization = (
    popover: {
      footer?: HTMLElement;
      description?: HTMLElement;
    },
    stepIdx: number
  ) => {
    const currentStepConfig = stepsConfig[stepIdx] || stepsConfig[0];

    // Atualiza a descrição caso o passo esteja usando o fallback (ex.: backlog vazio no passo gut-trigger)
    if (popover.description && currentStepConfig) {
      const resolved = resolveTourStepTarget(currentStepConfig, document);
      if (popover.description.textContent !== resolved.activeDescription) {
        popover.description.textContent = resolved.activeDescription;
      }
    }

    const footer = popover.footer;
    if (!footer) return;

    let skipBtn = footer.querySelector(
      '[data-pacewise-skip-tour="true"]'
    ) as HTMLButtonElement | null;

    if (currentStepConfig?.hideSecondaryBtn) {
      if (skipBtn) {
        skipBtn.remove();
      }
      return;
    }

    const label =
      currentStepConfig?.secondaryBtnText ||
      (guideId === 'onboarding' ? 'Agora não' : 'Pular');

    if (!skipBtn) {
      skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.setAttribute('data-pacewise-skip-tour', 'true');
      skipBtn.className = 'pacewise-tour-skip-btn';
      skipBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        markGuideCompleted(guideId);
        options.onStatusChange?.();
        destroyActivePacewiseGuide();
      });
      footer.insertBefore(skipBtn, footer.firstChild);
    }

    if (skipBtn.textContent !== label) {
      skipBtn.textContent = label;
    }
  };

  const driverObj = driver({
    showProgress: true,
    progressText: '{{current}} de {{total}}',
    nextBtnText: 'Próximo',
    prevBtnText: 'Anterior',
    doneBtnText: 'Tudo pronto! Agora é com você.',
    allowClose: true,
    allowKeyboardControl: true,
    disableActiveInteraction: false,
    smoothScroll: true,
    animate: true,
    stagePadding: 6,
    stageRadius: 8,
    overlayColor: '#000000',
    overlayOpacity: 0.72,
    popoverClass: 'pacewise-tour-popover',
    steps: driveSteps,
    onPopoverRender: (popover, { state }) => {
      renderStepPopoverCustomization(popover, state.activeIndex ?? 0);
    },
    onCloseClick: () => {
      markGuideCompleted(guideId);
      options.onStatusChange?.();
      destroyActivePacewiseGuide();
    },
    onDestroyed: () => {
      clearPendingTransitionTimer();
      if (cleanupActiveListeners) {
        cleanupActiveListeners();
        cleanupActiveListeners = null;
      }
      markGuideCompleted(guideId);
      options.onStatusChange?.();
      activeDriverInstance = null;
      activeGuideStepsConfig = null;
    },
  });

  activeDriverInstance = driverObj;

  // Listener leve enquanto o guia está ativo:
  // 1. Se o usuário clicar no botão destacado [data-tour="gut-trigger"] ou abrir qualquer modal/drawer (.fixed.inset-0.z-50),
  //    encerra o guia suavemente para não bloquear o modal com o overlay do Driver.js.
  // 2. Se o usuário clicar em um filtro dentro de [data-tour="task-filters-bar"], reposiciona o destaque com refresh().
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const handleDocumentClickDuringTour = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;

      // Ignora cliques dentro do próprio balão do Driver.js
      if (target.closest('.driver-popover')) return;

      // Se clicou no gatilho GUT da tarefa (que abre o TaskDrawer), encerra o tour suavemente
      if (target.closest('[data-tour="gut-trigger"]')) {
        window.setTimeout(() => {
          destroyActivePacewiseGuide();
        }, 40);
        return;
      }

      // Se clicou em um filtro da barra de filtros ou adicionou uma tarefa rápida, atualiza a geometria do highlight
      if (
        target.closest('[data-tour="task-filters-bar"]') ||
        target.closest('[data-tour="quick-add-task"]')
      ) {
        window.setTimeout(() => {
          if (activeDriverInstance && activeDriverInstance.isActive()) {
            activeDriverInstance.refresh();
          }
        }, 60);
      }

      // Se a interação do usuário abriu qualquer modal/drawer sobreposto (.fixed.inset-0.z-50), encerra o tour suavemente
      window.setTimeout(() => {
        if (
          activeDriverInstance &&
          activeDriverInstance.isActive() &&
          document.querySelector('.fixed.inset-0.z-50')
        ) {
          destroyActivePacewiseGuide();
        }
      }, 60);
    };

    document.addEventListener('click', handleDocumentClickDuringTour, true);
    cleanupActiveListeners = () => {
      document.removeEventListener('click', handleDocumentClickDuringTour, true);
    };
  }

  pendingTransitionTimerId = window.setTimeout(() => {
    pendingTransitionTimerId = null;
    try {
      driverObj.drive(0);
    } catch {
      // Fallback seguro
    }
  }, 120);

  return driverObj;
}

/**
 * Wrapper retrocompatível para iniciar o guia de rotina diária e semanal.
 */
export function startDailyRoutineTour(
  onNavigateTab: (tab: NavigationTab) => void,
  userName?: string | null
): Driver {
  return startPacewiseGuide('routine', { onNavigateTab, userName });
}

/**
 * Hook utilitário `useGuidedTour` para disparar e consultar os guias interativos.
 */
export function useGuidedTour(options: StartPacewiseGuideOptions) {
  return {
    startGuide: (guideId: GuideId) => startPacewiseGuide(guideId, options),
    stopGuide: destroyActivePacewiseGuide,
    isGuideActive: isPacewiseGuideActive,
    isGuideCompleted,
    markGuideCompleted,
    resetGuideCompletion,
    getAvailableGuidesForProfile,
    getAutoTriggerGuideId,
  };
}
