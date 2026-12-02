import {
  AccessSessionMode,
  Achievement,
  Availability,
  Commitment,
  EnvironmentMode,
  FocusSession,
  Goal,
  LessonProgress,
  PaceEnvironmentStore,
  SharedMetrics,
  Task,
  TutoringSession,
  UserProfile,
  WeeklyPlan,
  WeeklyReview,
} from '../types';
import { getLocalNowISO } from '../utils/dateUtils';
import { evaluateDiscreteAchievements } from './gutEngine';
import { firestoreRepository, FirestoreRepository } from './firestoreRepository';
import {
  createDemoB2BStore,
  createDemoB2CStore,
  createEmptyPersonalStore,
  getDefaultLearningModules,
} from './seedData';

const STORAGE_KEYS: Record<EnvironmentMode, string> = {
  demo_b2c: 'pacewise_store_demo_b2c_v1',
  demo_b2b: 'pacewise_store_demo_b2b_v1',
  personal: 'pacewise_store_personal_v1',
};

const ACTIVE_ENV_KEY = 'pacewise_active_env_v1';
const HAS_SELECTED_ENV_KEY = 'pacewise_has_selected_env_v1';
const ACCESS_SESSION_MODE_KEY = 'pacewise_access_session_mode_v1';

/**
 * Garante que stores salvos nas Etapas 1 ou 2 recebam automaticamente
 * os 6 módulos completos da Etapa 3, as 5 conquistas discretas e os 7 colaboradores B2B.
 */
function upgradeStoreToStage3(store: PaceEnvironmentStore): PaceEnvironmentStore {
  const now = getLocalNowISO();
  const defaultModules = getDefaultLearningModules(now);

  const upgradedModules =
    !store.learningModules || store.learningModules.length < 6
      ? defaultModules
      : store.learningModules.map((m, idx) => ({
          ...defaultModules[idx],
          ...m,
          conceptualExplanation:
            m.conceptualExplanation || defaultModules[idx]?.conceptualExplanation,
          practicalExample:
            m.practicalExample || defaultModules[idx]?.practicalExample,
          targetTab: m.targetTab || defaultModules[idx]?.targetTab,
          actionButtonLabel:
            m.actionButtonLabel || defaultModules[idx]?.actionButtonLabel,
        }));

  let memberships = store.memberships || [];
  let tutoringSessions = store.tutoringSessions || [];
  let sharedMetrics = store.sharedMetrics || [];
  let workspace = store.workspace;

  if (store.mode === 'demo_b2b' && memberships.length < 6) {
    const freshB2B = createDemoB2BStore();
    memberships = freshB2B.memberships;
    tutoringSessions =
      tutoringSessions.length > 0 ? tutoringSessions : freshB2B.tutoringSessions;
    sharedMetrics = freshB2B.sharedMetrics;
    workspace = {
      ...workspace,
      name: freshB2B.workspace.name,
      description: freshB2B.workspace.description,
    };
  }

  const achievements = evaluateDiscreteAchievements({
    workspaceId: store.workspace.id,
    userId: store.userProfile.id,
    tasks: store.tasks || [],
    weeklyReviews: store.weeklyReviews || [],
    lessonProgress: store.lessonProgress || [],
    existingAchievements: store.achievements || [],
  });

  return {
    ...store,
    workspace,
    learningModules: upgradedModules,
    memberships,
    tutoringSessions,
    sharedMetrics,
    achievements,
  };
}

/**
 * Interface comum entre LocalRepository (Modo Apresentação / localStorage) e
 * FirestoreRepository (Produção / Cloud Firestore) para leitura e escrita das 12 entidades.
 */
export interface IPaceEntityRepository {
  getUserProfile(modeOrUid: string): Promise<UserProfile>;
  saveUserProfile(modeOrUid: string, profile: UserProfile): Promise<void>;
  getGoals(modeOrUid: string): Promise<Goal[]>;
  saveGoals(modeOrUid: string, goals: Goal[]): Promise<void>;
  getTasks(modeOrUid: string): Promise<Task[]>;
  saveTasks(modeOrUid: string, tasks: Task[]): Promise<void>;
  getAvailability(modeOrUid: string): Promise<Availability>;
  saveAvailability(modeOrUid: string, availability: Availability): Promise<void>;
  getCommitments(modeOrUid: string): Promise<Commitment[]>;
  saveCommitments(modeOrUid: string, commitments: Commitment[]): Promise<void>;
  getWeeklyPlans(modeOrUid: string): Promise<WeeklyPlan[]>;
  saveWeeklyPlans(modeOrUid: string, weeklyPlans: WeeklyPlan[]): Promise<void>;
  getFocusSessions(modeOrUid: string): Promise<FocusSession[]>;
  saveFocusSessions(modeOrUid: string, focusSessions: FocusSession[]): Promise<void>;
  getWeeklyReviews(modeOrUid: string): Promise<WeeklyReview[]>;
  saveWeeklyReviews(modeOrUid: string, weeklyReviews: WeeklyReview[]): Promise<void>;
  getLessonProgress(modeOrUid: string): Promise<LessonProgress[]>;
  saveLessonProgress(modeOrUid: string, lessonProgress: LessonProgress[]): Promise<void>;
  getAchievements(modeOrUid: string): Promise<Achievement[]>;
  saveAchievements(modeOrUid: string, achievements: Achievement[]): Promise<void>;
  getTutoringSessions(modeOrWorkspaceId: string): Promise<TutoringSession[]>;
  saveTutoringSessions(modeOrWorkspaceId: string, sessions: TutoringSession[]): Promise<void>;
  getSharedMetrics(modeOrWorkspaceId: string): Promise<SharedMetrics[]>;
  saveSharedMetrics(modeOrWorkspaceId: string, metrics: SharedMetrics[]): Promise<void>;
}

