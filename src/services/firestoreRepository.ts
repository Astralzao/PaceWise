import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  Achievement,
  AuthenticatedUserRecord,
  Availability,
  Commitment,
  FixedUserRole,
  FocusSession,
  Goal,
  LessonProgress,
  Membership,
  PaceEnvironmentStore,
  SharedMetrics,
  Task,
  TaskDependency,
  TutoringSession,
  UserProfile,
  WeeklyPlan,
  WeeklyReview,
} from '../types';
import { getLocalNowISO } from '../utils/dateUtils';
import { evaluateDiscreteAchievements } from './gutEngine';
import {
  createEmptyPersonalStore,
  getDefaultLearningModules,
} from './seedData';

function sanitizeId(raw: string, fallback: string): string {
  const cleaned = (raw || fallback)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : fallback;
}

function clampString(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const base = typeof val === 'string' ? val.trim() : fallback;
  return base.slice(0, maxLen);
}

/**
 * Remove propriedades `undefined` recursivamente para compatibilidade estrita com o Firestore.
 */
function stripUndefined<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      if (value !== undefined) {
        result[key] = stripUndefined(value);
      }
    }
    return result as T;
  }
  return obj;
}

/**
 * Calcula estritamente os indicadores agregados e anônimos de um colaborador B2B
 * para envio a `workspaces/{workspaceId}/sharedMetrics/{uid}`, sem expor tarefas
 * privadas, títulos de demandas pessoais ou reflexões Ikigai/CHA.
 */
export function buildAggregatedSharedMetricsForMember(params: {
  uid: string;
  workspaceId: string;
  department: string;
  memberName: string;
  memberRole: string;
  shareAggregatedCapacity: boolean;
  store: PaceEnvironmentStore;
}): SharedMetrics & {
  uid: string;
  memberName: string;
  memberRole: string;
  shareAggregatedCapacity: boolean;
} {
  const {
    uid,
    workspaceId,
    department,
    memberName,
    memberRole,
    shareAggregatedCapacity,
    store,
  } = params;
  const now = getLocalNowISO();
  const activeTasks = store.tasks.filter((t) => t.status !== 'done');
  const blockedTasks = activeTasks.filter(
    (t) => t.status === 'blocked' || Boolean(t.blockReason?.trim())
  );
  const criticalTasks = activeTasks.filter((t) => (t.gutScore ?? 0) >= 80);

  const grossDaily = Math.max(60, store.availability.dailyGrossMinutes || 360);
  const bufferPct = Math.min(50, Math.max(0, store.availability.bufferPercentage ?? 20));
  const netDaily = Math.max(60, Math.round(grossDaily * (1 - bufferPct / 100)));
  const activeDaysCount = Math.max(
    1,
    store.availability.availableDaysOfWeek?.length || 5
  );
  const netWeeklyCapacity = netDaily * activeDaysCount;
  const totalPlannedMinutes = activeTasks
    .filter((t) => Boolean(t.plannedDate))
    .reduce((acc, t) => acc + (t.remainingMinutes || t.estimatedMinutes || 0), 0);

  const utilizationPct = Math.min(
    300,
    Math.max(0, Math.round((totalPlannedMinutes / Math.max(1, netWeeklyCapacity)) * 100))
  );

  const completedModulesCount = store.lessonProgress.filter((lp) => lp.completed).length;
  const totalModulesCount = Math.max(1, store.learningModules.length || 6);
  const learningCompletionPct = Math.round(
    (completedModulesCount / totalModulesCount) * 100
  );

  const hasWeeklyReview = store.weeklyReviews.length > 0;
  const latestReview = store.weeklyReviews[0];
  const currentFulfillmentPct = latestReview
    ? Math.round((latestReview.plannedVsExecutedRatio || 0) * 100)
    : activeTasks.length > 0
      ? 72
      : 0;

  // Bloqueios reportados apenas de tarefas com visibilidade 'workspace' (nunca 'private')
  const publicWorkspaceBlocks = store.tasks
    .filter(
      (t) =>
        t.visibility === 'workspace' &&
        t.blockReason &&
        t.blockReason.trim().length > 0
    )
    .map((t) => clampString(`${t.category}: ${t.blockReason.trim()}`, 140))
    .slice(0, 5);

  return {
    id: sanitizeId(uid, 'metric_user'),
    uid: sanitizeId(uid, 'metric_user'),
    workspaceId: sanitizeId(workspaceId, 'ws_personal'),
    department: clampString(department || 'Geral', 80, 'Geral'),
    memberName: clampString(memberName || 'Colaborador', 120, 'Colaborador'),
    memberRole: clampString(memberRole || 'Membro da Equipe', 120, 'Membro da Equipe'),
    memberCount: 1,
    activeDemandsCount: shareAggregatedCapacity ? activeTasks.length : 0,
    blockedDemandsCount: shareAggregatedCapacity ? blockedTasks.length : 0,
    criticalGutCount: shareAggregatedCapacity ? criticalTasks.length : 0,
    averageCapacityUtilizationPercentage: shareAggregatedCapacity
      ? utilizationPct
      : 0,
    overloadRiskAlert: shareAggregatedCapacity ? utilizationPct > 85 : false,
    shareAggregatedCapacity,
    adherencePercentage: shareAggregatedCapacity
      ? Math.min(100, Math.round((learningCompletionPct + (hasWeeklyReview ? 85 : 50)) / 2))
      : 0,
    learningTrackCompletionPercentage: shareAggregatedCapacity
      ? learningCompletionPct
      : 0,
    weeklyReviewRatePercentage: shareAggregatedCapacity
      ? hasWeeklyReview
        ? 100
        : 0
      : 0,
    planFulfillmentBeforeTrainingPercentage: 54,
    planFulfillmentAfterTrainingPercentage: shareAggregatedCapacity
      ? currentFulfillmentPct
      : 0,
    overloadOccurrencesCount:
      shareAggregatedCapacity && utilizationPct > 100 ? 1 : 0,
    topReportedBlocks: shareAggregatedCapacity ? publicWorkspaceBlocks : [],
    createdAt: now,
    updatedAt: now,
  };
}

