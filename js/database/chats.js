
import {
  ref,
  get,
  set,
  update,
  push,
  onValue,
  query,
  orderByChild,
  limitToLast,
  onChildAdded,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

import { db } from "./firebase.js";

// 1:1 채팅방 또는 그룹 채팅방 생성
export async function createChatRoom(myUid, selectedFriends, roomName = "") {
  if (!myUid) throw new Error("로그인이 필요합니다.");
  if (!Array.isArray(selectedFriends) || selectedFriends.length === 0) {
    throw new Error("친구를 선택해주세요.");
  }

  const uniqueFriends = [
    ...new Map(selectedFriends.map(f => [f.uid, f])).values()
  ].filter(f => f.uid !== myUid);

  if (uniqueFriends.length === 0) {
    throw new Error("친구를 선택해주세요.");
  }

  const members = [myUid, ...uniqueFriends.map(f => f.uid)];

  // 1:1 채팅은 두 UID를 정렬해 고유한 방 ID를 사용
  if (uniqueFriends.length === 1) {
    const roomId = members.slice().sort().join("_");
    const roomRef = ref(db, `chatRooms/${roomId}`);
    const existing = await get(roomRef);

    if (!existing.exists()) {
      const friend = uniqueFriends[0];

      const room = {
        id: roomId,
        type: "direct",
        name: friend.username || "친구",
        members: {
          [myUid]: true,
          [friend.uid]: true
        },
        createdBy: myUid,
        createdAt: Date.now(),
        lastMessage: "",
        lastMessageAt: Date.now()
      };

      const updates = {};
      updates[`chatRooms/${roomId}`] = room;

      for (const uid of members) {
        updates[`userChats/${uid}/${roomId}`] = {
          roomId,
          type: "direct",
          name: uid === myUid
            ? friend.username || "친구"
            : "친구",
          updatedAt: Date.now()
        };
      }

      await update(ref(db), updates);
    } else {
      // 기존 방이 있으면 현재 사용자 목록에 연결
      const room = existing.val();

      if (!room.members?.[myUid] || !room.members?.[uniqueFriends[0].uid]) {
        throw new Error("기존 채팅방 정보가 올바르지 않습니다.");
      }

      await set(ref(db, `userChats/${myUid}/${roomId}`), {
        roomId,
        type: "direct",
        name: uniqueFriends[0].username || "친구",
        updatedAt: Date.now()
      });
    }

    return roomId;
  }

  // 그룹 채팅
  const roomRef = push(ref(db, "chatRooms"));
  const roomId = roomRef.key;
  const name = roomName.trim() || "그룹 채팅";

  const memberObject = {};
  members.forEach(uid => {
    memberObject[uid] = true;
  });

  const updates = {};

  updates[`chatRooms/${roomId}`] = {
    id: roomId,
    type: "group",
    name,
    members: memberObject,
    createdBy: myUid,
    createdAt: Date.now(),
    lastMessage: "",
    lastMessageAt: Date.now()
  };

  for (const uid of members) {
    updates[`userChats/${uid}/${roomId}`] = {
      roomId,
      type: "group",
      name,
      updatedAt: Date.now()
    };
  }

  await update(ref(db), updates);

  return roomId;
}

// 내 채팅방 목록 실시간 감시
export function listenMyChatRooms(uid, callback) {
  return onValue(ref(db, `userChats/${uid}`), async snapshot => {
    const entries = [];

    snapshot.forEach(child => {
      entries.push(child.val());
    });

    const rooms = [];

    for (const entry of entries) {
      if (!entry.roomId) continue;

      const roomSnapshot = await get(
        ref(db, `chatRooms/${entry.roomId}`)
      );

      if (roomSnapshot.exists()) {
        rooms.push(roomSnapshot.val());
      }
    }

    rooms.sort(
      (a, b) => (b.lastMessageAt || b.createdAt || 0) -
                (a.lastMessageAt || a.createdAt || 0)
    );

    callback(rooms);
  });
}

// 특정 채팅방 메시지 실시간 감시
export function listenRoomMessages(roomId, callback) {
  const messagesQuery = query(
    ref(db, `chatRooms/${roomId}/messages`),
    orderByChild("createdAt"),
    limitToLast(100)
  );

  return onChildAdded(messagesQuery, snapshot => {
    callback(snapshot.val());
  });
}

// 메시지 전송
export async function sendRoomMessage(roomId, user, text) {
  const message = text.trim();

  if (!message) return;

  const roomRef = ref(db, `chatRooms/${roomId}`);
  const roomSnapshot = await get(roomRef);

  if (!roomSnapshot.exists()) {
    throw new Error("채팅방을 찾을 수 없습니다.");
  }

  const room = roomSnapshot.val();

  if (!room.members?.[user.uid]) {
    throw new Error("이 채팅방에 참여할 수 없습니다.");
  }

  const messageRef = push(
    ref(db, `chatRooms/${roomId}/messages`)
  );

  const updates = {};

  updates[`chatRooms/${roomId}/messages/${messageRef.key}`] = {
    uid: user.uid,
    name: user.displayName || user.email?.split("@")[0] || "사용자",
    text: message,
    createdAt: Date.now()
  };

  updates[`chatRooms/${roomId}/lastMessage`] = message;
  updates[`chatRooms/${roomId}/lastMessageAt`] = Date.now();

  await update(ref(db), updates);
}
