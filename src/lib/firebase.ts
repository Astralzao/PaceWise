import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';

export interface PacewiseFirebaseEnvConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId?: string;
}

/**
 * Lê as variáveis de ambiente VITE_FIREBASE_* (usadas na Vercel/produção).
 * Caso não estejam definidas no ambiente, retorna null para ativar
 * o fallback seguro para o Modo Apresentação (localStorage).
 */
function resolveFirebaseConfig(): {
  config: PacewiseFirebaseEnvConfig | null;
  source: 'vite_env' | 'none';
} {
  const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const envAuthDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
  const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  const envStorageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim();
  const envMessagingSenderId =
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim();
  const envAppId = import.meta.env.VITE_FIREBASE_APP_ID?.trim();
  const envDatabaseId =
    import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID?.trim();

  if (
    envApiKey &&
    envAuthDomain &&
    envProjectId &&
    envStorageBucket &&
    envMessagingSenderId &&
    envAppId &&
    !envApiKey.includes('SUA_API_KEY_AQUI')
  ) {
    return {
      config: {
        apiKey: envApiKey,
        authDomain: envAuthDomain,
        projectId: envProjectId,
        storageBucket: envStorageBucket,
        messagingSenderId: envMessagingSenderId,
        appId: envAppId,
        firestoreDatabaseId: envDatabaseId || undefined,
      },
      source: 'vite_env',
    };
  }

  return { config: null, source: 'none' };
}

const resolved = resolveFirebaseConfig();

export const isFirebaseConfigured: boolean = resolved.config !== null;
export const firebaseConfigSource = resolved.source;

let firebaseAppInstance: FirebaseApp | null = null;
let firebaseAuthInstance: Auth | null = null;
let firestoreDbInstance: Firestore | null = null;

if (resolved.config) {
  try {
    firebaseAppInstance =
      getApps().length > 0 ? getApps()[0] : initializeApp(resolved.config);
    firebaseAuthInstance = getAuth(firebaseAppInstance);
    firestoreDbInstance = resolved.config.firestoreDatabaseId
      ? getFirestore(firebaseAppInstance, resolved.config.firestoreDatabaseId)
      : getFirestore(firebaseAppInstance);
  } catch (err) {
    console.warn(
      'Pacewise: Falha ao inicializar Firebase SDK. Ativando fallback seguro para Modo Apresentação.',
      err
    );
    firebaseAppInstance = null;
    firebaseAuthInstance = null;
    firestoreDbInstance = null;
  }
}

export const app = firebaseAppInstance;
export const auth = firebaseAuthInstance;
export const db = firestoreDbInstance;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function signInWithGooglePopup(): Promise<User> {
  if (!auth) {
    throw new Error(
      'Firebase Authentication não está configurado neste ambiente. Utilize o Modo Apresentação.'
    );
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<User> {
  if (!auth) {
    throw new Error(
      'Firebase Authentication não está configurado neste ambiente. Utilize o Modo Apresentação.'
    );
  }
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function registerWithEmailPassword(
  name: string,
  email: string,
  password: string
): Promise<User> {
  if (!auth) {
    throw new Error(
      'Firebase Authentication não está configurado neste ambiente. Utilize o Modo Apresentação.'
    );
  }
  const result = await createUserWithEmailAndPassword(
    auth,
    email.trim(),
    password
  );
  if (name.trim()) {
    await updateProfile(result.user, { displayName: name.trim() });
  }
  return result.user;
}

export async function signOutFirebaseUser(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export function subscribeToFirebaseAuth(
  callback: (user: User | null) => void
): () => void {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}
