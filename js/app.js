import { auth, db } from "./database/firebase.js";

import {
  login,
  signup,
  googleLogin,
  logout
} from "./auth/auth.js";

import {
  ensurePublicProfile,
  searchUsers,
  sendFriendRequest,
  acceptFriendRequest,
  rejectFriendRequest,
  removeFriend,
  listenFriends,
  listenFriendRequests
} from "./database/friends.js";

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

let currentUser = null;
let currentPage = "chat";
let friends = [];
let friendRequests = [];

let stopFriendsListener = null;
let stopRequestsListener = null;
let stopMessagesListener = null;

// -------------------------------------
// 공통 함수
// -------------------------------------

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function showError(message) {
  alert(message);
}

function stopListeners() {
  if (stopFriendsListener) stopFriendsListener();
  if (stopRequestsListener) stopRequestsListener();
  if (stopMessagesListener) stopMessagesListener();

  stopFriendsListener = null;
  stopRequestsListener = null;
  stopMessagesListener = null;
}

function getMyName() {
  return currentUser?.displayName ||
    currentUser?.email?.split("@")[0] ||
    "사용자";
}

function isSmallScreen() {
  return window.matchMedia("(max-width: 900px)").matches;
}

function openMobileChat() {
  document.querySelector(".messenger")
    ?.classList.add("mobile-chat-open");
}

function closeMobileChat() {
  document.querySelector(".messenger")
    ?.classList.remove("mobile-chat-open");
}

// -------------------------------------
// 로그인 / 회원가입
// -------------------------------------

function showAuthPage(mode = "login") {
  const isSignup = mode === "signup";

  screen.innerHTML = `
    <div class="auth-container">
      <div class="auth-card">

        <div class="auth-logo">💬</div>

        <h1>잼톡!</h1>

        <p class="auth-subtitle">
          ${isSignup
            ? "잼톡의 새 계정을 만들어보세요."
            : "친구들과 편하게 대화하세요."}
        </p>

        <form id="authForm">

          ${isSignup ? `
            <input
              id="username"
              type="text"
              placeholder="사용할 닉네임"
              maxlength="20"
              required
            >
          ` : ""}

          <input
            id="email"
            type="email"
            placeholder="이메일"
            required
          >

          <input
            id="password"
            type="password"
            placeholder="비밀번호"
            required
          >

          <p id="authError" class="error-message"></p>

          <button type="submit" class="primary-button">
            ${isSignup ? "회원가입" : "로그인"}
          </button>

        </form>

        <button id="googleButton" class="google-button">
          Google로 계속하기
        </button>

        <button id="switchButton" class="text-button">
          ${isSignup
            ? "이미 계정이 있나요? 로그인"
            : "계정이 없나요? 회원가입"}
        </button>

      </div>
    </div>
  `;

  document.getElementById("switchButton").onclick = () => {
    showAuthPage(isSignup ? "login" : "signup");
  };

  document.getElementById("googleButton").onclick = async () => {
    const errorBox = document.getElementById("authError");

    try {
      errorBox.textContent = "";
      await googleLogin();
    } catch (error) {
      errorBox.textContent = error.message;
    }
  };

  document.getElementById("authForm").onsubmit = async event => {
    event.preventDefault();

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const errorBox = document.getElementById("authError");
    const submitButton = event.submitter;

    errorBox.textContent = "";
    submitButton.disabled = true;
    submitButton.textContent = "처리 중...";

    try {
      if (isSignup) {
        const username =
          document.getElementById("username").value.trim();

        if (!username) {
          throw new Error("닉네임을 입력해주세요.");
        }

        await signup(username, email, password);
      } else {
        await login(email, password);
      }
    } catch (error) {
      errorBox.textContent = error.message;
      submitButton.disabled = false;
      submitButton.textContent = isSignup ? "회원가입" : "로그인";
    }
  };
}

// -------------------------------------
// 메신저 기본 화면
// -------------------------------------

