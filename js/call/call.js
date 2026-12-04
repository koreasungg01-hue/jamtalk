
import {
  ref,
  get,
  set,
  update,
  onValue,
  push,
  remove,
  onDisconnect
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

import { db } from "../database/firebase.js";

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ]
};

function makeCallId() {
  return push(ref(db, "calls")).key;
}

function stopStream(stream) {
  if (!stream) return;
  stream.getTracks().forEach(track => track.stop());
}

function listenToCandidates(candidateRef, peer, onError) {
  let firstLoad = true;

  const unsubscribe = onValue(candidateRef, snapshot => {
    if (firstLoad) {
      firstLoad = false;
      snapshot.forEach(child => {
        const candidate = child.val();
        if (candidate) {
          peer.addIceCandidate(new RTCIceCandidate(candidate))
            .catch(onError || console.error);
        }
      });
      return;
    }

    snapshot.forEach(child => {
      const candidate = child.val();
      if (candidate) {
        peer.addIceCandidate(new RTCIceCandidate(candidate))
          .catch(onError || console.error);
      }
    });
  });

  return unsubscribe;
}

function createPeerConnection(onRemoteStream, onStatus) {
  const peer = new RTCPeerConnection(ICE_SERVERS);

  peer.ontrack = event => {
    const stream = event.streams?.[0];
    if (stream && onRemoteStream) onRemoteStream(stream);
  };

  peer.oniceconnectionstatechange = () => {
    const state = peer.iceConnectionState;

    if (state === "connected" || state === "completed") {
      onStatus?.("connected");
    } else if (state === "checking" || state === "new") {
      onStatus?.("connecting");
    } else if (state === "disconnected") {
      onStatus?.("disconnected");
    } else if (state === "failed") {
      onStatus?.("failed");
    } else if (state === "closed") {
      onStatus?.("closed");
    }
  };

  peer.onconnectionstatechange = () => {
    if (peer.connectionState === "failed") {
      onStatus?.("failed");
    }
  };

  return peer;
}

async function getMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      "이 브라우저에서는 마이크 기능을 사용할 수 없습니다. HTTPS 주소로 접속했는지 확인해주세요."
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

async function writeCandidate(candidateRef, candidate) {
  const candidateKey = push(candidateRef).key;
  await set(ref(db, `${candidateRef.toString().replace(
    `${db._repoInternal?.repoInfo?.toString?.() || ""}`, ""
  )}/${candidateKey}`), candidate.toJSON());
}

export async function startCall(
  caller,
  callee,
  onRemoteStream,
  onStatus
) {
  if (!caller?.uid || !callee?.uid) {
    throw new Error("통화 상대 정보를 확인할 수 없습니다.");
  }

  if (caller.uid === callee.uid) {
    throw new Error("자기 자신에게 전화할 수 없습니다.");
  }

  let stream = null;
  let peer = null;
  let stopCallListener = null;
  let stopCandidateListener = null;

  const callId = makeCallId();

  try {
    stream = await getMicrophone();
    peer = createPeerConnection(onRemoteStream, onStatus);

    stream.getTracks().forEach(track => {
      peer.addTrack(track, stream);
    });

    const callRef = ref(db, `calls/${callId}`);
    const callerCandidatesRef = ref(
      db,
      `calls/${callId}/callerCandidates`
    );
    const calleeCandidatesRef = ref(
      db,
      `calls/${callId}/calleeCandidates`
    );

    peer.onicecandidate = async event => {
      if (!event.candidate) return;

      try {
        await set(
          push(callerCandidatesRef),
          event.candidate.toJSON()
        );
      } catch (error) {
        console.error("ICE 후보 저장 오류:", error);
      }
    };

    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);

    await set(callRef, {
      callId,
      callerUid: caller.uid,
      callerName:
        caller.displayName ||
        caller.username ||
        caller.email?.split("@")[0] ||
        "사용자",
      calleeUid: callee.uid,
      calleeName: callee.username || "친구",
      offer: {
        type: offer.type,
        sdp: offer.sdp
      },
      answer: null,
      status: "ringing",
      createdAt: Date.now()
    });

    await set(
      ref(db, `incomingCalls/${callee.uid}/${callId}`),
      {
        callId,
        callerUid: caller.uid,
        callerName:
          caller.displayName ||
          caller.username ||
          caller.email?.split("@")[0] ||
          "사용자",
        createdAt: Date.now()
      }
    );

    await onDisconnect(callRef).update({
      status: "ended",
      endedAt: Date.now()
    });

    stopCandidateListener = listenToCandidates(
      calleeCandidatesRef,
      peer
    );

    stopCallListener = onValue(callRef, async snapshot => {
      const data = snapshot.val();

      if (!data) {
        onStatus?.("ended");
        return;
      }

      if (data.answer && !peer.currentRemoteDescription) {
        try {
          await peer.setRemoteDescription(
            new RTCSessionDescription(data.answer)
          );
        } catch (error) {
          console.error("상대방 응답 설정 오류:", error);
          onStatus?.("failed");
        }
      }

      if (data.status === "rejected") onStatus?.("rejected");
      if (data.status === "ended") onStatus?.("ended");
      if (data.status === "connected") onStatus?.("connected");
    });

    return {
      callId,
      peer,
      stream,
      cleanup: () => {
        stopCallListener?.();
        stopCandidateListener?.();
        peer?.close();
        stopStream(stream);
      }
    };
  } catch (error) {
    stopCallListener?.();
    stopCandidateListener?.();
    peer?.close();
    stopStream(stream);

    await remove(ref(db, `incomingCalls/${callee.uid}/${callId}`))
      .catch(() => {});
    await remove(ref(db, `calls/${callId}`))
      .catch(() => {});

    throw error;
  }
}

