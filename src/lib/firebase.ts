import { initializeApp, getApps, getApp } from "firebase/app";
import type { Analytics } from "firebase/analytics";
import { getFirestore } from "firebase/firestore";
import { getAuth, type Auth } from "firebase/auth";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyDN8TFKYqZF9nzD2Sj252IQs6ov0-g--MY",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "printflow-31f9a.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "printflow-31f9a",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "printflow-31f9a.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "245181810606",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:245181810606:web:337553e6213e3d697f2a3f",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "G-CYW9XF4GLH",
};

// Initialize Firebase (safely reuse existing instance on Next.js fast-refresh / re-renders)
export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize Cloud Firestore, Auth, and Cloud Storage
export const db = getFirestore(app);
export const auth: Auth | null = typeof window !== "undefined" ? getAuth(app) : null;
export const storage = getStorage(app);

// Defer Firebase Analytics until browser idle so it never blocks first paint
let analytics: Analytics | null = null;
if (typeof window !== "undefined") {
  const initAnalyticsIdle = () => {
    void import("firebase/analytics")
      .then(async ({ getAnalytics, isSupported }) => {
        if (await isSupported()) {
          analytics = getAnalytics(app);
        }
      })
      .catch(() => {});
  };
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(initAnalyticsIdle, { timeout: 4000 });
  } else {
    setTimeout(initAnalyticsIdle, 2500);
  }
}

export { analytics };
export default app;
