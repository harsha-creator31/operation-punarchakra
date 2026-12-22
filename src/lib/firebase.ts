import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory Gmail + Password admin session token (never persisted in localStorage)
let memoryAdminToken: string | null = null;
let memoryAdminEmail: string | null = null;
const listeners = new Set<() => void>();

export function setAdminSession(token: string | null, email: string | null) {
  memoryAdminToken = token;
  memoryAdminEmail = email;
  listeners.forEach((fn) => fn());
}

export function getAdminSession(): { token: string | null; email: string | null } {
  return { token: memoryAdminToken, email: memoryAdminEmail };
}

export function subscribeAdminSession(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);

export const logOut = async () => {
  setAdminSession(null, null);
  await signOut(auth).catch(() => undefined);
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (memoryAdminToken) {
    headers.set('Authorization', `Bearer ${memoryAdminToken}`);
  } else {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user) {
      throw new Error('Please sign in as admin to continue.');
    }
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
