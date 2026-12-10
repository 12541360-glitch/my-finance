import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  onAuthStateChanged,
  deleteUser
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import { auth } from '../firebase.js';
import { deleteAllUserFirestoreData } from './db.js';
import { resetUserData } from '../state.js';

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function translateAuthError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email 或密碼不正確，請重新確認。';
    case 'auth/email-already-in-use':
      return '此 Email 已註冊，請改用登入。';
    case 'auth/invalid-email':
      return 'Email 格式不正確。';
    case 'auth/weak-password':
      return '密碼強度不足，請至少輸入 6 個字元。';
    case 'auth/popup-closed-by-user':
      return '已取消 Google 登入視窗。';
    case 'auth/popup-blocked':
      return '瀏覽器封鎖了彈出視窗，請允許彈窗後再試一次。';
    case 'auth/unauthorized-domain':
      return '目前網域尚未加入 Firebase Authentication 授權網域，請至 Firebase Console 設定。';
    case 'auth/operation-not-allowed':
      return 'Firebase Console 尚未啟用此登入方式（請確認 Google 與 Email/密碼登入皆已開啟）。';
    case 'auth/requires-recent-login':
      return '基於安全考量，刪除帳號前請先登出並重新登入，再執行刪除。';
    case 'auth/network-request-failed':
      return '網路連線失敗，請檢查網路狀態。';
    default:
      return err?.message || '登入驗證失敗，請稍後再試。';
  }
}

export async function loginWithGoogle() {
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err) {
    if (err?.code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function loginWithEmail(email, password) {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function registerWithEmail(email, password, displayName) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const name = (displayName || '').trim();
  if (name) {
    await updateProfile(cred.user, { displayName: name });
  }
  return cred;
}

export async function logoutUser() {
  await signOut(auth);
  resetUserData();
}

export async function deleteAccountAndData() {
  const user = auth.currentUser;
  if (!user) throw new Error('尚未登入');
  const uid = user.uid;
  // 先清除 Firestore 中 users/{uid} 的所有資料，再刪除 Auth 帳號
  await deleteAllUserFirestoreData(uid);
  await deleteUser(user);
  resetUserData();
}

export function observeAuth(callback) {
  return onAuthStateChanged(auth, callback);
}