export const paceRepository = {
  getAccessSessionMode(): AccessSessionMode {
    try {
      const saved = localStorage.getItem(
        ACCESS_SESSION_MODE_KEY
      ) as AccessSessionMode | null;
      if (saved === 'demo' || saved === 'authenticated') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'none';
  },

  setAccessSessionMode(mode: AccessSessionMode): void {
    try {
      if (mode === 'none') {
        localStorage.removeItem(ACCESS_SESSION_MODE_KEY);
      } else {
        localStorage.setItem(ACCESS_SESSION_MODE_KEY, mode);
      }
    } catch {
      // ignore
    }
  },

  hasSelectedEnvironment(): boolean {
    try {
      return localStorage.getItem(HAS_SELECTED_ENV_KEY) === 'true';
    } catch {
      return false;
    }
  },

  setHasSelectedEnvironment(selected: boolean): void {
    try {
      localStorage.setItem(HAS_SELECTED_ENV_KEY, selected ? 'true' : 'false');
    } catch {
      // fallback silencioso
    }
  },

  getActiveEnvironmentMode(): EnvironmentMode {
    try {
      const saved = localStorage.getItem(ACTIVE_ENV_KEY) as EnvironmentMode | null;
      if (saved === 'demo_b2c' || saved === 'demo_b2b' || saved === 'personal') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'demo_b2c';
  },

  setActiveEnvironmentMode(mode: EnvironmentMode): void {
    try {
      localStorage.setItem(ACTIVE_ENV_KEY, mode);
      localStorage.setItem(HAS_SELECTED_ENV_KEY, 'true');
    } catch {
      // ignore
    }
  },

  loadStore(mode: EnvironmentMode): PaceEnvironmentStore {
    const key = STORAGE_KEYS[mode];
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as PaceEnvironmentStore;
        if (parsed && parsed.mode === mode && Array.isArray(parsed.tasks)) {
          const upgraded = upgradeStoreToStage3(parsed);
          this.saveStore(upgraded);
          return upgraded;
        }
      }
    } catch {
      // recria caso corrompido
    }

    const fresh = this.createInitialStoreForMode(mode);
    this.saveStore(fresh);
    return fresh;
  },

  saveStore(store: PaceEnvironmentStore): void {
    const key = STORAGE_KEYS[store.mode];
    try {
      localStorage.setItem(key, JSON.stringify(store));
    } catch {
      // ignore quota error
    }
  },

  resetStore(mode: EnvironmentMode): PaceEnvironmentStore {
    const fresh = this.createInitialStoreForMode(mode);
    this.saveStore(fresh);
    return fresh;
  },

  clearAllLocalRecords(): PaceEnvironmentStore {
    try {
      localStorage.removeItem(STORAGE_KEYS.personal);
      localStorage.removeItem(STORAGE_KEYS.demo_b2c);
      localStorage.removeItem(STORAGE_KEYS.demo_b2b);
    } catch {
      // ignore
    }
    const freshPersonal = createEmptyPersonalStore();
    this.setActiveEnvironmentMode('personal');
    this.saveStore(freshPersonal);
    return freshPersonal;
  },

  createInitialStoreForMode(mode: EnvironmentMode): PaceEnvironmentStore {
    if (mode === 'demo_b2c') return createDemoB2CStore();
    if (mode === 'demo_b2b') return createDemoB2BStore();
    return createEmptyPersonalStore();
  },
};

function resolveLocalMode(modeOrId: string): EnvironmentMode {
  if (modeOrId === 'demo_b2c' || modeOrId === 'demo_b2b' || modeOrId === 'personal') {
    return modeOrId;
  }
  return paceRepository.getActiveEnvironmentMode();
}

export class LocalRepository implements IPaceEntityRepository {
  async getUserProfile(modeOrUid: string): Promise<UserProfile> {
    return paceRepository.loadStore(resolveLocalMode(modeOrUid)).userProfile;
  }

  async saveUserProfile(modeOrUid: string, profile: UserProfile): Promise<void> {
    const store = paceRepository.loadStore(resolveLocalMode(modeOrUid));
    paceRepository.saveStore({ ...store, userProfile: profile });
  }

  async getGoals(modeOrUid: string): Promise<Goal[]> {
    return paceRepository.loadStore(resolveLocalMode(modeOrUid)).goals;
  }

