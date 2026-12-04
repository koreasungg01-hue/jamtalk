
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
let latestMessage = "아직 메시지가 없습니다.";
let emojiOpen = false;

const emojis = [
  "😀","😃","😄","😁","😆","😅","😂",
  "🤣","🥹","😊","😎","😍","🥰","😘",
  "😋","😜","🤔","🤗","😭","😡","🥳",
  "😴","🤯","😇","🙄","😏","👍","👎",
  "👏","🙌","🙏","💪","❤️","💙","💜",
  "💛","💚","🧡","💖","💕","💯","🔥",
  "✨","⭐","🎉","🎂","🎁","🌈","☀️",
  "🌙","☕","🍕","🍔","🍟","🍗","🍰",
  "⚾","🎮","🎧","🚀","🐶","🐱","🐻"
];

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function errorText(error) {
  const messages = {
    "auth/email-already-in-use": "이미 가입된 이메일입니다.",
    "auth/invalid-email": "이메일 주소를 확인해 주세요.",
    "auth/weak-password": "비밀번호가 너무 짧습니다.",
    "auth/invalid-credential": "이메일 또는 비밀번호가 올바르지 않습니다.",
    "auth/unauthorized-domain": "Firebase 승인 도메인을 확인해 주세요.",
    "auth/popup-closed-by-user": "Google 로그인 창이 닫혔습니다."
  };

  return messages[error.code] || error.message || "오류가 발생했습니다.";
}

// 로그인 / 회원가입
function showLogin() {
  screen.innerHTML = `
    <div class="auth-page">
      <div class="auth-card">
        <div class="auth-logo">잼톡!</div>
        <div class="auth-subtitle">
          친구들과 이어지는 즐거운 대화,<br>
          지금 잼톡에서 시작해 보세요.
        </div>

        <div class="auth-title" id="formTitle">로그인</div>

        <div id="nameArea" hidden>
          <input id="username" class="auth-input"
            placeholder="닉네임" maxlength="30">
        </div>

        <input id="email" class="auth-input"
          type="email" placeholder="이메일">

        <input id="password" class="auth-input"
          type="password" placeholder="비밀번호">

        <button id="submitButton" class="primary-button">
          로그인
        </button>

        <button id="googleButton" class="google-button">
          G　Google로 계속하기
        </button>

        <div id="switchButton" class="auth-switch">
          계정이 없으신가요? 회원가입
        </div>

        <div id="error" class="auth-error"></div>
      </div>
    </div>
  `;

  let isSignup = false;

  const title = document.getElementById("formTitle");
  const nameArea = document.getElementById("nameArea");
  const submit = document.getElementById("submitButton");
  const switchButton = document.getElementById("switchButton");
  const error = document.getElementById("error");

  switchButton.onclick = () => {
    isSignup = !isSignup;
    title.textContent = isSignup ? "회원가입" : "로그인";
    nameArea.hidden = !isSignup;
    submit.textContent = isSignup ? "계정 만들기" : "로그인";
    switchButton.textContent = isSignup
      ? "이미 계정이 있으신가요? 로그인"
      : "계정이 없으신가요? 회원가입";
    error.textContent = "";
  };

  submit.onclick = async () => {
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const username = document.getElementById("username").value.trim();

    error.textContent = "";

    try {
      submit.disabled = true;

      if (isSignup) {
        if (!username) throw new Error("닉네임을 입력해 주세요.");
        await signup(username, email, password);
      } else {
        await login(email, password);
      }
    } catch (err) {
      error.textContent = errorText(err);
    } finally {
      submit.disabled = false;
    }
  };

  document.getElementById("googleButton").onclick = async () => {
    error.textContent = "";

    try {
      await googleLogin();
    } catch (err) {
      error.textContent = errorText(err);
    }
  };
}

