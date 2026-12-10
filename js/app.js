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
  createChatRoom,
  listenMyChatRooms,
  listenRoomMessages,
  sendRoomMessage
} from "./database/chats.js";

import {
  startCall,
  listenIncomingCalls,
  acceptCall,
  rejectCall,
  endCall,
  setCallMuted
} from "./call/call.js";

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
let chatRooms = [];
let currentRoomId = "global";
let currentRoomType = "global";

let stopFriendsListener = null;
let stopRequestsListener = null;
let stopMessagesListener = null;
let stopRoomListListener = null;
let stopIncomingCallsListener = null;

let currentCallSession = null;
let currentCallId = null;
let currentCallType = null;
let currentCallMuted = false;
let currentRemoteStream = null;
let activeIncomingCall = null;
let incomingCallQueue = [];
let callStartedAt = null;
let callDurationTimer = null;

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

function stopListeners() {
  [
    stopFriendsListener,
    stopRequestsListener,
    stopMessagesListener,
    stopRoomListListener,
    stopIncomingCallsListener
  ].forEach(stop => {
    if (typeof stop === "function") stop();
  });

  stopFriendsListener = null;
  stopRequestsListener = null;
  stopMessagesListener = null;
  stopRoomListListener = null;
  stopIncomingCallsListener = null;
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
            <input id="username" type="text"
              placeholder="사용할 닉네임" maxlength="20" required>
          ` : ""}

          <input id="email" type="email"
            placeholder="이메일" required>

          <input id="password" type="password"
            placeholder="비밀번호" required>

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

        ${!isSignup ? `
          <div style="margin-top:24px;padding-top:20px;border-top:1px solid #e8edf5;text-align:center;">
            <p style="margin:0 0 12px;color:#64748b;font-size:14px;">
              앱에서 실행하시는 건 어떠신가요?
            </p>
            <a href="https://github.com/koreasungg01-hue/jamtalk/releases/latest/download/app-debug.apk"
              style="display:block;padding:13px 18px;border-radius:12px;background:#2878f0;color:#fff;text-decoration:none;font-weight:700;">
              앱 다운로드 하기
            </a>
          </div>
        ` : ""}
      </div>
    </div>
  `;

  document.getElementById("switchButton").onclick = () => {
    showAuthPage(isSignup ? "login" : "signup");
  };

  document.getElementById("googleButton").onclick = async () => {
    try {
      await googleLogin();
    } catch (error) {
      document.getElementById("authError").textContent = error.message;
    }
  };

  document.getElementById("authForm").onsubmit = async event => {
    event.preventDefault();

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const errorBox = document.getElementById("authError");
    const button = event.submitter;

    button.disabled = true;
    errorBox.textContent = "";

    try {
      if (isSignup) {
        const username = document.getElementById("username").value.trim();

        if (!username) throw new Error("닉네임을 입력해주세요.");

        await signup(username, email, password);
      } else {
        await login(email, password);
      }
    } catch (error) {
      errorBox.textContent = error.message;
      button.disabled = false;
    }
  };
}

// -------------------------------------
// 메신저 화면
// -------------------------------------

