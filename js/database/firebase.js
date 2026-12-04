
import {
  ref,
  get,
  set,
  update,
  remove,
  push,
  onValue,
  query,
  orderByChild,
  equalTo
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

import { db } from "./firebase.js";

// 공개 프로필 생성
export async function ensurePublicProfile(user) {
  const profileRef = ref(db, `users/${user.uid}`);
  const snapshot = await get(profileRef);

  if (!snapshot.exists()) return;

  const profile = snapshot.val();

  await set(ref(db, `publicUsers/${user.uid}`), {
    uid: user.uid,
    username: profile.username || user.displayName || "사용자"
  });
}

// 아이디로 사용자 검색
export async function searchUsers(username, myUid) {
  const searchName = username.trim();

  if (!searchName) return [];

  const usersQuery = query(
    ref(db, "publicUsers"),
    orderByChild("username"),
    equalTo(searchName)
  );

  const snapshot = await get(usersQuery);
  const results = [];

  snapshot.forEach(child => {
    const user = child.val();

    if (user.uid !== myUid) {
      results.push(user);
    }
  });

  return results;
}

// 친구 요청 보내기
export async function sendFriendRequest(myUid, myName, targetUid) {
  if (myUid === targetUid) {
    throw new Error("자기 자신에게 친구 요청을 보낼 수 없습니다.");
  }

  const existing = await get(
    ref(db, `friends/${myUid}/${targetUid}`)
  );

  if (existing.exists()) {
    throw new Error("이미 친구인 사용자입니다.");
  }

  const requestRef = ref(
    db,
    `friendRequests/${targetUid}/${myUid}`
  );

  const requestSnapshot = await get(requestRef);

  if (requestSnapshot.exists()) {
    throw new Error("이미 친구 요청을 보냈습니다.");
  }

  await set(requestRef, {
    uid: myUid,
    username: myName,
    createdAt: Date.now()
  });
}

// 받은 친구 요청 수락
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

// 친구 요청 거절
export async function rejectFriendRequest(myUid, senderUid) {
  await remove(
    ref(db, `friendRequests/${myUid}/${senderUid}`)
  );
}

// 친구 삭제
export async function removeFriend(myUid, friendUid) {
  const updates = {};

  updates[`friends/${myUid}/${friendUid}`] = null;
  updates[`friends/${friendUid}/${myUid}`] = null;

  await update(ref(db), updates);
}

// 친구 목록 실시간 감시
export function listenFriends(myUid, callback) {
  return onValue(ref(db, `friends/${myUid}`), snapshot => {
    const friends = [];

    snapshot.forEach(child => {
      friends.push(child.val());
    });

    callback(friends);
  });
}

// 받은 친구 요청 실시간 감시
export function listenFriendRequests(myUid, callback) {
  return onValue(
    ref(db, `friendRequests/${myUid}`),
    snapshot => {
      const requests = [];

      snapshot.forEach(child => {
        requests.push(child.val());
      });

      callback(requests);
    }
  );
}