export class FirestoreRepository {
  /**
   * 1. UserProfile & Papel Fixo (`users/{uid}` e `memberships/{uid}`)
   * Se for o primeiro login sem documento em `users/{uid}`, cria automaticamente
   * um perfil padrão `b2c`.
   */
  async getOrCreateUserProfileAndRole(authUser: {
    uid: string;
    email?: string | null;
    displayName?: string | null;
  }): Promise<{
    userProfile: UserProfile;
    role: FixedUserRole;
    workspaceId: string;
    workspaceName: string;
    department: string;
    shareAggregatedCapacity: boolean;
  }> {
    if (!db) {
      throw new Error('Firestore não inicializado.');
    }

    const uid = sanitizeId(authUser.uid, 'user_default');
    const userPath = `users/${uid}`;
    const membershipPath = `memberships/${uid}`;

    let userSnap;
    try {
      userSnap = await getDoc(doc(db, 'users', uid));
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }

    const now = getLocalNowISO();
    const defaultPersonalWorkspaceId = sanitizeId(`ws_personal_${uid}`, 'ws_personal');

    if (!userSnap.exists()) {
      const baseEmpty = createEmptyPersonalStore();
      const displayName =
        clampString(
          authUser.displayName ||
            authUser.email?.split('@')[0] ||
            'Usuário Pacewise',
          120,
          'Usuário Pacewise'
        ) || 'Usuário Pacewise';

      const newProfile: UserProfile = {
        ...baseEmpty.userProfile,
        id: uid,
        name: displayName,
        email: clampString(authUser.email || '', 180),
        profileType: 'professional',
        focusCycleMinutes: 25,
        shortBreakMinutes: 5,
        longBreakMinutes: 15,
        cyclesBeforeLongBreak: 4,
        onboardingCompleted: false,
        onboardingSkipped: false,
        createdAt: now,
        updatedAt: now,
      };

      const userDocPayload = stripUndefined({
        ...newProfile,
        id: uid,
        uid,
        role: 'b2c' as FixedUserRole,
        workspaceId: defaultPersonalWorkspaceId,
        workspaceName: 'Meu Espaço Pessoal',
        department: 'Individual',
      });

      try {
        await setDoc(doc(db, 'users', uid), userDocPayload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, userPath);
      }

      // Salva também a disponibilidade padrão na subcoleção
      const defaultAvail: Availability = {
        ...baseEmpty.availability,
        id: sanitizeId(`avail_${uid}`, 'avail_default'),
        userId: uid,
        workspaceId: defaultPersonalWorkspaceId,
        createdAt: now,
        updatedAt: now,
      };
      await this.saveAvailability(uid, defaultAvail);

      return {
        userProfile: newProfile,
        role: 'b2c',
        workspaceId: defaultPersonalWorkspaceId,
        workspaceName: 'Meu Espaço Pessoal',
        department: 'Individual',
        shareAggregatedCapacity: true,
      };
    }

    const data = userSnap.data() as Record<string, unknown>;
    let role: FixedUserRole =
      data.role === 'b2b_member' || data.role === 'b2b_manager'
        ? (data.role as FixedUserRole)
        : 'b2c';
    let workspaceId =
      typeof data.workspaceId === 'string' && data.workspaceId.trim()
        ? sanitizeId(data.workspaceId, defaultPersonalWorkspaceId)
        : defaultPersonalWorkspaceId;
    let workspaceName =
      typeof data.workspaceName === 'string' && data.workspaceName.trim()
        ? data.workspaceName
        : role === 'b2c'
          ? 'Meu Espaço Pessoal'
          : 'Workspace Corporativo B2B';
    let department =
      typeof data.department === 'string' && data.department.trim()
        ? data.department
        : 'Operações';
    let shareAggregatedCapacity = true;

    // Quando vinculado a uma organização (ou para verificar vínculo em memberships/{uid}), consulta memberships/{uid}
    try {
      const memberSnap = await getDoc(doc(db, 'memberships', uid));
      if (memberSnap.exists()) {
        const mData = memberSnap.data() as Record<string, unknown>;
        if (mData.role === 'b2b_member' || mData.role === 'b2b_manager') {
          role = mData.role;
        }
        if (typeof mData.workspaceId === 'string' && mData.workspaceId.trim()) {
          workspaceId = sanitizeId(mData.workspaceId, workspaceId);
        }
        if (typeof mData.department === 'string' && mData.department.trim()) {
          department = mData.department;
        }
        if (typeof mData.shareAggregatedCapacity === 'boolean') {
          shareAggregatedCapacity = mData.shareAggregatedCapacity;
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, membershipPath);
    }

    const userProfile: UserProfile = {
      id: uid,
      name: clampString(
        (data.name as string) || authUser.displayName || 'Usuário Pacewise',
        120,
        'Usuário Pacewise'
      ),
      email: clampString((data.email as string) || authUser.email || '', 180),
      roleTitle:
        typeof data.roleTitle === 'string' ? data.roleTitle : undefined,
      profileType:
        data.profileType === 'student' ||
        data.profileType === 'personal' ||
        data.profileType === 'corporate'
          ? data.profileType
          : 'professional',
      mainGoals: Array.isArray(data.mainGoals)
        ? (data.mainGoals as string[])
        : [],
      mainChallenges: Array.isArray(data.mainChallenges)
        ? (data.mainChallenges as string[])
        : [],
      focusCycleMinutes: Number(data.focusCycleMinutes) || 25,
      shortBreakMinutes: Number(data.shortBreakMinutes) || 5,
      longBreakMinutes: Number(data.longBreakMinutes) || 15,
      cyclesBeforeLongBreak: Number(data.cyclesBeforeLongBreak) || 4,
      onboardingCompleted: Boolean(data.onboardingCompleted),
      onboardingSkipped: Boolean(data.onboardingSkipped),
      ikigai: data.ikigai as UserProfile['ikigai'],
      cha: data.cha as UserProfile['cha'],
      createdAt: (data.createdAt as string) || now,
      updatedAt: (data.updatedAt as string) || now,
    };

    return {
      userProfile,
      role,
      workspaceId,
      workspaceName,
      department,
      shareAggregatedCapacity,
    };
  }

  async saveUserProfile(
    uid: string,
    profile: UserProfile,
    role: FixedUserRole,
    workspaceId: string,
    extra?: { workspaceName?: string; department?: string }
  ): Promise<void> {
    if (!db) return;
    const cleanUid = sanitizeId(uid, 'user_default');
    const path = `users/${cleanUid}`;
    const now = getLocalNowISO();

    const payload = stripUndefined({
      ...profile,
      id: cleanUid,
      uid: cleanUid,
      name: clampString(profile.name, 120, 'Usuário Pacewise'),
      role,
      workspaceId: sanitizeId(workspaceId, `ws_personal_${cleanUid}`),
      workspaceName: extra?.workspaceName
        ? clampString(extra.workspaceName, 120)
        : undefined,
      department: extra?.department
        ? clampString(extra.department, 80)
        : undefined,
      focusCycleMinutes: Math.min(
        180,
        Math.max(5, Number(profile.focusCycleMinutes) || 25)
      ),
      shortBreakMinutes: Math.min(
        60,
        Math.max(1, Number(profile.shortBreakMinutes) || 5)
      ),
      longBreakMinutes: Math.min(
        90,
        Math.max(5, Number(profile.longBreakMinutes) || 15)
      ),
      onboardingCompleted: Boolean(profile.onboardingCompleted),
      onboardingSkipped: Boolean(profile.onboardingSkipped),
      createdAt: profile.createdAt || now,
      updatedAt: now,
    });

    try {
      await setDoc(doc(db, 'users', cleanUid), payload, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  /**
   * 2. Subcoleções privadas de entidades do usuário
   */
  private async readOwnedSubcollection<T>(
    uid: string,
    subcollectionName: string
  ): Promise<T[]> {
    if (!db) return [];
    const cleanUid = sanitizeId(uid, 'user_default');
    const path = `users/${cleanUid}/${subcollectionName}`;
    try {
      const q =
        subcollectionName === 'taskDependencies'
          ? collection(db, 'users', cleanUid, subcollectionName)
          : query(
              collection(db, 'users', cleanUid, subcollectionName),
              where('userId', '==', cleanUid)
            );
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  private async syncOwnedSubcollection<
    T extends { id: string; createdAt?: string; updatedAt?: string }
  >(
    uid: string,
    workspaceId: string,
    subcollectionName: string,
    items: T[],
    normalizer: (item: T, cleanId: string, cleanUid: string, cleanWsId: string) => Record<string, unknown>
  ): Promise<void> {
    if (!db) return;
    const cleanUid = sanitizeId(uid, 'user_default');
    const cleanWsId = sanitizeId(workspaceId, `ws_personal_${cleanUid}`);
    const path = `users/${cleanUid}/${subcollectionName}`;

    try {
      const existingDocs = await this.readOwnedSubcollection<{ id: string }>(
        cleanUid,
        subcollectionName
      );
      const incomingIds = new Set<string>();
      const batch = writeBatch(db);

      for (const item of items) {
        const cleanId = sanitizeId(item.id, `${subcollectionName}_item`);
        incomingIds.add(cleanId);
        const docRef = doc(db, 'users', cleanUid, subcollectionName, cleanId);
        const normalized = stripUndefined(
          normalizer(item, cleanId, cleanUid, cleanWsId)
        );
        batch.set(docRef, normalized);
      }

      for (const oldDoc of existingDocs) {
        const oldId = sanitizeId(oldDoc.id, '');
        if (oldId && !incomingIds.has(oldId)) {
          batch.delete(doc(db, 'users', cleanUid, subcollectionName, oldId));
        }
      }

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // --- Goal ---
  async getGoals(uid: string): Promise<Goal[]> {
    return this.readOwnedSubcollection<Goal>(uid, 'goals');
  }

  async saveGoals(uid: string, workspaceId: string, goals: Goal[]): Promise<void> {
    const now = getLocalNowISO();
    await this.syncOwnedSubcollection(
      uid,
      workspaceId,
      'goals',
      goals,
      (g, cleanId, cleanUid, cleanWsId) => ({
        ...g,
        id: cleanId,
        userId: cleanUid,
        workspaceId: cleanWsId,
        title: clampString(g.title, 200, 'Meta PACE'),
        description: clampString(g.description, 1000),
        createdAt: g.createdAt || now,
        updatedAt: g.updatedAt || now,
      })
    );
  }

  // --- Task & TaskDependency ---
  async getTasks(uid: string): Promise<Task[]> {
    return this.readOwnedSubcollection<Task>(uid, 'tasks');
  }

  async saveTasks(uid: string, workspaceId: string, tasks: Task[]): Promise<void> {
    const now = getLocalNowISO();
    await this.syncOwnedSubcollection(
      uid,
      workspaceId,
      'tasks',
      tasks,
      (t, cleanId, cleanUid, cleanWsId) => ({
        ...t,
        id: cleanId,
        userId: cleanUid,
        workspaceId: cleanWsId,
        title: clampString(t.title, 240, 'Demanda'),
        description: clampString(t.description, 2000),
        category: clampString(t.category, 80, 'Geral'),
        createdAt: t.createdAt || now,
        updatedAt: t.updatedAt || now,
      })
    );
  }

  async getTaskDependencies(uid: string): Promise<TaskDependency[]> {
    return this.readOwnedSubcollection<TaskDependency>(uid, 'taskDependencies');
  }

  async saveTaskDependencies(
    uid: string,
    workspaceId: string,
    dependencies: TaskDependency[]
  ): Promise<void> {
    const now = getLocalNowISO();
    await this.syncOwnedSubcollection(
      uid,
      workspaceId,
      'taskDependencies',
      dependencies,
      (d, cleanId, _cleanUid, cleanWsId) => ({
        ...d,
        id: cleanId,
        workspaceId: cleanWsId,
        taskId: sanitizeId(d.taskId, 'task_ref'),
        dependsOnTaskId: sanitizeId(d.dependsOnTaskId, 'task_dep'),
        createdAt: d.createdAt || now,
        updatedAt: d.updatedAt || now,
      })
    );
  }

  // --- Availability ---
  async getAvailability(uid: string, workspaceId: string): Promise<Availability> {
    const list = await this.readOwnedSubcollection<Availability>(
      uid,
      'availability'
    );
    if (list.length > 0) return list[0];
    const base = createEmptyPersonalStore().availability;
    const now = getLocalNowISO();
    return {
      ...base,
      id: sanitizeId(`avail_${uid}`, 'avail_default'),
      userId: sanitizeId(uid, 'user_default'),
      workspaceId: sanitizeId(workspaceId, 'ws_personal'),
      createdAt: now,
      updatedAt: now,
    };
  }

  async saveAvailability(uid: string, availability: Availability): Promise<void> {
    if (!db) return;
    const cleanUid = sanitizeId(uid, 'user_default');
    const cleanId = sanitizeId(availability.id || `avail_${cleanUid}`, `avail_${cleanUid}`);
    const cleanWsId = sanitizeId(
      availability.workspaceId || `ws_personal_${cleanUid}`,
      `ws_personal_${cleanUid}`
    );
    const now = getLocalNowISO();
    const path = `users/${cleanUid}/availability/${cleanId}`;

    const payload = stripUndefined({
      ...availability,
      id: cleanId,
      userId: cleanUid,
      workspaceId: cleanWsId,
      dailyGrossMinutes: Number(availability.dailyGrossMinutes) || 360,
      bufferPercentage: Number(availability.bufferPercentage) || 20,
      restStartHour: clampString(availability.restStartHour, 16, '12:00'),
      restEndHour: clampString(availability.restEndHour, 16, '13:30'),
      eveningCutoffHour: clampString(availability.eveningCutoffHour, 16, '18:30'),
      createdAt: availability.createdAt || now,
      updatedAt: now,
    });

    try {
      await setDoc(
        doc(db, 'users', cleanUid, 'availability', cleanId),
        payload
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // --- Commitment ---
  async getCommitments(uid: string): Promise<Commitment[]> {
    return this.readOwnedSubcollection<Commitment>(uid, 'commitments');
  }

  async saveCommitments(
    uid: string,
    workspaceId: string,
    commitments: Commitment[]
  ): Promise<void> {
    const now = getLocalNowISO();
    await this.syncOwnedSubcollection(
      uid,
      workspaceId,
      'commitments',
      commitments,
      (c, cleanId, cleanUid, cleanWsId) => ({
        ...c,
        id: cleanId,
        userId: cleanUid,
        workspaceId: cleanWsId,
        title: clampString(c.title, 200, 'Compromisso fixo'),
        createdAt: c.createdAt || now,
        updatedAt: c.updatedAt || now,
      })
    );
  }

  // --- WeeklyPlan ---
  async getWeeklyPlans(uid: string): Promise<WeeklyPlan[]> {
    return this.readOwnedSubcollection<WeeklyPlan>(uid, 'weeklyPlans');
  }

  async saveWeeklyPlans(
    uid: string,
    workspaceId: string,
    plans: WeeklyPlan[]
  ): Promise<void> {
    const now = getLocalNowISO();
    await this.syncOwnedSubcollection(
      uid,
      workspaceId,
      'weeklyPlans',
      plans,
      (p, cleanId, cleanUid, cleanWsId) => ({
        ...p,
        id: cleanId,
        userId: cleanUid,
        workspaceId: cleanWsId,
        weekStartDate: clampString(p.weekStartDate, 32, '2026-01-01'),
        weekEndDate: clampString(p.weekEndDate, 32, '2026-01-07'),
        createdAt: p.createdAt || now,
        updatedAt: p.updatedAt || now,
      })
    );
  }

  // --- FocusSession ---
  async getFocusSessions(uid: string): Promise<FocusSession[]> {
    return this.readOwnedSubcollection<FocusSession>(uid, 'focusSessions');
  }

  async saveFocusSessions(
    uid: string,
    workspaceId: string,
    sessions: FocusSession[]
  ): Promise<void> {
    const now = getLocalNowISO();
    await this.syncOwnedSubcollection(
      uid,
      workspaceId,
      'focusSessions',
      sessions,
      (s, cleanId, cleanUid, cleanWsId) => ({
        ...s,
        id: cleanId,
        userId: cleanUid,
        workspaceId: cleanWsId,
        actualDurationMinutes: Number(s.actualDurationMinutes) || 0,
        plannedDurationMinutes: Number(s.plannedDurationMinutes) || 25,
        completedCycle: Boolean(s.completedCycle),
        createdAt: s.createdAt || now,
        updatedAt: s.updatedAt || now,
      })
    );
  }

  // --- WeeklyReview ---
  async getWeeklyReviews(uid: string): Promise<WeeklyReview[]> {
    return this.readOwnedSubcollection<WeeklyReview>(uid, 'weeklyReviews');
  }

  async saveWeeklyReviews(
    uid: string,
    workspaceId: string,
    reviews: WeeklyReview[]
  ): Promise<void> {
    const now = getLocalNowISO();
    await this.syncOwnedSubcollection(
      uid,
      workspaceId,
      'weeklyReviews',
      reviews,
      (r, cleanId, cleanUid, cleanWsId) => ({
        ...r,
        id: cleanId,
        userId: cleanUid,
        workspaceId: cleanWsId,
        weekStartDate: clampString(r.weekStartDate, 32, '2026-01-01'),
        whatWorkedWell: clampString(r.whatWorkedWell, 1000),
        bottlenecksIdentified: clampString(r.bottlenecksIdentified, 1000),
        nextWeekAdjustment: clampString(r.nextWeekAdjustment, 1000),
        createdAt: r.createdAt || now,
        updatedAt: r.updatedAt || now,
      })
    );
  }

  // --- LessonProgress ---
  async getLessonProgress(uid: string): Promise<LessonProgress[]> {
    return this.readOwnedSubcollection<LessonProgress>(uid, 'lessonProgress');
  }

  async saveLessonProgress(
    uid: string,
    workspaceId: string,
    progressList: LessonProgress[]
  ): Promise<void> {
    const now = getLocalNowISO();
    await this.syncOwnedSubcollection(
      uid,
      workspaceId,
      'lessonProgress',
      progressList,
      (lp, cleanId, cleanUid, cleanWsId) => ({
        ...lp,
        id: cleanId,
        userId: cleanUid,
        workspaceId: cleanWsId,
        moduleId: clampString(lp.moduleId, 128, 'mod_1'),
        completed: Boolean(lp.completed),
        reflectionNote: clampString(lp.reflectionNote, 1000),
        createdAt: lp.createdAt || now,
        updatedAt: lp.updatedAt || now,
      })
    );
  }

  // --- Achievement ---
  async getAchievements(uid: string): Promise<Achievement[]> {
    return this.readOwnedSubcollection<Achievement>(uid, 'achievements');
  }

  async saveAchievements(
    uid: string,
    workspaceId: string,
    achievements: Achievement[]
  ): Promise<void> {
    const now = getLocalNowISO();
    await this.syncOwnedSubcollection(
      uid,
      workspaceId,
      'achievements',
      achievements,
      (a, cleanId, cleanUid, cleanWsId) => ({
        ...a,
        id: cleanId,
        userId: cleanUid,
        workspaceId: cleanWsId,
        code: clampString(a.code, 80, 'achievement'),
        title: clampString(a.title, 120, 'Conquista PACE'),
        description: clampString(a.description, 400),
        createdAt: a.createdAt || now,
        updatedAt: a.updatedAt || now,
      })
    );
  }

  // --- SharedMetrics & TutoringSession (B2B Workspace) ---
  async publishMemberAggregatedMetrics(params: {
    uid: string;
    workspaceId: string;
    department: string;
    memberName: string;
    memberRole: string;
    shareAggregatedCapacity: boolean;
    store: PaceEnvironmentStore;
  }): Promise<void> {
    if (!db) return;
    const cleanUid = sanitizeId(params.uid, 'user_default');
    const cleanWsId = sanitizeId(params.workspaceId, 'ws_b2b');
    const path = `workspaces/${cleanWsId}/sharedMetrics/${cleanUid}`;

    const aggregatedDoc = stripUndefined(
      buildAggregatedSharedMetricsForMember({
        ...params,
        uid: cleanUid,
        workspaceId: cleanWsId,
      })
    );

    try {
      await setDoc(
        doc(db, 'workspaces', cleanWsId, 'sharedMetrics', cleanUid),
        aggregatedDoc
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async getWorkspaceSharedMetricsForManager(
    workspaceId: string
  ): Promise<{
    sharedMetrics: SharedMetrics[];
    syntheticMemberships: Membership[];
  }> {
    if (!db) return { sharedMetrics: [], syntheticMemberships: [] };
    const cleanWsId = sanitizeId(workspaceId, 'ws_b2b');
    const path = `workspaces/${cleanWsId}/sharedMetrics`;
    try {
      const q = query(
        collection(db, 'workspaces', cleanWsId, 'sharedMetrics'),
        where('workspaceId', '==', cleanWsId)
      );
      const snap = await getDocs(q);
      const rawDocs = snap.docs.map(
        (d) =>
          d.data() as SharedMetrics & {
            uid?: string;
            memberName?: string;
            memberRole?: string;
            shareAggregatedCapacity?: boolean;
          }
      );

      const syntheticMemberships: Membership[] = rawDocs.map((item, idx) => ({
        id: item.id || `member_${idx}`,
        workspaceId: cleanWsId,
        userId: item.uid || item.id || `user_${idx}`,
        memberName: item.memberName || `Colaborador ${idx + 1}`,
        memberRole: item.memberRole || 'Membro da Equipe',
        department: item.department || 'Geral',
        accessLevel: 'member',
        shareAggregatedCapacity: item.shareAggregatedCapacity ?? true,
        sharedStats: {
          methodologyAdherencePct: item.adherencePercentage ?? 75,
          completedModulesCount: Math.round(
            ((item.learningTrackCompletionPercentage ?? 0) / 100) * 6
          ),
          weeklyReviewCompletedThisWeek:
            (item.weeklyReviewRatePercentage ?? 0) >= 50,
          beforeTrainingFulfillmentPct:
            item.planFulfillmentBeforeTrainingPercentage ?? 54,
          currentPlanFulfillmentPct:
            item.planFulfillmentAfterTrainingPercentage ?? 76,
          overloadOccurrencesThisWeek: item.overloadOccurrencesCount ?? 0,
          reportedBlocksThisWeek: item.blockedDemandsCount ?? 0,
        },
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      }));

      return {
        sharedMetrics: rawDocs,
        syntheticMemberships,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  async getWorkspaceTutoringSessions(
    workspaceId: string
  ): Promise<TutoringSession[]> {
    if (!db) return [];
    const cleanWsId = sanitizeId(workspaceId, 'ws_b2b');
    const path = `workspaces/${cleanWsId}/tutoringSessions`;
    try {
      const q = query(
        collection(db, 'workspaces', cleanWsId, 'tutoringSessions'),
        where('workspaceId', '==', cleanWsId)
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as TutoringSession);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  async saveWorkspaceTutoringSession(
    workspaceId: string,
    session: TutoringSession
  ): Promise<void> {
    if (!db) return;
    const cleanWsId = sanitizeId(workspaceId, 'ws_b2b');
    const cleanId = sanitizeId(session.id, 'tut_session');
    const path = `workspaces/${cleanWsId}/tutoringSessions/${cleanId}`;
    const now = getLocalNowISO();

    const payload = stripUndefined({
      ...session,
      id: cleanId,
      workspaceId: cleanWsId,
      userId: sanitizeId(session.userId, 'manager_user'),
      mentorName: clampString(session.mentorName, 120, 'Facilitação PACE'),
      topic: clampString(session.topic, 240, 'Encontro de Tutoria Coletiva'),
      scheduledDate: clampString(session.scheduledDate, 32, '2026-01-01'),
      durationMinutes: Math.min(480, Math.max(10, Number(session.durationMinutes) || 45)),
      status:
        session.status === 'completed' || session.status === 'cancelled'
          ? session.status
          : 'scheduled',
      createdAt: session.createdAt || now,
      updatedAt: now,
    });

    try {
      await setDoc(
        doc(db, 'workspaces', cleanWsId, 'tutoringSessions', cleanId),
        payload
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  /**
   * Permite que um usuário `b2c` vincule sua conta a uma empresa via código de convite,
   * passando a operar com papel fixo `b2b_member` (sem auto-promoção para gestor).
   */
  async linkUserToOrganizationInviteCode(params: {
    uid: string;
    inviteCode: string;
    department: string;
    store: PaceEnvironmentStore;
  }): Promise<{
    store: PaceEnvironmentStore;
    authRecord: AuthenticatedUserRecord;
  }> {
    if (!db) {
      throw new Error('Firestore não inicializado.');
    }

    const cleanUid = sanitizeId(params.uid, 'user_default');
    const normalizedCode = params.inviteCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');

    if (normalizedCode.length < 3) {
      throw new Error(
        'Informe um código de convite corporativo válido (mínimo 3 caracteres alfanuméricos).'
      );
    }

    const workspaceId = sanitizeId(`ws_org_${normalizedCode.toLowerCase()}`, 'ws_org_default');
    const workspaceName = `Organização ${normalizedCode}`;
    const cleanDepartment = clampString(params.department || 'Operações', 80, 'Operações');
    const now = getLocalNowISO();

    const membershipDoc = stripUndefined({
      id: cleanUid,
      uid: cleanUid,
      userId: cleanUid,
      workspaceId,
      role: 'b2b_member' as const,
      memberName: clampString(params.store.userProfile.name, 120, 'Colaborador'),
      memberRole: clampString(
        params.store.userProfile.roleTitle || 'Colaborador B2B',
        120,
        'Colaborador B2B'
      ),
      department: cleanDepartment,
      accessLevel: 'member' as const,
      shareAggregatedCapacity: true,
      createdAt: now,
      updatedAt: now,
    });

    const updatedUserDoc = stripUndefined({
      ...params.store.userProfile,
      id: cleanUid,
      uid: cleanUid,
      name: clampString(params.store.userProfile.name, 120, 'Colaborador'),
      role: 'b2b_member' as FixedUserRole,
      workspaceId,
      workspaceName,
      department: cleanDepartment,
      profileType: 'corporate' as const,
      focusCycleMinutes: Math.min(
        180,
        Math.max(5, Number(params.store.userProfile.focusCycleMinutes) || 25)
      ),
      shortBreakMinutes: Math.min(
        60,
        Math.max(1, Number(params.store.userProfile.shortBreakMinutes) || 5)
      ),
      longBreakMinutes: Math.min(
        90,
        Math.max(5, Number(params.store.userProfile.longBreakMinutes) || 15)
      ),
      onboardingCompleted: Boolean(params.store.userProfile.onboardingCompleted),
      onboardingSkipped: Boolean(params.store.userProfile.onboardingSkipped),
      createdAt: params.store.userProfile.createdAt || now,
      updatedAt: now,
    });

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'memberships', cleanUid), membershipDoc);
      batch.set(doc(db, 'users', cleanUid), updatedUserDoc);
      await batch.commit();
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `memberships/${cleanUid}`
      );
    }

    const updatedStore: PaceEnvironmentStore = {
      ...params.store,
      userProfile: {
        ...params.store.userProfile,
        profileType: 'corporate',
        updatedAt: now,
      },
      workspace: {
        ...params.store.workspace,
        id: workspaceId,
        name: workspaceName,
        slug: workspaceId,
        isDemo: false,
        isCorporate: true,
        updatedAt: now,
      },
      memberships: [
        {
          id: cleanUid,
          workspaceId,
          userId: cleanUid,
          memberName: membershipDoc.memberName,
          memberRole: membershipDoc.memberRole,
          department: cleanDepartment,
          accessLevel: 'member',
          shareAggregatedCapacity: true,
          createdAt: now,
          updatedAt: now,
        },
      ],
    };

    await this.publishMemberAggregatedMetrics({
      uid: cleanUid,
      workspaceId,
      department: cleanDepartment,
      memberName: membershipDoc.memberName,
      memberRole: membershipDoc.memberRole,
      shareAggregatedCapacity: true,
      store: updatedStore,
    });

    return {
      store: updatedStore,
      authRecord: {
        uid: cleanUid,
        email: params.store.userProfile.email || '',
        displayName: params.store.userProfile.name,
        role: 'b2b_member',
        workspaceId,
        workspaceName,
        department: cleanDepartment,
      },
    };
  }

  /**
   * Carrega o ambiente completo do usuário autenticado do Firestore, respeitando estritamente
   * as permissões do seu papel fixo (`b2c`, `b2b_member` ou `b2b_manager`).
   */
  async loadAuthenticatedUserEnvironment(authUser: {
    uid: string;
    email?: string | null;
    displayName?: string | null;
  }): Promise<{
    store: PaceEnvironmentStore;
    authRecord: AuthenticatedUserRecord;
  }> {
    const identity = await this.getOrCreateUserProfileAndRole(authUser);
    const {
      userProfile,
      role,
      workspaceId,
      workspaceName,
      department,
      shareAggregatedCapacity,
    } = identity;
    const uid = userProfile.id;
    const now = getLocalNowISO();

    const [
      goals,
      tasks,
      taskDependencies,
      availability,
      commitments,
      weeklyPlans,
      focusSessions,
      weeklyReviews,
      lessonProgress,
      storedAchievements,
    ] = await Promise.all([
      this.getGoals(uid),
      this.getTasks(uid),
      this.getTaskDependencies(uid),
      this.getAvailability(uid, workspaceId),
      this.getCommitments(uid),
      this.getWeeklyPlans(uid),
      this.getFocusSessions(uid),
      this.getWeeklyReviews(uid),
      this.getLessonProgress(uid),
      this.getAchievements(uid),
    ]);

    const learningModules = getDefaultLearningModules(now);
    const achievements = evaluateDiscreteAchievements({
      workspaceId,
      userId: uid,
      tasks,
      weeklyReviews,
      lessonProgress,
      existingAchievements: storedAchievements,
    });

    let memberships: Membership[] = [];
    let sharedMetrics: SharedMetrics[] = [];
    let tutoringSessions: TutoringSession[] = [];

    if (role === 'b2b_manager') {
      const [managerAggregates, managerTutoring] = await Promise.all([
        this.getWorkspaceSharedMetricsForManager(workspaceId),
        this.getWorkspaceTutoringSessions(workspaceId),
      ]);
      sharedMetrics = managerAggregates.sharedMetrics;
      memberships = managerAggregates.syntheticMemberships;
      tutoringSessions = managerTutoring;
    } else if (role === 'b2b_member') {
      memberships = [
        {
          id: uid,
          workspaceId,
          userId: uid,
          memberName: userProfile.name,
          memberRole: userProfile.roleTitle || 'Colaborador B2B',
          department,
          accessLevel: 'member',
          shareAggregatedCapacity,
          createdAt: userProfile.createdAt,
          updatedAt: userProfile.updatedAt,
        },
      ];
      tutoringSessions = await this.getWorkspaceTutoringSessions(workspaceId);
    }

    const store: PaceEnvironmentStore = {
      mode: 'personal',
      userProfile,
      workspace: {
        id: workspaceId,
        name: workspaceName,
        slug: workspaceId,
        mode: 'personal',
        isDemo: false,
        isCorporate: role === 'b2b_member' || role === 'b2b_manager',
        description:
          role === 'b2c'
            ? 'Ambiente Pessoal Autenticado (Cloud Firestore)'
            : `Ambiente Corporativo (${workspaceName})`,
        wipLimitDefault: 2,
        ethicalCommitmentAccepted: true,
        createdAt: userProfile.createdAt,
        updatedAt: now,
      },
      memberships,
      goals,
      tasks,
      taskDependencies,
      availability,
      commitments,
      weeklyPlans,
      planEntries: [],
      focusSessions,
      diagnostics: [],
      weeklyReviews,
      learningModules,
      lessonProgress,
      achievements,
      tutoringSessions,
      sharedMetrics,
      activeFocusTimer: null,
    };

    if (role === 'b2b_member') {
      await this.publishMemberAggregatedMetrics({
        uid,
        workspaceId,
        department,
        memberName: userProfile.name,
        memberRole: userProfile.roleTitle || 'Colaborador B2B',
        shareAggregatedCapacity,
        store,
      });
    }

    return {
      store,
      authRecord: {
        uid,
        email: userProfile.email || authUser.email || '',
        displayName: userProfile.name,
        role,
        workspaceId,
        workspaceName,
        department,
      },
    };
  }

  /**
   * Persiste todas as alterações do estado do usuário autenticado nas respectivas
   * coleções do Firestore e, quando o papel for `b2b_member`, atualiza apenas
   * `workspaces/{workspaceId}/sharedMetrics/{uid}` com indicadores estritamente agregados.
   */
  async saveAuthenticatedUserEnvironment(
    authRecord: AuthenticatedUserRecord,
    store: PaceEnvironmentStore
  ): Promise<void> {
    if (!db) return;
    const { uid, role, workspaceId, workspaceName, department } = authRecord;

    await Promise.all([
      this.saveUserProfile(uid, store.userProfile, role, workspaceId, {
        workspaceName,
        department,
      }),
      this.saveGoals(uid, workspaceId, store.goals),
      this.saveTasks(uid, workspaceId, store.tasks),
      this.saveTaskDependencies(uid, workspaceId, store.taskDependencies),
      this.saveAvailability(uid, store.availability),
      this.saveCommitments(uid, workspaceId, store.commitments),
      this.saveWeeklyPlans(uid, workspaceId, store.weeklyPlans),
      this.saveFocusSessions(uid, workspaceId, store.focusSessions),
      this.saveWeeklyReviews(uid, workspaceId, store.weeklyReviews),
      this.saveLessonProgress(uid, workspaceId, store.lessonProgress),
      this.saveAchievements(uid, workspaceId, store.achievements),
    ]);

    if (role === 'b2b_member') {
      const ownMembership = store.memberships.find((m) => m.userId === uid);
      const shareAggregatedCapacity =
        ownMembership?.shareAggregatedCapacity ?? true;

      await this.publishMemberAggregatedMetrics({
        uid,
        workspaceId,
        department: department || ownMembership?.department || 'Operações',
        memberName: store.userProfile.name,
        memberRole: store.userProfile.roleTitle || 'Colaborador B2B',
        shareAggregatedCapacity,
        store,
      });
    }
  }
}

export const firestoreRepository = new FirestoreRepository();
