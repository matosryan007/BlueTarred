import {
  collection,
  doc,
  getDocs,
  initializeFirestore,
  limit,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
} from "firebase/firestore";
import { app } from "./firebase";
import type { Entity, Via } from "./ai/translate";

// Offline cache: saves queue up without a connection and sync later.
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});

export interface SavedTurn {
  side: "A" | "B";
  from: string;
  to: string;
  text: string;
  translation: string;
  via: Via | "none";
  ms: number;
}

export interface Conversation {
  id: string;
  langA: string;
  langB: string;
  summary: string;
  entities: Entity[];
  turns: SavedTurn[];
  updatedAt?: Timestamp;
}

const MAX_TURNS = 200;

export const newConversationId = () =>
  doc(collection(db, "_ids")).id; // random id, no write

/** Writes the whole conversation (small doc; one write per turn). */
export async function saveConversation(uid: string, c: Conversation) {
  const ref = doc(db, "users", uid, "conversations", c.id);
  // Don't await the server: with the offline cache this resolves on sync.
  void setDoc(ref, {
    langA: c.langA,
    langB: c.langB,
    summary: c.summary.slice(0, 1000),
    entities: c.entities.slice(0, 20),
    turns: c.turns.slice(-MAX_TURNS),
    updatedAt: serverTimestamp(),
  }).catch((err) => console.warn("Saving conversation failed", err));
}

export async function listConversations(uid: string): Promise<Conversation[]> {
  const snap = await getDocs(
    query(
      collection(db, "users", uid, "conversations"),
      orderBy("updatedAt", "desc"),
      limit(20),
    ),
  );
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Conversation, "id">) }));
}
