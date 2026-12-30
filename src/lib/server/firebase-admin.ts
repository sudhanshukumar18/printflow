import { initializeApp, getApps, getApp, cert, App } from "firebase-admin/app";
import { getFirestore, Firestore } from "firebase-admin/firestore";
import { getAuth, Auth } from "firebase-admin/auth";
import { getStorage, Storage } from "firebase-admin/storage";

function formatPrivateKey(key?: string): string | undefined {
  if (!key) return undefined;
  let formatted = key.trim().replace(/^["']|["']$/g, "");
  formatted = formatted.replace(/\\\\n/g, "\n").replace(/\\n/g, "\n").replace(/\r/g, "");
  return formatted.trim();
}

function resolveServiceAccountConfig(): {
  projectId?: string;
  clientEmail?: string;
  privateKey?: string;
} {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const cleaned = rawJson.replace(/^['"]|['"]$/g, "");
      const parsed = JSON.parse(cleaned) as {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        return {
          projectId: parsed.project_id,
          clientEmail: parsed.client_email,
          privateKey: formatPrivateKey(parsed.private_key),
        };
      }
    } catch {
      // Ignore malformed JSON and fall back to individual env variables
    }
  }

  return {
    projectId: process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: formatPrivateKey(process.env.FIREBASE_PRIVATE_KEY),
  };
}

let adminApp: App | null = null;
let adminDb: Firestore | null = null;
let adminAuth: Auth | null = null;
let adminStorage: Storage | null = null;

const { projectId, clientEmail, privateKey } = resolveServiceAccountConfig();

const isConfigured = Boolean(
  projectId &&
  clientEmail &&
  !clientEmail.startsWith("demo@") &&
  privateKey &&
  privateKey.includes("BEGIN PRIVATE KEY")
);

export function getFirebaseAdminApp(): App | null {
  if (adminApp) return adminApp;

  if (getApps().length > 0) {
    adminApp = getApp();
    return adminApp;
  }

  if (!isConfigured) {
    return null;
  }

  try {
    adminApp = initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    });
    return adminApp;
  } catch (err) {
    console.error("[Firebase Admin] Initialization failed:", err);
    return null;
  }
}

export function getAdminDb(): Firestore | null {
  if (adminDb) return adminDb;
  const app = getFirebaseAdminApp();
  if (!app) return null;
  adminDb = getFirestore(app);
  try {
    adminDb.settings({ ignoreUndefinedProperties: true });
  } catch {
    // Settings may already be locked on hot reload
  }
  return adminDb;
}

export function getAdminAuth(): Auth | null {
  if (adminAuth) return adminAuth;
  const app = getFirebaseAdminApp();
  if (!app) return null;
  adminAuth = getAuth(app);
  return adminAuth;
}

export function getAdminStorage(): Storage | null {
  if (adminStorage) return adminStorage;
  const app = getFirebaseAdminApp();
  if (!app) return null;
  adminStorage = getStorage(app);
  return adminStorage;
}

export { isConfigured as isFirebaseAdminConfigured };