function showMessenger() {
  currentPage = "chat";

  screen.innerHTML = `
    <div class="messenger">

      <aside class="rail">

        <div class="rail-logo">J</div>

        <button class="rail-button active"
          id="chatTab" title="채팅">
          💬
        </button>

        <button class="rail-button"
          id="friendsTab" title="친구">
          👥
        </button>

        <button class="rail-button"
          id="settingsTab" title="설정">
          ⚙️
        </button>

        <div class="rail-bottom">
          <button class="rail-button"
            id="logoutButton" title="로그아웃">
            ↪
          </button>
        </div>

      </aside>

      <aside class="chat-sidebar">

        <div class="sidebar-header">
          <h2 id="sidebarTitle">채팅</h2>
          <button id="addButton" class="icon-button">＋</button>
        </div>

        <div class="sidebar-search">
          <input id="searchInput" placeholder="검색">
        </div>

        <div id="chatList" class="chat-list">

          <button class="chat-list-item active" id="globalRoom">

            <div class="avatar">🌐</div>

            <div class="chat-list-info">
              <strong>전체 채팅</strong>
              <span id="lastPreview">모두와 대화하기</span>
            </div>

          </button>

        </div>

      </aside>

      <main class="chat-main">

        <header class="chat-header">

          <div class="chat-header-title">

            <button
              id="mobileBackButton"
              class="mobile-back-button"
              title="채팅 목록으로"
            >←</button>

            <div>
              <h2 id="roomTitle">전체 채팅</h2>
              <span>잼톡 공개 채팅방</span>
            </div>

          </div>

          <div class="header-actions">
            <button id="headerSearch" class="icon-button">⌕</button>
            <button id="infoButton" class="icon-button">ⓘ</button>
          </div>

        </header>

        <div id="pageContent" class="messages-area">
          <div id="messages"></div>
        </div>

        <form id="sendForm" class="composer">

          <button type="button" id="emojiButton">😊</button>

          <input
            id="messageInput"
            placeholder="메시지를 입력하세요..."
            maxlength="500"
            autocomplete="off"
          >

          <button type="submit" class="send-button">
            전송
          </button>

        </form>

        <div id="emojiPanel" class="emoji-panel" hidden>
          <div id="emojiGrid"></div>
        </div>

      </main>

    </div>
  `;

  document.getElementById("chatTab").onclick = showMessenger;
  document.getElementById("friendsTab").onclick = showFriendsPage;
  document.getElementById("settingsTab").onclick = showSettings;
  document.getElementById("logoutButton").onclick = handleLogout;

  document.getElementById("globalRoom").onclick = () => {
    openMobileChat();
    showMessenger();
  };

  document.getElementById("mobileBackButton").onclick = () => {
    closeMobileChat();
  };

  document.getElementById("addButton").onclick = showFriendSearch;

  document.getElementById("headerSearch").onclick = () => {
    document.getElementById("searchInput")?.focus();
  };

  document.getElementById("infoButton").onclick = () => {
    alert("잼톡 공개 채팅방입니다.");
  };

  // 작은 화면에서는 채팅 목록을 먼저 표시
  if (isSmallScreen()) {
    closeMobileChat();
  }

  setupGlobalChat();
  setupEmojiPicker();
  setupFriendListeners();
}

// -------------------------------------
// 친구 데이터 실시간 감시
// -------------------------------------

function setupFriendListeners() {
  if (!currentUser) return;

  if (stopFriendsListener) stopFriendsListener();
  if (stopRequestsListener) stopRequestsListener();

  stopFriendsListener = listenFriends(
    currentUser.uid,
    data => {
      friends = data;

      if (currentPage === "friends") {
        renderFriendsPage();
      }
    }
  );

  stopRequestsListener = listenFriendRequests(
    currentUser.uid,
    data => {
      friendRequests = data;

      if (currentPage === "friends") {
        renderFriendsPage();
      }
    }
  );
}

// -------------------------------------
// 친구 페이지
// -------------------------------------

