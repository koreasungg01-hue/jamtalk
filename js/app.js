
const screen = document.querySelector("#screen");

let currentPage = "login";
let currentChat = "친구";
let messages = {
  "친구": [
    { text: "안녕! 잼톡에 온 걸 환영해!", mine: false },
    { text: "아직 개발 초기 버전이야.", mine: false }
  ],
  "개발팀": [
    { text: "잼톡 개발 시작!", mine: false }
  ]
};

function renderLogin() {
  currentPage = "login";

  screen.innerHTML = `
    <div class="auth-layout">
      <div class="auth-card">
        <div class="auth-title">잼톡에 오신 것을 환영합니다!</div>
        <div class="auth-description">
          친구들과 자유롭게 대화해 보세요.
        </div>

        <form id="loginForm">
          <div class="field">
            <label>이메일 또는 아이디</label>
            <input id="loginId" required
              placeholder="이메일 또는 아이디">
          </div>

          <div class="field">
            <label>비밀번호</label>
            <input id="loginPassword" type="password"
              required placeholder="비밀번호">
          </div>

          <button class="primary-btn">로그인</button>
        </form>

        <button class="google-btn" id="googleLogin">
          Google로 로그인
        </button>

        <div class="auth-links">
          <button class="text-btn" id="signupLink">
            회원가입
          </button>
          <span>계정 찾기</span>
        </div>
      </div>
    </div>
  `;

  document.querySelector("#loginForm").addEventListener(
    "submit", event => {
      event.preventDefault();
      alert("로그인은 아직 Firebase 연결 전입니다.");
    }
  );

  document.querySelector("#googleLogin").onclick = () => {
    alert("Google 로그인은 Firebase 연결 후 사용할 수 있습니다.");
  };

  document.querySelector("#signupLink").onclick = renderSignup;
}

function renderSignup() {
  currentPage = "signup";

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
            <input required placeholder="사용할 아이디">
          </div>

          <div class="field">
            <label>이메일</label>
            <input type="email" required placeholder="이메일 주소">
          </div>

          <div class="field">
            <label>비밀번호</label>
            <input type="password" required minlength="8"
              placeholder="8자 이상 비밀번호">
          </div>

          <button class="primary-btn">가입하기</button>
        </form>

        <div class="auth-links">
          <button class="text-btn" id="loginLink">
            로그인으로 돌아가기
          </button>
        </div>
      </div>
    </div>
  `;

  document.querySelector("#signupForm").onsubmit = event => {
    event.preventDefault();
    alert("회원가입은 아직 Firebase 연결 전입니다.");
  };

  document.querySelector("#loginLink").onclick = renderLogin;
}

function renderChat() {
  currentPage = "chat";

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
              <div class="avatar">${name[0]}</div>
              <div class="chat-info">
                <div class="chat-name">${name}</div>
                <div class="chat-preview">대화를 시작해 보세요.</div>
              </div>
            </div>
          `).join("")}
        </div>
      </aside>

      <section class="chat-main">
        <div class="chat-header">
          ${currentChat}
        </div>

        <div class="messages" id="messages"></div>

        <form class="message-input" id="messageForm">
          <input id="messageText" placeholder="메시지를 입력하세요..."
                 autocomplete="off">
          <button class="send-btn">전송</button>
        </form>
      </section>
    </div>
  `;

  document.querySelectorAll(".chat-item").forEach(item => {
    item.onclick = () => {
      currentChat = item.dataset.name;
      renderChat();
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
}

function renderMessages() {
  const container = document.querySelector("#messages");

  container.innerHTML = messages[currentChat].map(message => `
    <div class="message ${message.mine ? "mine" : ""}">
      ${escapeHTML(message.text)}
    </div>
  `).join("");

  container.scrollTop = container.scrollHeight;
}

function escapeHTML(value) {
  return value.replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

renderLogin();
