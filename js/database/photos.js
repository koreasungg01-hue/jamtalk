
import {
  ref,
  get,
  set,
  update,
  push,
  remove,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

import { db } from "./firebase.js";

const MAX_DAILY_UPLOADS = 50;
const ORIGINAL_MAX_BYTES = 200 * 1024;
const THUMB_MAX_BYTES = 20 * 1024;
const PHOTO_LIFETIME = 7 * 24 * 60 * 60 * 1000;

function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("사진을 읽지 못했습니다."));
    reader.readAsDataURL(file);
  });
}

function canvasToBlob(canvas, quality) {
  return new Promise(resolve => {
    canvas.toBlob(resolve, "image/jpeg", quality);
  });
}

async function compressImage(file, maxBytes) {
  if (!file || !file.type.startsWith("image/")) {
    throw new Error("이미지 파일만 업로드할 수 있습니다.");
  }

  if (file.type === "image/svg+xml") {
    throw new Error("SVG 파일은 업로드할 수 없습니다.");
  }

  const source = await fileToDataURL(file);
  const image = new Image();

  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error("이미지를 열 수 없습니다."));
    image.src = source;
  });

  const canvas = document.createElement("canvas");
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));

  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));

  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  let quality = 0.82;
  let blob = await canvasToBlob(canvas, quality);

  while (blob && blob.size > maxBytes && quality > 0.25) {
    quality -= 0.1;
    blob = await canvasToBlob(canvas, quality);
  }

  while (blob && blob.size > maxBytes &&
         canvas.width > 240 && canvas.height > 240) {
    canvas.width = Math.round(canvas.width * 0.8);
    canvas.height = Math.round(canvas.height * 0.8);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    blob = await canvasToBlob(canvas, 0.55);
  }

  if (!blob || blob.size > maxBytes) {
    throw new Error("사진 용량을 줄이지 못했습니다. 더 작은 사진을 선택해주세요.");
  }

  return blob;
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("사진 변환에 실패했습니다."));
    reader.readAsDataURL(blob);
  });
}

function getDayKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export async function uploadChatPhoto(roomId, user, file) {
  if (!roomId || !user?.uid) {
    throw new Error("로그인이 필요합니다.");
  }

  const dayKey = getDayKey();
  const countRef = ref(db, `photoUploads/${user.uid}/${dayKey}`);
  const countSnapshot = await get(countRef);
  const currentCount = Number(countSnapshot.val() || 0);

  if (currentCount >= MAX_DAILY_UPLOADS) {
    throw new Error("오늘 사진 업로드 한도인 50개를 모두 사용했습니다.");
  }

  const roomSnapshot = await get(ref(db, `chatRooms/${roomId}`));

  if (!roomSnapshot.exists() ||
      !roomSnapshot.val()?.members?.[user.uid]) {
    throw new Error("이 채팅방에 사진을 보낼 수 없습니다.");
  }

  const originalBlob = await compressImage(file, ORIGINAL_MAX_BYTES);
  const thumbnailBlob = await compressImage(file, THUMB_MAX_BYTES);

  const original = await blobToDataURL(originalBlob);
  const thumbnail = await blobToDataURL(thumbnailBlob);

  const now = Date.now();
  const photoRef = push(ref(db, `chatRooms/${roomId}/messages`));

  const updates = {};

  updates[`chatRooms/${roomId}/messages/${photoRef.key}`] = {
    type: "photo",
    uid: user.uid,
    name: user.displayName || user.email?.split("@")[0] || "사용자",
    original,
    thumbnail,
    createdAt: now,
    expiresAt: now + PHOTO_LIFETIME
  };

  updates[`chatRooms/${roomId}/lastMessage`] = "📷 사진";
  updates[`chatRooms/${roomId}/lastMessageAt`] = now;
  updates[`photoUploads/${user.uid}/${dayKey}`] = currentCount + 1;

  await update(ref(db), updates);

  return photoRef.key;
}

export async function uploadProfilePhoto(user, file) {
  if (!user?.uid) throw new Error("로그인이 필요합니다.");

  const blob = await compressImage(file, 100 * 1024);
  const photo = await blobToDataURL(blob);

  await update(ref(db, `publicUsers/${user.uid}`), {
    photo,
    photoUpdatedAt: Date.now()
  });

  return photo;
}

export async function expirePhotoOriginals(roomId) {
  const messagesRef = ref(db, `chatRooms/${roomId}/messages`);
  const snapshot = await get(messagesRef);

  if (!snapshot.exists()) return;

  const now = Date.now();
  const updates = {};

  snapshot.forEach(child => {
    const message = child.val();

    if (
      message?.type === "photo" &&
      message.original &&
      Number(message.expiresAt) <= now
    ) {
      updates[`${child.key}/original`] = null;
      updates[`${child.key}/expired`] = true;
    }
  });

  if (Object.keys(updates).length) {
    await update(messagesRef, updates);
  }
}
