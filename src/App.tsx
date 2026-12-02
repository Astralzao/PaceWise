/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  HelpCircle,
  Kanban,
  LayoutDashboard,
  ListTodo,
  Lock,
  LogOut,
  Menu,
  Plus,
  Presentation,
  RotateCcw,
  Settings,
  Timer,
  Users,
  X,
} from 'lucide-react';
import {
  ActiveFocusTimerState,
  AuthenticatedUserRecord,
  Availability,
  Commitment,
  DiagnosticResponse,
  EnvironmentMode,
  FocusSession,
  Goal,
  GUTValue,
  LessonProgress,
  NavigationTab,
  PaceEnvironmentStore,
  Subtask,
  Task,
  TaskDependency,
  TaskStatus,
  TutoringSession,
  UserProfile,
  WeeklyReview,
} from './types';
import {
  isFirebaseConfigured,
  signOutFirebaseUser,
  subscribeToFirebaseAuth,
} from './lib/firebase';
import { firestoreRepository, paceRepository } from './services/repository';
import {
  calculateDeterministicGUT,
  calculateFocusTimerElapsedSeconds,
  evaluateDiscreteAchievements,
  getNextRecommendedTask,
} from './services/gutEngine';
import {
  destroyActivePacewiseGuide,
  getActivePacewiseGuideTab,
  getAutoTriggerGuideId,
  getAvailableGuidesForProfile,
  GuideId,
  isGuideCompleted,
  isPacewiseGuideActive,
  startPacewiseGuide,
} from './services/routineTour';
import { getLocalNowISO, getLocalTodayDateString } from './utils/dateUtils';
import { EnvironmentSelector } from './components/EnvironmentSelector';
import { OnboardingModal } from './components/OnboardingModal';
import { DashboardView } from './components/DashboardView';
import { BacklogView } from './components/BacklogView';
import { PlanningView } from './components/PlanningView';
import { KanbanView } from './components/KanbanView';
import { FocusView } from './components/FocusView';
import { PaceMethodView } from './components/PaceMethodView';
import { ReviewView } from './components/ReviewView';
import { TeamView } from './components/TeamView';
import { SettingsView } from './components/SettingsView';
import { TaskDrawer } from './components/TaskDrawer';

interface NavItem {
  id: NavigationTab;
  label: string;
  stageReady: boolean;
  icon: React.ComponentType<{ className?: string }>;
  corporateOnly?: boolean;
}

const NAVIGATION_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Visão geral', stageReady: true, icon: LayoutDashboard },
  { id: 'backlog', label: 'Minhas demandas', stageReady: true, icon: ListTodo },
  { id: 'planning', label: 'Planejamento', stageReady: true, icon: CalendarRange },
  { id: 'kanban', label: 'Kanban', stageReady: true, icon: Kanban },
  { id: 'focus', label: 'Modo foco', stageReady: true, icon: Timer },
  { id: 'pace_method', label: 'Método PACE', stageReady: true, icon: BookOpen },
  { id: 'review', label: 'Revisão e evolução', stageReady: true, icon: BarChart3 },
  {
    id: 'team_view',
    label: 'Visão da equipe',
    stageReady: true,
    icon: Users,
    corporateOnly: true,
  },
  { id: 'settings', label: 'Configurações', stageReady: true, icon: Settings },
];

function getDefaultActiveFocusTimer(store: PaceEnvironmentStore): ActiveFocusTimerState {
  if (store.activeFocusTimer) {
    return store.activeFocusTimer;
  }
  const recommendedTask = getNextRecommendedTask(
    store.tasks,
    store.taskDependencies
  );
  return {
    phase: 'focus',
    status: 'idle',
    selectedTaskId: recommendedTask?.id || null,
    startedAtISO: null,
    lastResumedAtEpochMs: null,
    accumulatedElapsedSeconds: 0,
    targetDurationMinutes: store.userProfile.focusCycleMinutes || 25,
    completedFocusCyclesCount: 0,
  };
}

function withRecalculatedAchievements(
  nextStore: PaceEnvironmentStore
): PaceEnvironmentStore {
  return {
    ...nextStore,
    achievements: evaluateDiscreteAchievements({
      workspaceId: nextStore.workspace.id,
      userId: nextStore.userProfile.id,
      tasks: nextStore.tasks,
      weeklyReviews: nextStore.weeklyReviews,
      lessonProgress: nextStore.lessonProgress,
      existingAchievements: nextStore.achievements,
    }),
  };
}