function showFriendsPage() {
  currentPage = "friends";

  openMobileChat();

  document.getElementById("chatTab")
    ?.classList.remove("active");

  document.getElementById("friendsTab")
    ?.classList.add("active");

  document.getElementById("settingsTab")
    ?.classList.remove("active");

  document.getElementById("sidebarTitle").textContent = "친구";
  document.getElementById("roomTitle").textContent = "친구";

  document.getElementById("sendForm").style.display = "none";
  document.getElementById("emojiPanel").hidden = true;

  document.getElementById("pageContent").innerHTML = `
    <div class="friends-page">

      <div class="friends-heading">
        <h2>내 친구</h2>

        <button id="searchFriendsButton" class="primary-button">
          + 친구 추가
        </button>
      </div>

      <section class="friend-section">

        <h3>
          받은 친구 요청
          <span id="requestCount">0</span>
        </h3>

        <div id="requestList"></div>

      </section>

      <section class="friend-section">

        <h3>
          친구 목록
          <span id="friendCount">0</span>
        </h3>

        <div id="friendList"></div>

      </section>

    </div>
  `;

  document.getElementById("searchFriendsButton").onclick =
    showFriendSearch;

  renderFriendsPage();
}

function renderFriendsPage() {
  if (currentPage !== "friends") return;

  const requestList = document.getElementById("requestList");
  const friendList = document.getElementById("friendList");

  if (!requestList || !friendList) return;

  document.getElementById("requestCount").textContent =
    friendRequests.length;

  document.getElementById("friendCount").textContent =
    friends.length;

  if (friendRequests.length === 0) {
    requestList.innerHTML = `
      <p class="empty-message">
        새로운 친구 요청이 없습니다.
      </p>
    `;
  } else {
    requestList.innerHTML = friendRequests.map(friend => `
      <div class="friend-card">

        <div class="avatar">👤</div>

        <div class="friend-info">
          <strong>${escapeHTML(friend.username)}</strong>
          <span>친구 요청</span>
        </div>

        <button
          class="accept-friend"
          data-uid="${escapeHTML(friend.uid)}"
        >수락</button>

        <button
          class="reject-friend"
          data-uid="${escapeHTML(friend.uid)}"
        >거절</button>

      </div>
    `).join("");
  }

  if (friends.length === 0) {
    friendList.innerHTML = `
      <p class="empty-message">
        아직 친구가 없습니다.
      </p>
    `;
  } else {
    friendList.innerHTML = friends.map(friend => `
      <div class="friend-card">

        <div class="avatar">👤</div>

        <div class="friend-info">
          <strong>${escapeHTML(friend.username)}</strong>
          <span>잼톡 친구</span>
        </div>

        <button
          class="remove-friend"
          data-uid="${escapeHTML(friend.uid)}"
        >삭제</button>

      </div>
    `).join("");
  }

  document.querySelectorAll(".accept-friend").forEach(button => {
    button.onclick = async () => {
      const sender = friendRequests.find(
        item => item.uid === button.dataset.uid
      );

      if (!sender) return;

      button.disabled = true;

      try {
        await acceptFriendRequest(
          currentUser.uid,
          getMyName(),
          sender
        );
      } catch (error) {
        showError(error.message);
        button.disabled = false;
      }
    };
  });

  document.querySelectorAll(".reject-friend").forEach(button => {
    button.onclick = async () => {
      button.disabled = true;

      try {
        await rejectFriendRequest(
          currentUser.uid,
          button.dataset.uid
        );
      } catch (error) {
        showError(error.message);
        button.disabled = false;
      }
    };
  });

  document.querySelectorAll(".remove-friend").forEach(button => {
    button.onclick = async () => {
      const confirmed = confirm("이 친구를 삭제할까요?");
      if (!confirmed) return;

      button.disabled = true;

      try {
        await removeFriend(
          currentUser.uid,
          button.dataset.uid
        );
      } catch (error) {
        showError(error.message);
        button.disabled = false;
      }
    };
  });
}

