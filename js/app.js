
import { auth, db } from "./database/firebase.js";

import {
  login,
  signup,
  googleLogin,
  logout
} from "./auth/auth.js";

import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  ref,
  push,
  set,
  query,
  orderByChild,
  limitToLast,
  onChildAdded,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

const screen = document.getElementById("screen");

let stopMessages = null;
let currentUser = null;

// ------------------------------
// 디자인
// ------------------------------

const style = document.createElement("style");

style.textContent = `
* {
  box-sizing: border-box;
}

body {
  margin: 0;
  background: #f3f6fc;
  color: #202b3c;
  font-family: Arial, sans-serif;
}

button, input {
  font: inherit;
}

.jam-container {
  width: 100%;
  max-width: 480px;
  margin: 45px auto;
  padding: 24px;
}

.jam-logo {
  color: #2878f0;
  font-size: 30px;
  font-weight: 800;
  margin-bottom: 8px;
}

.jam-subtitle {
  color: #8793a5;
  margin-bottom: 28px;
}

.jam-card {
  background: white;
  border-radius: 20px;
  padding: 25px;
  box-shadow: 0 8px 35px rgba(30, 60, 100, .07);
}

.jam-card h2 {
  margin-top: 0;
}

.jam-input {
  width: 100%;
  padding: 14px;
  border: 1px solid #dce4ef;
  border-radius: 11px;
  margin: 7px 0;
  outline: none;
}

.jam-input:focus {
  border-color: #2878f0;
}

.jam-button {
  width: 100%;
  padding: 14px;
  border: none;
  border-radius: 11px;
  background: #2878f0;
  color: white;
  font-weight: bold;
  cursor: pointer;
  margin-top: 10px;
}

.jam-button:hover {
  background: #1554b8;
}

.jam-google {
  background: white;
  color: #333;
  border: 1px solid #dce4ef;
}

.jam-switch {
  text-align: center;
  color: #2878f0;
  cursor: pointer;
  margin-top: 20px;
}

.jam-error {
  color: #e04444;
  font-size: 13px;
  margin-top: 10px;
  line-height: 1.5;
}

.jam-chat {
  max-width: 850px;
  height: min(780px, calc(100dvh - 30px));
  margin: 15px auto;
  background: white;
  border-radius: 20px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  box-shadow: 0 8px 35px rgba(30, 60, 100, .08);
}

.jam-chat-header {
  background: white;
  padding: 18px 22px;
  border-bottom: 1px solid #edf0f5;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.jam-chat-title {
  color: #2878f0;
  font-size: 23px;
  font-weight: 800;
}

.jam-chat-user {
  font-size: 13px;
  color: #8290a3;
  margin-top: 4px;
}

.jam-logout {
  border: 1px solid #e2e8f0;
  background: white;
  border-radius: 9px;
  padding: 9px 13px;
  cursor: pointer;
}

.jam-room-info {
  padding: 13px 20px;
  background: #f7f9fd;
  border-bottom: 1px solid #edf0f5;
  font-size: 14px;
  font-weight: bold;
}

.jam-messages {
  flex: 1;
  overflow-y: auto;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 13px;
  background: #f8faff;
}

.jam-message {
  max-width: 80%;
  align-self: flex-start;
}

.jam-message.mine {
  align-self: flex-end;
}

.jam-message-name {
  font-size: 12px;
  color: #7d8ba0;
  margin: 0 0 5px 4px;
}

.jam-message.mine .jam-message-name {
  text-align: right;
}

.jam-bubble {
  background: white;
  border: 1px solid #edf0f5;
  border-radius: 5px 15px 15px 15px;
  padding: 11px 14px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.jam-message.mine .jam-bubble {
  background: #2878f0;
  color: white;
  border: none;
  border-radius: 15px 5px 15px 15px;
}

.jam-time {
  font-size: 10px;
  color: #9aa5b5;
  margin-top: 4px;
}

.jam-message.mine .jam-time {
  text-align: right;
}

.jam-send-area {
  display: flex;
  gap: 9px;
  padding: 15px;
  border-top: 1px solid #edf0f5;
  background: white;
}

.jam-send-input {
  flex: 1;
  min-width: 0;
  border: 1px solid #dce4ef;
  border-radius: 12px;
  padding: 13px;
  outline: none;
}

.jam-send-input:focus {
  border-color: #2878f0;
}

.jam-send-button {
  border: none;
  border-radius: 12px;
  padding: 0 21px;
  background: #2878f0;
  color: white;
  font-weight: bold;
  cursor: pointer;
}

.jam-empty {
  text-align: center;
  color: #9aa5b5;
  margin: auto;
  line-height: 1.8;
}

@media (max-width: 600px) {
  .jam-container {
    margin: 20px auto;
    padding: 15px;
  }

  .jam-chat {
    height: 100dvh;
    margin: 0;
    border-radius: 0;
  }

  .jam-message {
    max-width: 88%;
  }
}
`;

