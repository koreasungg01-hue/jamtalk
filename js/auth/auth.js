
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
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const googleProvider = new GoogleAuthProvider();

export async function signup(username, email, password) {
  const credential = await createUserWithEmailAndPassword(
    auth,
    email,
    password
  );

  const user = credential.user;

  await updateProfile(user, {
    displayName: username
  });

  await setDoc(doc(db, "users", user.uid), {
    uid: user.uid,
    username,
    email: user.email,
    photoURL: null,
    provider: "password",
    createdAt: serverTimestamp()
  });

  return user;
}

export async function login(email, password) {
  const credential = await signInWithEmailAndPassword(
    auth,
    email,
    password
  );

  return credential.user;
}

export async function googleLogin() {
  const credential = await signInWithPopup(
    auth,
    googleProvider
  );

  const user = credential.user;
  const userRef = doc(db, "users", user.uid);
  const snapshot = await getDoc(userRef);

  if (!snapshot.exists()) {
    await setDoc(userRef, {
      uid: user.uid,
      username: user.displayName || "잼톡 사용자",
      email: user.email,
      photoURL: user.photoURL || null,
      provider: "google",
      createdAt: serverTimestamp()
    });
  }

  return user;
}

export async function logout() {
  await signOut(auth);
}