// -------------------------------------
// 친구 검색
// -------------------------------------

function showFriendSearch() {
  currentPage = "friend-search";

  document.getElementById("roomTitle").textContent = "친구 추가";
  document.getElementById("sendForm").style.display = "none";
  document.getElementById("emojiPanel").hidden = true;

  document.getElementById("pageContent").innerHTML = `
    <div class="friends-page">

      <button id="backFriendsButton" class="text-button">
        ← 친구 목록으로
      </button>

      <h2>친구 찾기</h2>

      <p>친구의 정확한 닉네임을 입력하세요.</p>

      <form id="friendSearchForm" class="friend-search-form">

        <input
          id="friendNameInput"
          placeholder="닉네임 입력"
          maxlength="20"
          required
        >

        <button type="submit" class="primary-button">
          검색
        </button>

      </form>

      <div id="friendSearchResults"></div>

    </div>
  `;

  document.getElementById("backFriendsButton").onclick =
    showFriendsPage;

  document.getElementById("friendSearchForm").onsubmit =
    async event => {
      event.preventDefault();

      const username =
        document.getElementById("friendNameInput").value.trim();

      const resultBox =
        document.getElementById("friendSearchResults");

      resultBox.innerHTML = "<p>검색 중...</p>";

      try {
        const results = await searchUsers(
          username,
          currentUser.uid
        );

        if (results.length === 0) {
          resultBox.innerHTML = `
            <p class="empty-message">
              검색 결과가 없습니다.
            </p>
          `;
          return;
        }

        resultBox.innerHTML = results.map(user => `
          <div class="friend-card">

            <div class="avatar">👤</div>

            <div class="friend-info">
              <strong>${escapeHTML(user.username)}</strong>
              <span>잼톡 사용자</span>
            </div>

            <button
              class="add-friend"
              data-uid="${escapeHTML(user.uid)}"
            >친구 요청</button>

          </div>
        `).join("");

        document.querySelectorAll(".add-friend").forEach(button => {
          button.onclick = async () => {
            button.disabled = true;

            try {
              await sendFriendRequest(
                currentUser.uid,
                getMyName(),
                button.dataset.uid
              );

              button.textContent = "요청 완료";
            } catch (error) {
              showError(error.message);
              button.disabled = false;
            }
          };
        });

      } catch (error) {
        resultBox.innerHTML = `
          <p class="error-message">
            ${escapeHTML(error.message)}
          </p>
        `;
      }
    };
}

// -------------------------------------
// 전체 공용 채팅
// -------------------------------------

function setupGlobalChat() {
  const messagesBox = document.getElementById("messages");
  const scrollArea = document.getElementById("pageContent");

  if (!messagesBox || !scrollArea) return;

  if (stopMessagesListener) {
    stopMessagesListener();
    stopMessagesListener = null;
  }

  const messagesQuery = query(
    ref(db, "messages"),
    orderByChild("createdAt"),
    limitToLast(100)
  );

  stopMessagesListener = onChildAdded(
    messagesQuery,
    snapshot => {
      const message = snapshot.val();

      if (!message) return;

      const row = document.createElement("div");

      const isMine = message.uid === currentUser.uid;

      // 내 메시지와 상대 메시지 구분
      row.className = isMine
        ? "message-row mine"
        : "message-row";

      const bubble = document.createElement("div");
      bubble.className = "message-bubble";

      if (!isMine) {
        const name = document.createElement("strong");
        name.textContent = message.name || "사용자";
        bubble.appendChild(name);
      }

      const text = document.createElement("p");
      text.textContent = message.text || "";

      bubble.appendChild(text);
      row.appendChild(bubble);
      messagesBox.appendChild(row);

      // 실제 스크롤 영역인 pageContent를 아래로 이동
      requestAnimationFrame(() => {
        scrollArea.scrollTop = scrollArea.scrollHeight;
      });

      // 마지막 메시지 미리보기 갱신
      const preview = document.getElementById("lastPreview");

      if (preview) {
        preview.textContent =
          `${message.name || "사용자"}: ${message.text || ""}`;
      }
    }
  );

  document.getElementById("sendForm").onsubmit =
    async event => {
      event.preventDefault();

      const input = document.getElementById("messageInput");
      const text = input.value.trim();

      if (!text) return;

      input.value = "";

      try {
        const messageRef = push(ref(db, "messages"));

        await set(messageRef, {
          uid: currentUser.uid,
          name: getMyName(),
          text,
          createdAt: serverTimestamp()
        });

      } catch (error) {
        showError(
          "메시지를 보내지 못했습니다: " + error.message
        );

        input.value = text;
      }
    };
}