// 메신저 기본 화면
function showMessenger(user) {
  if (stopMessages) {
    stopMessages();
    stopMessages = null;
  }

  latestMessage = "아직 메시지가 없습니다.";

  screen.innerHTML = `
    <div class="messenger" id="messenger">

      <aside class="rail">
        <div class="rail-logo">잼</div>

        <button class="rail-button active" data-tab="chats"
          title="채팅">💬</button>

        <button class="rail-button" data-tab="friends"
          title="친구">👥</button>

        <div class="rail-bottom">
          <button class="rail-button" data-tab="settings"
            title="설정">⚙️</button>
        </div>
      </aside>

      <aside class="chat-sidebar">
        <div class="sidebar-top">
          <div class="sidebar-heading">
            <h1 id="sidebarTitle">채팅</h1>
            <button class="sidebar-add" id="addButton">＋</button>
          </div>

          <div class="search-box">
            🔎
            <input id="searchInput" placeholder="채팅 검색">
          </div>
        </div>

        <div class="sidebar-section">채팅</div>

        <div class="chat-list" id="chatList">
          <div class="chat-list-item active" id="globalRoom">
            <div class="avatar">🌐</div>
            <div class="chat-preview">
              <div class="chat-preview-top">
                <div class="chat-preview-name">전체 채팅방</div>
                <div class="chat-preview-time">실시간</div>
              </div>
              <div class="chat-preview-message" id="lastPreview">
                아직 메시지가 없습니다.
              </div>
            </div>
          </div>
        </div>
      </aside>

      <main class="chat-main">
        <header class="chat-header">
          <div class="chat-header-person">
            <div class="avatar">🌐</div>
            <div>
              <div class="chat-header-name" id="roomTitle">
                전체 채팅방
              </div>
              <div class="chat-header-status">
                잼톡 공용 대화 공간
              </div>
            </div>
          </div>

          <div class="chat-header-actions">
            <button class="header-action" title="검색"
              id="headerSearch">🔎</button>
            <button class="header-action" title="정보"
              id="infoButton">ⓘ</button>
          </div>
        </header>

        <section class="messages-area" id="messages">
          <div class="empty-state">
            <div class="empty-icon">💬</div>
            대화를 불러오는 중입니다.
          </div>
        </section>

        <div class="composer-wrap">
          <form class="composer" id="sendForm">
            <button type="button" class="composer-button"
              id="emojiButton" title="이모티콘">😊</button>

            <input id="messageInput"
              placeholder="메시지를 입력하세요..."
              maxlength="500" autocomplete="off">

            <button type="submit" class="send-button"
              title="전송">➤</button>
          </form>
        </div>

        <div class="emoji-panel" id="emojiPanel" hidden>
          <div class="emoji-title">이모티콘</div>
          <div class="emoji-grid" id="emojiGrid"></div>
        </div>
      </main>

    </div>
  `;

  setupMessenger(user);
}

