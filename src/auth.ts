import {
  getAuth,
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  signInAnonymously,
  signInWithCredential,
  signOut,
  type User,
} from "firebase/auth";
import { app } from "./firebase";

export const auth = getAuth(app);

/** Every visitor gets an anonymous account so they can save conversations. */
export function watchUser(onChange: (user: User | null) => void) {
  onAuthStateChanged(auth, (user) => {
    onChange(user);
    if (!user) {
      signInAnonymously(auth).catch((err) =>
        console.warn(
          "Anonymous sign-in failed. Enable it in Firebase console > Authentication > Sign-in method.",
          err,
        ),
      );
    }
  });
}

/**
 * Upgrades the anonymous account to Google, keeping its saved conversations.
 * If that Google account already exists, signs into it instead.
 */
export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  const user = auth.currentUser;
  if (!user || !user.isAnonymous) return;
  try {
    await linkWithPopup(user, provider);
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "auth/credential-already-in-use") {
      const cred = GoogleAuthProvider.credentialFromError(
        err as Parameters<typeof GoogleAuthProvider.credentialFromError>[0],
      );
      if (cred) await signInWithCredential(auth, cred);
    } else {
      throw err;
    }
  }
}

export const signOutUser = () => signOut(auth);
