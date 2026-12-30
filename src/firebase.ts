import { checkVersion, storagePath, type Section } from "./portal";
import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  doc,
  getFirestore,
  onSnapshot,
  serverTimestamp,
  runTransaction,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import {
  getAuth,
  setPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

function hasRealValue(value: unknown) {
  if (typeof value !== "string") return false;
  const normalized = value.trim();
  const lower = normalized.toLowerCase();
  if (!normalized) return false;
  if (
    lower.includes("cole_sua") ||
    lower.includes("seu-projeto") ||
    /^"?0+"?$/.test(lower) ||
    lower.includes("000000000000")
  ) {
    return false;
  }
  return ![
    "cole_sua_api_key",
    "seu-projeto",
    "seu-projeto.firebaseapp.com",
    "seu-projeto.appspot.com",
    "000000000000",
    "1:000000000000:web:0000000000000000000000",
  ].includes(normalized);
}

export const isFirebaseConfigured = Boolean(
  hasRealValue(firebaseConfig.apiKey) &&
    hasRealValue(firebaseConfig.authDomain) &&
    hasRealValue(firebaseConfig.projectId) &&
    hasRealValue(firebaseConfig.storageBucket) &&
    hasRealValue(firebaseConfig.messagingSenderId) &&
    hasRealValue(firebaseConfig.appId),
);

export const isFirebaseAuthEnabled =
  isFirebaseConfigured && import.meta.env.VITE_FIREBASE_AUTH_ENABLED === "true";

export const firebaseApp: FirebaseApp | null = isFirebaseConfigured
  ? initializeApp(firebaseConfig)
  : null;

export const firebaseDb: Firestore | null = firebaseApp
  ? getFirestore(firebaseApp)
  : null;

export const firebaseAuth: Auth | null = firebaseApp ? getAuth(firebaseApp) : null;

function sectionRef(section: Section, uid: string) {
  if (!firebaseDb || !isFirebaseAuthEnabled || firebaseAuth?.currentUser?.uid !== uid) {
    throw Error("Esta sessão expirou. Entre novamente.");
  }
  const [collection, key] = storagePath(section, uid);
  return doc(firebaseDb, collection, key);
}

function contentOf(data?: { content?: unknown }) {
  if (!data) return null;
  if (typeof data.content !== "string") throw Error("Formato inválido. Nada foi substituído.");
  return data.content;
}

export function subscribeSection(
  section: Section, uid: string,
  onData: (raw: string | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(sectionRef(section, uid), { includeMetadataChanges: true }, (snapshot) => {
    if (snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return;
    try {
      onData(contentOf(snapshot.data()));
    } catch (error) {
      onError(error instanceof Error ? error : Error("Falha ao ler os dados."));
    }
  }, onError);
}

export async function saveSection(section: Section, uid: string, expected: string | null, content: string) {
  const ref = sectionRef(section, uid);
  await runTransaction(ref.firestore, async (transaction) => {
    const remote = contentOf((await transaction.get(ref)).data());
    if (checkVersion(expected, remote, content)) {
      transaction.set(ref, { content, updatedAt: serverTimestamp() });
    }
  });
}

export async function signInFirebaseUser(email: string, password: string) {
  if (!firebaseAuth || !isFirebaseAuthEnabled) throw new Error("Autenticação não configurada.");
  await setPersistence(firebaseAuth, browserSessionPersistence);
  return signInWithEmailAndPassword(firebaseAuth, email, password);
}

export async function signOutFirebaseUser() {
  if (!firebaseAuth) return;
  await signOut(firebaseAuth);
}

export function subscribeFirebaseAuth(callback: (user: User | null) => void) {
  if (!firebaseAuth) return undefined;
  return onAuthStateChanged(firebaseAuth, callback);
}