export default function App() {
  const [showEnvironmentSelector, setShowEnvironmentSelector] = useState<boolean>(
    () => !paceRepository.hasSelectedEnvironment()
  );
  const [envMode, setEnvMode] = useState<EnvironmentMode>(() =>
    paceRepository.getActiveEnvironmentMode()
  );
  const [store, setStore] = useState<PaceEnvironmentStore>(() =>
    paceRepository.loadStore(paceRepository.getActiveEnvironmentMode())
  );
  const [activeTab, setActiveTab] = useState<NavigationTab>(() =>
    paceRepository.getActiveEnvironmentMode() === 'demo_b2b'
      ? 'team_view'
      : 'overview'
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  // Onboarding Modal State — inicializa aberto se o usuário estiver no ambiente pessoal sem onboarding concluído ou pulado
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(() => {
    if (!paceRepository.hasSelectedEnvironment()) return false;
    const initialMode = paceRepository.getActiveEnvironmentMode();
    if (initialMode !== 'personal') return false;
    const initialStore = paceRepository.loadStore(initialMode);
    return (
      !initialStore.userProfile.onboardingCompleted &&
      !initialStore.userProfile.onboardingSkipped
    );
  });

  // Task Drawer State
  const [isTaskDrawerOpen, setIsTaskDrawerOpen] = useState<boolean>(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  // Perspectiva B2B ativa (Colaborador B2B vs. Gestor B2B) e menu expandível "Guias"
  const [b2bPerspective, setB2bPerspective] = useState<'collaborator' | 'manager'>(() =>
    paceRepository.getActiveEnvironmentMode() === 'demo_b2b'
      ? 'manager'
      : 'collaborator'
  );
  const [guidesMenuOpen, setGuidesMenuOpen] = useState<boolean>(false);
  const [, setGuideCompletionTick] = useState<number>(0);

  // Estado de Autenticação Firebase (Produção) vs. Modo Apresentação (Demo)
  const [authRecord, setAuthRecord] = useState<AuthenticatedUserRecord | null>(null);
  const [authSyncing, setAuthSyncing] = useState<boolean>(false);
  const isAuthenticated = authRecord !== null;
  const skipNextFirestoreSaveRef = useRef<boolean>(false);

  const hasAutoLaunchedGuideForModeRef = useRef<Record<string, boolean>>({});

  // Observa estado de autenticação do Firebase (caso configurado)
  useEffect(() => {
    if (!isFirebaseConfigured) return;

    const unsubscribe = subscribeToFirebaseAuth(async (firebaseUser) => {
      if (!firebaseUser) {
        setAuthRecord(null);
        return;
      }

      setAuthSyncing(true);
      try {
        const loaded =
          await firestoreRepository.loadAuthenticatedUserEnvironment({
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            displayName: firebaseUser.displayName,
          });

        skipNextFirestoreSaveRef.current = true;
        paceRepository.setAccessSessionMode('authenticated');
        paceRepository.setHasSelectedEnvironment(true);
        setAuthRecord(loaded.authRecord);
        setEnvMode('personal');
        setStore(loaded.store);
        setShowEnvironmentSelector(false);
        setGuidesMenuOpen(false);

        const fixedPerspective =
          loaded.authRecord.role === 'b2b_manager' ? 'manager' : 'collaborator';
        setB2bPerspective(fixedPerspective);
        setActiveTab(
          loaded.authRecord.role === 'b2b_manager' ? 'team_view' : 'overview'
        );

        if (
          loaded.authRecord.role !== 'b2b_manager' &&
          !loaded.store.userProfile.onboardingCompleted &&
          !loaded.store.userProfile.onboardingSkipped
        ) {
          setIsOnboardingOpen(true);
        }
      } catch (err) {
        console.warn(
          'Pacewise: Erro ao carregar ambiente autenticado do Firestore. Mantendo modo local seguro.',
          err
        );
      } finally {
        setAuthSyncing(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // Sincroniza store: Cloud Firestore quando autenticado, ou localStorage no Modo Apresentação
  useEffect(() => {
    if (isAuthenticated && authRecord) {
      if (skipNextFirestoreSaveRef.current) {
        skipNextFirestoreSaveRef.current = false;
        return;
      }
      const timer = window.setTimeout(() => {
        void firestoreRepository.saveAuthenticatedUserEnvironment(
          authRecord,
          store
        );
      }, 300);
      return () => window.clearTimeout(timer);
    } else {
      paceRepository.saveStore(store);
    }
  }, [store, isAuthenticated, authRecord]);

  // Encerra suavemente o guia ativo caso o usuário abra um modal/drawer sobreposto ou o menu de guias
  useEffect(() => {
    if (
      isTaskDrawerOpen ||
      isOnboardingOpen ||
      showEnvironmentSelector ||
      guidesMenuOpen
    ) {
      if (isPacewiseGuideActive()) {
        destroyActivePacewiseGuide();
      }
    }
  }, [
    isTaskDrawerOpen,
    isOnboardingOpen,
    showEnvironmentSelector,
    guidesMenuOpen,
  ]);

  const isManagerB2B = isAuthenticated
    ? authRecord?.role === 'b2b_manager'
    : store.workspace.isCorporate && b2bPerspective === 'manager';
  const availableGuides = getAvailableGuidesForProfile(isManagerB2B);

  // Troca manual de aba pelo usuário: se o tour estiver ativo e a nova aba for diferente do passo atual, encerra o tour sem deixar balão órfão
  const handleManualNavigateTab = (nextTab: NavigationTab) => {
    if (isPacewiseGuideActive()) {
      const expectedTab = getActivePacewiseGuideTab();
      if (expectedTab && expectedTab !== nextTab) {
        destroyActivePacewiseGuide();
      }
    }
    setActiveTab(nextTab);
  };

  const handleLaunchGuide = (guideId: GuideId) => {
    setGuidesMenuOpen(false);
    setIsTaskDrawerOpen(false);
    setEditingTask(null);
    setIsOnboardingOpen(false);
    setMobileMenuOpen(false);

    startPacewiseGuide(guideId, {
      userName: store.userProfile.name,
      onNavigateTab: setActiveTab,
      onEnsureManagerPerspective: () => {
        if (!isAuthenticated) {
          setB2bPerspective('manager');
        }
      },
      onCloseMobileMenu: () => {
        setMobileMenuOpen(false);
      },
      onStatusChange: () => {
        setGuideCompletionTick((t) => t + 1);
      },
    });
  };

  // Gatilho automático inteligente na primeira entrada no painel principal
  // (após escolher o ambiente ou pular/concluir o onboarding)
  useEffect(() => {
    if (showEnvironmentSelector || isOnboardingOpen || authSyncing) return;

    const modeKey = `${isAuthenticated ? authRecord?.uid : envMode}_${isManagerB2B ? 'manager' : 'user'}`;
    if (hasAutoLaunchedGuideForModeRef.current[modeKey]) return;

    const autoGuideId = getAutoTriggerGuideId({
      isManagerB2B,
      tasksCount: store.tasks.length,
    });

    if (!autoGuideId) {
      hasAutoLaunchedGuideForModeRef.current[modeKey] = true;
      return;
    }

    const timerId = window.setTimeout(() => {
      hasAutoLaunchedGuideForModeRef.current[modeKey] = true;
      startPacewiseGuide(autoGuideId, {
        userName: store.userProfile.name,
        onNavigateTab: setActiveTab,
        onEnsureManagerPerspective: () => {
          if (!isAuthenticated) {
            setB2bPerspective('manager');
          }
        },
        onCloseMobileMenu: () => {
          setMobileMenuOpen(false);
        },
        onStatusChange: () => {
          setGuideCompletionTick((t) => t + 1);
        },
      });
    }, 260);

    return () => window.clearTimeout(timerId);
  }, [
    showEnvironmentSelector,
    isOnboardingOpen,
    authSyncing,
    isAuthenticated,
    authRecord?.uid,
    envMode,
    isManagerB2B,
    store.tasks.length,
    store.userProfile.name,
  ]);

  const handleSelectEnvironment = (
    mode: EnvironmentMode,
    launchOnboarding: boolean,
    demoPerspective?: 'collaborator' | 'manager'
  ) => {
    if (isAuthenticated) return;
    paceRepository.setAccessSessionMode('demo');
    paceRepository.setActiveEnvironmentMode(mode);
    const loaded = paceRepository.loadStore(mode);
    setEnvMode(mode);
    setStore(loaded);
    setShowEnvironmentSelector(false);
    setGuidesMenuOpen(false);
    const nextPerspective =
      demoPerspective ?? (mode === 'demo_b2b' ? 'manager' : 'collaborator');
    setB2bPerspective(nextPerspective);
    setActiveTab(
      mode === 'demo_b2b' && nextPerspective === 'manager'
        ? 'team_view'
        : 'overview'
    );

    if (
      launchOnboarding ||
      (mode === 'personal' &&
        !loaded.userProfile.onboardingCompleted &&
        !loaded.userProfile.onboardingSkipped)
    ) {
      setIsOnboardingOpen(true);
    }
  };

  const handleResetEnvironment = (mode: EnvironmentMode) => {
    if (isAuthenticated) return;
    const fresh = paceRepository.resetStore(mode);
    if (mode === envMode) {
      setStore(fresh);
    }
  };

  const handleSignOut = async () => {
    destroyActivePacewiseGuide();
    await signOutFirebaseUser();
    setAuthRecord(null);
    paceRepository.setAccessSessionMode('none');
    setShowEnvironmentSelector(true);
  };

  const handleLinkInviteCode = async (
    inviteCode: string,
    department: string
  ) => {
    if (!authRecord) return;
    const linked = await firestoreRepository.linkUserToOrganizationInviteCode({
      uid: authRecord.uid,
      inviteCode,
      department,
      store,
    });
    skipNextFirestoreSaveRef.current = true;
    setAuthRecord(linked.authRecord);
    setStore(linked.store);
    setB2bPerspective('collaborator');
  };

  // Salvar Onboarding
  const handleSaveOnboarding = (updated: {
    userProfile: UserProfile;
    availability: Availability;
    diagnostic: DiagnosticResponse;
  }) => {
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        userProfile: updated.userProfile,
        availability: updated.availability,
        diagnostics: [
          updated.diagnostic,
          ...prev.diagnostics.filter((d) => d.id !== updated.diagnostic.id),
        ],
      })
    );
    setIsOnboardingOpen(false);
  };

  const handleSkipOnboarding = () => {
    const now = getLocalNowISO();
    setStore((prev) => ({
      ...prev,
      userProfile: {
        ...prev.userProfile,
        onboardingSkipped: true,
        updatedAt: now,
      },
    }));
    setIsOnboardingOpen(false);
  };

  // Captura Rápida de Tarefa (Exige apenas o título -> nasce como "A priorizar" sem notas GUT inventadas)
  const handleQuickCreateTask = (title: string) => {
    const now = getLocalNowISO();
    const newTask: Task = {
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      workspaceId: store.workspace.id,
      userId: store.userProfile.id,
      title: title.trim(),
      description: '',
      category: store.workspace.isCorporate ? 'Entrega Cliente' : 'Trabalho',
      goalId: null,
      dueDate: null,
      plannedDate: null,
      estimatedMinutes: 30,
      remainingMinutes: 30,
      gravity: null,
      urgency: null,
      tendency: null,
      gutScore: null, // Rigorosamente "A priorizar"
      status: 'backlog',
      subtasks: [],
      nextAction: '',
      blockReason: '',
      isManualPriority: false,
      manualOrderIndex: null,
      visibility: store.workspace.isCorporate ? 'workspace' : 'private',
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        tasks: [newTask, ...prev.tasks],
      })
    );
  };

  // Salvar Tarefa Detalhada (Drawer) + Dependências
  const handleSaveTaskAndDependencies = (
    savedTask: Task,
    dependencyTargetIds: string[]
  ) => {
    const now = getLocalNowISO();
    setStore((prev) => {
      const exists = prev.tasks.some((t) => t.id === savedTask.id);
      const updatedTasks = exists
        ? prev.tasks.map((t) => (t.id === savedTask.id ? savedTask : t))
        : [savedTask, ...prev.tasks];

      const otherDeps = prev.taskDependencies.filter(
        (d) => d.taskId !== savedTask.id
      );
      const newDeps: TaskDependency[] = dependencyTargetIds.map((targetId) => ({
        id: `dep-${savedTask.id}-${targetId}`,
        workspaceId: prev.workspace.id,
        taskId: savedTask.id,
        dependsOnTaskId: targetId,
        createdAt: now,
        updatedAt: now,
      }));

      return withRecalculatedAchievements({
        ...prev,
        tasks: updatedTasks,
        taskDependencies: [...otherDeps, ...newDeps],
      });
    });
  };

  const handleDeleteTask = (taskId: string) => {
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== taskId),
        taskDependencies: prev.taskDependencies.filter(
          (d) => d.taskId !== taskId && d.dependsOnTaskId !== taskId
        ),
      })
    );
  };

  const handleToggleTaskDone = (taskId: string) => {
    const now = getLocalNowISO();
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== taskId) return t;
          const isCompleting = t.status !== 'done';
          return {
            ...t,
            status: isCompleting ? 'done' : 'todo',
            remainingMinutes: isCompleting ? 0 : t.estimatedMinutes || 30,
            completedAt: isCompleting ? now : null,
            updatedAt: now,
          };
        }),
      })
    );
  };

  // --- 3 AÇÕES RÁPIDAS PARA TAREFAS VENCIDAS (DECISÃO NECESSÁRIA) ---
  // 1. Priorizar hoje: move para o topo da fila e planeja para hoje
  const handlePrioritizeTaskToday = (taskId: string) => {
    const now = getLocalNowISO();
    const todayStr = getLocalTodayDateString();
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id === taskId) {
            return {
              ...t,
              plannedDate: todayStr,
              status: t.status === 'backlog' ? 'todo' : t.status,
              isManualPriority: true,
              manualOrderIndex: 0,
              prioritizedForToday: todayStr,
              updatedAt: now,
            };
          }
          if (t.isManualPriority && t.manualOrderIndex !== null) {
            return {
              ...t,
              manualOrderIndex: t.manualOrderIndex + 1,
            };
          }
          return t;
        }),
      })
    );
  };

  // 2. Renegociar prazo: define nova data e registra no histórico de renegociação
  const handleRenegotiateTaskDueDate = (taskId: string, newDueDate: string) => {
    const now = getLocalNowISO();
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== taskId) return t;
          const prevDue = t.dueDate ? t.dueDate.split('T')[0] : null;
          const entry = {
            previousDueDate: prevDue,
            newDueDate,
            renegotiatedAt: now,
          };
          const history = [entry, ...(t.renegotiationHistory || [])];
          return {
            ...t,
            dueDate: newDueDate,
            renegotiatedCount: (t.renegotiatedCount || 0) + 1,
            renegotiationHistory: history,
            updatedAt: now,
          };
        }),
      })
    );
  };

  // 3. Reclassificar prioridade: atualiza G, U, T e recalcula GUT instantaneamente
  const handleReclassifyTaskGUT = (
    taskId: string,
    gravity: GUTValue,
    urgency: GUTValue,
    tendency: GUTValue
  ) => {
    const now = getLocalNowISO();
    const nextGutScore = calculateDeterministicGUT(gravity, urgency, tendency);
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== taskId) return t;
          return {
            ...t,
            gravity,
            urgency,
            tendency,
            gutScore: nextGutScore,
            updatedAt: now,
          };
        }),
      })
    );
  };

  // Reordenação Manual com Selo "Prioridade ajustada pelo usuário"
  const handleReorderManual = (
    reorderedActiveTaskIds: string[],
    movedTaskId: string
  ) => {
    const now = getLocalNowISO();
    setStore((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        const orderIdx = reorderedActiveTaskIds.indexOf(t.id);
        if (orderIdx === -1) return t;
        return {
          ...t,
          isManualPriority: t.id === movedTaskId ? true : t.isManualPriority,
          manualOrderIndex: orderIdx,
          updatedAt: t.id === movedTaskId ? now : t.updatedAt,
        };
      }),
    }));
  };

  const handleResetManualPriorities = () => {
    const now = getLocalNowISO();
    setStore((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => ({
        ...t,
        isManualPriority: false,
        manualOrderIndex: null,
        updatedAt: now,
      })),
    }));
  };

  const handleCreateQuickGoal = (title: string, category: string): Goal => {
    const now = getLocalNowISO();
    const newGoal: Goal = {
      id: `goal-${Date.now()}`,
      workspaceId: store.workspace.id,
      userId: store.userProfile.id,
      title,
      description: '',
      horizon: 'short',
      pacePillar: 'C',
      category,
      targetDate: now.split('T')[0],
      progressPercentage: 0,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    setStore((prev) => ({
      ...prev,
      goals: [...prev.goals, newGoal],
    }));
    return newGoal;
  };

  // --- HANDLERS DA ABA 3 (PLANEJAMENTO) ---
  const handleAssignTaskToDate = (taskId: string, plannedDate: string | null) => {
    const now = getLocalNowISO();
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== taskId) return t;
          const nextStatus: TaskStatus =
            plannedDate && t.status === 'backlog' ? 'todo' : t.status;
          return {
            ...t,
            plannedDate,
            status: nextStatus,
            updatedAt: now,
          };
        }),
      })
    );
  };

  const handleApplySuggestedPlan = (
    allocations: { taskId: string; plannedDate: string }[]
  ) => {
    const now = getLocalNowISO();
    const map = new Map(allocations.map((a) => [a.taskId, a.plannedDate]));
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        tasks: prev.tasks.map((t) => {
          const assignedDate = map.get(t.id);
          if (!assignedDate) return t;
          return {
            ...t,
            plannedDate: assignedDate,
            status: t.status === 'backlog' ? 'todo' : t.status,
            updatedAt: now,
          };
        }),
      })
    );
  };

  const handleUpdateAvailability = (updatedAvailability: Availability) => {
    const now = getLocalNowISO();
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        availability: {
          ...updatedAvailability,
          updatedAt: now,
        },
      })
    );
  };

  const handleAddCommitment = (
    comm: Omit<Commitment, 'id' | 'createdAt' | 'updatedAt' | 'workspaceId' | 'userId'>
  ) => {
    const now = getLocalNowISO();
    const newCommitment: Commitment = {
      ...comm,
      id: `comm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      workspaceId: store.workspace.id,
      userId: store.userProfile.id,
      createdAt: now,
      updatedAt: now,
    };
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        commitments: [...prev.commitments, newCommitment],
      })
    );
  };

  const handleDeleteCommitment = (commitmentId: string) => {
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        commitments: prev.commitments.filter((c) => c.id !== commitmentId),
      })
    );
  };

  // --- HANDLERS DA ABA 4 (KANBAN) ---
  const handleUpdateWipLimit = (newLimit: number) => {
    const now = getLocalNowISO();
    setStore((prev) => ({
      ...prev,
      workspace: {
        ...prev.workspace,
        wipLimitDefault: newLimit,
        updatedAt: now,
      },
    }));
  };

  const handleMoveTaskStatus = (
    taskId: string,
    targetStatus: TaskStatus,
    blockReason?: string
  ) => {
    const now = getLocalNowISO();
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== taskId) return t;
          const isCompleting = targetStatus === 'done';
          const isReopeningFromDone = t.status === 'done' && targetStatus !== 'done';
          return {
            ...t,
            status: targetStatus,
            blockReason:
              targetStatus === 'blocked'
                ? blockReason ?? t.blockReason
                : t.blockReason,
            remainingMinutes: isCompleting
              ? 0
              : isReopeningFromDone
              ? t.estimatedMinutes || 30
              : t.remainingMinutes,
            completedAt: isCompleting ? now : null,
            updatedAt: now,
          };
        }),
      })
    );
  };

  // --- HANDLERS DA ABA 5 (MODO FOCO) ---
  const currentActiveTimer = getDefaultActiveFocusTimer(store);

  const handleUpdateActiveTimer = (nextTimerState: ActiveFocusTimerState) => {
    setStore((prev) => ({
      ...prev,
      activeFocusTimer: nextTimerState,
    }));
  };

  const handleStartFocusOnTask = (taskId: string) => {
    setStore((prev) => {
      const current = getDefaultActiveFocusTimer(prev);
      const focusDuration = prev.userProfile.focusCycleMinutes || 25;
      const shouldResetToFocusIdle = current.phase !== 'focus';
      return {
        ...prev,
        activeFocusTimer: {
          ...current,
          selectedTaskId: taskId,
          phase: 'focus',
          status: shouldResetToFocusIdle ? 'idle' : current.status,
          startedAtISO: shouldResetToFocusIdle ? null : current.startedAtISO,
          lastResumedAtEpochMs: shouldResetToFocusIdle
            ? null
            : current.lastResumedAtEpochMs,
          accumulatedElapsedSeconds: shouldResetToFocusIdle
            ? 0
            : current.accumulatedElapsedSeconds,
          targetDurationMinutes:
            current.phase !== 'focus' || current.status === 'idle'
              ? focusDuration
              : current.targetDurationMinutes,
        },
      };
    });
    setActiveTab('focus');
  };

  // Mantém o temporizador consistente em segundo plano mesmo quando o usuário navega para outras abas
  useEffect(() => {
    if (currentActiveTimer.status !== 'running') return;
    const focusCycleMins = store.userProfile.focusCycleMinutes || 25;

    const intervalId = window.setInterval(() => {
      const elapsed = calculateFocusTimerElapsedSeconds(
        currentActiveTimer,
        Date.now()
      );
      const targetSec = Math.max(60, currentActiveTimer.targetDurationMinutes * 60);
      if (elapsed >= targetSec) {
        if (currentActiveTimer.phase === 'focus') {
          handleUpdateActiveTimer({
            ...currentActiveTimer,
            status: 'checkout',
            lastResumedAtEpochMs: null,
            accumulatedElapsedSeconds: targetSec,
          });
        } else {
          handleUpdateActiveTimer({
            ...currentActiveTimer,
            phase: 'focus',
            status: 'idle',
            startedAtISO: null,
            lastResumedAtEpochMs: null,
            accumulatedElapsedSeconds: 0,
            targetDurationMinutes: focusCycleMins,
          });
        }
      }
    }, 500);

    return () => window.clearInterval(intervalId);
  }, [currentActiveTimer, store.userProfile.focusCycleMinutes]);

  const handleUpdateFocusSettings = (settings: {
    focusCycleMinutes: number;
    shortBreakMinutes: number;
    longBreakMinutes: number;
    cyclesBeforeLongBreak: number;
  }) => {
    const now = getLocalNowISO();
    setStore((prev) => ({
      ...prev,
      userProfile: {
        ...prev.userProfile,
        ...settings,
        updatedAt: now,
      },
    }));
  };

  const handleRecordFocusSessionAndTaskUpdate = (payload: {
    session: Omit<FocusSession, 'id' | 'createdAt' | 'updatedAt' | 'workspaceId' | 'userId'>;
    taskUpdate?: {
      taskId: string;
      remainingMinutes: number;
      markAsDone: boolean;
      updatedSubtasks: Subtask[];
      moveToInProgress?: boolean;
    };
  }) => {
    const now = getLocalNowISO();
    const newSession: FocusSession = {
      ...payload.session,
      id: `fs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      workspaceId: store.workspace.id,
      userId: store.userProfile.id,
      createdAt: now,
      updatedAt: now,
    };

    setStore((prev) => {
      let updatedTasks = prev.tasks;
      if (payload.taskUpdate) {
        const tu = payload.taskUpdate;
        updatedTasks = prev.tasks.map((t) => {
          if (t.id !== tu.taskId) return t;
          const nextStatus: TaskStatus = tu.markAsDone
            ? 'done'
            : tu.moveToInProgress && (t.status === 'backlog' || t.status === 'todo')
            ? 'in_progress'
            : t.status;
          return {
            ...t,
            remainingMinutes: tu.markAsDone ? 0 : tu.remainingMinutes,
            status: nextStatus,
            subtasks: tu.updatedSubtasks,
            completedAt: tu.markAsDone ? now : t.completedAt,
            updatedAt: now,
          };
        });
      }

      return withRecalculatedAchievements({
        ...prev,
        tasks: updatedTasks,
        focusSessions: [newSession, ...prev.focusSessions],
      });
    });
  };

  const handleToggleTaskSubtaskDirect = (taskId: string, subtaskId: string) => {
    const now = getLocalNowISO();
    setStore((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== taskId) return t;
        return {
          ...t,
          subtasks: t.subtasks.map((st) =>
            st.id === subtaskId ? { ...st, completed: !st.completed } : st
          ),
          updatedAt: now,
        };
      }),
    }));
  };

  // --- HANDLERS DA ABA 6 (MÉTODO PACE) ---
  const handleSaveLessonProgress = (
    moduleId: string,
    completed: boolean,
    reflectionNote: string
  ) => {
    const now = getLocalNowISO();
    setStore((prev) => {
      const existing = prev.lessonProgress.find(
        (lp) => lp.moduleId === moduleId
      );
      let updatedList: LessonProgress[];

      if (existing) {
        updatedList = prev.lessonProgress.map((lp) =>
          lp.moduleId === moduleId
            ? {
                ...lp,
                completed,
                reflectionNote,
                completedAt: completed ? lp.completedAt || now : null,
                updatedAt: now,
              }
            : lp
        );
      } else {
        const newProgress: LessonProgress = {
          id: `lp-${moduleId}-${Date.now()}`,
          workspaceId: prev.workspace.id,
          userId: prev.userProfile.id,
          moduleId,
          completed,
          reflectionNote,
          completedAt: completed ? now : null,
          createdAt: now,
          updatedAt: now,
        };
        updatedList = [...prev.lessonProgress, newProgress];
      }

      return withRecalculatedAchievements({
        ...prev,
        lessonProgress: updatedList,
      });
    });
  };

  const handleUpdateProfileReflection = (updated: {
    corePurposeStatement: string;
    whatYouLove: string;
    whatYouAreGoodAt: string;
    knowledge: string[];
    skills: string[];
    attitudes: string[];
  }) => {
    const now = getLocalNowISO();
    setStore((prev) => ({
      ...prev,
      userProfile: {
        ...prev.userProfile,
        ikigai: {
          whatYouLove: updated.whatYouLove,
          whatYouAreGoodAt: updated.whatYouAreGoodAt,
          whatTheWorldNeeds: prev.userProfile.ikigai?.whatTheWorldNeeds || '',
          whatYouCanBePaidFor: prev.userProfile.ikigai?.whatYouCanBePaidFor || '',
          corePurposeStatement: updated.corePurposeStatement,
        },
        cha: {
          knowledge: updated.knowledge,
          skills: updated.skills,
          attitudes: updated.attitudes,
        },
        updatedAt: now,
      },
    }));
  };

  // --- HANDLERS DA ABA 7 (REVISÃO E EVOLUÇÃO) ---
  const handleSaveWeeklyReview = (
    reviewInput: Omit<WeeklyReview, 'id' | 'createdAt' | 'updatedAt' | 'workspaceId' | 'userId'>
  ) => {
    const now = getLocalNowISO();
    setStore((prev) => {
      const existing = prev.weeklyReviews.find(
        (r) => r.weekStartDate === reviewInput.weekStartDate
      );
      let updatedReviews: WeeklyReview[];

      if (existing) {
        updatedReviews = prev.weeklyReviews.map((r) =>
          r.weekStartDate === reviewInput.weekStartDate
            ? {
                ...r,
                ...reviewInput,
                updatedAt: now,
              }
            : r
        );
      } else {
        const created: WeeklyReview = {
          ...reviewInput,
          id: `rev-${reviewInput.weekStartDate}-${Date.now()}`,
          workspaceId: prev.workspace.id,
          userId: prev.userProfile.id,
          createdAt: now,
          updatedAt: now,
        };
        updatedReviews = [...prev.weeklyReviews, created];
      }

      return withRecalculatedAchievements({
        ...prev,
        weeklyReviews: updatedReviews,
      });
    });
  };

  const handleCarryOverPendingTasks = (
    taskIds: string[],
    targetMondayDateStr: string
  ) => {
    const now = getLocalNowISO();
    const idSet = new Set(taskIds);
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (!idSet.has(t.id)) return t;
          return {
            ...t,
            plannedDate: targetMondayDateStr,
            status: t.status === 'backlog' ? 'todo' : t.status,
            updatedAt: now,
          };
        }),
      })
    );
  };

  // --- HANDLERS DA VISÃO DA EQUIPE (B2B) ---
  const handleAddTutoringSession = (
    sessionInput: Omit<TutoringSession, 'id' | 'createdAt' | 'updatedAt' | 'workspaceId' | 'userId'>
  ) => {
    const now = getLocalNowISO();
    const newTutoring: TutoringSession = {
      ...sessionInput,
      id: `tut-${Date.now()}`,
      workspaceId: store.workspace.id,
      userId: store.userProfile.id,
      createdAt: now,
      updatedAt: now,
    };
    setStore((prev) => ({
      ...prev,
      tutoringSessions: [newTutoring, ...prev.tutoringSessions],
    }));

    if (isAuthenticated && authRecord) {
      void firestoreRepository.saveWorkspaceTutoringSession(
        authRecord.workspaceId,
        newTutoring
      );
    }
  };

  const handleToggleUserShareAggregated = (share: boolean) => {
    const now = getLocalNowISO();
    setStore((prev) => ({
      ...prev,
      memberships: prev.memberships.map((m) =>
        m.userId === prev.userProfile.id
          ? {
              ...m,
              shareAggregatedCapacity: share,
              updatedAt: now,
            }
          : m
      ),
    }));
  };

  // --- HANDLERS DA ABA 8 (CONFIGURAÇÕES) ---
  const handleSaveSettings = (payload: {
    userProfile: UserProfile;
    availability: Availability;
    wipLimitDefault: number;
  }) => {
    const now = getLocalNowISO();
    setStore((prev) =>
      withRecalculatedAchievements({
        ...prev,
        userProfile: payload.userProfile,
        availability: payload.availability,
        workspace: {
          ...prev.workspace,
          wipLimitDefault: payload.wipLimitDefault,
          updatedAt: now,
        },
      })
    );
  };

  const handleDeleteAllLocalRecords = () => {
    if (isAuthenticated) return;
    const freshPersonal = paceRepository.clearAllLocalRecords();
    setEnvMode('personal');
    setStore(freshPersonal);
    setActiveTab('overview');
  };

  if (showEnvironmentSelector && !isAuthenticated) {
    return (
      <EnvironmentSelector
        currentMode={envMode}
        onSelectEnvironment={handleSelectEnvironment}
        onResetEnvironment={handleResetEnvironment}
      />
    );
  }

  const canAccessTeamView = isAuthenticated
    ? authRecord?.role === 'b2b_member' || authRecord?.role === 'b2b_manager'
    : store.workspace.isCorporate;

  const visibleNavItems = NAVIGATION_ITEMS.filter(
    (item) => !item.corporateOnly || canAccessTeamView
  );

  const currentNavMeta =
    visibleNavItems.find((i) => i.id === activeTab) || visibleNavItems[0];

  const activeTasksCount = store.tasks.filter((t) => t.status !== 'done').length;
  const unscoredTasksCount = store.tasks.filter(
    (t) => t.status !== 'done' && t.gutScore === null
  ).length;

  return (
    <div className="min-h-screen bg-[#0F1112] text-[#ECEFED] flex flex-col md:flex-row">
      {/* Sidebar Desktop Recolhível Estilo Linear (Fixa na altura da tela para manter o rodapé sempre visível) */}
      <aside
        className={`hidden md:flex md:sticky md:top-0 md:h-screen flex-col justify-between bg-[#16191B] border-r border-white/10 shrink-0 transition-all duration-150 ${
          sidebarCollapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="overflow-y-auto">
          {/* Logo Brand */}
          <div className="h-14 px-4 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="w-7 h-7 rounded-md bg-[#164E48] border border-[#398B80]/40 flex items-center justify-center text-[#D2F0AC] font-display font-bold text-sm shrink-0">
                P
              </div>
              {!sidebarCollapsed && (
                <div className="truncate">
                  <div className="font-display font-semibold text-sm text-white tracking-tight">
                    Pacewise
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="p-1.5 rounded-md text-[#94A39E] hover:text-white hover:bg-[#1C2023] transition-colors cursor-pointer"
              title={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
            >
              {sidebarCollapsed ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Lista das Áreas */}
          <nav className="p-2.5 space-y-0.5">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleManualNavigateTab(item.id)}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#1C2023] text-white font-semibold'
                      : 'text-[#94A39E] hover:text-white hover:bg-[#1C2023]/50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[#D2F0AC]' : 'text-[#7C8C87]'
                      }`}
                    />
                    {!sidebarCollapsed && (
                      <span className="truncate">{item.label}</span>
                    )}
                  </div>
                  {!sidebarCollapsed && item.id === 'backlog' && activeTasksCount > 0 && (
                    <span className="text-[11px] text-[#7C8C87] tabular-nums">
                      {activeTasksCount}
                    </span>
                  )}
                  {!sidebarCollapsed &&
                    item.id === 'focus' &&
                    currentActiveTimer.status === 'running' && (
                      <span className="text-[10px] text-[#D2F0AC]">
                        Ativo
                      </span>
                    )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Rodapé da Sidebar */}
        <div className="relative p-2.5 border-t border-white/10 space-y-2 bg-[#16191B]">
          {!sidebarCollapsed && (
            <div className="px-3 py-2 rounded-lg bg-[#0F1112] border border-white/10">
              <div className="text-[10px] font-medium text-[#398B80] flex items-center gap-1">
                {isAuthenticated ? (
                  <>
                    <Lock className="w-3 h-3 text-[#398B80] shrink-0" />
                    <span>
                      {authRecord?.role === 'b2b_manager'
                        ? 'Conta Gestor B2B · Fixo'
                        : authRecord?.role === 'b2b_member'
                          ? 'Conta Colaborador B2B · Fixo'
                          : 'Conta Individual B2C · Fixo'}
                    </span>
                  </>
                ) : store.workspace.isDemo ? (
                  store.workspace.isCorporate ? (
                    isManagerB2B ? (
                      'Demo B2B · Perfil Gestor'
                    ) : (
                      'Demo B2B · Perfil Colaborador'
                    )
                  ) : (
                    'Demo Individual B2C'
                  )
                ) : (
                  'Ambiente Local'
                )}
              </div>
              <div className="text-xs font-medium text-white truncate mt-0.5">
                {store.userProfile.name || 'Visitante'}
              </div>
              {unscoredTasksCount > 0 && (
                <div className="text-[11px] text-[#94A39E] mt-0.5 tabular-nums">
                  {unscoredTasksCount} a priorizar
                </div>
              )}
            </div>
          )}

          {/* Popover Expandível de Guias (Desktop Sidebar) */}
          {guidesMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setGuidesMenuOpen(false)}
                aria-hidden="true"
              />
              <div
                className="absolute bottom-full left-2.5 mb-2 w-80 z-50 bg-[#1C2023] border border-white/10 rounded-xl shadow-2xl p-3 space-y-2.5"
                role="dialog"
                aria-label="Menu de guias interativos"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Guias interativos
                    </div>
                    <div className="text-[11px] text-[#94A39E]">
                      {canAccessTeamView
                        ? isManagerB2B
                          ? 'Perfil ativo: Gestor B2B'
                          : 'Perfil ativo: Colaborador B2B'
                        : 'Perfil ativo: Individual (B2C)'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGuidesMenuOpen(false)}
                    className="p-1 rounded-md text-[#94A39E] hover:text-white hover:bg-white/5 cursor-pointer"
                    aria-label="Fechar menu de guias"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Alternância livre entre Colaborador e Gestor APENAS no Modo Apresentação (nunca para usuários autenticados) */}
                {!isAuthenticated && store.workspace.isCorporate && (
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0F1112] border border-white/10">
                    <button
                      type="button"
                      onClick={() => setB2bPerspective('collaborator')}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                        b2bPerspective === 'collaborator'
                          ? 'bg-[#164E48] text-white'
                          : 'text-[#94A39E] hover:text-white'
                      }`}
                    >
                      Colaborador B2B
                    </button>
                    <button
                      type="button"
                      onClick={() => setB2bPerspective('manager')}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                        b2bPerspective === 'manager'
                          ? 'bg-[#164E48] text-white'
                          : 'text-[#94A39E] hover:text-white'
                      }`}
                    >
                      Gestor B2B
                    </button>
                  </div>
                )}

                <div className="space-y-1.5">
                  {availableGuides.map((guide) => {
                    const completed = isGuideCompleted(guide.id);
                    return (
                      <button
                        key={guide.id}
                        type="button"
                        onClick={() => handleLaunchGuide(guide.id)}
                        className="w-full text-left p-2.5 rounded-lg bg-[#16191B] hover:bg-white/5 border border-white/10 hover:border-[#398B80]/50 transition-colors group cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-white group-hover:text-[#D2F0AC] transition-colors">
                            {guide.title}
                          </span>
                          {completed ? (
                            <span
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#164E48]/50 text-[#398B80] text-[10px] font-medium shrink-0"
                              title="Guia concluído — clique para reiniciar"
                            >
                              <Check className="w-3 h-3 text-[#398B80]" />
                              <span>Concluído</span>
                            </span>
                          ) : (
                            <span className="text-[10px] text-[#7C8C87] tabular-nums shrink-0">
                              {guide.stepsCount} passos
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#94A39E] leading-relaxed mt-1">
                          {guide.subtitle}
                        </p>
                        <div className="mt-2 flex items-center gap-1 text-[11px] font-medium text-[#398B80] group-hover:text-[#D2F0AC]">
                          <RotateCcw className="w-3 h-3" />
                          <span>{completed ? 'Reiniciar guia' : 'Iniciar guia'}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* Botão Único Expandível "Guias" no Rodapé da Sidebar */}
          <button
            type="button"
            onClick={() => setGuidesMenuOpen((prev) => !prev)}
            title="Guias interativos"
            aria-expanded={guidesMenuOpen}
            className={`w-full px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              guidesMenuOpen
                ? 'bg-[#164E48] border-[#398B80] text-white'
                : 'bg-[#1C2023] hover:bg-white/10 border-white/10 text-[#D1DDD8] hover:text-white'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <HelpCircle className="w-3.5 h-3.5 text-[#398B80] shrink-0" />
              {!sidebarCollapsed && <span className="truncate">Guias</span>}
            </div>
            {!sidebarCollapsed && (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] text-[#94A39E] tabular-nums">
                  {availableGuides.filter((g) => isGuideCompleted(g.id)).length}/
                  {availableGuides.length}
                </span>
                {guidesMenuOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[#94A39E]" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5 text-[#94A39E]" />
                )}
              </div>
            )}
          </button>

          {isAuthenticated ? (
            <button
              type="button"
              onClick={handleSignOut}
              title="Sair da conta"
              className="w-full px-3 py-1.5 rounded-lg bg-[#1C2023] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#D1DDD8] hover:text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-[#398B80] shrink-0" />
              {!sidebarCollapsed && <span>Sair da conta</span>}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowEnvironmentSelector(true)}
              title="Voltar à tela inicial de acesso"
              className="w-full px-3 py-1.5 rounded-lg bg-[#1C2023] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#D1DDD8] hover:text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5 text-[#398B80] shrink-0" />
              {!sidebarCollapsed && <span>Tela de acesso</span>}
            </button>
          )}
        </div>
      </aside>

      {/* Container Principal */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Aviso Discreto no Topo + Seletor Livre (Exclusivo do Modo Apresentação / Demo) */}
        {!isAuthenticated && (
          <div className="px-4 sm:px-8 py-2 bg-[#131719] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#D1DDD8]">
              <Presentation className="w-3.5 h-3.5 text-[#398B80] shrink-0" />
              <span className="font-medium text-white">
                Modo Apresentação — Dados Simulados
              </span>
              <span className="hidden md:inline text-[#94A39E]">
                (Alternância livre habilitada para demonstração)
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#0F1112] border border-white/10">
                <button
                  type="button"
                  onClick={() => handleSelectEnvironment('demo_b2c', false)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    envMode === 'demo_b2c' || envMode === 'personal'
                      ? 'bg-[#164E48] text-white'
                      : 'text-[#94A39E] hover:text-white'
                  }`}
                >
                  B2C
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSelectEnvironment('demo_b2b', false, 'collaborator')
                  }
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    envMode === 'demo_b2b' && b2bPerspective === 'collaborator'
                      ? 'bg-[#164E48] text-white'
                      : 'text-[#94A39E] hover:text-white'
                  }`}
                >
                  Colaborador B2B
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSelectEnvironment('demo_b2b', false, 'manager')
                  }
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    envMode === 'demo_b2b' && b2bPerspective === 'manager'
                      ? 'bg-[#164E48] text-white'
                      : 'text-[#94A39E] hover:text-white'
                  }`}
                >
                  Gestor B2B
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowEnvironmentSelector(true)}
                className="px-2.5 py-1 rounded-lg bg-[#1C2023] hover:bg-white/10 border border-white/10 text-[11px] font-medium text-[#D2F0AC] cursor-pointer"
              >
                Entrar na minha conta
              </button>
            </div>
          </div>
        )}

        {/* Top Bar Contract (3 Zonas Limpas) */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-8 bg-[#16191B] border-b border-white/10 flex items-center justify-between gap-4 sm:gap-8 shrink-0">
          {/* Zona 1: Mobile Menu Trigger + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-1.5 rounded-lg bg-[#1C2023] text-[#D1DDD8] hover:text-white"
              aria-label="Abrir navegação"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="font-display font-semibold text-sm text-white whitespace-nowrap shrink-0">
              Pacewise / {currentNavMeta.label}
            </span>
          </div>

          {/* Zona 2: Links Rápidos no Topo */}
          <nav className="hidden xl:flex items-center gap-6 text-xs font-medium text-[#94A39E]">
            <button
              type="button"
              onClick={() => handleManualNavigateTab('overview')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'overview' ? 'text-white font-semibold' : ''
              }`}
            >
              Visão geral
            </button>
            <button
              type="button"
              onClick={() => handleManualNavigateTab('backlog')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'backlog' ? 'text-white font-semibold' : ''
              }`}
            >
              Demandas ({activeTasksCount})
            </button>
            <button
              type="button"
              onClick={() => handleManualNavigateTab('planning')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'planning' ? 'text-white font-semibold' : ''
              }`}
            >
              Planejamento
            </button>
            <button
              type="button"
              onClick={() => handleManualNavigateTab('kanban')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'kanban' ? 'text-white font-semibold' : ''
              }`}
            >
              Kanban
            </button>
            <button
              type="button"
              onClick={() => handleManualNavigateTab('focus')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'focus' ? 'text-white font-semibold' : ''
              }`}
            >
              Modo foco
            </button>
          </nav>

          {/* Zona 3: Botão "Guias" (na barra superior mobile) + Ação Primária */}
          <div className="relative flex items-center gap-2.5 shrink-0">
            <div className="md:hidden">
              <button
                type="button"
                onClick={() => setGuidesMenuOpen((prev) => !prev)}
                aria-expanded={guidesMenuOpen}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  guidesMenuOpen
                    ? 'bg-[#164E48] border-[#398B80] text-white'
                    : 'bg-[#1C2023] hover:bg-white/10 border-white/10 text-[#D1DDD8] hover:text-white'
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5 text-[#398B80]" />
                <span>Guias</span>
                <ChevronDown className="w-3 h-3 text-[#94A39E]" />
              </button>

              {guidesMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setGuidesMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    className="absolute right-0 top-full mt-2 w-80 z-50 bg-[#1C2023] border border-white/10 rounded-xl shadow-2xl p-3 space-y-2.5"
                    role="dialog"
                    aria-label="Menu de guias interativos mobile"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                      <div>
                        <div className="text-xs font-semibold text-white">
                          Guias interativos
                        </div>
                        <div className="text-[11px] text-[#94A39E]">
                          {canAccessTeamView
                            ? isManagerB2B
                              ? 'Perfil ativo: Gestor B2B'
                              : 'Perfil ativo: Colaborador B2B'
                            : 'Perfil ativo: Individual (B2C)'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setGuidesMenuOpen(false)}
                        className="p-1 rounded-md text-[#94A39E] hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {!isAuthenticated && store.workspace.isCorporate && (
                      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0F1112] border border-white/10">
                        <button
                          type="button"
                          onClick={() => setB2bPerspective('collaborator')}
                          className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                            b2bPerspective === 'collaborator'
                              ? 'bg-[#164E48] text-white'
                              : 'text-[#94A39E] hover:text-white'
                          }`}
                        >
                          Colaborador B2B
                        </button>
                        <button
                          type="button"
                          onClick={() => setB2bPerspective('manager')}
                          className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                            b2bPerspective === 'manager'
                              ? 'bg-[#164E48] text-white'
                              : 'text-[#94A39E] hover:text-white'
                          }`}
                        >
                          Gestor B2B
                        </button>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      {availableGuides.map((guide) => {
                        const completed = isGuideCompleted(guide.id);
                        return (
                          <button
                            key={guide.id}
                            type="button"
                            onClick={() => handleLaunchGuide(guide.id)}
                            className="w-full text-left p-2.5 rounded-lg bg-[#16191B] hover:bg-white/5 border border-white/10 transition-colors cursor-pointer"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-semibold text-white">
                                {guide.title}
                              </span>
                              {completed ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#164E48]/50 text-[#398B80] text-[10px] font-medium shrink-0">
                                  <Check className="w-3 h-3 text-[#398B80]" />
                                  <span>Concluído</span>
                                </span>
                              ) : (
                                <span className="text-[10px] text-[#7C8C87] tabular-nums shrink-0">
                                  {guide.stepsCount} passos
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#94A39E] leading-relaxed mt-1">
                              {guide.subtitle}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingTask(null);
                setIsTaskDrawerOpen(true);
              }}
              className="px-3.5 py-1.5 rounded-lg bg-[#164E48] hover:bg-[#1e665e] border border-[#398B80]/50 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#D2F0AC]" />
              <span>Nova demanda</span>
            </button>
          </div>
        </header>

        {/* Menu Mobile Responsivo */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 md:hidden bg-black/75 backdrop-blur-xs flex">
            <div className="w-72 bg-[#16191B] border-r border-white/10 h-full flex flex-col justify-between p-4">
              <div>
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/10">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-md bg-[#164E48] flex items-center justify-center text-[#D2F0AC] font-display font-bold text-sm">
                      P
                    </div>
                    <span className="font-display font-semibold text-white">Pacewise</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1.5 rounded-lg bg-[#1C2023] text-[#94A39E]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <nav className="space-y-1">
                  {visibleNavItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          handleManualNavigateTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium ${
                          isActive
                            ? 'bg-[#1C2023] text-white font-semibold'
                            : 'text-[#94A39E]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <Icon className="w-4 h-4" />
                          <span>{item.label}</span>
                        </div>
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="space-y-2">
                {isAuthenticated ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleSignOut();
                    }}
                    className="w-full py-2 px-3 rounded-lg bg-[#1C2023] border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5 text-[#398B80]" />
                    <span>Sair da conta</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setShowEnvironmentSelector(true);
                    }}
                    className="w-full py-2 px-3 rounded-lg bg-[#1C2023] border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2"
                  >
                    <Compass className="w-3.5 h-3.5 text-[#398B80]" />
                    <span>Tela inicial de acesso</span>
                  </button>
                )}
              </div>
            </div>
            <div
              className="flex-1"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
          </div>
        )}

        {/* Viewport Principal */}
        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 max-w-7xl w-full mx-auto">
          {activeTab === 'overview' && (
            <DashboardView
              store={store}
              onNavigateTab={setActiveTab}
              onOpenNewTask={() => {
                setEditingTask(null);
                setIsTaskDrawerOpen(true);
              }}
              onSelectTaskForEdit={(task) => {
                setEditingTask(task);
                setIsTaskDrawerOpen(true);
              }}
              onCompleteTask={handleToggleTaskDone}
              onOpenOnboarding={() => setIsOnboardingOpen(true)}
              onStartFocusOnTask={handleStartFocusOnTask}
              onPrioritizeTaskToday={handlePrioritizeTaskToday}
              onRenegotiateTaskDueDate={handleRenegotiateTaskDueDate}
              onReclassifyTaskGUT={handleReclassifyTaskGUT}
            />
          )}

          {activeTab === 'backlog' && (
            <BacklogView
              tasks={store.tasks}
              goals={store.goals}
              dependencies={store.taskDependencies}
              onQuickCreateTask={handleQuickCreateTask}
              onOpenDetailedNewTask={() => {
                setEditingTask(null);
                setIsTaskDrawerOpen(true);
              }}
              onSelectTaskForEdit={(task) => {
                setEditingTask(task);
                setIsTaskDrawerOpen(true);
              }}
              onToggleTaskDone={handleToggleTaskDone}
              onReorderManual={handleReorderManual}
              onResetManualPriorities={handleResetManualPriorities}
              onPrioritizeTaskToday={handlePrioritizeTaskToday}
              onRenegotiateTaskDueDate={handleRenegotiateTaskDueDate}
              onReclassifyTaskGUT={handleReclassifyTaskGUT}
            />
          )}

          {activeTab === 'planning' && (
            <PlanningView
              tasks={store.tasks}
              dependencies={store.taskDependencies}
              availability={store.availability}
              commitments={store.commitments}
              onAssignTaskToDate={handleAssignTaskToDate}
              onApplySuggestedPlan={handleApplySuggestedPlan}
              onUpdateAvailability={handleUpdateAvailability}
              onAddCommitment={handleAddCommitment}
              onDeleteCommitment={handleDeleteCommitment}
              onSelectTaskForEdit={(task) => {
                setEditingTask(task);
                setIsTaskDrawerOpen(true);
              }}
            />
          )}

          {activeTab === 'kanban' && (
            <KanbanView
              tasks={store.tasks}
              dependencies={store.taskDependencies}
              wipLimit={store.workspace.wipLimitDefault || 2}
              onUpdateWipLimit={handleUpdateWipLimit}
              onMoveTaskStatus={handleMoveTaskStatus}
              onSelectTaskForEdit={(task) => {
                setEditingTask(task);
                setIsTaskDrawerOpen(true);
              }}
              onStartFocusOnTask={handleStartFocusOnTask}
              onOpenNewTask={() => {
                setEditingTask(null);
                setIsTaskDrawerOpen(true);
              }}
            />
          )}

          {activeTab === 'focus' && (
            <FocusView
              tasks={store.tasks}
              dependencies={store.taskDependencies}
              userProfile={store.userProfile}
              focusSessions={store.focusSessions}
              activeTimer={currentActiveTimer}
              onUpdateActiveTimer={handleUpdateActiveTimer}
              onUpdateFocusSettings={handleUpdateFocusSettings}
              onRecordFocusSessionAndTaskUpdate={
                handleRecordFocusSessionAndTaskUpdate
              }
              onToggleTaskSubtaskDirect={handleToggleTaskSubtaskDirect}
            />
          )}

          {activeTab === 'pace_method' && (
            <PaceMethodView
              modules={store.learningModules}
              lessonProgress={store.lessonProgress}
              userProfile={store.userProfile}
              onSaveLessonProgress={handleSaveLessonProgress}
              onUpdateProfileReflection={handleUpdateProfileReflection}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'review' && (
            <ReviewView
              tasks={store.tasks}
              focusSessions={store.focusSessions}
              availability={store.availability}
              commitments={store.commitments}
              weeklyReviews={store.weeklyReviews}
              achievements={store.achievements}
              onSaveWeeklyReview={handleSaveWeeklyReview}
              onCarryOverPendingTasks={handleCarryOverPendingTasks}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'team_view' && (
            <TeamView
              workspace={store.workspace}
              userProfile={store.userProfile}
              memberships={store.memberships}
              sharedMetrics={store.sharedMetrics}
              tasks={store.tasks}
              tutoringSessions={store.tutoringSessions}
              onAddTutoringSession={handleAddTutoringSession}
              onToggleUserShareAggregated={handleToggleUserShareAggregated}
              perspective={b2bPerspective}
              onChangePerspective={setB2bPerspective}
              isAuthenticated={isAuthenticated}
              fixedRole={authRecord?.role}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              store={store}
              onSaveSettings={handleSaveSettings}
              onSwitchEnvironmentMode={(mode) => handleSelectEnvironment(mode, false)}
              onOpenEnvironmentSelector={() => setShowEnvironmentSelector(true)}
              onOpenOnboardingWizard={() => setIsOnboardingOpen(true)}
              onDeleteAllLocalRecords={handleDeleteAllLocalRecords}
              isAuthenticated={isAuthenticated}
              authRecord={authRecord}
              onLinkInviteCode={handleLinkInviteCode}
              onSignOut={handleSignOut}
            />
          )}
        </main>
      </div>

      {/* Modal de Onboarding PACE (Pulável) */}
      {isOnboardingOpen && (
        <OnboardingModal
          store={store}
          onSaveOnboarding={handleSaveOnboarding}
          onSkip={handleSkipOnboarding}
        />
      )}

      {/* Drawer Lateral de Edição e Criação Detalhada de Demandas */}
      <TaskDrawer
        isOpen={isTaskDrawerOpen}
        task={editingTask}
        allTasks={store.tasks}
        goals={store.goals}
        dependencies={store.taskDependencies}
        workspaceId={store.workspace.id}
        userId={store.userProfile.id}
        isCorporate={store.workspace.isCorporate}
        onClose={() => {
          setIsTaskDrawerOpen(false);
          setEditingTask(null);
        }}
        onSaveTask={handleSaveTaskAndDependencies}
        onDeleteTask={handleDeleteTask}
        onCreateQuickGoal={handleCreateQuickGoal}
      />
    </div>
  );
}