  async saveGoals(modeOrUid: string, goals: Goal[]): Promise<void> {
    const store = paceRepository.loadStore(resolveLocalMode(modeOrUid));
    paceRepository.saveStore({ ...store, goals });
  }

  async getTasks(modeOrUid: string): Promise<Task[]> {
    return paceRepository.loadStore(resolveLocalMode(modeOrUid)).tasks;
  }

  async saveTasks(modeOrUid: string, tasks: Task[]): Promise<void> {
    const store = paceRepository.loadStore(resolveLocalMode(modeOrUid));
    paceRepository.saveStore({ ...store, tasks });
  }

  async getAvailability(modeOrUid: string): Promise<Availability> {
    return paceRepository.loadStore(resolveLocalMode(modeOrUid)).availability;
  }

  async saveAvailability(
    modeOrUid: string,
    availability: Availability
  ): Promise<void> {
    const store = paceRepository.loadStore(resolveLocalMode(modeOrUid));
    paceRepository.saveStore({ ...store, availability });
  }

  async getCommitments(modeOrUid: string): Promise<Commitment[]> {
    return paceRepository.loadStore(resolveLocalMode(modeOrUid)).commitments;
  }

  async saveCommitments(
    modeOrUid: string,
    commitments: Commitment[]
  ): Promise<void> {
    const store = paceRepository.loadStore(resolveLocalMode(modeOrUid));
    paceRepository.saveStore({ ...store, commitments });
  }

  async getWeeklyPlans(modeOrUid: string): Promise<WeeklyPlan[]> {
    return paceRepository.loadStore(resolveLocalMode(modeOrUid)).weeklyPlans;
  }

  async saveWeeklyPlans(
    modeOrUid: string,
    weeklyPlans: WeeklyPlan[]
  ): Promise<void> {
    const store = paceRepository.loadStore(resolveLocalMode(modeOrUid));
    paceRepository.saveStore({ ...store, weeklyPlans });
  }

  async getFocusSessions(modeOrUid: string): Promise<FocusSession[]> {
    return paceRepository.loadStore(resolveLocalMode(modeOrUid)).focusSessions;
  }

  async saveFocusSessions(
    modeOrUid: string,
    focusSessions: FocusSession[]
  ): Promise<void> {
    const store = paceRepository.loadStore(resolveLocalMode(modeOrUid));
    paceRepository.saveStore({ ...store, focusSessions });
  }

  async getWeeklyReviews(modeOrUid: string): Promise<WeeklyReview[]> {
    return paceRepository.loadStore(resolveLocalMode(modeOrUid)).weeklyReviews;
  }

  async saveWeeklyReviews(
    modeOrUid: string,
    weeklyReviews: WeeklyReview[]
  ): Promise<void> {
    const store = paceRepository.loadStore(resolveLocalMode(modeOrUid));
    paceRepository.saveStore({ ...store, weeklyReviews });
  }

  async getLessonProgress(modeOrUid: string): Promise<LessonProgress[]> {
    return paceRepository.loadStore(resolveLocalMode(modeOrUid)).lessonProgress;
  }

  async saveLessonProgress(
    modeOrUid: string,
    lessonProgress: LessonProgress[]
  ): Promise<void> {
    const store = paceRepository.loadStore(resolveLocalMode(modeOrUid));
    paceRepository.saveStore({ ...store, lessonProgress });
  }

  async getAchievements(modeOrUid: string): Promise<Achievement[]> {
    return paceRepository.loadStore(resolveLocalMode(modeOrUid)).achievements;
  }

  async saveAchievements(
    modeOrUid: string,
    achievements: Achievement[]
  ): Promise<void> {
    const store = paceRepository.loadStore(resolveLocalMode(modeOrUid));
    paceRepository.saveStore({ ...store, achievements });
  }

  async getTutoringSessions(
    modeOrWorkspaceId: string
  ): Promise<TutoringSession[]> {
    return paceRepository.loadStore(resolveLocalMode(modeOrWorkspaceId))
      .tutoringSessions;
  }

  async saveTutoringSessions(
    modeOrWorkspaceId: string,
    tutoringSessions: TutoringSession[]
  ): Promise<void> {
    const store = paceRepository.loadStore(resolveLocalMode(modeOrWorkspaceId));
    paceRepository.saveStore({ ...store, tutoringSessions });
  }

  async getSharedMetrics(modeOrWorkspaceId: string): Promise<SharedMetrics[]> {
    return paceRepository.loadStore(resolveLocalMode(modeOrWorkspaceId))
      .sharedMetrics;
  }

  async saveSharedMetrics(
    modeOrWorkspaceId: string,
    sharedMetrics: SharedMetrics[]
  ): Promise<void> {
    const store = paceRepository.loadStore(resolveLocalMode(modeOrWorkspaceId));
    paceRepository.saveStore({ ...store, sharedMetrics });
  }
}

export const localRepository = new LocalRepository();
export { firestoreRepository, FirestoreRepository };
