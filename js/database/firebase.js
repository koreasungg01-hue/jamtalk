
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

const firebaseConfig = {
  apiKey: "여기에 기존 Firebase API 키",
  authDomain: "jamtalk-f5331.firebaseapp.com",
  databaseURL: "https://jamtalk-f5331-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "jamtalk-f5331",
  storageBucket: "jamtalk-f5331.firebasestorage.app",
  messagingSenderId: "16470694945",
  appId: "1:16470694945:web:4eeb68bff1d5bcf04e1760"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getDatabase(app);

export default app;


import {
  ref,
  get,
  set,
  update,
  remove,
  onValue,
  query,
  orderByChild,
  equalTo
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

import { db } from "./firebase.js";

export async function ensurePublicProfile(user) {
  const snapshot = await get(ref(db, `users/${user.uid}`));

  if (!snapshot.exists()) return;

  const profile = snapshot.val();

  await set(ref(db, `publicUsers/${user.uid}`), {
    uid: user.uid,
    username: profile.username || user.displayName || "사용자"
  });
}

export async function searchUsers(username, myUid) {
  const usersQuery = query(
    ref(db, "publicUsers"),
    orderByChild("username"),
    equalTo(username.trim())
  );

  const snapshot = await get(usersQuery);
  const results = [];

  snapshot.forEach(child => {
    const user = child.val();

    if (user.uid !== myUid) results.push(user);
  });

  return results;
}

export async function sendFriendRequest(myUid, myName, targetUid) {
  if (myUid === targetUid) {
    throw new Error("자기 자신에게 요청할 수 없습니다.");
  }

  const existing = await get(
    ref(db, `friends/${myUid}/${targetUid}`)
  );

  if (existing.exists()) {
    throw new Error("이미 친구입니다.");
  }

  const requestRef = ref(
    db,
    `friendRequests/${targetUid}/${myUid}`
  );

  const requestSnapshot = await get(requestRef);

  if (requestSnapshot.exists()) {
    throw new Error("이미 요청을 보냈습니다.");
  }

  await set(requestRef, {
    uid: myUid,
    username: myName,
    createdAt: Date.now()
  });
}

export async function acceptFriendRequest(myUid, myName, sender) {
  const updates = {};

  updates[`friends/${myUid}/${sender.uid}`] = {
    uid: sender.uid,
    username: sender.username,
    addedAt: Date.now()
  };

  updates[`friends/${sender.uid}/${myUid}`] = {
    uid: myUid,
    username: myName,
    addedAt: Date.now()
  };

  updates[`friendRequests/${myUid}/${sender.uid}`] = null;

  await update(ref(db), updates);
}

export async function rejectFriendRequest(myUid, senderUid) {
  await remove(ref(db, `friendRequests/${myUid}/${senderUid}`));
}

export async function removeFriend(myUid, friendUid) {
  const updates = {};

  updates[`friends/${myUid}/${friendUid}`] = null;
  updates[`friends/${friendUid}/${myUid}`] = null;

  await update(ref(db), updates);
}

export function listenFriends(myUid, callback) {
  return onValue(ref(db, `friends/${myUid}`), snapshot => {
    const result = [];

    snapshot.forEach(child => {
      result.push(child.val());
    });

    callback(result);
  });
}

export function listenFriendRequests(myUid, callback) {
  return onValue(ref(db, `friendRequests/${myUid}`), snapshot => {
    const result = [];

    snapshot.forEach(child => {
      result.push(child.val());
    });

    callback(result);
  });
}
