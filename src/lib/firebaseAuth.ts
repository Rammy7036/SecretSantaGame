import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

let initialized = false;

function getFirebaseAuth() {
  if (!initialized) {
    if (getApps().length === 0) {
      initializeApp(firebaseConfig);
    }
    initialized = true;
  }
  return getAuth();
}

export async function signInWithGooglePopup(): Promise<{
  firebaseIdToken: string;
  email: string;
  name: string;
}> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  const result = await signInWithPopup(auth, provider);
  const firebaseIdToken = await result.user.getIdToken();
  return {
    firebaseIdToken,
    email: result.user.email || '',
    name: result.user.displayName || result.user.email?.split('@')[0] || 'Host',
  };
}

export async function signOutFirebase(): Promise<void> {
  try {
    if (getApps().length > 0) {
      await signOut(getAuth());
    }
  } catch {
    // Non-fatal
  }
}