// 메신저 이벤트
function setupMessenger(user) {
  const messenger = document.getElementById("messenger");
  const messages = document.getElementById("messages");
  const input = document.getElementById("messageInput");
  const emojiPanel = document.getElementById("emojiPanel");
  const emojiGrid = document.getElementById("emojiGrid");

  // 이모티콘 버튼
  emojiGrid.innerHTML = emojis.map((emoji, index) =>
    `<button class="emoji-item" type="button"
      data-emoji-index="${index}">${emoji}</button>`
  ).join("");

  emojiGrid.onclick = event => {
    const button = event.target.closest("[data-emoji-index]");
    if (!button) return;

    input.value += emojis[Number(button.dataset.emojiIndex)];
    input.focus();
  };

  document.getElementById("emojiButton").onclick = () => {
    emojiOpen = !emojiOpen;
    emojiPanel.hidden = !emojiOpen;
  };

  // 모바일에서 채팅 목록 열기
  document.getElementById("globalRoom").onclick = () => {
    messenger.classList.add("mobile-chat-open");
  };

  // 메뉴
  document.querySelectorAll(".rail-button").forEach(button => {
    button.onclick = () => {
      document.querySelectorAll(".rail-button")
        .forEach(item => item.classList.remove("active"));

      button.classList.add("active");

      const tab = button.dataset.tab;

      if (tab === "settings") {
        showSettings(user);
      } else if (tab === "friends") {
        showNotice("친구 기능은 다음 업데이트에서 추가할 예정입니다.");
      } else {
        showMessenger(user);
      }
    };
  });

  // 검색
  document.getElementById("searchInput").oninput = event => {
    const value = event.target.value.toLowerCase();

    document.getElementById("globalRoom").style.display =
      "전체 채팅방".toLowerCase().includes(value) ? "flex" : "none";
  };

  document.getElementById("headerSearch").onclick = () => {
    document.getElementById("searchInput").focus();
  };

  document.getElementById("addButton").onclick = () => {
    showNotice("새 채팅 기능은 친구 기능과 함께 추가할 예정입니다.");
  };

  document.getElementById("infoButton").onclick = () => {
    showNotice("현재 잼톡 전체 사용자들이 이용하는 공용 채팅방입니다.");
  };

  // 메시지 수신
  const messagesQuery = query(
    ref(db, "messages"),
    orderByChild("createdAt"),
    limitToLast(100)
  );

  stopMessages = onChildAdded(messagesQuery, snapshot => {
    const message = snapshot.val();
    if (!message) return;

    const empty = messages.querySelector(".empty-state");
    if (empty) empty.remove();

    latestMessage = message.text || "";
    document.getElementById("lastPreview").textContent = latestMessage;

    const isMine = message.uid === user.uid;
    const date = message.createdAt
      ? new Date(message.createdAt)
      : new Date();

    const time = date.toLocaleTimeString("ko-KR", {
      hour: "2-digit",
      minute: "2-digit"
    });

    const row = document.createElement("div");
    row.className = "message-row" + (isMine ? " mine" : "");

    const avatar = document.createElement("div");
    avatar.className = "message-avatar";
    avatar.textContent = "🙂";

    const content = document.createElement("div");
    content.className = "message-content";

    const name = document.createElement("div");
    name.className = "message-name";
    name.textContent = message.name || "사용자";

    const bubble = document.createElement("div");
    bubble.className = "message-bubble";
    bubble.textContent = message.text || "";

    const meta = document.createElement("div");
    meta.className = "message-meta";
    meta.textContent = time;

    content.append(name, bubble, meta);
    row.append(avatar, content);
    messages.appendChild(row);

    messages.scrollTop = messages.scrollHeight;
  });

  // 메시지 전송
  document.getElementById("sendForm").onsubmit = async event => {
    event.preventDefault();

    const text = input.value.trim();
    if (!text) return;

    const sendButton = event.submitter;
    sendButton.disabled = true;

    try {
      const messageRef = push(ref(db, "messages"));

      await set(messageRef, {
        uid: user.uid,
        name: user.displayName || "사용자",
        text,
        createdAt: serverTimestamp()
      });

      input.value = "";
      emojiPanel.hidden = true;
      emojiOpen = false;
      input.focus();

    } catch (error) {
      alert("메시지 전송 실패: " + errorText(error));
    } finally {
      sendButton.disabled = false;
    }
  };
}

// 설정 화면
function showSettings(user) {
  const messenger = document.getElementById("messenger");
  const main = messenger.querySelector(".chat-main");

  main.innerHTML = `
    <header class="chat-header">
      <div class="chat-header-name">설정</div>
    </header>

    <div class="settings-panel">
      <div class="avatar large">🙂</div>
      <h2>${escapeHTML(user.displayName || "잼톡 사용자")}</h2>
      <div style="color:#929daf;font-size:13px">
        ${escapeHTML(user.email || "")}
      </div>

      <div class="settings-card">
        <strong>계정</strong>
        <p style="color:#929daf;font-size:13px">
          잼톡 계정으로 로그인되어 있습니다.
        </p>
        <button class="primary-button" id="settingsLogout">
          로그아웃
        </button>
      </div>

      <div class="settings-card">
        <strong>JamTalk</strong>
        <p style="color:#929daf;font-size:13px">
          잼톡 v0.4 · 실시간 채팅
        </p>
      </div>
    </div>
  `;

  document.getElementById("settingsLogout").onclick = async () => {
    try {
      await logout();
    } catch (error) {
      alert(errorText(error));
    }
  };
}

function showNotice(message) {
  const existing = document.getElementById("jamNotice");
  if (existing) existing.remove();

  const notice = document.createElement("div");
  notice.id = "jamNotice";
  notice.textContent = message;

  Object.assign(notice.style, {
    position: "fixed",
    left: "50%",
    bottom: "28px",
    transform: "translateX(-50%)",
    padding: "14px 20px",
    borderRadius: "14px",
    color: "white",
    background: "#26364c",
    boxShadow: "0 8px 30px #0002",
    zIndex: "1000",
    fontSize: "13px",
    animation: "rise .25s ease"
  });

  document.body.appendChild(notice);
  setTimeout(() => notice.remove(), 2600);
}

// 로그인 상태 감지
onAuthStateChanged(auth, user => {
  if (stopMessages) {
    stopMessages();
    stopMessages = null;
  }

  currentUser = user;
  emojiOpen = false;

  if (user) {
    showMessenger(user);
  } else {
    showLogin();
  }
});