document.head.appendChild(style);

// ------------------------------
// 로그인 화면
// ------------------------------

function showLogin() {
  screen.innerHTML = `
    <div class="jam-container">
      <div class="jam-logo">잼톡!</div>
      <div class="jam-subtitle">친구들과 편하게 대화하는 공간</div>

      <div class="jam-card">
        <h2 id="formTitle">로그인</h2>

        <div id="nameArea" style="display:none">
          <input
            id="username"
            class="jam-input"
            placeholder="닉네임"
            maxlength="30"
          >
        </div>

        <input
          id="email"
          class="jam-input"
          type="email"
          placeholder="이메일"
        >

        <input
          id="password"
          class="jam-input"
          type="password"
          placeholder="비밀번호"
        >

        <button class="jam-button" id="submitButton">
          로그인
        </button>

        <button class="jam-button jam-google" id="googleButton">
          Google로 로그인
        </button>

        <div class="jam-switch" id="switchButton">
          계정이 없으신가요? 회원가입
        </div>

        <div class="jam-error" id="error"></div>
      </div>
    </div>
  `;

  let isSignup = false;

  const title = document.getElementById("formTitle");
  const nameArea = document.getElementById("nameArea");
  const submitButton = document.getElementById("submitButton");
  const switchButton = document.getElementById("switchButton");
  const error = document.getElementById("error");

  switchButton.onclick = () => {
    isSignup = !isSignup;

    title.textContent = isSignup ? "회원가입" : "로그인";
    nameArea.style.display = isSignup ? "block" : "none";

    submitButton.textContent = isSignup ? "회원가입" : "로그인";

    switchButton.textContent = isSignup
      ? "이미 계정이 있으신가요? 로그인"
      : "계정이 없으신가요? 회원가입";

    error.textContent = "";
  };

  submitButton.onclick = async () => {
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const username = document.getElementById("username").value.trim();

    error.textContent = "";

    try {
      submitButton.disabled = true;

      if (isSignup) {
        if (!username) {
          throw new Error("닉네임을 입력해 주세요.");
        }

        await signup(username, email, password);
      } else {
        await login(email, password);
      }
    } catch (err) {
      error.textContent = getErrorMessage(err);
    } finally {
      submitButton.disabled = false;
    }
  };

  document.getElementById("googleButton").onclick = async () => {
    error.textContent = "";

    try {
      await googleLogin();
    } catch (err) {
      error.textContent = getErrorMessage(err);
    }
  };
}

// ------------------------------
// 채팅 화면
// ------------------------------