// -------------------------------------
// 이모지 선택
// -------------------------------------

function setupEmojiPicker() {
  const emojiButton = document.getElementById("emojiButton");
  const emojiPanel = document.getElementById("emojiPanel");
  const emojiGrid = document.getElementById("emojiGrid");

  if (!emojiButton || !emojiPanel || !emojiGrid) return;

  const emojis = [
    "😀", "😃", "😄", "😁", "😆", "😂",
    "🤣", "😊", "😍", "🥰", "😎", "🤔",
    "😭", "😡", "👍", "👎", "❤️", "🔥",
    "🎉", "👏", "🙏", "💯", "⚡", "✨"
  ];

  emojiGrid.innerHTML = emojis.map(emoji => `
    <button type="button" class="emoji-item">${emoji}</button>
  `).join("");

  emojiButton.onclick = () => {
    emojiPanel.hidden = !emojiPanel.hidden;
  };

  emojiGrid.querySelectorAll(".emoji-item").forEach(button => {
    button.onclick = () => {
      const input = document.getElementById("messageInput");

      input.value += button.textContent;
      input.focus();
    };
  });

  document.addEventListener("click", event => {
    if (
      !emojiPanel.contains(event.target) &&
      !emojiButton.contains(event.target)
    ) {
      emojiPanel.hidden = true;
    }
  });
}

// -------------------------------------
// 설정
// -------------------------------------

function showSettings() {
  currentPage = "settings";

  openMobileChat();

  document.getElementById("chatTab")
    ?.classList.remove("active");

  document.getElementById("friendsTab")
    ?.classList.remove("active");

  document.getElementById("settingsTab")
    ?.classList.add("active");

  document.getElementById("sidebarTitle").textContent = "설정";
  document.getElementById("roomTitle").textContent = "설정";

  document.getElementById("sendForm").style.display = "none";
  document.getElementById("emojiPanel").hidden = true;

  document.getElementById("pageContent").innerHTML = `
    <div class="friends-page">

      <h2>설정</h2>

      <div class="friend-card">

        <div class="avatar">👤</div>

        <div class="friend-info">
          <strong>${escapeHTML(getMyName())}</strong>
          <span>${escapeHTML(currentUser.email || "")}</span>
        </div>

      </div>

      <button id="settingsLogout" class="primary-button">
        로그아웃
      </button>

      <p>잼톡! JamTalk</p>
      <p>버전 0.5</p>

    </div>
  `;

  document.getElementById("settingsLogout").onclick =
    handleLogout;
}

// -------------------------------------
// 로그아웃
// -------------------------------------

async function handleLogout() {
  try {
    stopListeners();
    await logout();
  } catch (error) {
    showError(error.message);
  }
}

// -------------------------------------
// 로그인 상태 감시
// -------------------------------------

onAuthStateChanged(auth, async user => {
  stopListeners();

  if (user) {
    currentUser = user;

    try {
      await ensurePublicProfile(user);
    } catch (error) {
      console.error("공개 프로필 생성 오류:", error);
    }

    showMessenger();

    // showMessenger 내부에서 친구 리스너를 설정함
  } else {
    currentUser = null;
    friends = [];
    friendRequests = [];

    showAuthPage("login");
  }
});
