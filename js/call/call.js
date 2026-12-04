
import {
  ref,
  get,
  set,
  update,
  push,
  remove,
  onValue,
  onChildAdded
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

import { db } from "../database/firebase.js";

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ]
};

function createConnection() {
  return new RTCPeerConnection(ICE_SERVERS);
}

function addLocalTracks(pc, stream) {
  stream.getTracks().forEach(track => {
    pc.addTrack(track, stream);
  });
}

function listenCandidates(path, pc) {
  return onChildAdded(ref(db, path), async snapshot => {
    const candidate = snapshot.val();

    if (!candidate) return;

    try {
      await pc.addIceCandidate(
        new RTCIceCandidate(candidate)
      );
    } catch (error) {
      console.error("ICE 후보 추가 실패:", error);
    }
  });
}

async function getMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      "이 브라우저에서는 마이크를 사용할 수 없습니다. HTTPS 환경인지 확인해주세요."
    );
  }

  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    },
    video: false
  });
}

// -------------------------------------
// 발신
// -------------------------------------

export async function startCall(
  caller,
  callee,
  onRemoteStream = () => {},
  onStatus = () => {}
) {
  if (!caller?.uid || !callee?.uid) {
    throw new Error("통화 사용자 정보가 올바르지 않습니다.");
  }

  if (caller.uid === callee.uid) {
    throw new Error("자기 자신에게 전화할 수 없습니다.");
  }

  const callRef = push(ref(db, "calls"));
  const callId = callRef.key;

  const pc = createConnection();
  const localStream = await getMicrophone();

  addLocalTracks(pc, localStream);

  pc.ontrack = event => {
    const stream = event.streams?.[0];

    if (stream) onRemoteStream(stream);
  };

  pc.onconnectionstatechange = () => {
    onStatus(pc.connectionState);
  };

  pc.onicecandidate = async event => {
    if (!event.candidate) return;

    try {
      const candidateRef = push(
        ref(db, `calls/${callId}/callerCandidates`)
      );

      await set(candidateRef, event.candidate.toJSON());
    } catch (error) {
      console.error("발신 ICE 저장 실패:", error);
    }
  };

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);

  await set(callRef, {
    callId,
    callerUid: caller.uid,
    callerName: caller.displayName ||
      caller.email?.split("@")[0] || "사용자",
    calleeUid: callee.uid,
    calleeName: callee.username || "친구",
    status: "ringing",
    offer: {
      type: offer.type,
      sdp: offer.sdp
    },
    createdAt: Date.now()
  });

  await set(
    ref(db, `incomingCalls/${callee.uid}/${callId}`),
    {
      callId,
      callerUid: caller.uid,
      callerName: caller.displayName ||
        caller.email?.split("@")[0] || "사용자",
      status: "ringing",
      createdAt: Date.now()
    }
  );

  const stopAnswerListener = onValue(
    ref(db, `calls/${callId}/answer`),
    async snapshot => {
      const answer = snapshot.val();

      if (!answer || pc.currentRemoteDescription) return;

      try {
        await pc.setRemoteDescription(
          new RTCSessionDescription(answer)
        );

        listenCandidates(
          `calls/${callId}/calleeCandidates`,
          pc
        );

        onStatus("connected");
      } catch (error) {
        console.error("응답 처리 실패:", error);
        onStatus("failed");
      }
    }
  );

  const stopCallListener = onValue(
    callRef,
    snapshot => {
      const data = snapshot.val();

      if (!data || data.status === "ended" ||
          data.status === "rejected") {
        onStatus(data?.status || "ended");
        localStream.getTracks().forEach(track => track.stop());
        pc.close();
        stopAnswerListener();
        stopCallListener();
      }
    }
  );

  return {
    callId,
    pc,
    localStream,
    stopAnswerListener,
    stopCallListener
  };
}

// -------------------------------------
// 수신 전화 감시
// -------------------------------------

