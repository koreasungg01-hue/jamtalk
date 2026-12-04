import { auth, db } from "../database/firebase.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  updateProfile
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  ref,
  set,
  get,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

// 이메일 회원가입
export async function signup(username, email, password) {
  const result = await createUserWithEmailAndPassword(
    auth,
    email,
    password
  );

  const user = result.user;

  await updateProfile(user, {
    displayName: username
  });

  await set(ref(db, `users/${user.uid}`), {
    uid: user.uid,
    username: username,
    email: email,
    createdAt: Date.now()
  });

  return user;
}

// 이메일 로그인
export async function login(email, password) {
  const result = await signInWithEmailAndPassword(
    auth,
    email,
    password
  );

  return result.user;
}

// 구글 로그인
export async function googleLogin() {
  const provider = new GoogleAuthProvider();

  const result = await signInWithPopup(auth, provider);
  const user = result.user;

  const userRef = ref(db, `users/${user.uid}`);
  const snapshot = await get(userRef);

  if (!snapshot.exists()) {
    await set(userRef, {
      uid: user.uid,
      username: user.displayName || "사용자",
      email: user.email,
      createdAt: Date.now()
    });
  }

  return user;
}

// 로그아웃
export async function logout() {
  await signOut(auth);
}
