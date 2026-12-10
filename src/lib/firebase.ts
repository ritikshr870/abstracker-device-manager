import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getDatabase, type Database } from 'firebase/database';

export const FIREBASE_PROJECT_ID = 'abstracker-devices';

export const ROOT_ADMIN_EMAILS = ['abstracker@gmail.com', 'shrdevlopers@gmail.com'] as const;

export const firebaseConfig = {
  apiKey: 'AIzaSyDKFx___YKeQ7vsLF_a07b154mqYCKjz88',
  authDomain: 'abstracker-devices.firebaseapp.com',
  databaseURL: 'https://abstracker-devices-default-rtdb.firebaseio.com',
  projectId: FIREBASE_PROJECT_ID,
  storageBucket: 'abstracker-devices.firebasestorage.app',
  messagingSenderId: '408836832967',
  appId: '1:408836832967:web:f48e706d12b36fb85c08e2',
};

const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth: Auth = getAuth(app);
export const db: Firestore = getFirestore(app);
export const rtdb: Database = getDatabase(app);

/**
 * Secondary Firebase App instance used exclusively by Admins to provision new
 * employee/team logins without signing out the active Admin session.
 */
export function getSecondaryAuth(): Auth {
  const name = 'admin-user-provisioning';
  const existing = getApps().find((a) => a.name === name);
  const secondaryApp = existing ?? initializeApp(firebaseConfig, name);
  return getAuth(secondaryApp);
}

export function isRootAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const norm = email.trim().toLowerCase();
  return ROOT_ADMIN_EMAILS.includes(norm as (typeof ROOT_ADMIN_EMAILS)[number]);
}

const EMAIL_AUTH_ERRORS: Record<string, string> = {
  'auth/invalid-credential':
    'Invalid email or password, or account not provisioned yet.',
  'auth/wrong-password': 'Incorrect password. Try again or use Forgot?.',
  'auth/user-not-found': 'No portal account found for this email.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/user-disabled': 'This portal account has been disabled.',
  'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
  'auth/operation-not-allowed':
    'Email sign-in is disabled for this workspace.',
  'auth/network-request-failed': 'Network error. Check your internet connection.',
  'auth/email-already-in-use': 'An account with this email already exists.',
  'auth/weak-password': 'Password must be at least 6 characters long.',
};

export function formatAuthError(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = String((err as { code?: string }).code || '');
    if (EMAIL_AUTH_ERRORS[code]) return `${EMAIL_AUTH_ERRORS[code]} (${code})`;
    if (code === 'permission-denied') {
      return 'Database permission pending. Publish updated security rules in portal settings.';
    }
    if (code) return `Request error (${code}).`;
  }
  if (err instanceof Error && err.message) return err.message;
  return 'Request failed. Please try again.';
}