function showMessenger() {
  currentPage = "chat";
  currentRoomId = "global";
  currentRoomType = "global";

  screen.innerHTML = `
    <div class="messenger">

      <aside class="rail">
        <div class="rail-logo">J</div>

        <button class="rail-button active" id="chatTab">💬</button>
        <button class="rail-button" id="friendsTab">👥</button>
        <button class="rail-button" id="settingsTab">⚙️</button>

        <div class="rail-bottom">
          <button class="rail-button" id="logoutButton">↪</button>
        </div>
      </aside>

      <aside class="chat-sidebar">
        <div class="sidebar-header">
          <h2 id="sidebarTitle">채팅</h2>
          <button id="addButton" class="icon-button">＋</button>
        </div>

        <div class="sidebar-search">
          <input id="searchInput" placeholder="채팅방 검색">
        </div>

        <div id="chatList" class="chat-list"></div>
      </aside>

      <main class="chat-main">
        <header class="chat-header">
          <div class="chat-header-title">
            <button id="mobileBackButton"
              class="mobile-back-button">←</button>

            <div>
              <h2 id="roomTitle">전체 채팅</h2>
              <span id="roomSubtitle">잼톡 공개 채팅방</span>
            </div>
          </div>

          <div class="header-actions">
            <button id="infoButton" class="icon-button">ⓘ</button>
          </div>
        </header>

        <div id="pageContent" class="messages-area">
          <div id="messages"></div>
        </div>

        <form id="sendForm" class="composer">
          <button type="button" id="emojiButton"
            aria-label="이모지">😊</button>

          <textarea
            id="messageInput"
            placeholder="메시지를 입력하세요..."
            maxlength="2000"
            rows="1"
            autocomplete="off"
          ></textarea>

          <button type="button" id="openCallPicker"
            class="call-picker-button"
            title="음성 통화"
            aria-label="음성 통화">☎</button>

          <button type="submit" class="send-button">전송</button>
        </form>

        <div id="emojiPanel" class="emoji-panel" hidden>
          <div id="emojiGrid"></div>
        </div>
      </main>
    </div>

    <div id="callOverlay" class="call-overlay" hidden></div>
    <audio id="remoteAudio" autoplay playsinline></audio>
  `;

  document.getElementById("chatTab").onclick = showMessenger;
  document.getElementById("friendsTab").onclick = showFriendsPage;
  document.getElementById("settingsTab").onclick = showSettings;
  document.getElementById("logoutButton").onclick = handleLogout;

  document.getElementById("addButton").onclick = showCreateChatPage;
  document.getElementById("mobileBackButton").onclick = closeMobileChat;

  document.getElementById("openCallPicker").onclick =
    showCallPicker;

  document.getElementById("infoButton").onclick = () => {
    if (currentRoomType === "global") {
      alert("잼톡 공개 채팅방입니다.");
    } else {
      alert("채팅방: " + getCurrentRoomName());
    }
  };

  document.getElementById("searchInput").oninput = renderChatList;

  if (isSmallScreen()) closeMobileChat();

  renderChatList();
  setupGlobalChat();
  setupEmojiPicker();
  setupMessageInput();
  setupFriendListeners();
  setupChatRoomListener();
  setupIncomingCallListener();
}
            aria-label="음성 통화">☎</button>

          <button type="submit" class="send-button">전송</button>
        </form>

        <div id="emojiPanel" class="emoji-panel" hidden>
          <div id="emojiGrid"></div>
        </div>
      </main>
    </div>
        <div id="callOverlay" class="call-overlay" hidden></div>
    <audio id="remoteAudio" autoplay playsinline></audio>
  `;

  document.getElementById("chatTab").onclick = showMessenger;
  document.getElementById("friendsTab").onclick = showFriendsPage;
  document.getElementById("settingsTab").onclick = showSettings;
  document.getElementById("logoutButton").onclick = handleLogout;

  document.getElementById("addButton").onclick = showCreateChatPage;
  document.getElementById("mobileBackButton").onclick = closeMobileChat;

  document.getElementById("openCallPicker").onclick =
    showCallPicker;

  document.getElementById("infoButton").onclick = () => {
    if (currentRoomType === "global") {
      alert("잼톡 공개 채팅방입니다.");
    } else {
      alert("채팅방: " + getCurrentRoomName());
    }
  };

  document.getElementById("searchInput").oninput = renderChatList;

  if (isSmallScreen()) closeMobileChat();

  renderChatList();
  setupGlobalChat();
  setupEmojiPicker();
  setupFriendListeners();
  setupChatRoomListener();
  setupIncomingCallListener();
}
// -------------------------------------
// 전화할 친구 선택
// -------------------------------------

function showCallPicker() {
  if (currentCallId || currentCallSession) {
    showError("이미 통화 중입니다.");
    return;
  }

  const overlay = document.getElementById("callOverlay");
  if (!overlay) return;

  overlay.hidden = false;

  overlay.innerHTML = `
    <div class="call-card call-picker-card">
      <button id="closeCallPicker"
        class="call-picker-close"
        aria-label="닫기">✕</button>

      <div class="call-small-label">JAMTALK VOICE</div>

      <h2>누구에게 전화할까요?</h2>

      <p class="call-status">
        통화할 친구 한 명을 선택하세요.
      </p>

      <div id="callFriendList" class="call-friend-list"></div>
    </div>
  `;

  document.getElementById("closeCallPicker").onclick = () => {
    overlay.hidden = true;
    overlay.innerHTML = "";
  };

  const list = document.getElementById("callFriendList");

  if (!friends.length) {
    list.innerHTML = `
      <p class="empty-message">
        등록된 친구가 없습니다. 친구를 먼저 추가해주세요.
      </p>
    `;
    return;
  }

  list.innerHTML = friends.map(friend => `
    <button type="button"
      class="call-friend-item"
      data-uid="${escapeHTML(friend.uid)}">

      <span class="call-friend-avatar">👤</span>

      <span class="call-friend-name">
        ${escapeHTML(friend.username || "친구")}
      </span>

      <span class="call-friend-icon">☎</span>
    </button>
  `).join("");

  list.querySelectorAll(".call-friend-item").forEach(button => {
    button.onclick = async () => {
      const friend = friends.find(
        item => item.uid === button.dataset.uid
      );

      if (!friend) return;

      list.querySelectorAll("button").forEach(item => {
        item.disabled = true;
      });

      overlay.hidden = true;
      overlay.innerHTML = "";

      await startSelectedFriendCall(friend);
    };
  });
}

// -------------------------------------
// 전화 걸기
// -------------------------------------

async function startSelectedFriendCall(friend) {
  if (currentCallId || currentCallSession) {
    showError("이미 통화 중입니다.");
    return;
  }

  showCallScreen(
    friend.username,
    "마이크 권한을 확인하는 중...",
    "outgoing"
  );

  try {
    const session = await startCall(
      currentUser,
      friend,
      stream => attachRemoteAudio(stream),
      status => handleCallStatus(status)
    );

    currentCallSession = session;
    currentCallId = session.callId;
    currentCallType = "outgoing";

    updateCallScreen("전화 연결을 기다리는 중...");
  } catch (error) {
    console.error("전화 걸기 오류:", error);
    closeCallScreen();

    showError(
      "전화 연결을 시작하지 못했습니다.\n" +
      (error.message || "마이크 권한과 인터넷 연결을 확인해주세요.")
    );
  }
}

// -------------------------------------
// 수신 전화 감시
// -------------------------------------

function setupIncomingCallListener() {
  if (stopIncomingCallsListener) {
    stopIncomingCallsListener();
  }

  stopIncomingCallsListener = listenIncomingCalls(
    currentUser.uid,
    calls => {
      incomingCallQueue = calls || [];

      if (currentCallId || currentCallSession || activeIncomingCall) {
        return;
      }

      const call = incomingCallQueue[0];

      if (call) showIncomingCall(call);
    }
  );
}

function showIncomingCall(call) {
  if (activeIncomingCall?.callId === call.callId) return;

  activeIncomingCall = call;

  const overlay = document.getElementById("callOverlay");
  if (!overlay) return;

  overlay.hidden = false;

  overlay.innerHTML = `
    <div class="call-card incoming-call-card">
      <div class="call-small-label">JAMTALK VOICE</div>
      <div class="call-avatar">👤</div>

      <h2>${escapeHTML(call.callerName || "사용자")}</h2>

      <p class="call-status">
        음성 통화가 걸려왔습니다.
      </p>

      <div class="call-actions">
        <button class="call-action reject"
          id="rejectCallButton">
          <span>✕</span>
          <small>거절</small>
        </button>

        <button class="call-action accept"
          id="acceptCallButton">
          <span>☎</span>
          <small>받기</small>
        </button>
      </div>
    </div>
  `;

  document.getElementById("rejectCallButton").onclick =
    handleRejectIncomingCall;

  document.getElementById("acceptCallButton").onclick =
    handleAcceptIncomingCall;
}

// -------------------------------------
// 전화 받기
// -------------------------------------

async function handleAcceptIncomingCall() {
  const call = activeIncomingCall;
  if (!call) return;

  const acceptButton = document.getElementById("acceptCallButton");
  if (acceptButton) acceptButton.disabled = true;

  showCallScreen(
    call.callerName,
    "마이크 권한을 확인하는 중...",
    "incoming"
  );

  try {
    const session = await acceptCall(
      call.callId,
      stream => attachRemoteAudio(stream),
      status => handleCallStatus(status)
    );

    currentCallSession = session;
    currentCallId = call.callId;
    currentCallType = "incoming";
    activeIncomingCall = null;

    updateCallScreen("통화 연결 중...");
  } catch (error) {
    console.error("전화 받기 오류:", error);
    closeCallScreen();

    showError(
      "전화를 받을 수 없습니다.\n" +
      (error.message || "마이크 권한과 인터넷 연결을 확인해주세요.")
    );

    activeIncomingCall = null;
  }
}

// -------------------------------------
// 전화 거절
// -------------------------------------

async function handleRejectIncomingCall() {
  const call = activeIncomingCall;
  if (!call) return;

  try {
    await rejectCall(call.callId, currentUser.uid);
  } catch (error) {
    console.error("전화 거절 오류:", error);
  }

  activeIncomingCall = null;
  closeCallScreen();
}

// -------------------------------------

function showCallScreen(name, status, type) {
  const overlay = document.getElementById("callOverlay");
  if (!overlay) return;

  overlay.hidden = false;

  overlay.innerHTML = `
      <div class="call-card">
      <div class="call-small-label">JAMTALK VOICE</div>

      <div class="call-avatar">👤</div>

      <h2 id="callName">${escapeHTML(name || "친구")}</h2>

      <p id="callStatus" class="call-status">
        ${escapeHTML(status)}
      </p>

      <div class="call-duration" id="callDuration"></div>

      <div class="call-controls">
        <button class="call-control-button"
          id="muteCallButton" disabled>
          <span>🎙</span>
          <small>음소거</small>
        </button>

        <button class="call-control-button end"
          id="endCallButton">
          <span>☎</span>
          <small>통화 종료</small>
        </button>
      </div>
    </div>
  `;

  currentCallMuted = false;

  document.getElementById("muteCallButton").onclick =
    handleMuteCall;

  document.getElementById("endCallButton").onclick =
    handleEndCall;

  clearInterval(callDurationTimer);
  callStartedAt = null;
}

function updateCallScreen(status) {
  const statusElement = document.getElementById("callStatus");

  if (statusElement) {
    statusElement.textContent = status;
  }

  const muteButton = document.getElementById("muteCallButton");

  if (muteButton && currentCallSession) {
    muteButton.disabled = false;
  }

  if (status === "통화 연결됨" && !callStartedAt) {
    callStartedAt = Date.now();
    startCallDurationTimer();
  }
}

function startCallDurationTimer() {
  clearInterval(callDurationTimer);

  callDurationTimer = setInterval(() => {
    if (!callStartedAt) return;

    const seconds = Math.floor(
      (Date.now() - callStartedAt) / 1000
    );

    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    const duration = document.getElementById("callDuration");

    if (duration) {
      duration.textContent =
        `${String(minutes).padStart(2, "0")}:` +
        `${String(remainingSeconds).padStart(2, "0")}`;
    }
  }, 1000);
}

// -------------------------------------
// 상대방 음성 재생
// -------------------------------------

async function attachRemoteAudio(stream) {
  currentRemoteStream = stream;

  const audio = document.getElementById("remoteAudio");
  if (!audio) return;

  audio.srcObject = stream;
  audio.playsInline = true;

  try {
    await audio.play();
    updateCallScreen("통화 연결됨");
  } catch (error) {
    console.warn("오디오 자동 재생이 차단되었습니다.", error);
    updateCallScreen("화면을 한 번 터치해 음성을 재생해주세요.");

    const resumeAudio = async () => {
      try {
        await audio.play();
        document.removeEventListener("touchstart", resumeAudio);
        document.removeEventListener("click", resumeAudio);
        updateCallScreen("통화 연결됨");
      } catch (playError) {
        console.warn("오디오 재생 실패:", playError);
      }
    };

    document.addEventListener("touchstart", resumeAudio, {
      once: true
    });

    document.addEventListener("click", resumeAudio, {
      once: true
    });
  }
}

// -------------------------------------
// 통화 상태
// -------------------------------------

function handleCallStatus(status) {
  if (status === "connected") {
    updateCallScreen("통화 연결됨");
    return;
  }

  if (status === "connecting") {
    updateCallScreen("연결 중...");
    return;
  }

  if (status === "disconnected") {
    updateCallScreen("연결이 일시적으로 끊겼습니다.");
    return;
  }

  if (status === "failed") {
    updateCallScreen("연결에 실패했습니다. 네트워크를 확인해주세요.");
    return;
  }

  if (
    status === "ended" ||
    status === "rejected" ||
    status === "closed"
  ) {
    closeCallScreen();

    if (status === "rejected") {
      showError("상대방이 전화를 거절했습니다.");
    }
  }
}

// -------------------------------------
// 음소거
// -------------------------------------

function handleMuteCall() {
  if (!currentCallSession) return;

  currentCallMuted = !currentCallMuted;

  setCallMuted(currentCallSession, currentCallMuted);

  const button = document.getElementById("muteCallButton");

  if (button) {
    button.classList.toggle("muted", currentCallMuted);

    button.innerHTML = currentCallMuted
      ? "<span>🔇</span><small>음소거 해제</small>"
      : "<span>🎙</span><small>음소거</small>";
  }
}

// -------------------------------------
// 통화 종료
// -------------------------------------

async function handleEndCall() {
  const callId = currentCallId;
  const session = currentCallSession;

  currentCallSession = null;
  currentCallId = null;
  currentCallType = null;
  currentRemoteStream = null;

  closeCallScreen();

  if (!callId) return;

  try {
    await endCall(callId, currentUser.uid, session);
  } catch (error) {
    console.error("통화 종료 오류:", error);
  }
}

function closeCallScreen() {
  const overlay = document.getElementById("callOverlay");

  if (overlay) {
    overlay.hidden = true;
    overlay.innerHTML = "";
  }

  const audio = document.getElementById("remoteAudio");

  if (audio) {
    audio.pause();
    audio.srcObject = null;
  }

  clearInterval(callDurationTimer);
  callDurationTimer = null;
  callStartedAt = null;

  currentCallSession?.cleanup?.();

  currentCallSession = null;
  currentCallId = null;
  currentCallType = null;
  currentCallMuted = false;
  currentRemoteStream = null;
  activeIncomingCall = null;
}

// -------------------------------------
// 채팅방 이름
// -------------------------------------

function getCurrentRoomName() {
  if (currentRoomType === "global") return "전체 채팅";

  const room = chatRooms.find(r => r.id === currentRoomId);
  return room?.name || "채팅방";
}

// -------------------------------------
// 채팅방 목록
// -------------------------------------

function setupChatRoomListener() {
  if (stopRoomListListener) stopRoomListListener();

  stopRoomListListener = listenMyChatRooms(
    currentUser.uid,
    rooms => {
      chatRooms = rooms;
      renderChatList();
    }
  );
}

function renderChatList() {
  const list = document.getElementById("chatList");
  if (!list) return;

  const search = (
    document.getElementById("searchInput")?.value || ""
  ).trim().toLowerCase();

  const filtered = chatRooms.filter(room =>
    (room.name || "").toLowerCase().includes(search)
  );

  list.innerHTML = `
    <button class="chat-list-item ${
      currentRoomType === "global" ? "active" : ""
    }" id="globalRoom">
      <div class="chat-avatar">🌐</div>
      <div class="chat-info">
        <strong>전체 채팅</strong>
        <span>모두와 대화하기</span>
      </div>
    </button>

    ${filtered.map(room => `
      <button class="chat-list-item ${
        currentRoomId === room.id ? "active" : ""
      }" data-room-id="${escapeHTML(room.id)}">
        <div class="chat-avatar">💬</div>
                <div class="chat-info">
          <strong>${escapeHTML(room.name || "채팅방")}</strong>
          <span>${room.type === "group" ? "그룹 채팅" : "1:1 채팅"}</span>
        </div>
      </button>
    `).join("")}
  `;

  document.getElementById("globalRoom").onclick = () => {
    openRoom("global", "global");
  };

  list.querySelectorAll("[data-room-id]").forEach(button => {
    button.onclick = () => {
      const roomId = button.dataset.roomId;
      const room = chatRooms.find(item => item.id === roomId);

      if (!room) return;

      openRoom(roomId, room.type || "direct");
    };
  });
}

// -------------------------------------
// 채팅방 열기
// -------------------------------------

function openRoom(roomId, type) {
  if (stopMessagesListener) {
    stopMessagesListener();
    stopMessagesListener = null;
  }

  currentRoomId = roomId;
  currentRoomType = type;
  currentPage = "chat";

  openMobileChat();

  document.getElementById("pageContent").innerHTML =
    '<div id="messages"></div>';

  document.getElementById("sendForm").style.display = "flex";
  document.getElementById("emojiPanel").hidden = true;

  if (type === "global") {
    document.getElementById("roomTitle").textContent = "전체 채팅";
    document.getElementById("roomSubtitle").textContent =
      "잼톡 공개 채팅방";

    setupGlobalChat();
  } else {
    const room = chatRooms.find(r => r.id === roomId);

    document.getElementById("roomTitle").textContent =
      room?.name || "채팅방";

    document.getElementById("roomSubtitle").textContent =
      type === "group" ? "그룹 채팅" : "1:1 채팅";

    setupPrivateChat(roomId);
  }

  renderChatList();
}

// -------------------------------------
// 메시지 표시
// -------------------------------------

function addMessageToScreen(message) {
  if (!message) return;

  const messagesBox = document.getElementById("messages");
  if (!messagesBox) return;

  const row = document.createElement("div");

  row.className = message.uid === currentUser.uid
    ? "message-row mine"
    : "message-row";

  const bubble = document.createElement("div");
  bubble.className = "message-bubble";

  if (message.uid !== currentUser.uid) {
    const name = document.createElement("strong");
    name.textContent = message.name || "사용자";
    bubble.appendChild(name);
  }

  const text = document.createElement("p");
  text.textContent = message.text || "";

  bubble.appendChild(text);
  row.appendChild(bubble);
  messagesBox.appendChild(row);

  requestAnimationFrame(() => {
    const area = document.getElementById("pageContent");
    if (area) area.scrollTop = area.scrollHeight;
  });
}

// -------------------------------------
// 공개 채팅
// -------------------------------------

function setupGlobalChat() {
  const messagesBox = document.getElementById("messages");
  if (!messagesBox) return;

  if (stopMessagesListener) stopMessagesListener();

  const messagesQuery = query(
    ref(db, "messages"),
    orderByChild("createdAt"),
    limitToLast(100)
  );

  stopMessagesListener = onChildAdded(
    messagesQuery,
    snapshot => addMessageToScreen(snapshot.val())
  );

  document.getElementById("sendForm").onsubmit =
    async event => {
      event.preventDefault();

      const input = document.getElementById("messageInput");
      const text = input.value.trim();

      if (!text) return;

      input.value = "";
      input.style.height = "auto";

      try {
        const messageRef = push(ref(db, "messages"));

        await set(messageRef, {
          uid: currentUser.uid,
          name: getMyName(),
          text,
          createdAt: serverTimestamp()
        });
      } catch (error) {
        input.value = text;
        input.dispatchEvent(new Event("input"));
        showError("메시지 전송 실패: " + error.message);
      }
    };
}

// -------------------------------------
// 개인 / 그룹 채팅
// -------------------------------------

function setupPrivateChat(roomId) {
  const messagesBox = document.getElementById("messages");
  if (!messagesBox) return;

  stopMessagesListener = listenRoomMessages(
    roomId,
    message => addMessageToScreen(message)
  );

  document.getElementById("sendForm").onsubmit =
    async event => {
      event.preventDefault();

      const input = document.getElementById("messageInput");
      const text = input.value.trim();

      if (!text) return;

      input.value = "";
      input.style.height = "auto";

      try {
        await sendRoomMessage(roomId, currentUser, text);
      } catch (error) {
        input.value = text;
        input.dispatchEvent(new Event("input"));
        showError("메시지 전송 실패: " + error.message);
      }
    };
}

// -------------------------------------
// 채팅방 생성 화면
// -------------------------------------

function showCreateChatPage() {
  currentPage = "create-chat";

  openMobileChat();

  document.getElementById("roomTitle").textContent = "새 채팅";
  document.getElementById("roomSubtitle").textContent =
    "친구를 선택해서 대화를 시작하세요.";

  document.getElementById("sendForm").style.display = "none";
  document.getElementById("emojiPanel").hidden = true;

  const page = document.getElementById("pageContent");

  page.innerHTML = `
    <div class="friends-page">
      <button id="backChatButton" class="text-button">
        ← 채팅으로 돌아가기
      </button>

      <h2>새 채팅 만들기</h2>

      <p>대화할 친구를 선택하세요.</p>

      <div class="friend-section">
        <h3>내 친구</h3>
        <div id="createFriendList"></div>
      </div>

      <div id="groupNameArea" style="display:none;margin-top:20px">
        <h3>그룹 이름</h3>
        <input id="groupNameInput"
          placeholder="그룹 채팅방 이름"
          maxlength="30"
          style="width:100%;height:46px;padding:0 12px;
          border:1px solid #e2e8f0;border-radius:12px">
      </div>

      <p id="createChatHint" class="empty-message">
        친구를 선택하면 채팅방을 만들 수 있습니다.
      </p>

      <button id="createChatButton"
        class="primary-button"
        style="width:100%;margin-top:15px"
        disabled>
        채팅 시작
      </button>
    </div>
  `;

  document.getElementById("backChatButton").onclick = () => {
    currentPage = "chat";
    showMessenger();
  };

  const selected = new Set();
  const friendList = document.getElementById("createFriendList");

  if (friends.length === 0) {
    friendList.innerHTML = `
      <p class="empty-message">
        아직 친구가 없습니다. 먼저 친구를 추가해주세요.
      </p>
    `;
    return;
  }

  friendList.innerHTML = friends.map(friend => `
    <label class="friend-card" style="cursor:pointer">
      <input type="checkbox"
        class="create-friend-checkbox"
        value="${escapeHTML(friend.uid)}"
        style="width:18px;height:18px">

      <div class="avatar">👤</div>

      <div class="friend-info">
        <strong>${escapeHTML(friend.username)}</strong>
        <span>잼톡 친구</span>
      </div>
    </label>
  `).join("");

  const checkboxes = document.querySelectorAll(
    ".create-friend-checkbox"
  );

  const groupArea = document.getElementById("groupNameArea");
  const createButton = document.getElementById("createChatButton");
  const hint = document.getElementById("createChatHint");

  checkboxes.forEach(box => {
    box.onchange = () => {
      if (box.checked) selected.add(box.value);
      else selected.delete(box.value);

      groupArea.style.display =
        selected.size > 1 ? "block" : "none";

      createButton.disabled = selected.size === 0;

      hint.textContent = selected.size === 0
        ? "친구를 선택해주세요."
        : selected.size === 1
          ? "1:1 채팅방을 만들거나 기존 방을 엽니다."
          : `${selected.size}명의 친구와 그룹 채팅을 만듭니다.`;
    };
  });

  createButton.onclick = async () => {    const selectedFriends = friends.filter(friend =>
      selected.has(friend.uid)
    );

    if (selectedFriends.length === 0) return;

    createButton.disabled = true;
    createButton.textContent = "만드는 중...";

    try {
      const roomName = selectedFriends.length > 1
        ? document.getElementById("groupNameInput").value
        : "";

      const roomId = await createChatRoom(
        currentUser.uid,
        selectedFriends,
        roomName
      );

      await new Promise(resolve => setTimeout(resolve, 300));

      currentPage = "chat";

      const roomType = selectedFriends.length > 1
        ? "group"
        : "direct";

      openRoom(roomId, roomType);
    } catch (error) {
      showError("채팅방 생성 실패: " + error.message);
      createButton.disabled = false;
      createButton.textContent = "채팅 시작";
    }
  };
}

// -------------------------------------
// 친구 시스템
// -------------------------------------

function setupFriendListeners() {
  if (stopFriendsListener) stopFriendsListener();
  if (stopRequestsListener) stopRequestsListener();

  stopFriendsListener = listenFriends(
    currentUser.uid,
    data => {
      friends = data || [];

      if (currentPage === "friends") {
        renderFriendsPage();
      }
    }
  );

  stopRequestsListener = listenFriendRequests(
    currentUser.uid,
    data => {
      friendRequests = data || [];

      if (currentPage === "friends") {
        renderFriendsPage();
      }
    }
  );
}

function showFriendsPage() {
  currentPage = "friends";
  openMobileChat();

  document.getElementById("chatTab").classList.remove("active");
  document.getElementById("friendsTab").classList.add("active");
  document.getElementById("settingsTab").classList.remove("active");

  document.getElementById("sidebarTitle").textContent = "친구";
  document.getElementById("roomTitle").textContent = "친구";
  document.getElementById("sendForm").style.display = "none";

  document.getElementById("pageContent").innerHTML = `
    <div class="friends-page">
      <div class="friends-heading">
        <h2>내 친구</h2>
        <button id="searchFriendsButton" class="primary-button">
          + 친구 추가
        </button>
      </div>

      <section class="friend-section">
        <h3>받은 친구 요청 <span id="requestCount">0</span></h3>
        <div id="requestList"></div>
      </section>

      <section class="friend-section">
        <h3>친구 목록 <span id="friendCount">0</span></h3>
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

  requestList.innerHTML = friendRequests.length
    ? friendRequests.map(friend => `
      <div class="friend-card">
        <div class="avatar">👤</div>
        <div class="friend-info">
          <strong>${escapeHTML(friend.username)}</strong>
          <span>친구 요청</span>
        </div>
        <button class="accept-friend"
          data-uid="${escapeHTML(friend.uid)}">수락</button>
        <button class="reject-friend"
          data-uid="${escapeHTML(friend.uid)}">거절</button>
      </div>
    `).join("")
    : '<p class="empty-message">새로운 친구 요청이 없습니다.</p>';

  friendList.innerHTML = friends.length
    ? friends.map(friend => `
      <div class="friend-card">
        <div class="avatar">👤</div>
        <div class="friend-info">
          <strong>${escapeHTML(friend.username)}</strong>
          <span>잼톡 친구</span>
        </div>
        <button class="remove-friend"
          data-uid="${escapeHTML(friend.uid)}">삭제</button>
      </div>
    `).join("")
    : '<p class="empty-message">아직 친구가 없습니다.</p>';

  document.querySelectorAll(".accept-friend").forEach(button => {
    button.onclick = async () => {
      const sender = friendRequests.find(
        item => item.uid === button.dataset.uid
      );

      if (!sender) return;

      try {
        await acceptFriendRequest(
          currentUser.uid,
          getMyName(),
          sender
        );
      } catch (error) {
        showError(error.message);
      }
    };
  });

  document.querySelectorAll(".reject-friend").forEach(button => {
    button.onclick = async () => {
      try {
        await rejectFriendRequest(
          currentUser.uid,
          button.dataset.uid
        );
      } catch (error) {
        showError(error.message);
      }
    };
  });

  document.querySelectorAll(".remove-friend").forEach(button => {
    button.onclick = async () => {
      if (!confirm("이 친구를 삭제할까요?")) return;

      try {
        await removeFriend(
          currentUser.uid,
          button.dataset.uid
        );
      } catch (error) {
        showError(error.message);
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

  document.getElementById("pageContent").innerHTML = `
    <div class="friends-page">
      <button id="backFriendsButton" class="text-button">
        ← 친구 목록으로
      </button>

      <h2>친구 찾기</h2>
      <p>친구의 정확한 닉네임을 입력하세요.</p>

      <form id="friendSearchForm" class="friend-search-form">
        <input id="friendNameInput"
          placeholder="닉네임 입력" maxlength="20" required>
        <button type="submit" class="primary-button">검색</button>
      </form>

      <div id="friendSearchResults"></div>
    </div>
  `;

  document.getElementById("backFriendsButton").onclick =
    showFriendsPage;

  document.getElementById("friendSearchForm").onsubmit =
    async event => {
      event.preventDefault();

      const username = document.getElementById(
        "friendNameInput"
      ).value.trim();

      const resultBox = document.getElementById(
        "friendSearchResults"
      );

      resultBox.innerHTML = "<p>검색 중...</p>";

      try {
        const results = await searchUsers(
          username,
          currentUser.uid
        );

        if (!results.length) {
          resultBox.innerHTML =
            '<p class="empty-message">검색 결과가 없습니다.</p>';
          return;
        }

        resultBox.innerHTML = results.map(user => `
          <div class="friend-card">
            <div class="avatar">👤</div>
            <div class="friend-info">
              <strong>${escapeHTML(user.username)}</strong>
              <span>잼톡 사용자</span>
            </div>
            <button class="add-friend"
              data-uid="${escapeHTML(user.uid)}">친구 요청</button>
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
        resultBox.innerHTML =
          `<p class="error-message">${escapeHTML(error.message)}</p>`;
      }
    };
}

// -------------------------------------
// 이모지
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

  emojiGrid.innerHTML = emojis.map(emoji =>
    `<button type="button" class="emoji-item">${emoji}</button>`
  ).join("");

  emojiButton.onclick = () => {
    emojiPanel.hidden = !emojiPanel.hidden;
  };

  emojiGrid.querySelectorAll(".emoji-item").forEach(button => {
    button.onclick = () => {
      const input = document.getElementById("messageInput");
      input.value += button.textContent;
      input.dispatchEvent(new Event("input"));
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
// 메시지 입력창 자동 높이 조절
// -------------------------------------

function setupMessageInput() {
  const input = document.getElementById("messageInput");
  if (!input) return;

  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 130) + "px";
  });

  input.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();

      const form = document.getElementById("sendForm");
      if (form) form.requestSubmit();
    }
  });
}

// -------------------------------------
// 설정
// -------------------------------------

function showSettings() {
  currentPage = "settings";
  openMobileChat();

  document.getElementById("chatTab").classList.remove("active");
  document.getElementById("friendsTab").classList.remove("active");
  document.getElementById("settingsTab").classList.add("active");

  document.getElementById("sidebarTitle").textContent = "설정";
  document.getElementById("roomTitle").textContent = "설정";
  document.getElementById("sendForm").style.display = "none";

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

      <a href="https://github.com/koreasungg01-hue/jamtalk/releases/latest/download/app-debug.apk"
        style="display:block;margin:18px 0;padding:14px 18px;border-radius:12px;background:#2878f0;color:#fff;text-align:center;text-decoration:none;font-weight:700;">
        📲 앱 다운로드 하기
      </a>

      <button id="settingsLogout" class="primary-button">
        로그아웃
      </button>

      <p>잼톡! JamTalk</p>
      <p>버전 0.7</p>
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
    if (currentCallId) {
      await handleEndCall();
    }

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

    friends = [];
    friendRequests = [];
    chatRooms = [];

    showMessenger();
  } else {
    currentUser = null;
    friends = [];
    friendRequests = [];
    chatRooms = [];

    currentCallSession?.cleanup?.();

    currentCallSession = null;
    currentCallId = null;
    currentCallType = null;
    currentRemoteStream = null;
    activeIncomingCall = null;

    showAuthPage("login");
  }
});

function setupPhotoUpload() {
  const button = document.getElementById("photoButton");
  const input = document.getElementById("photoInput");

  if (!button || !input) return;

  button.onclick = () => input.click();

  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;

    if (currentRoomType === "global") {
      alert("현재 공개 채팅방 사진 전송은 아직 지원하지 않습니다.");
      input.value = "";
      return;
    }

    button.disabled = true;
    button.textContent = "⏳";

    try {
      await uploadChatPhoto(currentRoomId, currentUser, file);
      input.value = "";
    } catch (error) {
      alert(error.message || "사진 전송에 실패했습니다.");
    } finally {
      button.disabled = false;
      button.textContent = "📷";
    }
  };
}
