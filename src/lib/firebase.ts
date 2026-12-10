import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

export const FIREBASE_PROJECT_ID = 'abstracker-devices';

export const ROOT_ADMIN_EMAILS = ['abstracker@gmail.com', 'shrdevlopers@gmail.com'] as const;

export const firebaseConfig = {
  apiKey: 'AIzaSyDKFx___YKeQ7vsLF_a07b154mqYCKjz88',
  authDomain: 'abstracker-devices.firebaseapp.com',
  projectId: FIREBASE_PROJECT_ID,
  storageBucket: 'abstracker-devices.firebasestorage.app',
  messagingSenderId: '408836832967',
  appId: '1:408836832967:web:f48e706d12b36fb85c08e2',
};

const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth: Auth = getAuth(app);
export const db: Firestore = getFirestore(app);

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
    'Invalid email or password — or this user has not been created yet in Firebase Console (abstracker-devices -> Authentication -> Users).',
  'auth/wrong-password': 'Incorrect password. Please try again or click Forgot?.',
  'auth/user-not-found': 'No account found for this email in abstracker-devices. Add it in Firebase Authentication -> Users.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/user-disabled': 'This account has been disabled in Firebase Authentication.',
  'auth/too-many-requests': 'Too many failed login attempts. Please wait a few minutes before trying again.',
  'auth/operation-not-allowed':
    'Email/Password sign-in is disabled. Enable Email/Password in Firebase Console -> Authentication -> Sign-in method.',
  'auth/network-request-failed': 'Network error reaching Firebase. Check your internet connection.',
  'auth/email-already-in-use': 'An authentication account with this email already exists.',
  'auth/weak-password': 'Password must be at least 6 characters long.',
};

export function formatAuthError(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = String((err as { code?: string }).code || '');
    if (EMAIL_AUTH_ERRORS[code]) return `${EMAIL_AUTH_ERRORS[code]} (${code})`;
    if (code === 'permission-denied') {
      return 'Firestore permission denied. Publish firestore.rules in Firebase Console -> Firestore -> Rules.';
    }
    if (code) return `Authentication error (${code}).`;
  }
  if (err instanceof Error && err.message) return err.message;
  return 'Request failed. Please try again.';
}