export function listenIncomingCalls(uid, callback) {
  return onValue(
    ref(db, `incomingCalls/${uid}`),
    snapshot => {
      const calls = [];

      snapshot.forEach(child => {
        const call = child.val();

        if (call?.status === "ringing") {
          calls.push(call);
        }
      });

      callback(calls);
    }
  );
}

// -------------------------------------
// 수신 전화 받기
// -------------------------------------

export async function acceptCall(
  callId,
  onRemoteStream = () => {},
  onStatus = () => {}
) {
  const callRef = ref(db, `calls/${callId}`);
  const snapshot = await get(callRef);

  if (!snapshot.exists()) {
    throw new Error("통화 정보를 찾을 수 없습니다.");
  }

  const call = snapshot.val();

  if (call.status !== "ringing") {
    throw new Error("이미 종료되었거나 응답한 전화입니다.");
  }

  const pc = createConnection();
  const localStream = await getMicrophone();

  addLocalTracks(pc, localStream);

  pc.ontrack = event => {
    const stream = event.streams?.[0];

    if (stream) onRemoteStream(stream);
  };

  pc.onconnectionstatechange = () => {
    onStatus(pc.connectionState);
  };

  pc.onicecandidate = async event => {
    if (!event.candidate) return;

    try {
      const candidateRef = push(
        ref(db, `calls/${callId}/calleeCandidates`)
      );

      await set(candidateRef, event.candidate.toJSON());
    } catch (error) {
      console.error("수신 ICE 저장 실패:", error);
    }
  };

  await pc.setRemoteDescription(
    new RTCSessionDescription(call.offer)
  );

  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);

  await update(callRef, {
    answer: {
      type: answer.type,
      sdp: answer.sdp
    },
    status: "connected"
  });

  await remove(
    ref(db, `incomingCalls/${call.calleeUid}/${callId}`)
  );

  const stopCandidateListener = listenCandidates(
    `calls/${callId}/callerCandidates`,
    pc
  );

  const stopCallListener = onValue(
    callRef,
    snapshot => {
      const data = snapshot.val();

      if (!data || data.status === "ended" ||
          data.status === "rejected") {
        onStatus(data?.status || "ended");
        localStream.getTracks().forEach(track => track.stop());
        pc.close();
        stopCandidateListener();
        stopCallListener();
      }
    }
  );

  return {
    callId,
    pc,
    localStream,
    stopCandidateListener,
    stopCallListener
  };
}

// -------------------------------------
// 전화 거절
// -------------------------------------

export async function rejectCall(callId, uid) {
  const snapshot = await get(ref(db, `calls/${callId}`));

  if (!snapshot.exists()) return;

  const call = snapshot.val();

  await update(ref(db, `calls/${callId}`), {
    status: "rejected",
    endedAt: Date.now()
  });

  await remove(
    ref(db, `incomingCalls/${uid}/${callId}`)
  );

  await remove(
    ref(db, `incomingCalls/${call.callerUid}/${callId}`)
  );
}

// -------------------------------------
// 통화 종료
// -------------------------------------

export async function endCall(callId, uid, callSession = null) {
  if (callSession) {
    callSession.localStream?.getTracks().forEach(track => {
      track.stop();
    });

    callSession.pc?.close();

    callSession.stopAnswerListener?.();
    callSession.stopCandidateListener?.();
    callSession.stopCallListener?.();
  }

  const snapshot = await get(ref(db, `calls/${callId}`));

  if (snapshot.exists()) {
    const call = snapshot.val();

    await update(ref(db, `calls/${callId}`), {
      status: "ended",
      endedAt: Date.now()
    });

    await remove(
      ref(db, `incomingCalls/${call.calleeUid}/${callId}`)
    );

    await remove(
      ref(db, `incomingCalls/${call.callerUid}/${callId}`)
    );
  }
}

// -------------------------------------
// 음소거
// -------------------------------------

export function setCallMuted(callSession, muted) {
  if (!callSession?.localStream) return;

  callSession.localStream.getAudioTracks().forEach(track => {
    track.enabled = !muted;
  });
}
