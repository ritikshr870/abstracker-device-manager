import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyCOMaptCUgp5GWJkb4_xX7c0R6IdN9USc0',
  authDomain: 'abs-tracker-gps.firebaseapp.com',
  projectId: 'abs-tracker-gps',
  storageBucket: 'abs-tracker-gps.firebasestorage.app',
  messagingSenderId: '927539383015',
  appId: '1:927539383015:web:6d33577d5508fe8a367042',
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth: Auth = getAuth(app);
auth.useDeviceLanguage();

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  'auth/invalid-phone-number': 'Please enter a valid 10-digit mobile number (or full number with country code).',
  'auth/missing-phone-number': 'Enter your mobile number to receive a verification code.',
  'auth/too-many-requests': 'Too many verification attempts. Please wait a few minutes and try again.',
  'auth/invalid-verification-code': 'Incorrect 6-digit OTP code. Please check the SMS and try again.',
  'auth/code-expired': 'This verification code has expired. Tap Resend OTP to get a new code.',
  'auth/session-expired': 'Your verification session expired. Please request a new OTP.',
  'auth/unauthorized-domain':
    'This domain is not authorized yet. Add it in Firebase Console -> Authentication -> Settings -> Authorized domains.',
  'auth/operation-not-allowed':
    'Phone sign-in is disabled. Enable the Phone provider in Firebase Console -> Authentication -> Sign-in method.',
  'auth/billing-not-enabled':
    'SMS OTP requires Blaze billing or a registered Test Phone Number in Firebase Console (abs-tracker-gps).',
  'auth/quota-exceeded': 'SMS quota exceeded on this Firebase project. Try again later or use a Test Phone Number.',
  'auth/captcha-check-failed': 'Verification challenge failed or expired. Please try sending the code again.',
  'auth/missing-client-identifier': 'Verification check could not initialize. Please reload and try again.',
  'auth/network-request-failed': 'Network error connecting to Firebase Auth. Check internet access and retry.',
};

export function formatFirebaseAuthError(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = String((err as { code?: string }).code || '');
    if (AUTH_ERROR_MESSAGES[code]) return AUTH_ERROR_MESSAGES[code];
    if (code) return `Authentication failed (${code.replace('auth/', '')}).`;
  }
  if (err instanceof Error && err.message) return err.message;
  return 'Authentication failed. Please try again.';
}