export function listenIncomingCalls(uid, callback) {
  const incomingRef = ref(db, `incomingCalls/${uid}`);

  return onValue(incomingRef, async snapshot => {
    const entries = [];

    snapshot.forEach(child => {
      const value = child.val();
      if (value?.callId) entries.push(value);
    });

    const validCalls = [];

    for (const entry of entries) {
      try {
        const callSnapshot = await get(
          ref(db, `calls/${entry.callId}`)
        );
        const call = callSnapshot.val();

        if (call && call.status === "ringing") {
          validCalls.push({
            ...entry,
            callerName: call.callerName || entry.callerName
          });
        } else {
          await remove(
            ref(db, `incomingCalls/${uid}/${entry.callId}`)
          );
        }
      } catch (error) {
        console.error("수신 전화 확인 오류:", error);
      }
    }

    callback(validCalls);
  });
}

export async function acceptCall(
  callId,
  onRemoteStream,
  onStatus
) {
  let stream = null;
  let peer = null;
  let stopCallListener = null;
  let stopCandidateListener = null;

  try {
    const callRef = ref(db, `calls/${callId}`);
    const snapshot = await get(callRef);
    const call = snapshot.val();

    if (!call || call.status !== "ringing") {
      throw new Error("이미 종료되었거나 받을 수 없는 전화입니다.");
    }

    stream = await getMicrophone();
    peer = createPeerConnection(onRemoteStream, onStatus);

    stream.getTracks().forEach(track => {
      peer.addTrack(track, stream);
    });

    const callerCandidatesRef = ref(
      db,
      `calls/${callId}/callerCandidates`
    );
    const calleeCandidatesRef = ref(
      db,
      `calls/${callId}/calleeCandidates`
    );

    peer.onicecandidate = async event => {
      if (!event.candidate) return;

      try {
        await set(
          push(calleeCandidatesRef),
          event.candidate.toJSON()
        );
      } catch (error) {
        console.error("ICE 후보 저장 오류:", error);
      }
    };

    await peer.setRemoteDescription(
      new RTCSessionDescription(call.offer)
    );

    stopCandidateListener = listenToCandidates(
      callerCandidatesRef,
      peer
    );

    const answer = await peer.createAnswer();
    await peer.setLocalDescription(answer);

    await update(callRef, {
      answer: {
        type: answer.type,
        sdp: answer.sdp
      },
      status: "connecting"
    });

    await remove(
      ref(db, `incomingCalls/${call.calleeUid}/${callId}`)
    );

    stopCallListener = onValue(callRef, snapshot => {
      const data = snapshot.val();

      if (!data || data.status === "ended") {
        onStatus?.("ended");
      } else if (data.status === "rejected") {
        onStatus?.("rejected");
      }
    });

    return {
      callId,
      peer,
      stream,
      cleanup: () => {
        stopCallListener?.();
        stopCandidateListener?.();
        peer?.close();
        stopStream(stream);
      }
    };
  } catch (error) {
    stopCallListener?.();
    stopCandidateListener?.();
    peer?.close();
    stopStream(stream);
    throw error;
  }
}

export async function rejectCall(callId, uid) {
  const callRef = ref(db, `calls/${callId}`);
  const snapshot = await get(callRef);
  const call = snapshot.val();

  if (!call) return;

  await update(callRef, {
    status: "rejected",
    endedAt: Date.now()
  });

  await remove(
    ref(db, `incomingCalls/${uid}/${callId}`)
  );
}

export async function endCall(callId, uid, callSession) {
  try {
    callSession?.cleanup?.();

    await update(ref(db, `calls/${callId}`), {
      status: "ended",
      endedAt: Date.now(),
      endedBy: uid
    });

    const snapshot = await get(ref(db, `calls/${callId}`));
    const call = snapshot.val();

    if (call?.callerUid) {
      await remove(
        ref(db, `incomingCalls/${call.callerUid}/${callId}`)
      );
    }

    if (call?.calleeUid) {
      await remove(
        ref(db, `incomingCalls/${call.calleeUid}/${callId}`)
      );
    }
  } catch (error) {
    console.error("통화 종료 처리 오류:", error);
    throw error;
  }
}

export function setCallMuted(callSession, muted) {
  const stream = callSession?.stream;
  if (!stream) return;

  stream.getAudioTracks().forEach(track => {
    track.enabled = !muted;
  });
}
