import { initializeApp } from "firebase/app";
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
} from "firebase/app-check";

// Web app config for project buildhybridai-mr007 (not secret; safe to commit).
const firebaseConfig = {
  apiKey: "AIzaSyCinY9ABVhxnz517uEwtbuyvB8EnYUGc2o",
  authDomain: "buildhybridai-mr007.firebaseapp.com",
  projectId: "buildhybridai-mr007",
  storageBucket: "buildhybridai-mr007.firebasestorage.app",
  messagingSenderId: "300693938063",
  appId: "1:300693938063:web:5f83b7e0efd01de342b5fa",
  measurementId: "G-DPZ1N4TD4N",
};

const RECAPTCHA_SITE_KEY = "6LduCzQuAAAAADIbDRvQ7mNUs0-fTnD_6_NOvTQH";

export const app = initializeApp(firebaseConfig);

// App Check is required by Firebase AI Logic.
// In dev, use the debug provider: a stable token from .env.local, or `true`
// to have the SDK print a fresh token to the console for you to register.
if (import.meta.env.DEV) {
  if (!import.meta.env.VITE_APPCHECK_DEBUG_TOKEN) {
    console.warn(
      "VITE_APPCHECK_DEBUG_TOKEN not found in .env.local (check it has no BOM and restart `npm run dev`). " +
        "Using a fresh debug token instead: register the one printed below in Firebase console > App Check, or cloud calls fail with 403.",
    );
  }
  (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean })
    .FIREBASE_APPCHECK_DEBUG_TOKEN =
    import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
}

const provider =
  import.meta.env.VITE_RECAPTCHA_PROVIDER === "enterprise"
    ? new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY)
    : new ReCaptchaV3Provider(RECAPTCHA_SITE_KEY);

export const appCheck = initializeAppCheck(app, {
  provider,
  isTokenAutoRefreshEnabled: true,
});
