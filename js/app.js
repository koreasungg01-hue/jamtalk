
import { auth } from "./database/firebase.js";

import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  signup,
  login,
  googleLogin,
  logout
} from "./auth/auth.js";

const screen = document.querySelector("#screen");
const topActions = document.querySelector("#topActions");

let currentChat = "친구";

let messages = {
  "친구": [
    { text: "안녕! 잼톡에 온 걸 환영해!", mine: false },
    { text: "잼톡 개발이 시작됐어!", mine: false }
  ],
  "개발팀": [
    { text: "잼톡 개발팀 대화방입니다.", mine: false }
  ]
};

function showError(error) {
  const messages = {
    "auth/email-already-in-use": "이미 사용 중인 이메일입니다.",
    "auth/invalid-email": "이메일 형식이 올바르지 않습니다.",
    "auth/weak-password": "비밀번호를 더 안전하게 설정해 주세요.",
    "auth/invalid-credential": "이메일 또는 비밀번호가 올바르지 않습니다.",
    "auth/popup-closed-by-user": "Google 로그인이 취소됐습니다.",
    "auth/unauthorized-domain": "Firebase에서 이 도메인을 허용해야 합니다.",
    "permission-denied": "데이터베이스 접근 권한이 없습니다."
  };

  alert(messages[error.code] || error.message || "오류가 발생했습니다.");
}

function renderLogin() {
  screen.innerHTML = `
    <div class="auth-layout">
      <div class="auth-card">
        <div class="auth-title">잼톡에 오신 것을 환영합니다!</div>
        <div class="auth-description">
          친구들과 자유롭게 대화해 보세요.
        </div>

        <form id="loginForm">
          <div class="field">
            <label>이메일</label>
            <input id="loginId" type="email"
              required placeholder="이메일 주소">
          </div>

          <div class="field">
            <label>비밀번호</label>
            <input id="loginPassword" type="password"
              required placeholder="비밀번호">
          </div>

          <button class="primary-btn" id="loginSubmit">
            로그인
          </button>
        </form>

        <button class="google-btn" id="googleLogin">
          Google로 로그인
        </button>

        <div class="auth-links">
          <button class="text-btn" id="signupLink">
            회원가입
          </button>
        </div>
      </div>
    </div>
  `;

  document.querySelector("#loginForm").onsubmit = async event => {
    event.preventDefault();

    const button = document.querySelector("#loginSubmit");
    button.disabled = true;
    button.textContent = "로그인 중...";

    try {
      await login(
        document.querySelector("#loginId").value.trim(),
        document.querySelector("#loginPassword").value
      );
    } catch (error) {
      showError(error);
      button.disabled = false;
      button.textContent = "로그인";
    }
  };

  document.querySelector("#googleLogin").onclick = async () => {
    try {
      await googleLogin();
    } catch (error) {
      showError(error);
    }
  };

  document.querySelector("#signupLink").onclick = renderSignup;
}

function renderSignup() {
  screen.innerHTML = `
    <div class="auth-layout">
      <div class="auth-card">
        <div class="auth-title">회원가입</div>
        <div class="auth-description">
          새로운 잼톡 계정을 만들어 보세요.
        </div>

        <form id="signupForm">
          <div class="field">
            <label>사용자 아이디</label>
            <input id="signupUsername"
              required minlength="2" maxlength="20"
              placeholder="사용할 아이디">
          </div>

          <div class="field">
            <label>이메일</label>
            <input id="signupEmail"
              type="email" required placeholder="이메일 주소">
          </div>

          <div class="field">
            <label>비밀번호</label>
            <input id="signupPassword"
              type="password" required minlength="8"
              placeholder="8자 이상">
          </div>

          <button class="primary-btn" id="signupSubmit">
            가입하기
          </button>
        </form>

        <div class="auth-links">
          <button class="text-btn" id="loginLink">
            로그인으로 돌아가기
          </button>
        </div>
      </div>
    </div>
  `;

  document.querySelector("#signupForm").onsubmit = async event => {
    event.preventDefault();

    const username = document.querySelector("#signupUsername").value.trim();
    const email = document.querySelector("#signupEmail").value.trim();
    const password = document.querySelector("#signupPassword").value;

    const button = document.querySelector("#signupSubmit");

    if (username.length < 2) {
      alert("아이디는 2글자 이상이어야 합니다.");
      return;
    }

    button.disabled = true;
    button.textContent = "가입 중...";

    try {
      await signup(username, email, password);
    } catch (error) {
      showError(error);
      button.disabled = false;
      button.textContent = "가입하기";
    }
  };

  document.querySelector("#loginLink").onclick = renderLogin;
}

function renderChat(user) {
  screen.innerHTML = `
    <div class="chat-layout">
      <aside class="sidebar">
        <div class="sidebar-title">잼톡 채팅</div>
        <input class="search" placeholder="채팅 검색">

        <div class="section-label">대화 목록</div>

        <div id="chatList">
          ${["친구", "개발팀"].map(name => `
            <div class="chat-item ${currentChat === name ? "active" : ""}"
                 data-name="${name}">
              <div class="avatar">${escapeHTML(name[0])}</div>
              <div class="chat-info">
                <div class="chat-name">${escapeHTML(name)}</div>
                <div class="chat-preview">대화를 시작해 보세요.</div>
              </div>
            </div>
          `).join("")}
        </div>
      </aside>

      <section class="chat-main">
        <div class="chat-header">
          ${escapeHTML(currentChat)}
        </div>

        <div class="messages" id="messages"></div>

        <form class="message-input" id="messageForm">
          <input id="messageText"
            placeholder="메시지를 입력하세요..."
            autocomplete="off">
          <button class="send-btn">전송</button>
        </form>
      </section>
    </div>
  `;

  document.querySelectorAll(".chat-item").forEach(item => {
    item.onclick = () => {
      currentChat = item.dataset.name;
      renderChat(user);
    };
  });

  document.querySelector("#messageForm").onsubmit = event => {
    event.preventDefault();

    const input = document.querySelector("#messageText");
    const text = input.value.trim();

    if (!text) return;

    messages[currentChat].push({
      text,
      mine: true
    });

    renderMessages();
    input.value = "";
  };

  renderMessages();

  topActions.innerHTML = `
    <span class="online-dot"></span>
    <span>${escapeHTML(user.displayName || user.email || "사용자")}</span>
    <button id="logoutButton" class="text-btn">로그아웃</button>
  `;

  document.querySelector("#logoutButton").onclick = async () => {
    try {
      await logout();
    } catch (error) {
      showError(error);
    }
  };
}

function renderMessages() {
  const container = document.querySelector("#messages");
  if (!container) return;

  container.innerHTML = messages[currentChat].map(message => `
    <div class="message ${message.mine ? "mine" : ""}">
      ${escapeHTML(message.text)}
    </div>
  `).join("");

  container.scrollTop = container.scrollHeight;
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

onAuthStateChanged(auth, user => {
  if (user) {
    renderChat(user);
  } else {
    topActions.innerHTML = `
      <span class="online-dot"></span>
      <span>잼톡</span>
    `;
    renderLogin();
  }
});