function showChat(user) {
  screen.innerHTML = `
    <div class="jam-chat">

      <header class="jam-chat-header">
        <div>
          <div class="jam-chat-title">잼톡!</div>
          <div class="jam-chat-user">
            ${escapeHTML(user.displayName || user.email || "사용자")}로 로그인
          </div>
        </div>

        <button class="jam-logout" id="logoutButton">
          로그아웃
        </button>
      </header>

      <div class="jam-room-info">
        🌐 전체 채팅방
      </div>

      <div class="jam-messages" id="messages">
        <div class="jam-empty">
          채팅 기록을 불러오는 중...
        </div>
      </div>

      <form class="jam-send-area" id="sendForm">
        <input
          id="messageInput"
          class="jam-send-input"
          placeholder="메시지를 입력하세요..."
          maxlength="500"
          autocomplete="off"
        >

        <button class="jam-send-button" type="submit">
          전송
        </button>
      </form>

    </div>
  `;

  document.getElementById("logoutButton").onclick = async () => {
    try {
      await logout();
    } catch (err) {
      alert(getErrorMessage(err));
    }
  };

  const messagesElement = document.getElementById("messages");
  const sendForm = document.getElementById("sendForm");
  const messageInput = document.getElementById("messageInput");

  // 메시지 수신
  const messagesQuery = query(
    ref(db, "messages"),
    orderByChild("createdAt"),
    limitToLast(100)
  );

  stopMessages = onChildAdded(messagesQuery, (snapshot) => {
    const message = snapshot.val();

    if (!message) return;

    const empty = messagesElement.querySelector(".jam-empty");
    if (empty) empty.remove();

    const isMine = message.uid === user.uid;

    const messageElement = document.createElement("div");

    messageElement.className =
      "jam-message" + (isMine ? " mine" : "");

    const date = message.createdAt
      ? new Date(message.createdAt)
      : new Date();

    const time = date.toLocaleTimeString("ko-KR", {
      hour: "2-digit",
      minute: "2-digit"
    });

    messageElement.innerHTML = `
      <div class="jam-message-name"></div>
      <div class="jam-bubble"></div>
      <div class="jam-time"></div>
    `;

    messageElement.querySelector(".jam-message-name").textContent =
      message.name || "사용자";

    messageElement.querySelector(".jam-bubble").textContent =
      message.text || "";

    messageElement.querySelector(".jam-time").textContent = time;

    messagesElement.appendChild(messageElement);
    messagesElement.scrollTop = messagesElement.scrollHeight;
  });

  // 메시지 전송
  sendForm.onsubmit = async (event) => {
    event.preventDefault();

    const text = messageInput.value.trim();

    if (!text) return;

    if (text.length > 500) {
      alert("메시지는 500자까지 보낼 수 있어요.");
      return;
    }

    const button = sendForm.querySelector("button");
    button.disabled = true;

    try {
      const newMessage = push(ref(db, "messages"));

      await set(newMessage, {
        uid: user.uid,
        name: user.displayName || "사용자",
        text: text,
        createdAt: serverTimestamp()
      });

      messageInput.value = "";
      messageInput.focus();

    } catch (err) {
      alert("메시지 전송 실패: " + getErrorMessage(err));
    } finally {
      button.disabled = false;
    }
  };
}

// ------------------------------
// 오류 메시지
// ------------------------------

function getErrorMessage(error) {
  const code = error.code || "";

  const messages = {
    "auth/email-already-in-use": "이미 가입된 이메일입니다.",
    "auth/invalid-email": "이메일 주소를 확인해 주세요.",
    "auth/weak-password": "비밀번호가 너무 짧습니다.",
    "auth/invalid-credential": "이메일 또는 비밀번호가 올바르지 않습니다.",
    "auth/popup-closed-by-user": "Google 로그인 창이 닫혔습니다.",
    "auth/unauthorized-domain": "Firebase 승인 도메인을 확인해 주세요.",
    "PERMISSION_DENIED": "데이터베이스 접근 권한이 없습니다."
  };

  return messages[code] || error.message || "알 수 없는 오류가 발생했습니다.";
}

// ------------------------------
// HTML 안전 처리
// ------------------------------

function escapeHTML(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

// ------------------------------
// 로그인 상태 감지
// ------------------------------

onAuthStateChanged(auth, (user) => {
  if (stopMessages) {
    stopMessages();
    stopMessages = null;
  }

  currentUser = user;

  if (user) {
    showChat(user);
  } else {
    showLogin();
  }
});
