import { useState, useRef, useEffect } from "react";
import {
  Settings, Copy, Plus, Hash, Send, Bell, Users, MessageCircle,
  Pencil, Trash2, Search, Smile, X, UserPlus, Clock, Check,
  UserRound, Volume2, VolumeX, Eye, EyeOff, CheckCheck, Reply, Paperclip, FolderPlus, Shield,FolderInput,Folder, Mic, MicOff, Headphones, PhoneOff, Phone,Monitor,Square, Pin, Keyboard
} from "lucide-react";
import "./App.css";
import { MailCheck } from "lucide-react";
import { supabase } from "./supabase";
import AndroidUpdater from "./AndroidUpdater";
import { Capacitor } from "@capacitor/core";
const DEFAULT_LOGO = `${import.meta.env.BASE_URL}precord-logo.png`;
supabase.auth.getSession().then(({ error }) => {
  if (error) {
    console.error("Błąd połączenia z Supabase:", error);
  } else {
    console.log("PreCORD połączony z Supabase! 🚀");
  }
});




const availableReactions = ["👍", "❤️", "😂", "🔥", "😮", "😢"];

const defaultSettings = {
  notifications: true,
  friendRequests: true,
  showOnlineStatus: true,
  compactMode: false,
  sound: true,
  navigationPosition: "bottom",
};

const statusLabels = {
  online: "Dostępny",
  away: "Zaraz wracam",
  dnd: "Nie przeszkadzać",
  mentions: "Tylko wzmianki",
  invisible: "Offline",
  offline: "Offline",
};

function loadStoredArray(key) {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadStoredObject(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    return saved ? { ...fallback, ...JSON.parse(saved) } : fallback;
  } catch {
    return fallback;
  }
}

function loadDMConversations() {
  return loadStoredArray("precord_dm_conversations")
    .filter((conversation) =>
      !["alex", "kacper", "michal"].includes(conversation.id) ||
      Boolean(conversation.tag)
    )
    .map((conversation) => ({
      ...conversation,
      messages: Array.isArray(conversation.messages)
        ? conversation.messages.slice(-50)
        : [],
      muted: Boolean(conversation.muted),
      unread: Boolean(conversation.unread),
      status: conversation.status || "offline",
    }));
}



function loadDMGroups() {
  const savedGroups = loadStoredArray("precord_dm_groups");

  return savedGroups.length > 0
    ? savedGroups
    : [
        {
          id: "default",
          name: "Wszystkie",
          icon: "users",
          collapsed: false,
        },
      ];
}

function loadDMGroupAssignments() {
  try {
    return JSON.parse(
      localStorage.getItem("precord_dm_group_assignments") || "{}"
    );
  } catch {
    return {};
  }
}

function loadDeletedDMMessageIds(userId) {
  if (!userId) return new Set();
  return new Set(
    loadStoredArray(`precord_deleted_dm_messages_${userId}`).map(String)
  );
}

function rememberDeletedDMMessageId(userId, messageId) {
  if (!userId || !messageId) return;

  const key = `precord_deleted_dm_messages_${userId}`;
  const nextIds = [...loadDeletedDMMessageIds(userId)];
  const normalizedId = String(messageId);
  if (nextIds.includes(normalizedId)) return;

  try {
    localStorage.setItem(key, JSON.stringify([...nextIds, normalizedId].slice(-500)));
  } catch (error) {
    console.error("Nie udało się zapisać lokalnego znacznika usunięcia DM:", error);
  }
}

function formatLastSeen(value) {
  if (!value) return "Brak informacji o aktywności";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Brak informacji o aktywności";

  const difference = Date.now() - date.getTime();
  const minutes = Math.floor(difference / 60000);

  if (minutes < 1) return "Ostatnio aktywny/a: przed chwilą";
  if (minutes < 60) return `Ostatnio aktywny/a: ${minutes} min temu`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Ostatnio aktywny/a: ${hours} godz. temu`;

  const days = Math.floor(hours / 24);
  if (days === 1) return "Ostatnio aktywny/a: wczoraj";
  if (days < 7) return `Ostatnio aktywny/a: ${days} dni temu`;

  return `Ostatnia aktywność: ${date.toLocaleDateString("pl-PL")}`;
}

function createId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function VoiceRoom({ serverId, channelName, userId, userName, userAvatar, onParticipantsChange, onLeave }) {
  const [joined, setJoined] = useState(false);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [remoteVideoStreams, setRemoteVideoStreams] = useState({});
  const [screenStream, setScreenStream] = useState(null);
  const [voiceError, setVoiceError] = useState("");
  const peersRef = useRef({});
  const screenSendersRef = useRef({});
  const channelRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const audioRefs = useRef({});
  const [appVersion, setAppVersion] = useState("Ładowanie...");
  const [latestVersion, setLatestVersion] = useState(null);

  useEffect(() => {
    if (!userId || !serverId || !channelName) return;
    let cancelled = false;
    const room = `precord-voice-${serverId}-${encodeURIComponent(channelName)}`;
    const peerConfig = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

    const sendSignal = (payload) => {
      if (channelRef.current) {
        channelRef.current.send({ type: "broadcast", event: "voice-signal", payload: { ...payload, from: userId } });
      }
    };

    const createPeer = (peerId) => {
      if (peersRef.current[peerId]) return peersRef.current[peerId];
      const peer = new RTCPeerConnection(peerConfig);
      peersRef.current[peerId] = peer;
      (localStreamRef.current?.getTracks() || []).forEach((track) => peer.addTrack(track, localStreamRef.current));
      const videoTransceiver = peer.addTransceiver("video", { direction: "sendrecv" });
      screenSendersRef.current[peerId] = videoTransceiver.sender;
      if (screenStreamRef.current?.getVideoTracks?.()[0]) {
        videoTransceiver.sender.replaceTrack(screenStreamRef.current.getVideoTracks()[0]).catch(console.error);
      }
      peer.onicecandidate = (event) => {
        if (event.candidate) sendSignal({ to: peerId, kind: "candidate", candidate: event.candidate });
      };
      peer.ontrack = (event) => {
        if (event.track.kind === "video") {
          const stream = event.streams?.[0] || new MediaStream([event.track]);
          setRemoteVideoStreams((previous) => ({ ...previous, [peerId]: stream }));
          event.track.onended = () => setRemoteVideoStreams((previous) => {
            const next = { ...previous };
            delete next[peerId];
            return next;  
          });
          return;
        }
        const stream = event.streams?.[0] || new MediaStream([event.track]);
        setRemoteStreams((previous) => ({ ...previous, [peerId]: stream }));
      };
      peer.onconnectionstatechange = () => {
        if (["failed", "closed", "disconnected"].includes(peer.connectionState)) {
          setRemoteStreams((previous) => {
            const next = { ...previous };
            delete next[peerId];
            return next;
          });
          setRemoteVideoStreams((previous) => {
            const next = { ...previous };
            delete next[peerId];
            return next;
          });
          delete screenSendersRef.current[peerId];
          if (peer.connectionState !== "disconnected") {
            peer.close();
            delete peersRef.current[peerId];
          }
        }
      };
      return peer;
    };

    const updateParticipants = () => {
      const state = channelRef.current?.presenceState?.() || {};
      const list = Object.entries(state).flatMap(([key, entries]) => {
        const entry = entries?.[0] || {};
        return [{ id: entry.user_id || key, name: entry.name || "Użytkownik", avatar: entry.avatar || "" }];
      });
      setParticipants(list);
    };

    const channel = supabase.channel(room, {
      config: { broadcast: { self: false }, presence: { key: userId } },
    });
    channelRef.current = channel;

    channel
      .on("presence", { event: "sync" }, () => {
        updateParticipants();
        const state = channel.presenceState();
        Object.entries(state).forEach(([key, entries]) => {
          const peerId = entries?.[0]?.user_id || key;
          if (peerId !== userId && String(userId).localeCompare(String(peerId)) < 0 && !peersRef.current[peerId]) {
            const peer = createPeer(peerId);
            peer.createOffer().then((offer) => peer.setLocalDescription(offer)).then(() => {
              sendSignal({ to: peerId, kind: "offer", description: peer.localDescription });
            }).catch((error) => console.error("Voice offer error:", error));
          }
        });
      })
      .on("presence", { event: "join" }, updateParticipants)
      .on("presence", { event: "leave" }, (event) => {
        updateParticipants();
        const peerId = event.key;
        peersRef.current[peerId]?.close();
        delete peersRef.current[peerId];
        setRemoteStreams((previous) => {
          const next = { ...previous };
          delete next[peerId];
          return next;
        });
        setRemoteVideoStreams((previous) => {
          const next = { ...previous };
          delete next[peerId];
          return next;
        });
        delete screenSendersRef.current[peerId];
      })
      .on("broadcast", { event: "voice-signal" }, async ({ payload }) => {
        if (!payload || payload.to !== userId || !payload.from) return;
        try {
          const peer = createPeer(payload.from);
          if (payload.kind === "offer") {
            await peer.setRemoteDescription(new RTCSessionDescription(payload.description));
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            sendSignal({ to: payload.from, kind: "answer", description: peer.localDescription });
          } else if (payload.kind === "answer") {
            if (peer.signalingState === "have-local-offer") {
              await peer.setRemoteDescription(new RTCSessionDescription(payload.description));
            }
          } else if (payload.kind === "candidate" && payload.candidate) {
            await peer.addIceCandidate(new RTCIceCandidate(payload.candidate));
          }
        } catch (error) {
          console.error("Voice signaling error:", error);
        }
      })
      .subscribe(async (status) => {
        if (status !== "SUBSCRIBED" || cancelled) return;
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          if (cancelled) {
            stream.getTracks().forEach((track) => track.stop());
            return;
          }
          localStreamRef.current = stream;
          setJoined(true);
          await channel.track({ user_id: userId, name: userName || "Użytkownik", avatar: userAvatar || "" });
          updateParticipants();
        } catch (error) {
          console.error("Microphone error:", error);
          setVoiceError(error.name === "NotAllowedError" ? "Zezwól PreCORD na dostęp do mikrofonu." : "Nie udało się uruchomić mikrofonu.");
        }
      });

    return () => {
      cancelled = true;
      Object.values(peersRef.current).forEach((peer) => peer.close());
      peersRef.current = {};
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      screenStreamRef.current?.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
      screenSendersRef.current = {};
      supabase.removeChannel(channel);
      onParticipantsChange?.([]);
    };
  }, [serverId, channelName, userId, userName, userAvatar, onParticipantsChange]);

  useEffect(() => {
    onParticipantsChange?.(participants);
  }, [participants, onParticipantsChange]);

  useEffect(() => {
    Object.entries(audioRefs.current).forEach(([id, audio]) => {
      if (audio) {
        audio.srcObject = remoteStreams[id] || null;
        audio.muted = deafened;
        audio.play?.().catch(() => {});
      }
    });
  }, [remoteStreams, deafened]);

  useEffect(() => {
    (localStreamRef.current?.getAudioTracks() || []).forEach((track) => { track.enabled = !muted; });
  }, [muted, joined]);

  const stopScreenShare = async () => {
    const stream = screenStreamRef.current;
    if (!stream) return;
    screenStreamRef.current = null;
    await Promise.all(Object.values(screenSendersRef.current).map((sender) => sender.replaceTrack(null).catch(() => {})));
    stream.getTracks().forEach((track) => track.stop());
    setScreenStream(null);
  };

  const startScreenShare = async () => {
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        setVoiceError("Udostępnianie ekranu nie jest obsługiwane w tej wersji aplikacji.");
        return;
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
      const track = stream.getVideoTracks()[0];
      if (!track) return;
      screenStreamRef.current = stream;
      setScreenStream(stream);
      await Promise.all(Object.values(screenSendersRef.current).map((sender) => sender.replaceTrack(track)));
      track.onended = () => { stopScreenShare(); };
      setVoiceError("");
    } catch (error) {
      if (error.name !== "NotAllowedError") console.error("Screen share error:", error);
      if (error.name !== "NotAllowedError") setVoiceError("Nie udało się rozpocząć udostępniania ekranu.");
    }
  };

  return (
    <div className="voice-room-panel">
      <div className="voice-room-header">
        <div className="voice-room-title"><Volume2 size={22} /><div><h2>{channelName}</h2><span>{joined ? "Połączono z kanałem głosowym" : "Łączenie z kanałem…"}</span></div></div>
        <span className="voice-live-indicator">GŁOSOWY</span>
      </div>
      {voiceError ? <div className="voice-error">{voiceError}</div> : (
        <div className="voice-participants">
          {participants.map((person) => (
            <div className="voice-participant" key={person.id}>
              <div className="voice-participant-avatar">
  {person.avatar ? (
    <img src={person.avatar} alt={person.name} />
  ) : (
    (person.name || "U").charAt(0).toUpperCase()
  )}
</div>
              <strong>{person.name}{person.id === userId ? " (Ty)" : ""}</strong>
              <span className="voice-speaking-dot" />
            </div>
          ))}
          {participants.length === 0 && <p>Oczekiwanie na uczestników…</p>}
        </div>
      )}
      {(screenStream || Object.keys(remoteVideoStreams).length > 0) && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, margin: "14px 0" }}>
          {screenStream && <div style={{ minWidth: 0 }}><div style={{ fontSize: 12, marginBottom: 6, color: "#ffad46" }}>Twój ekran — LIVE</div><video autoPlay muted playsInline ref={(node) => {
  if (node && node.srcObject !== screenStream) {
    node.srcObject = screenStream;
  }
}} style={{ width: "100%", maxHeight: 360, background: "#080808", borderRadius: 10, objectFit: "contain" }} /></div>}
          {Object.entries(remoteVideoStreams).map(([id, stream]) => <div key={id} style={{ minWidth: 0 }}><div style={{ fontSize: 12, marginBottom: 6, color: "#ffad46" }}>{participants.find((person) => person.id === id)?.name || "Użytkownik"} — LIVE</div><video autoPlay playsInline ref={(node) => { if (node) node.srcObject = stream; }} style={{ width: "100%", maxHeight: 360, background: "#080808", borderRadius: 10, objectFit: "contain" }} /></div>)}
        </div>
      )}
      <div className="voice-controls">
        <button type="button" className={muted ? "is-active" : ""} title={muted ? "Włącz mikrofon" : "Wycisz mikrofon"} onClick={() => setMuted((value) => !value)}>{muted ? <MicOff size={19} /> : <Mic size={19} />}</button>
        <button type="button" className={deafened ? "is-active" : ""} title={deafened ? "Włącz dźwięk" : "Wyłącz dźwięk"} onClick={() => setDeafened((value) => !value)}>{deafened ? <VolumeX size={19} /> : <Headphones size={19} />}</button>
        <button type="button" className={screenStream ? "is-active" : ""} title={screenStream ? "Zatrzymaj transmisję" : "Udostępnij ekran"} onClick={screenStream ? stopScreenShare : startScreenShare}>{screenStream ? "■ Zatrzymaj stream" : "▣ Udostępnij ekran"}</button>
        <button type="button" className="voice-leave-button" title="Rozłącz" onClick={onLeave}><PhoneOff size={19} /> Rozłącz</button>
      </div>
      {Object.keys(remoteStreams).map((id) => <audio key={id} autoPlay ref={(node) => { audioRefs.current[id] = node; }} />)}
    </div>
  );
}

function DMVoiceCall({ call, userId, userName, userAvatar, onLeave }) {
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  const [remoteStream, setRemoteStream] = useState(null);
  const [remoteVideoStream, setRemoteVideoStream] = useState(null);
  const [screenStream, setScreenStream] = useState(null);
  const [showScreenPicker, setShowScreenPicker] = useState(false);
  const [screenSources, setScreenSources] = useState([]);
  const [loadingScreenSources, setLoadingScreenSources] = useState(false);
  const [selectedScreenSourceId, setSelectedScreenSourceId] = useState("");

  const peerRef = useRef(null);
  const channelRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const videoSenderRef = useRef(null);
  const audioRef = useRef(null);

  useEffect(() => {
    if (!call?.callId || !call?.peerId || !userId) return;

    let cancelled = false;
    let localReady = false;
    let remoteReady = false;
    let offerSent = false;
    let pendingCandidates = [];
    let readyInterval = null;

    const roomId = [userId, call.peerId].sort().join("-");

    const channel = supabase.channel(
      `precord-dm-webrtc-${roomId}`,
      {
        config: {
          broadcast: { self: false },
        },
      }
    );

    channelRef.current = channel;

    const sendSignal = async (kind, data = {}) => {
      if (!channelRef.current || cancelled) return;

      await channelRef.current.send({
        type: "broadcast",
        event: "dm-webrtc",
        payload: {
          callId: call.callId,
          from: userId,
          to: call.peerId,
          kind,
          ...data,
        },
      });
    };

    const peer = new RTCPeerConnection({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
      ],
    });

    peerRef.current = peer;
    videoSenderRef.current = peer.addTransceiver("video", { direction: "sendrecv" }).sender;

    const flushCandidates = async () => {
      for (const candidate of pendingCandidates) {
        await peer.addIceCandidate(candidate);
      }

      pendingCandidates = [];
    };

    const createOffer = async () => {
      if (
        cancelled ||
        offerSent ||
        !localReady ||
        !remoteReady ||
        call.direction !== "outgoing"
      ) {
        return;
      }

      try {
        offerSent = true;

        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);

        await sendSignal("offer", {
          description: peer.localDescription,
        });
      } catch (err) {
        console.error("DM offer error:", err);
        setError("Nie udało się rozpocząć połączenia.");
      }
    };

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal("candidate", {
          candidate: event.candidate,
        });
      }
    };

    peer.ontrack = (event) => {
  const stream = event.streams?.[0] || new MediaStream([event.track]);

  if (event.track.kind === "video") {
    const track = event.track;

    const showVideo = () => {
      if (track.readyState === "live" && !track.muted) {
        setRemoteVideoStream(stream);
      }
    };

    const hideVideo = () => {
      setRemoteVideoStream((current) =>
        current === stream ? null : current
      );
    };

    track.addEventListener("unmute", showVideo);
    track.addEventListener("mute", hideVideo);
    track.addEventListener("ended", hideVideo);

    showVideo();
    return;
  }

  setRemoteStream(stream);
};

    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "connected") {
        setConnected(true);
      }

      if (
        ["failed", "closed", "disconnected"].includes(
          peer.connectionState
        )
      ) {
        setConnected(false);
      }
    };

    const handleSignal = async ({ payload }) => {
      if (
        !payload ||
        payload.callId !== call.callId ||
        payload.to !== userId ||
        payload.from !== call.peerId
      ) {
        return;
      }

      try {
        if (payload.kind === "ready") {
          remoteReady = true;
          await createOffer();
        }

        if (payload.kind === "offer") {
          await peer.setRemoteDescription(
            new RTCSessionDescription(payload.description)
          );

          await flushCandidates();

          const answer = await peer.createAnswer();

          await peer.setLocalDescription(answer);

          await sendSignal("answer", {
            description: peer.localDescription,
          });
        }

        if (payload.kind === "answer") {
          if (peer.signalingState === "have-local-offer") {
            await peer.setRemoteDescription(
              new RTCSessionDescription(payload.description)
            );

            await flushCandidates();
          }
        }

        if (payload.kind === "candidate" && payload.candidate) {
          const candidate = new RTCIceCandidate(
            payload.candidate
          );

          if (peer.remoteDescription) {
            await peer.addIceCandidate(candidate);
          } else {
            pendingCandidates.push(candidate);
          }
        }
        if (payload.kind === "screen-stop") {
  setRemoteVideoStream(null);
}
      } catch (err) {
        console.error("DM WebRTC error:", err);
        setError("Problem z połączeniem głosowym.");
      }
    };

    const start = async () => {
      try {
        await new Promise((resolve, reject) => {
          channel
            .on(
              "broadcast",
              { event: "dm-webrtc" },
              handleSignal
            )
            .subscribe((status) => {
              if (status === "SUBSCRIBED") {
                resolve();
              }

              if (
                status === "CHANNEL_ERROR" ||
                status === "TIMED_OUT"
              ) {
                reject(
                  new Error("Nie udało się połączyć z kanałem rozmowy.")
                );
              }
            });
        });

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        localStreamRef.current = stream;

        stream.getTracks().forEach((track) => {
          peer.addTrack(track, stream);
        });

        localReady = true;

        await sendSignal("ready");

        readyInterval = setInterval(() => {
          if (!cancelled && !connected) {
            sendSignal("ready");
          }
        }, 1500);

        await createOffer();

      } catch (err) {
        console.error("DM call error:", err);

        setError(
          err.name === "NotAllowedError"
            ? "Zezwól PreCORD na dostęp do mikrofonu."
            : "Nie udało się uruchomić rozmowy."
        );
      }
    };

    start();

    return () => {
      cancelled = true;

      if (readyInterval) {
        clearInterval(readyInterval);
      }

      peer.close();
      peerRef.current = null;

      localStreamRef.current
        ?.getTracks()
        .forEach((track) => track.stop());

      localStreamRef.current = null;
screenStreamRef.current?.getTracks().forEach((track) => {
  track.onended = null;
  track.stop();
});

screenStreamRef.current = null;
videoSenderRef.current = null;

setRemoteVideoStream(null);
setScreenStream(null);

      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [call.callId, call.peerId, call.direction, userId]);

  useEffect(() => {
    localStreamRef.current
      ?.getAudioTracks()
      .forEach((track) => {
        track.enabled = !muted;
      });
  }, [muted]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.srcObject = remoteStream;
      audioRef.current.muted = deafened;
      audioRef.current.play?.().catch(() => {});
    }
  }, [remoteStream, deafened]);

  const stopScreenShare = async () => {
  const stream = screenStreamRef.current;

  if (!stream) return;

  screenStreamRef.current = null;

  try {
    if (videoSenderRef.current) {
      await videoSenderRef.current.replaceTrack(null);
    }
  } catch (error) {
    console.error("DM screen stop error:", error);
  }

  // Informujemy drugą osobę o zakończeniu transmisji.
  try {
    await channelRef.current?.send({
      type: "broadcast",
      event: "dm-webrtc",
      payload: {
        callId: call.callId,
        from: userId,
        to: call.peerId,
        kind: "screen-stop",
      },
    });
  } catch (error) {
    console.error("DM screen stop signal error:", error);
  }

  stream.getTracks().forEach((track) => {
    track.onended = null;
    track.stop();
  });

  setScreenStream(null);
};
  const openScreenPicker = async () => {
    const desktopAPI = window.precordDesktop;

    if (!desktopAPI?.getScreenSources) {
      setError("Nie można otworzyć wyboru ekranu. Sprawdź preload.js.");
      return;
    }

    setLoadingScreenSources(true);
    setShowScreenPicker(true);
    setScreenSources([]);
    setSelectedScreenSourceId("");

    try {
      const sources = await desktopAPI.getScreenSources();
      setScreenSources(Array.isArray(sources) ? sources : []);
      if (sources?.length) {
        setSelectedScreenSourceId(sources[0].id);
      }
    } catch (shareError) {
      console.error("Nie udało się pobrać ekranów:", shareError);
      setError("Nie udało się pobrać listy ekranów i okien.");
      setShowScreenPicker(false);
    } finally {
      setLoadingScreenSources(false);
    }
  };

 const startScreenShare = async () => {
  if (screenStreamRef.current) return;

  const source = screenSources.find(
    (item) => item.id === selectedScreenSourceId
  );

  if (!source) return;

  let stream = null;

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: "desktop",
          chromeMediaSourceId: source.id,
          maxFrameRate: 30,
        },
      },
    });

    const track = stream.getVideoTracks()[0];

    if (!track) {
      stream.getTracks().forEach((item) => item.stop());
      return;
    }

    screenStreamRef.current = stream;

    track.onended = () => {
      stopScreenShare();
    };

    if (!videoSenderRef.current) {
      throw new Error("Brak nadajnika obrazu WebRTC.");
    }

    await videoSenderRef.current.replaceTrack(track);

    setScreenStream(stream);
    setShowScreenPicker(false);
    setError("");

  } catch (shareError) {
    console.error("DM screen share error:", shareError);

    screenStreamRef.current = null;

    if (stream) {
      stream.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
    }

    setScreenStream(null);
    setError("Nie udało się rozpocząć udostępniania ekranu.");
  }
};

  const leaveCall = () => {
    onLeave?.();
  };

  return (
    <div className="dm-voice-call-panel">
      <div className="dm-voice-call-header">
        <div>
          <strong>Rozmowa głosowa</strong>
          <span>
            {connected
              ? "Połączono"
              : error
                ? "Wystąpił problem"
                : "Łączenie..."}
          </span>
        </div>

        <span className="voice-live-indicator">
          DM VOICE
        </span>
      </div>

      <div className="dm-voice-call-scroll">
      <div className="dm-voice-call-user">
        <div className="dm-voice-call-avatar">
          {call.peerAvatar ? (
            <img src={call.peerAvatar} alt="" />
          ) : (
            (call.peerName || "U").charAt(0).toUpperCase()
          )}
        </div>

        <strong>{call.peerName || "Użytkownik"}</strong>

        <span>
          {error ||
            (connected
              ? "Rozmowa trwa"
              : "Oczekiwanie na połączenie")}
        </span>
      </div>

      {(screenStream || remoteVideoStream) && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, margin: "14px 0" }}>
          {screenStream && <div style={{ minWidth: 0 }}><div style={{ fontSize: 12, marginBottom: 6, color: "#ffad46" }}>Twój ekran — LIVE</div><video autoPlay muted playsInline ref={(node) => { if (node) node.srcObject = screenStream; }} style={{ width: "100%", maxHeight: 360, background: "#080808", borderRadius: 10, objectFit: "contain" }} /></div>}
          {remoteVideoStream && <div style={{ minWidth: 0 }}><div style={{ fontSize: 12, marginBottom: 6, color: "#ffad46" }}>{call.peerName || "Znajomy"} — LIVE</div><video autoPlay playsInline ref={(node) => {
  if (node && node.srcObject !== remoteVideoStream) {
    node.srcObject = remoteVideoStream;
  }
}} style={{ width: "100%", maxHeight: 360, background: "#080808", borderRadius: 10, objectFit: "contain" }} /></div>}
        </div>
      )}
      </div>

      <div className="voice-controls">
        <button
          type="button"
          className={muted ? "is-active" : ""}
          title={muted ? "Włącz mikrofon" : "Wycisz mikrofon"}
          onClick={() => setMuted((value) => !value)}
        >
          {muted ? <MicOff size={19} /> : <Mic size={19} />}
        </button>

        <button
          type="button"
          className={deafened ? "is-active" : ""}
          title={deafened ? "Włącz dźwięk" : "Wyłącz dźwięk"}
          onClick={() => setDeafened((value) => !value)}
        >
          {deafened ? (
            <VolumeX size={19} />
          ) : (
            <Headphones size={19} />
          )}
        </button>

        <button
          type="button"
          className={screenStream ? "is-active" : ""}
          onClick={screenStream ? stopScreenShare : openScreenPicker}
          title={screenStream ? "Zatrzymaj transmisję" : "Udostępnij ekran"}
        >
          <button
  type="button"
  className={screenStream ? "is-active" : ""}
  onClick={screenStream ? stopScreenShare : openScreenPicker}
  title={screenStream ? "Zatrzymaj transmisję" : "Udostępnij ekran"}
>
  {screenStream ? (
    <Square size={19} />
  ) : (
    <Monitor size={19} />
  )}
</button>
        </button>
        <button
          type="button"
          className="voice-leave-button"
          onClick={leaveCall}
          title="Zakończ rozmowę"
        >
          <PhoneOff size={19} />
          Rozłącz
        </button>
      </div>

      <audio ref={audioRef} autoPlay />

      {showScreenPicker && (
        <div className="dm-screen-picker-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowScreenPicker(false);
        }}>
          <div className="dm-screen-picker" role="dialog" aria-modal="true" aria-label="Wybierz ekran do udostępnienia">
            <div className="dm-screen-picker-header">
              <div>
                <span className="dm-screen-picker-eyebrow">PRECORD • LIVE</span>
                <h3>Udostępnij ekran</h3>
                <p>Wybierz ekran lub okno, które chcesz pokazać rozmówcy.</p>
              </div>
              <button type="button" className="dm-screen-picker-close" onClick={() => setShowScreenPicker(false)} aria-label="Zamknij">×</button>
            </div>

            <div className="dm-screen-picker-content">
              {loadingScreenSources ? (
                <div className="dm-screen-picker-empty">Wyszukiwanie ekranów i okien…</div>
              ) : screenSources.length === 0 ? (
                <div className="dm-screen-picker-empty">Nie znaleziono żadnych ekranów ani okien.</div>
              ) : (
                <div className="dm-screen-picker-grid">
                  {screenSources.map((source) => (
                    <button
                      type="button"
                      key={source.id}
                      className={`dm-screen-source-card ${selectedScreenSourceId === source.id ? "is-selected" : ""}`}
                      onClick={() => setSelectedScreenSourceId(source.id)}
                    >
                      <span className="dm-screen-source-preview">
                        {source.thumbnail ? (
                          <img src={source.thumbnail} alt="" />
                        ) : (
                          <span className="dm-screen-source-placeholder">▣</span>
                        )}
                      </span>
                      <span className="dm-screen-source-name">{source.name}</span>
                      <span className="dm-screen-source-type">{source.id.startsWith("screen:") ? "EKRAN" : "OKNO"}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="dm-screen-picker-footer">
              <span>Udostępniaj tylko to, co chcesz pokazać.</span>
              <div>
                <button type="button" className="dm-screen-picker-cancel" onClick={() => setShowScreenPicker(false)}>Anuluj</button>
                <button type="button" className="dm-screen-picker-share" onClick={startScreenShare} disabled={loadingScreenSources || !selectedScreenSourceId}>Udostępnij</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
} 





export default function App() {
  useEffect(() => {
  const interval = setInterval(() => {
    setPresenceTick((previous) => previous + 1);
  }, 10000);

  return () => clearInterval(interval);
}, []);
  useEffect(() => {
  if (window.precordWindow?.getVersion) {
    window.precordWindow.getVersion()
      .then((version) => setAppVersion(version))
      .catch(() => setAppVersion("Nieznana"));
  } else {
    setAppVersion("Wersja przeglądarkowa");
  }
}, []);
useEffect(() => {
  const checkVersion = async () => {
    try {
      const status = await window.precordWindow?.getUpdateStatus();

      if (status) {
        setAppVersion(status.current);
        setLatestVersion(status.latest);
      }
    } catch (error) {
      console.error("Nie udało się sprawdzić wersji:", error);
    }
  };

  checkVersion();

  const interval = setInterval(checkVersion, 5000);

  return () => clearInterval(interval);
}, []);
  const [session, setSession] = useState(null);
  const [serverUnreadCounts, setServerUnreadCounts] = useState({});
  const serverUnreadStorageUserRef = useRef("");
  const [onlineUserIds, setOnlineUserIds] = useState([]);
  const [onlineUserStatuses, setOnlineUserStatuses] = useState({});
const [authLoading, setAuthLoading] = useState(true);
const [profileLoaded, setProfileLoaded] = useState(false);
const [databaseMembers, setDatabaseMembers] = useState([]);
const [serverReloadVersion, setServerReloadVersion] = useState(0);
const serverToOpenAfterReloadRef = useRef("");
const [serverMemberships, setServerMemberships] = useState({
  serverId: "",
  userIds: [],
});
const [databaseChannels, setDatabaseChannels] = useState([]);
const [createVoiceChannelOpen, setCreateVoiceChannelOpen] = useState(false);
const [newVoiceChannelName, setNewVoiceChannelName] = useState("");
const [activeVoiceChannel, setActiveVoiceChannel] = useState(null);
const [voiceParticipants, setVoiceParticipants] = useState([]);
const [databaseMessages, setDatabaseMessages] = useState([]);
const [authEmail, setAuthEmail] = useState("");
const [authPassword, setAuthPassword] = useState("");
const [isRegistering, setIsRegistering] = useState(false);
const [authError, setAuthError] = useState("");
const [authSuccess, setAuthSuccess] = useState("");
const [appVersion, setAppVersion] = useState(null);
const [latestVersion, setLatestVersion] = useState(null);
useEffect(() => {
  let isMounted = true;

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    if (isMounted) {
      setSession(session);
      setAuthLoading(false);
    }
  });

  async function loadSession() {
    const { data, error } = await supabase.auth.getSession();
    console.log("SESJA PO PONOWNYM URUCHOMIENIU:", data?.session);

    if (error) {
      console.error("Błąd pobierania sesji:", error);
    }

    if (isMounted) {
      setSession(data?.session ?? null);
      setAuthLoading(false);
    }
  }

  loadSession();

  return () => {
    isMounted = false;
    subscription.unsubscribe();
  };
}, []);











  const [kickedMembers, setKickedMembers] = useState({});
const [mutedMembers, setMutedMembers] = useState(() => {
  try {
    const saved =
      JSON.parse(localStorage.getItem("precord_muted_members")) || {};

    return Object.fromEntries(
      Object.entries(saved).map(([serverId, members]) => [
        serverId,
        (members || []).map((item) =>
          typeof item === "string"
            ? { id: item, until: null }
            : item
        ),
      ])
    );
  } catch {
    return {};
  }
});
const [bannedMembers, setBannedMembers] = useState(() => {
  try {
    const saved =
      JSON.parse(localStorage.getItem("precord_banned_members")) || {};

    return Object.fromEntries(
      Object.entries(saved).map(([serverId, members]) => [
        serverId,
        (members || []).map((item) =>
          typeof item === "string"
            ? { id: item, until: null }
            : item
        ),
      ])
    );
  } catch {
    return {};
  }
});
const [blockedUsers, setBlockedUsers] = useState(() => {
  try {
    return JSON.parse(localStorage.getItem("precord_blocked_users")) || [];
  } catch {
    return [];
  }
});
const [banConfirmMember, setBanConfirmMember] = useState(null);
const [banDuration, setBanDuration] = useState("300000");
const [kickConfirmMember, setKickConfirmMember] = useState(null);
const [muteConfirmMember, setMuteConfirmMember] = useState(null);
const [muteDuration, setMuteDuration] = useState("300000");
useEffect(() => {
  localStorage.setItem(
    "precord_banned_members",
    JSON.stringify(bannedMembers)
  );
}, [bannedMembers]);
useEffect(() => {
  const cleanupExpiredBans = () => {
    setBannedMembers((previous) => {
      const now = Date.now();
      let changed = false;
      const updated = { ...previous };

      Object.entries(previous).forEach(([serverId, members]) => {
        const activeMembers = (members || []).filter(
          (item) => item.until === null || item.until > now
        );

        if (activeMembers.length !== (members || []).length) {
          updated[serverId] = activeMembers;
          changed = true;
        }
      });

      return changed ? updated : previous;
    });
  };

  cleanupExpiredBans();

  const interval = setInterval(cleanupExpiredBans, 10000);

  return () => clearInterval(interval);
}, []);
useEffect(() => {
  localStorage.setItem(
    "precord_blocked_users",
    JSON.stringify(blockedUsers)
  );
}, [blockedUsers]);
useEffect(() => {
  localStorage.setItem(
    "precord_muted_members",
    JSON.stringify(mutedMembers)
  );
}, [mutedMembers]);
useEffect(() => {
  const cleanupExpiredMutes = () => {
    setMutedMembers((previous) => {
      const now = Date.now();
      let changed = false;
      const updated = { ...previous };

      Object.entries(previous).forEach(([serverId, members]) => {
        const activeMembers = (members || []).filter(
          (item) =>
            typeof item === "string" ||
            item.until === null ||
            item.until > now
        );

        if (activeMembers.length !== (members || []).length) {
          updated[serverId] = activeMembers;
          changed = true;
        }
      });

      return changed ? updated : previous;
    });
  };

  cleanupExpiredMutes();

  const interval = setInterval(cleanupExpiredMutes, 10000);

  return () => clearInterval(interval);
}, []);
  const [currentUserId] = useState(() => {
    let id = localStorage.getItem("precord_user_id");

    if (!id) {
      id = createId();
      localStorage.setItem("precord_user_id", id);
    }

    return id;
  });

  const actorUserId = session?.user?.id || currentUserId;




      
  // SERWERY
  const [servers, setServers] = useState(() => {
  const savedServers = loadStoredArray("precord_servers");

  return savedServers.map((server) =>
    server.ownerId === "olek"
      ? { ...server, ownerId: currentUserId }
      : server
  );
});

useEffect(() => {
  if (!session?.user?.id) return;

  async function loadServers() {
    const { data: memberships, error: membershipError } = await supabase
      .from("server_members")
      .select("server_id")
      .eq("user_id", session.user.id);


if (membershipError) {
  console.error("Błąd pobierania członkostwa:", membershipError);
  showToast(membershipError.message, "error");
  return;
}


    const serverIds = (memberships || []).map((item) => item.server_id);
    console.log("MOJE SERVER IDS:", serverIds);
console.log("MOJA SESJA:", session.user.id);

    if (serverIds.length === 0) {
      setServers([]);
      setActiveServerId("");
      return;
    }

    const { data, error } = await supabase
      .from("servers")
      .select("*")
      .in("id", serverIds)
      .order("created_at", { ascending: true });
console.log("POBRANE SERWERY:", data);
console.log("BŁĄD SERWERÓW:", error);
    if (error) {
      console.error("Błąd pobierania serwerów:", error);
      showToast("Nie udało się pobrać serwerów.", "error");
      return;
    }
const { data: channelData, error: channelError } = await supabase
  .from("server_channels")
  .select("server_id, name")
  .in("server_id", serverIds);

if (channelError) {
  console.error("Błąd pobierania kanałów:", channelError);
  showToast("Nie udało się pobrać kanałów.", "error");
  return;
}

const channelsByServer = {};

(channelData || []).forEach((channel) => {
  if (!channelsByServer[channel.server_id]) {
    channelsByServer[channel.server_id] = [];
  }

  if (!String(channel.name || "").startsWith("voice:")) {
    channelsByServer[channel.server_id].push(channel.name);
  }
});


const { data: inviteData, error: inviteError } = await supabase
  .from("server_invites")
  .select("id, server_id, code, created_at, uses")
  .in("server_id", serverIds);

if (inviteError) {
  console.error("Błąd pobierania zaproszeń:", inviteError);
}

const invitesByServer = {};
(inviteData || []).forEach((invite) => {
  if (!invitesByServer[invite.server_id]) {
    invitesByServer[invite.server_id] = [];
  }

  invitesByServer[invite.server_id].push({
    code: invite.code,
    createdAt: invite.created_at,
    uses: invite.uses,
  });
});

const { data: roleData, error: roleError } = await supabase
  .from("server_roles")
  .select("id, server_id, name, color, permissions")
  .in("server_id", serverIds);

if (roleError) {
  console.error("Błąd pobierania ról:", roleError);
  showToast("Nie udało się pobrać ról.", "error");
  return;
}

const { data: memberRoleData, error: memberRoleError } = await supabase
  .from("server_member_roles")
  .select("server_id, role_id, user_id")
  .in("server_id", serverIds);

if (memberRoleError) {
  console.error("Błąd pobierania przypisanych ról:", memberRoleError);
  showToast("Nie udało się pobrać przypisanych ról.", "error");
  return;
}

const rolesByServer = {};
const memberRolesByServer = {};

(roleData || []).forEach((role) => {
  if (!rolesByServer[role.server_id]) {
    rolesByServer[role.server_id] = [];
  }

  rolesByServer[role.server_id].push({
    id: role.id,
    name: role.name,
    color: role.color,
    permissions: role.permissions || {},
  });
});

(memberRoleData || []).forEach((item) => {
  if (!memberRolesByServer[item.server_id]) {
    memberRolesByServer[item.server_id] = {};
  }

  if (!memberRolesByServer[item.server_id][item.user_id]) {
    memberRolesByServer[item.server_id][item.user_id] = [];
  }

  memberRolesByServer[item.server_id][item.user_id].push(item.role_id);
});




setServers((previous) => {
  const loadedServers = (data || []).map((item) => {
    const existing = previous.find(
      (server) => server.id === item.id
    );

    return {
      ...(existing || {}),
      id: item.id,
      ownerId: item.owner_id,
      name: item.name,
      description: item.description || "",
      icon: item.icon || "🌐",
      channels: channelsByServer[item.id]?.length
  ? channelsByServer[item.id]
  : ["ogólny"],
      categories: existing?.categories || [],
      channelMessages: existing?.channelMessages || { ogólny: [] },
      createdAt: item.created_at,
      invites: inviteError
        ? existing?.invites || []
        : invitesByServer[item.id] || [],
roles: rolesByServer[item.id] || [],
memberRoles: memberRolesByServer[item.id] || {},
    };
  });

  const serverToOpen = serverToOpenAfterReloadRef.current;
  const shouldOpenJoinedServer = loadedServers.some(
    (server) => server.id === serverToOpen
  );

  setActiveServerId((currentId) =>
    shouldOpenJoinedServer
      ? serverToOpen
      : loadedServers.some((server) => server.id === currentId)
        ? currentId
        : loadedServers[0]?.id || ""
  );

  if (shouldOpenJoinedServer) {
    const joinedServer = loadedServers.find(
      (server) => server.id === serverToOpen
    );
    setActiveChannel(joinedServer?.channels?.[0] || "");
    serverToOpenAfterReloadRef.current = "";
  }

  return loadedServers;
});

  }

  loadServers();
}, [session, serverReloadVersion]);







  const [activeServerId, setActiveServerId] = useState(
    () => localStorage.getItem("precord_active_server") || ""
  );

  const activeServer = servers.find((server) => server.id === activeServerId) || null;

  useEffect(() => {
    let cancelled = false;

    if (!session?.user?.id || !activeServerId) {
      setServerMemberships({ serverId: "", userIds: [] });
      return;
    }

    async function loadServerMemberships() {
      const { data, error } = await supabase
        .from("server_members")
        .select("user_id")
        .eq("server_id", activeServerId);

      if (cancelled) return;

      if (error) {
        console.error("Błąd pobierania członków serwera:", error);
        setServerMemberships({ serverId: activeServerId, userIds: [] });
        return;
      }

      setServerMemberships({
        serverId: activeServerId,
        userIds: [...new Set((data || []).map((member) => member.user_id))],
      });
    }

    loadServerMemberships();

    const membershipChannel = supabase
      .channel(`server-members-${activeServerId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "server_members",
          filter: `server_id=eq.${activeServerId}`,
        },
        () => loadServerMemberships()
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(membershipChannel);
    };
  }, [session?.user?.id, activeServerId]);
  
  const channels = activeServer?.channels || [];
  const voiceChannels = databaseChannels.filter((channel) => String(channel.name || "").startsWith("voice:")).map((channel) => ({ ...channel, displayName: channel.name.slice(6) }));
  const channelMessages = activeServer?.channelMessages || {};

  const [activeChannel, setActiveChannel] = useState(
    () => localStorage.getItem("precord_active_channel") || ""
  );
  const [activeNavigation, setActiveNavigation] = useState(
    () => localStorage.getItem("precord_active_navigation") || "precord"
  );
  // MOBILNA NAWIGACJA
const [mobileTab, setMobileTab] = useState("messages");
  const activeNavigationRef = useRef(activeNavigation);
  activeNavigationRef.current = activeNavigation;
  const activeServerIdRef = useRef(activeServerId);
  activeServerIdRef.current = activeServerId;

  const activeDatabaseChannel = databaseChannels.find(
    (channel) => channel.name === activeChannel
  );
  const activeDatabaseChannelIdRef = useRef(activeDatabaseChannel?.id || "");
  activeDatabaseChannelIdRef.current = activeDatabaseChannel?.id || "";
  
useEffect(() => {
  if (!session?.user?.id || !activeServerId) {
    setDatabaseChannels([]);
    return;
  }

  async function loadChannels() {
    setDatabaseChannels([]);
    const { data, error } = await supabase
      .from("server_channels")
      .select("id, server_id, name")
      .eq("server_id", activeServerId);

    if (error) {
      console.error("Błąd pobierania kanałów:", error);
      return;
    }

    setDatabaseChannels(data || []);
    console.log("Kanały pobrane z Supabase:", data);
  }

  loadChannels();
}, [session, activeServerId]);



useEffect(() => {
  if (!session?.user?.id || !activeServerId || !activeChannel) {
    setDatabaseMessages([]);
    return;
  }

  const databaseChannel = activeDatabaseChannel;

  if (!databaseChannel) return;

  let cancelled = false;
  let newestKnownAt = null;

  function rememberLatestMessage(message) {
    if (
      message?.created_at &&
      (!newestKnownAt || new Date(message.created_at) > new Date(newestKnownAt))
    ) {
      newestKnownAt = message.created_at;
    }
  }

  async function loadMessages() {
    const { data, error } = await supabase
      .from("server_messages")
      .select("*")
      .eq("server_id", activeServerId)
      .eq("channel_id", databaseChannel.id)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Błąd pobierania wiadomości:", error);
      showToast("Nie udało się pobrać wiadomości.", "error");
      return;
    }

    if (cancelled) return;
    (data || []).forEach(rememberLatestMessage);
    setDatabaseMessages((previous) => {
      const messagesById = new Map(
        (data || []).map((message) => [message.id, message])
      );

      previous
        .filter(
          (message) =>
            message.server_id === activeServerId &&
            message.channel_id === databaseChannel.id
        )
        .forEach((message) => {
          if (!messagesById.has(message.id)) {
            messagesById.set(message.id, message);
          }
        });

      return [...messagesById.values()].sort(
        (a, b) => new Date(a.created_at) - new Date(b.created_at)
      );
    });
  }

  let serverPollInProgress = false;
  async function loadNewMessages() {
    if (
      cancelled ||
      activeNavigationRef.current === "dm" ||
      serverPollInProgress
    ) {
      return;
    }
    serverPollInProgress = true;

    try {
      let query = supabase
        .from("server_messages")
        .select("*")
        .eq("server_id", activeServerId)
        .eq("channel_id", databaseChannel.id);

      if (newestKnownAt) query = query.gt("created_at", newestKnownAt);

      const { data, error } = await query
        .order("created_at", { ascending: Boolean(newestKnownAt) })
        .limit(newestKnownAt ? 100 : 50);

      if (error) {
        console.error("Błąd synchronizacji wiadomości kanału:", error);
        return;
      }
      if (cancelled) return;

      const messages = newestKnownAt ? data || [] : [...(data || [])].reverse();
      messages.forEach(rememberLatestMessage);
      if (!messages.length) return;

      setDatabaseMessages((previous) => {
        const newMessages = messages.filter(
          (message) => !previous.some((item) => item.id === message.id)
        );
        return newMessages.length
          ? [...previous, ...newMessages].sort(
              (a, b) => new Date(a.created_at) - new Date(b.created_at)
            )
          : previous;
      });
    } finally {
      serverPollInProgress = false;
    }
  }

  loadMessages();
  const pollingInterval = setInterval(loadNewMessages, 3000);

  console.log("NASŁUCHUJĘ KANAŁU:", {
    serverId: activeServerId,
    channelId: databaseChannel.id,
    channelName: activeChannel,
  });

  const messagesChannel = supabase
    .channel(`messages-${databaseChannel.id}`)
    .on("broadcast", { event: "typing" }, (payload) => {
      const typingEvent = payload?.payload || payload || {};
      if (cancelled || typingEvent.userId === session?.user?.id) return;

      const typingName =
        databaseMembers.find((member) => member.id === typingEvent.userId)?.name ||
        typingEvent.username;
      if (!typingName) return;

      setServerTypingName(typingName);
      clearTimeout(serverTypingTimeoutRef.current);
      serverTypingTimeoutRef.current = setTimeout(() => {
        setServerTypingName("");
        serverTypingTimeoutRef.current = null;
      }, 2200);
    })
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "server_messages",
      },
      (payload) => {
        if (cancelled) return;
        rememberLatestMessage(payload.new);
        console.log("NOWA WIADOMOŚĆ REALTIME:", payload.new);

        setDatabaseMessages((previous) => {
          if (previous.some((message) => message.id === payload.new.id)) {
            return previous;
          }

          return [...previous, payload.new];
        });
      }
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "server_messages",
        filter: `server_id=eq.${activeServerId}`,
      },
      (payload) => {
        if (cancelled || payload.new.channel_id !== databaseChannel.id) return;

        setDatabaseMessages((previous) =>
          previous.map((message) =>
            message.id === payload.new.id ? payload.new : message
          )
        );
      }
    )
    .on(
      "postgres_changes",
      {
        event: "DELETE",
        schema: "public",
        table: "server_messages",
      },
      (payload) => {
        if (cancelled || !payload.old?.id) return;
        setDatabaseMessages((previous) =>
          previous.filter((message) => message.id !== payload.old.id)
        );
      }
    );

  serverTypingChannelRef.current = messagesChannel;
  serverTypingReadyRef.current = false;
  messagesChannel.subscribe((status, error) => {
    console.log("STATUS REALTIME:", status);
    if (error || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
      console.error("Błąd subskrypcji kanału wiadomości:", status, error);
    }
    if (serverTypingChannelRef.current === messagesChannel) {
      serverTypingReadyRef.current = status === "SUBSCRIBED";
    }
  });

  return () => {
    cancelled = true;
    clearInterval(pollingInterval);
    if (serverTypingChannelRef.current === messagesChannel) {
      serverTypingChannelRef.current = null;
    }
    serverTypingReadyRef.current = false;
    clearTimeout(serverTypingTimeoutRef.current);
    serverTypingTimeoutRef.current = null;
    setServerTypingName("");
    supabase.removeChannel(messagesChannel);
  };
}, [
  session?.user?.id,
  activeServerId,
  activeChannel,
  activeDatabaseChannel?.id,
]);



// PROFILE I USTAWIENIA
const [profileViewUser, setProfileViewUser] = useState(null);
const [settingsOpen, setSettingsOpen] = useState(false);
const [settings, setSettings] = useState(() =>
  loadStoredObject("precord_settings", defaultSettings)
);
const [newRoleName, setNewRoleName] = useState("");
const [selectedMember, setSelectedMember] = useState(null);
const [showMemberRoles, setShowMemberRoles] = useState(false);
const [selectedRoleId, setSelectedRoleId] = useState(null);
const [selectedMemberForRoles, setSelectedMemberForRoles] = useState(null);
const [showMemberRolePicker, setShowMemberRolePicker] = useState(false);
const [memberRoleSearch, setMemberRoleSearch] = useState("");
const [newRoleColor, setNewRoleColor] = useState("#ffad46");



const createCategory = () => {
  if (!hasServerPermission("manageChannels")) {
    showToast("Nie masz uprawnień do zarządzania kanałami!", "error");
    return;
  }

  const name = window.prompt("Podaj nazwę kategorii:");
  if (!name?.trim()) return;

  const normalizedName = name.trim();

  if (
    (activeServer?.categories || []).some(
      (category) =>
        category.name.toLowerCase() === normalizedName.toLowerCase()
    )
  ) {
    showToast("Kategoria o takiej nazwie już istnieje!", "error");
    return;
  }

  setCategories((previous) => [
    ...previous,
    {
      id: createId(),
      name: normalizedName,
      channels: [],
    },
  ]);
};





const renameCategory = (categoryId) => {
  if (!hasServerPermission("manageChannels")) {
   showToast("Nie masz uprawnień do zarządzania kanałami!", "error");
    return;
  }

  const category = (activeServer?.categories || []).find(
    (item) => item.id === categoryId
  );

  if (!category) return;

  setEditingCategoryId(categoryId);
  setEditingCategoryName(category.name);
  setRenameCategoryOpen(true);
};

const deleteCategory = (categoryId) => {
  if (!hasServerPermission("manageChannels")) {
    showToast("Nie masz uprawnień do zarządzania kanałami!", "error");
    return;
  }

  const category = (activeServer?.categories || []).find(
    (item) => item.id === categoryId
  );

  if (!category) return;

  setEditingCategoryId(categoryId);
  setEditingCategoryName(category.name);
  setDeleteCategoryOpen(true);
};


const saveCategoryName = () => {
  if (!hasServerPermission("manageChannels")) return;

  const name = editingCategoryName.trim();
  if (!name) return;

  setCategories((previous) =>
    previous.map((item) =>
      item.id === editingCategoryId
        ? { ...item, name }
        : item
    )
  );

  setRenameCategoryOpen(false);
  setEditingCategoryId(null);
  setEditingCategoryName("");
};

const confirmDeleteCategory = () => {
  if (!hasServerPermission("manageChannels")) {
  showToast("Nie masz uprawnień do usuwania kategorii!", "error");
  return;
}

  setCategories((previous) =>
    previous.filter((item) => item.id !== editingCategoryId)
  );

  setDeleteCategoryOpen(false);
  setEditingCategoryId(null);
  setEditingCategoryName("");
};

const moveChannelToCategory = (channelName, categoryId) => {
  if (!hasServerPermission("manageChannels")) {
    showToast("Nie masz uprawnień do zarządzania kanałami!", "error");
    return;
  }

  setCategories((previous) =>
    previous.map((category) => ({
      ...category,
      channels:
        category.id === categoryId
          ? [
              ...category.channels.filter((name) => name !== channelName),
              channelName,
            ]
          : category.channels.filter((name) => name !== channelName),
    }))
  );
};

function setChannelMessages(updater) {
  setServers((previous) =>
    previous.map((server) => {
      if (server.id !== activeServerId) return server;

      const next = typeof updater === "function"
        ? updater(server.channelMessages || {})
        : updater;

      return { ...server, channelMessages: next };
    })
  );
}

// KONTO I PROFIL
const [username, setUsername] = useState(
  () => localStorage.getItem("precord_username") || "Olek"
);
const [uniqueUsername, setUniqueUsername] = useState(
  () => localStorage.getItem("precord_unique_username") || "olek"
);
const userTag = `@${uniqueUsername}`;
const [profileDescription, setProfileDescription] = useState(
  () => localStorage.getItem("precord_description") || "Tworzę PreCORD 🚀"
);
const [avatar, setAvatar] = useState(
  () => localStorage.getItem("precord_avatar") || ""
);
const [userStatus, setUserStatus] = useState(
  () => localStorage.getItem("precord_status") || "online"
);

useEffect(() => {
  if (!session?.user?.id) {
    setOnlineUserIds([]);
    setOnlineUserStatuses({});
    return;
  }

  const presenceChannel = supabase.channel("precord-online-users", {
    config: {
      presence: {
        key: session.user.id,
      },
    },
  });

  const updateOnlineUsers = () => {
    const presenceState = presenceChannel.presenceState();

    const userIds = Object.keys(presenceState);
    const statuses = {};

    Object.entries(presenceState).forEach(([userId, presences]) => {
      const latestPresence = presences?.[presences.length - 1];

      statuses[userId] = latestPresence?.status || "online";
    });

    setOnlineUserIds(userIds);
    setOnlineUserStatuses(statuses);
  };

  presenceChannel
    .on("presence", { event: "sync" }, updateOnlineUsers)
    .on("presence", { event: "join" }, updateOnlineUsers)
    .on("presence", { event: "leave" }, updateOnlineUsers)
    .subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await presenceChannel.track({
          user_id: session.user.id,
          status: userStatus,
        });

        updateOnlineUsers();
      }
    });

  return () => {
    supabase.removeChannel(presenceChannel);
  };
}, [session?.user?.id, userStatus]);
const [customStatus, setCustomStatus] = useState(
  () => localStorage.getItem("precord_custom_status") || ""
);
const [shareActivity, setShareActivity] = useState(
  () => localStorage.getItem("precord_share_activity") !== "false"
);
const [activityText, setActivityText] = useState("");
const [activityImage, setActivityImage] = useState("");
// AKTYWNOŚĆ GIER — ELECTRON
useEffect(() => {
  if (!session?.user?.id || !profileLoaded || !shareActivity) return;

  if (!window.precordDesktop) return;

const handleGameActivity = (activity) => {
  const newActivity = activity?.name
    ? `🎮 Gra w ${activity.name}`
    : "";

  setActivityText(newActivity);
  setActivityImage(activity?.image || "");
};

  // Nasłuchiwanie zmian aktywności
  window.precordDesktop.onGameActivityChanged(handleGameActivity);

  // Pobranie aktualnie wykrytej gry
  window.precordDesktop.getGameActivity()
    .then(handleGameActivity)
    .catch((error) => {
      console.error("Błąd pobierania aktywności gry:", error);
    });

  return () => {
    window.precordDesktop.removeGameActivityListener();
  };
}, [session?.user?.id, profileLoaded, shareActivity]);
const [permissionMessage, setPermissionMessage] = useState("");
const [toast, setToast] = useState(null);

function showToast(message, type = "success") {
  setToast({ message, type });

  setTimeout(() => {
    setToast(null);
  }, 3000);
}

function sendTypingBroadcast(channelRef, readyRef, lastSentAtRef) {
  if (!session?.user?.id || !channelRef.current || !readyRef.current) return;

  const now = Date.now();
  if (now - lastSentAtRef.current < 900) return;
  lastSentAtRef.current = now;

  channelRef.current
    .send({
      type: "broadcast",
      event: "typing",
      payload: {
        userId: session.user.id,
        username,
      },
    })
    .then((status) => {
      if (status !== "ok") {
        console.warn("Status pisania nie został wysłany:", status);
      }
    })
    .catch((error) => console.warn("Nie udało się wysłać statusu pisania:", error));
}

useEffect(() => {
  if (!session?.user?.id) return;

  async function loadProfile() {
    const { data, error } = await supabase
      .from("profiles")
      .select("username, display_name, description, avatar_url, status, custom_status, share_activity, activity_text, activity_image")
      .eq("id", session.user.id)
      .maybeSingle();

    if (error) {
      console.error("Błąd pobierania profilu:", error);
      showToast("Nie udało się pobrać profilu.", "error");
      return;
    }

    if (!data) {
  setProfileLoaded(true);
  return;
}

    setUniqueUsername(data.username || "olek");
    setUsername(data.display_name || (data.username ? `@${data.username}` : "Nowy użytkownik"));
    setProfileDescription(data.description || "");
    setAvatar(data.avatar_url || "");
    setUserStatus(data.status || "online");
    setCustomStatus(data.custom_status || "");
    setShareActivity(data.share_activity !== false);
    setActivityImage(data.activity_image || "");
    setProfileLoaded(true);
  }

  loadProfile();
}, [session]);

useEffect(() => {
  if (!session?.user?.id) return;

  async function loadDatabaseMembers() {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, username, display_name, description, avatar_url, status, custom_status, share_activity, activity_text, activity_image, last_seen");

    if (error) {
      console.error("Błąd pobierania członków:", error);
      showToast("Nie udało się pobrać członków.", "error");
      return;
    }

    setDatabaseMembers(
      (data || []).map((profile) => ({
        id: profile.id,
        name: profile.display_name || (profile.username ? `@${profile.username}` : "Nowy użytkownik"),
        uniqueUsername: profile.username || "",
        avatar: profile.avatar_url || "",
        description: profile.description || "",
        customStatus: profile.custom_status || "",
        shareActivity: profile.share_activity !== false,
        activityText: profile.activity_text || "",
        activityImage: profile.activity_image || "",
        lastSeen: profile.last_seen || null,
        status: profile.status || "offline",
      }))
    );
  }

  loadDatabaseMembers();

  const channel = supabase
    .channel("profiles-changes")
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "profiles",
      },
      (payload) => {
        if (payload.eventType === "DELETE") {
          setDatabaseMembers((previous) =>
            previous.filter((member) => member.id !== payload.old.id)
          );
          return;
        }

        const profile = payload.new;
        console.log("ZMIANA PROFILU REALTIME:", profile.id);
        const updatedMember = {
          id: profile.id,
          name: profile.display_name || (profile.username ? `@${profile.username}` : "Nowy użytkownik"),
          uniqueUsername: profile.username || "",
          avatar: profile.avatar_url || "",
          description: profile.description || "",
          customStatus: profile.custom_status || "",
          shareActivity: profile.share_activity !== false,
          activityText: profile.activity_text || "",
          activityImage: profile.activity_image || "",
          lastSeen: profile.last_seen || null,
          status: profile.status || "offline",
        };

        setDatabaseMembers((previous) => {
          const exists = previous.some((member) => member.id === profile.id);
          return exists
            ? previous.map((member) =>
                member.id === profile.id ? updatedMember : member
              )
            : [...previous, updatedMember];
        });
      }
    )
    .subscribe((status) => {
  console.log("STATUS PROFILES REALTIME:", status);
});

  return () => {
    supabase.removeChannel(channel);
  };
}, [session?.user?.id]);







const currentUser = {
  id: session?.user?.id || currentUserId,
  name: username,
  uniqueUsername: uniqueUsername,
  avatar: avatar || "",
  description: profileDescription,
  customStatus,
  shareActivity,
  activityText,
  tag: userTag,
  status: userStatus,
  lastSeen: new Date().toISOString(),
};


const serverMembers = [
  ...databaseMembers.filter(
    (member) =>
      serverMemberships.serverId === activeServerId &&
      serverMemberships.userIds.includes(member.id) &&
      member.id !== actorUserId &&
      !(kickedMembers[activeServerId] || []).includes(member.id) &&
      !(bannedMembers[activeServerId] || []).some(
        (item) =>
          item.id === member.id &&
          (item.until === null || item.until > Date.now())
      )
  ),
  ...(serverMemberships.serverId === activeServerId &&
  serverMemberships.userIds.includes(currentUser.id)
    ? [currentUser]
    : []),
].filter(
  (member) =>
    !(kickedMembers[activeServerId] || []).includes(member.id) &&
    !(bannedMembers[activeServerId] || []).some(
      (item) =>
        item.id === member.id &&
        (item.until === null || item.until > Date.now())
    )
);



 // WIADOMOŚCI PRYWATNE
const [dmConversations, setDmConversations] = useState(loadDMConversations);
const [incomingDMCall, setIncomingDMCall] = useState(null);
const [activeDMCall, setActiveDMCall] = useState(null);
const [dmCallError, setDmCallError] = useState("");
const dmCallInboxRef = useRef(null);
const [callSoundsEnabled, setCallSoundsEnabled] = useState(true);
const callRingtoneRef = useRef(null);
const audioUnlockedRef = useRef(false);

const startCallRingtone = async () => {
  if (!callSoundsEnabled || callRingtoneRef.current) return;

  const audio = new Audio(`${import.meta.env.BASE_URL}sounds/dzw.mp3`)
  audio.loop = true;
  audio.volume = 0.6;

  callRingtoneRef.current = audio;

  try {
    await audio.play();
    console.log("DZWONEK DZIAŁA");
  } catch (error) {
    console.error("BŁĄD DZWONKA:", error);
  }
};

const stopCallRingtone = () => {
  if (!callRingtoneRef.current) return;

  callRingtoneRef.current.pause();
  callRingtoneRef.current.currentTime = 0;
  callRingtoneRef.current = null;
};

useEffect(() => {
  const userId = session?.user?.id;
  if (!userId) return;

  const channel = supabase
    .channel(`precord-dm-calls-${userId}`)
    .on(
      "broadcast",
      { event: "dm-call-invite" },
      async ({ payload }) => {
        if (!payload?.from || !payload?.callId) return;

        startCallRingtone();

        // Jeśli zaproszenie nie zawiera zdjęcia, pobierz je bezpośrednio z profilu.
        let callerName = payload.callerName || "Użytkownik";
        let callerAvatar = payload.callerAvatar || "";

        if (!callerAvatar) {
          const { data: callerProfile, error: profileError } = await supabase
            .from("profiles")
            .select("display_name, username, avatar_url")
            .eq("id", payload.from)
            .maybeSingle();

          if (profileError) {
            console.error("Nie udało się pobrać profilu rozmówcy:", profileError);
          } else if (callerProfile) {
            callerAvatar = callerProfile.avatar_url || "";
            callerName =
              callerProfile.display_name ||
              (callerProfile.username ? `@${callerProfile.username}` : callerName);
          }
        }

        setIncomingDMCall({
          callId: payload.callId,
          from: payload.from,
          callerName,
          callerAvatar,
        });
      }
    )
    .on(
      "broadcast",
      { event: "dm-call-accepted" },
      ({ payload }) => {
        stopCallRingtone();
        setActiveDMCall((previous) => {
          if (!previous || previous.callId !== payload?.callId) {
            return previous;
          }

          return { ...previous, status: "connected" };
        });
      }
    )
    .on(
      "broadcast",
      { event: "dm-call-rejected" },
      ({ payload }) => {
        stopCallRingtone();
        setActiveDMCall((previous) =>
          previous?.callId === payload?.callId ? null : previous
        );

        setDmCallError("Użytkownik odrzucił połączenie.");
      }
    )
.on(
  "broadcast",
  { event: "dm-call-ended" },
  ({ payload }) => {
    stopCallRingtone();
    setActiveDMCall((previous) =>
      previous?.callId === payload?.callId ? null : previous
    );

    setIncomingDMCall((previous) =>
      previous?.callId === payload?.callId ? null : previous
    );
  }
)

    .subscribe();

  dmCallInboxRef.current = channel;

  return () => {
    dmCallInboxRef.current = null;
    supabase.removeChannel(channel);
  };
}, [session?.user?.id]);

const [dmGroups, setDmGroups] = useState(loadDMGroups);
const [openDMGroupMenu, setOpenDMGroupMenu] = useState(null);
const [showCreateDMGroup, setShowCreateDMGroup] = useState(false);
const [dmGroupToDelete, setDmGroupToDelete] = useState(null);
const [newDMGroupName, setNewDMGroupName] = useState("");

const [dmGroupAssignments, setDmGroupAssignments] = useState(
  loadDMGroupAssignments
);


const createDMGroup = () => {
  const name = newDMGroupName.trim();

  if (!name) {
    console.log("Nazwa grupy jest pusta");
    return;
  }

  const newGroup = {
    id: `group-${Date.now()}`,
    name: name,
    icon: "users",
    collapsed: false,
  };

  console.log("TWORZĘ GRUPĘ:", newGroup);

  setDmGroups((previous) => {
    const updated = [...previous, newGroup];
    console.log("NOWE GRUPY:", updated);
    return updated;
  });

  setNewDMGroupName("");
  setShowCreateDMGroup(false);
};

const renameDMGroup = (groupId) => {
  const group = dmGroups.find((item) => item.id === groupId);
  if (!group || groupId === "default") return;

  const name = window.prompt("Podaj nową nazwę grupy:", group.name);

  if (!name?.trim()) return;

  setDmGroups((previous) =>
    previous.map((item) =>
      item.id === groupId ? { ...item, name: name.trim() } : item
    )
  );
};

const deleteDMGroup = (groupId) => {
  if (groupId === "default") return;

  const group = dmGroups.find((item) => item.id === groupId);
  if (!group) return;

  setDmGroupToDelete(group);
};

const confirmDeleteDMGroup = () => {
  if (!dmGroupToDelete) return;

  const groupId = dmGroupToDelete.id;

  setDmGroups((previous) =>
    previous.filter((item) => item.id !== groupId)
  );

  setDmGroupAssignments((previous) => {
    const updated = { ...previous };

    Object.keys(updated).forEach((conversationId) => {
      if (updated[conversationId] === groupId) {
        delete updated[conversationId];
      }
    });

    return updated;
  });

  setDmGroupToDelete(null);
};

const toggleDMGroup = (groupId) => {
  setDmGroups((previous) =>
    previous.map((group) =>
      group.id === groupId
        ? { ...group, collapsed: !group.collapsed }
        : group
    )
  );
};



  const [activeDmId, setActiveDmId] = useState(
    () => localStorage.getItem("precord_active_dm") || ""
  );
  const [presenceTick, setPresenceTick] = useState(0);
  const [dmMessage, setDmMessage] = useState("");
  const [dmMentionQuery, setDmMentionQuery] = useState(null);
  const [dmTypingName, setDmTypingName] = useState("");
  const [dmSearchQuery, setDmSearchQuery] = useState("");
  const [dmMessageSearch, setDmMessageSearch] = useState("");
  const [pendingAttachment, setPendingAttachment] = useState(null);
  const [dmHistoryState, setDmHistoryState] = useState({
    conversationId: "",
    hasMore: false,
    loadingOlder: false,
  });
  const [dmSearchHistory, setDmSearchHistory] = useState({
    conversationId: "",
    query: "",
    results: null,
    loading: false,
  });

  // ZNAJOMI I ZAPROSZENIA
  const [friends, setFriends] = useState(() => loadStoredArray("precord_friends"));
  const [friendRequests, setFriendRequests] = useState(
    () => loadStoredArray("precord_friend_requests")
  );
  const [receivedFriendRequests, setReceivedFriendRequests] = useState(
    () => loadStoredArray("precord_received_friend_requests")
  );

  useEffect(() => {
  const userId = session?.user?.id;

  if (!userId) {
    setReceivedFriendRequests([]);
    return;
  }

  let cancelled = false;

  async function loadReceivedFriendRequests() {
    const { data: requests, error } = await supabase
      .from("friend_requests")
      .select("id, sender_id, created_at")
      .eq("receiver_id", userId)
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Błąd pobierania zaproszeń:", error);
      return;
    }

    if (!requests?.length) {
      if (!cancelled) setReceivedFriendRequests([]);
      return;
    }

    const senderIds = requests.map((request) => request.sender_id);

    const { data: profiles, error: profilesError } = await supabase
      .from("profiles")
      .select("id, username, display_name")
      .in("id", senderIds);

    if (profilesError) {
      console.error("Błąd pobierania profili nadawców:", profilesError);
      return;
    }

    if (cancelled) return;

    const mappedRequests = requests.map((request) => {
      const profile = profiles?.find(
        (item) => item.id === request.sender_id
      );

      return {
        id: request.id,
        userId: request.sender_id,
        tag: profile?.username || "Nieznany",
        name: profile?.display_name || profile?.username || "Nieznany użytkownik",
        createdAt: request.created_at,
      };
    });

    setReceivedFriendRequests(mappedRequests);
  }

  loadReceivedFriendRequests();

  const channel = supabase
    .channel(`friend-requests-${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "friend_requests",
        filter: `receiver_id=eq.${userId}`,
      },
      () => loadReceivedFriendRequests()
    )
    .subscribe();

  return () => {
    cancelled = true;
    supabase.removeChannel(channel);
  };
}, [session?.user?.id]);
  const [friendsTab, setFriendsTab] = useState("friends");
  const activeDMFriend = friends.find((item) => item.tag === activeDmId);
  const startDMCall = async () => {
  const userId = session?.user?.id;
  const friendId = activeDMFriend?.userId;

  if (!userId || !friendId) {
    setDmCallError("Nie można rozpocząć połączenia.");
    return;
  }

  if (activeDMCall || incomingDMCall) return;

  const callId = crypto.randomUUID();

  const channel = supabase.channel(`precord-dm-calls-${friendId}`);

  setDmCallError("");

  const { error } = await new Promise((resolve) => {
    channel.subscribe(async (status) => {
      if (status !== "SUBSCRIBED") return;

      const result = await channel.send({
        type: "broadcast",
        event: "dm-call-invite",
        payload: {
          callId,
          from: userId,
          callerName: username,
          callerAvatar: avatar || "",
        },
      });

      resolve({ error: result === "ok" ? null : result });
    });
  });

  await supabase.removeChannel(channel);

  if (error) {
    setDmCallError("Nie udało się wysłać zaproszenia.");
    return;
  }

  setActiveDMCall({
    callId,
    peerId: friendId,
    peerName: activeDMFriend.name,
    peerAvatar: activeDMFriend.avatar || "",
    status: "calling",
    direction: "outgoing",
  });
};
const respondToDMCall = async (accepted) => {
  if (!incomingDMCall) return;

  const call = incomingDMCall;

  const channel = supabase.channel(`precord-dm-calls-${call.from}`);

  await new Promise((resolve) => {
    channel.subscribe(async (status) => {
      if (status !== "SUBSCRIBED") return;

      await channel.send({
        type: "broadcast",
        event: accepted ? "dm-call-accepted" : "dm-call-rejected",
        payload: {
          callId: call.callId,
          from: session.user.id,
        },
      });

      resolve();
    });
  });

  await supabase.removeChannel(channel);

 if (accepted) {
  setActiveDMCall({
    callId: call.callId,
    peerId: call.from,
    peerName: call.callerName,
    peerAvatar: call.callerAvatar || "",
    status: "connected",
    direction: "incoming",
  });
}

  setIncomingDMCall(null);
  stopCallRingtone();
};
const endDMCall = async () => {
  const call = activeDMCall;

  if (!call) return;

  const channel = supabase.channel(
    `precord-dm-calls-${call.peerId}`
  );

  await new Promise((resolve) => {
    channel.subscribe(async (status) => {
      if (status !== "SUBSCRIBED") return;

      await channel.send({
        type: "broadcast",
        event: "dm-call-ended",
        payload: {
          callId: call.callId,
          from: session.user.id,
        },
      });

      resolve();
    });
  });

  await supabase.removeChannel(channel);
  setActiveDMCall(null);
};

  useEffect(() => {
    const unlockAudio = async () => {
      if (audioUnlockedRef.current) return;

      try {
        const audio = new Audio(`${import.meta.env.BASE_URL}sounds/pow.mp3`);
        audio.volume = 0;
        await audio.play();
        audio.pause();
        audio.currentTime = 0;

        audioUnlockedRef.current = true;
        console.log("AUDIO ODBLOKOWANE");
      } catch (error) {
        console.log("Nie udało się odblokować audio:", error);
      }
    };

    window.addEventListener("pointerdown", unlockAudio);
    window.addEventListener("keydown", unlockAudio);

    return () => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };
  }, []);





  useEffect(() => {
    if (!session?.user?.id) {
      setFriends([]);
      return;
    }

  

    let cancelled = false;

    async function loadFriends() {
      const userId = session.user.id;

      const { data: friendships, error } = await supabase
        .from("friendships")
        .select("user1_id, user2_id")
        .or(`user1_id.eq.${userId},user2_id.eq.${userId}`);

      if (error) {
        console.error("Błąd pobierania znajomych:", error);
        return;
      }

      const friendIds = (friendships || []).map((item) =>
        item.user1_id === userId ? item.user2_id : item.user1_id
      );

      if (!friendIds.length) {
        if (!cancelled) setFriends([]);
        return;
      }

      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, username, display_name, description, avatar_url, status, custom_status, share_activity, activity_text, last_seen")
        .in("id", friendIds);

      if (profilesError) {
        console.error("Błąd pobierania profili znajomych:", profilesError);
        return;
      }

      if (cancelled) return;
      setFriends((profiles || []).map((profile) => ({
        id: profile.id,
        userId: profile.id,
        tag: `@${profile.username}`,
        name: profile.display_name || (profile.username ? `@${profile.username}` : "Nieznany użytkownik"),
        avatar: profile.avatar_url || "",
        description: profile.description || "",
        customStatus: profile.custom_status || "",
        shareActivity: profile.share_activity !== false,
        activityText: profile.activity_text || "",
        activityImage: profile.activity_image || "",
lastSeen: profile.last_seen || null,
status: profile.last_seen &&
  Date.now() - new Date(profile.last_seen).getTime() < 90000
    ? profile.status || "online"
    : "offline",
      })));
    }

loadFriends();

const channel = supabase
  .channel(`friend-statuses-${session.user.id}`)
  .on(
    "postgres_changes",
    {
      event: "UPDATE",
      schema: "public",
      table: "profiles",
    },
    (payload) => {
      const updatedProfile = payload.new;

      setFriends((previous) =>
        previous.map((friend) =>
          friend.userId === updatedProfile.id
            ? {
                ...friend,
                lastSeen: updatedProfile.last_seen || friend.lastSeen,
status:
  updatedProfile.last_seen &&
  Date.now() - new Date(updatedProfile.last_seen).getTime() < 90000
    ? updatedProfile.status || "online"
    : "offline",
avatar: updatedProfile.avatar_url || friend.avatar,
                description: updatedProfile.description || "",
                customStatus: updatedProfile.custom_status || "",
                shareActivity: updatedProfile.share_activity !== false,
                activityText: updatedProfile.activity_text || "",
                name: updatedProfile.display_name || (updatedProfile.username ? `@${updatedProfile.username}` : friend.name),
              }
            : friend
        )
      );
    }
  )
  .subscribe();

return () => {
  cancelled = true;
  supabase.removeChannel(channel);
};
  }, [session?.user?.id]);

  useEffect(() => {
  if (!session?.user?.id || !activeDmId) return;

  const friend = activeDMFriend;
  if (!friend?.userId) return;

  const userId = session.user.id;
  const friendId = friend.userId;

  let cancelled = false;
  let newestKnownAt = null;

  function rememberLatestAt(timestamp) {
    if (
      timestamp &&
      (!newestKnownAt || new Date(timestamp) > new Date(newestKnownAt))
    ) {
      newestKnownAt = timestamp;
    }
  }

  setDmHistoryState({
    conversationId: activeDmId,
    hasMore: false,
    loadingOlder: false,
  });

  function mapDM(message) {
  const isOwn = message.sender_id === userId;

  return {
    id: message.id,
    name: isOwn ? username : friend.name,
    isOwn,
    avatar: isOwn ? avatar : friend.avatar,
    time: new Date(message.created_at).toLocaleTimeString("pl-PL", {
      hour: "2-digit",
      minute: "2-digit",
    }),
    createdAt: message.created_at,
    text: message.text,
    attachment: message.attachment,
    replyTo: message.reply_to,
reactions: Array.isArray(message.reactions) ? message.reactions : [],
  };
  async function toggleDMReaction(messageId, emoji) {
  const { data: message, error: fetchError } = await supabase
    .from("direct_messages")
    .select("reactions")
    .eq("id", messageId)
    .single();

  if (fetchError) {
    console.error("Błąd pobierania reakcji DM:", fetchError);
    showToast("Nie udało się pobrać reakcji.", "error");
    return;
  }

  const currentReactions = Array.isArray(message.reactions)
    ? message.reactions
    : [];

  const updatedReactions = currentReactions.includes(emoji)
    ? currentReactions.filter((item) => item !== emoji)
    : [...currentReactions, emoji];

  const { error } = await supabase
    .from("direct_messages")
    .update({ reactions: updatedReactions })
    .eq("id", messageId);

  if (error) {
    console.error("Błąd zapisywania reakcji DM:", error);
    showToast("Nie udało się zapisać reakcji.", "error");
    return;
  }

  setDmConversations((previous) =>
    previous.map((conversation) =>
      conversation.id !== activeDmId
        ? conversation
        : {
            ...conversation,
            messages: (conversation.messages || []).map((msg) =>
              String(msg.id) === String(messageId)
                ? { ...msg, reactions: updatedReactions }
                : msg
            ),
          }
    )
  );

  setReactionPickerOpen(null);
}
}

  async function loadMessages() {
    const loadStartedAt = Date.now();
    const { data, error } = await supabase
      .from("direct_messages")
      .select("*")
      .or(
        `and(sender_id.eq.${userId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${userId})`
      )
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      console.error("Błąd pobierania DM:", error);
      return;
    }

    if (cancelled) return;

    const deletedMessageIds = loadDeletedDMMessageIds(userId);
    (data || []).forEach((message) => rememberLatestAt(message.created_at));
    const messages = (data || [])
      .filter((message) => !deletedMessageIds.has(String(message.id)))
      .map(mapDM)
      .reverse();
    const loadedMessageIds = new Set(messages.map((message) => String(message.id)));

    setDmConversations((previous) =>
      previous.map((conversation) =>
        conversation.id !== activeDmId
          ? conversation
          : {
              ...conversation,
              messages: [
                ...messages,
                ...(conversation.messages || []).filter(
                  (message) => {
                    const createdAt = new Date(message.createdAt).getTime();
                    return !deletedMessageIds.has(String(message.id)) &&
                      !loadedMessageIds.has(String(message.id)) &&
                      Number.isFinite(createdAt) && createdAt > loadStartedAt;
                  }
                ),
              ].filter(
                (message, index, allMessages) =>
                  allMessages.findIndex((item) => item.id === message.id) === index
              ).sort(
                (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
              ),
            }
      )
    );

    setDmHistoryState({
      conversationId: activeDmId,
      hasMore: (data || []).length === 50,
      loadingOlder: false,
    });
  }

  let dmPollInProgress = false;
  async function loadNewMessages() {
    if (
      cancelled ||
      activeNavigationRef.current !== "dm" ||
      dmPollInProgress
    ) {
      return;
    }
    dmPollInProgress = true;

    try {
      let query = supabase
        .from("direct_messages")
        .select("*")
        .or(
          `and(sender_id.eq.${userId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${userId})`
        );

      if (newestKnownAt) query = query.gt("created_at", newestKnownAt);

      const { data, error } = await query
        .order("created_at", { ascending: Boolean(newestKnownAt) })
        .limit(newestKnownAt ? 100 : 50);

      if (error) {
        console.error("Błąd synchronizacji nowych DM:", error);
        return;
      }
      if (cancelled) return;

      const deletedMessageIds = loadDeletedDMMessageIds(userId);
      const rows = (newestKnownAt ? data || [] : [...(data || [])].reverse())
        .filter((message) => !deletedMessageIds.has(String(message.id)));
      rows.forEach((message) => rememberLatestAt(message.created_at));
      if (!rows.length) return;

      const newMessages = rows.map(mapDM);
      setDmConversations((previous) =>
        previous.map((conversation) => {
          if (conversation.id !== activeDmId) return conversation;

          const existingIds = new Set(
            (conversation.messages || []).map((message) => String(message.id))
          );

          const additions = newMessages.filter((message) => {
            const id = String(message.id);

            if (existingIds.has(id)) return false;

            existingIds.add(id);
            return true;
          });
          return additions.length
            ? {
                ...conversation,
                messages: [...(conversation.messages || []), ...additions].sort(
                  (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
                ),
              }
            : conversation;
        })
      );
    } finally {
      dmPollInProgress = false;
    }
  }

  loadMessages();
  const pollingInterval = setInterval(loadNewMessages, 3000);

  const channel = supabase
    .channel(`dm-${[userId, friendId].sort().join("-")}`)
    .on("broadcast", { event: "typing" }, (payload) => {
      const typingEvent = payload?.payload || payload || {};
      if (cancelled || typingEvent.userId !== friendId) return;

      setDmTypingName(friend.name || typingEvent.username || "Użytkownik");
      clearTimeout(dmTypingTimeoutRef.current);
      dmTypingTimeoutRef.current = setTimeout(() => {
        setDmTypingName("");
        dmTypingTimeoutRef.current = null;
      }, 2200);
    })
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "direct_messages",
      },
      (payload) => {
        if (cancelled) return;
        const message = payload.new;
        if (loadDeletedDMMessageIds(userId).has(String(message.id))) return;
        rememberLatestAt(message.created_at);

        console.log("NOWA WIADOMOŚĆ DM REALTIME:", {
          id: message.id,
          sender_id: message.sender_id,
          receiver_id: message.receiver_id,
        });

        const belongsToConversation =
          (message.sender_id === userId && message.receiver_id === friendId) ||
          (message.sender_id === friendId && message.receiver_id === userId);

        if (!belongsToConversation) return;

              const mappedMessage = mapDM(message);

        setDmConversations((previous) =>
          previous.map((conversation) => {
            if (conversation.id !== activeDmId) return conversation;

            const currentMessages = conversation.messages || [];

            const existing = currentMessages.some(
              (item) => String(item.id) === String(mappedMessage.id)
            );

            if (existing) return conversation;

            return {
              ...conversation,
              messages: [...currentMessages, mappedMessage],
            };
          })
        );
      }
    )
    .on(
      "postgres_changes",
      {
        event: "DELETE",
        schema: "public",
        table: "direct_messages",
      },
      (payload) => {
        const deletedId = payload.old?.id;
        if (cancelled || !deletedId) return;
        rememberDeletedDMMessageId(userId, deletedId);

        setDmConversations((previous) =>
          previous.map((conversation) =>
            conversation.id === activeDmId
              ? {
                  ...conversation,
                  messages: (conversation.messages || []).filter(
                    (message) => String(message.id) !== String(deletedId)
                  ),
                }
              : conversation
          )
        );
      }
    );

  dmTypingChannelRef.current = channel;
  dmTypingReadyRef.current = false;
  channel.subscribe((status, error) => {
    console.log("STATUS DM REALTIME:", status);
    if (error || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
      console.error("Błąd subskrypcji DM:", status, error);
    }
    if (dmTypingChannelRef.current === channel) {
      dmTypingReadyRef.current = status === "SUBSCRIBED";
    }
  });

  return () => {
    cancelled = true;
    clearInterval(pollingInterval);
    if (dmTypingChannelRef.current === channel) {
      dmTypingChannelRef.current = null;
    }
    dmTypingReadyRef.current = false;
    clearTimeout(dmTypingTimeoutRef.current);
    dmTypingTimeoutRef.current = null;
    setDmTypingName("");
    supabase.removeChannel(channel);
  };
}, [
  session?.user?.id,
  activeDmId,
  activeDMFriend?.userId,
  activeDMFriend?.name,
  activeDMFriend?.avatar,
  username,
  avatar,
]);

useEffect(() => {
  const query = dmMessageSearch.trim();

  if (!query || !session?.user?.id || !activeDmId || !activeDMFriend?.userId) {
    setDmSearchHistory({
      conversationId: "",
      query: "",
      results: null,
      loading: false,
    });
    return;
  }

  let cancelled = false;
  const searchPattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;

  setDmSearchHistory({
    conversationId: activeDmId,
    query,
    results: null,
    loading: true,
  });

  const timeoutId = setTimeout(async () => {
    const userId = session.user.id;
    const friendId = activeDMFriend.userId;
    const { data, error } = await supabase
      .from("direct_messages")
      .select("*")
      .or(
        `and(sender_id.eq.${userId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${userId})`
      )
      .ilike("text", searchPattern)
      .order("created_at", { ascending: true });

    if (cancelled) return;

    if (error) {
      console.error("Błąd wyszukiwania historii DM:", error);
      setDmSearchHistory({
        conversationId: activeDmId,
        query,
        results: null,
        loading: false,
      });
      return;
    }

    setDmSearchHistory({
      conversationId: activeDmId,
      query,
      loading: false,
      results: (data || []).map((message) => {
        const isOwn = message.sender_id === userId;

        return {
          id: message.id,
          name: isOwn ? username : activeDMFriend.name,
          isOwn,
          avatar: isOwn ? avatar : activeDMFriend.avatar,
          time: new Date(message.created_at).toLocaleTimeString("pl-PL", {
            hour: "2-digit",
            minute: "2-digit",
          }),
          createdAt: message.created_at,
          text: message.text,
          attachment: message.attachment,
          replyTo: message.reply_to,
        };
      }),
    });
  }, 300);

  return () => {
    cancelled = true;
    clearTimeout(timeoutId);
  };
}, [
  dmMessageSearch,
  session?.user?.id,
  activeDmId,
  activeDMFriend?.userId,
  activeDMFriend?.name,
  activeDMFriend?.avatar,
  username,
  avatar,
]);


useEffect(() => {
  if (!session?.user?.id || friends.length === 0) return;

  const refreshFriendStatuses = () => {
    const now = Date.now();

    setFriends((previous) =>
      previous.map((friend) => ({
        ...friend,
        status:
          friend.lastSeen &&
          now - new Date(friend.lastSeen).getTime() < 90000
            ? friend.status === "invisible"
              ? "invisible"
              : friend.status === "away" || friend.status === "dnd"
                ? friend.status
                : "online"
            : "offline",
      }))
    );
  };

  refreshFriendStatuses();

  const interval = setInterval(refreshFriendStatuses, 15000);

  return () => clearInterval(interval);
}, [session?.user?.id, friends.length]);


  // WYSZUKIWANIE UŻYTKOWNIKÓW
  const [newDMOpen, setNewDMOpen] = useState(false);
  const [dmUserSearch, setDmUserSearch] = useState("");
  const [userLookupResult, setUserLookupResult] = useState(null);
  const [friendRequestMessage, setFriendRequestMessage] = useState("");
  const [friendRequestError, setFriendRequestError] = useState("");



  // OKNA I MENU
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [createChannelOpen, setCreateChannelOpen] = useState(false);
  const [renameCategoryOpen, setRenameCategoryOpen] = useState(false);
  const [deleteCategoryOpen, setDeleteCategoryOpen] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelCategoryId, setNewChannelCategoryId] = useState(null);
  const [createCategoryOpen, setCreateCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newUsername, setNewUsername] = useState(username);
  const [newProfileDescription, setNewProfileDescription] = useState(profileDescription);
  const [newCustomStatus, setNewCustomStatus] = useState(customStatus);
  const [newAvatar, setNewAvatar] = useState("");
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [channelMenu, setChannelMenu] = useState(null);
  const [renameChannel, setRenameChannel] = useState(null);
  const [deleteChannelConfirm, setDeleteChannelConfirm] = useState(null);
  const [deleteDMConfirm, setDeleteDMConfirm] = useState(null);
  const [reactionPickerOpen, setReactionPickerOpen] = useState(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [chatNotificationsOpen, setChatNotificationsOpen] = useState(false);

  // NOWE OKNA SERWERÓW
  const [createServerOpen, setCreateServerOpen] = useState(false);
  const [serverSettingsOpen, setServerSettingsOpen] = useState(false);
  const [deleteServerConfirm, setDeleteServerConfirm] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [generatedInvite, setGeneratedInvite] = useState("");
  const [serverInviteFriendPicker, setServerInviteFriendPicker] = useState("");
  const [sendingServerInviteTo, setSendingServerInviteTo] = useState("");
  const [sentServerInviteTo, setSentServerInviteTo] = useState([]);
  const [pendingServerInvites, setPendingServerInvites] = useState([]);
  const [serverInvitePromptOpen, setServerInvitePromptOpen] = useState(false);
  const [respondingServerInviteId, setRespondingServerInviteId] = useState("");
  const [pendingInviteCode, setPendingInviteCode] = useState(() => {
  const match = window.location.pathname.match(/^\/invite\/([^/]+)\/?$/i);
  return match ? decodeURIComponent(match[1]) : "";
});
  const [joiningInviteLink, setJoiningInviteLink] = useState(false);
  const [newServerName, setNewServerName] = useState("");
  const [newServerDescription, setNewServerDescription] = useState("");
  const [newServerIcon, setNewServerIcon] = useState(DEFAULT_LOGO);
  const [editingServerName, setEditingServerName] = useState("");
  const [editingServerDescription, setEditingServerDescription] = useState("");
  const [editingServerIcon, setEditingServerIcon] = useState(DEFAULT_LOGO);
  const [activeServerSettingsTab, setActiveServerSettingsTab] = useState("general");
  const [serverEmojis, setServerEmojis] = useState(() => {
  try {
    return JSON.parse(localStorage.getItem("precord_server_emojis")) || {};
  } catch {
    return {};
  }
});

const [newServerEmojiName, setNewServerEmojiName] = useState("");
const [newServerEmojiImage, setNewServerEmojiImage] = useState("");

  // MENU WIADOMOŚCI, ODPOWIEDZI I ZAŁĄCZNIKI
  const [messageContextMenu, setMessageContextMenu] = useState(null);
  const [pinnedMessages, setPinnedMessages] = useState(() => loadStoredArray("precord_pinned_messages"));
  const [pinnedPanelOpen, setPinnedPanelOpen] = useState(false);
  const [channelReplyTo, setChannelReplyTo] = useState(null);
  const [dmReplyTo, setDmReplyTo] = useState(null);
  const attachmentInputRef = useRef(null);

  // WIADOMOŚCI NA KANAŁACH
  const [message, setMessage] = useState("");
  const [serverTypingName, setServerTypingName] = useState("");
  const [mentionQuery, setMentionQuery] = useState(null);
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [editedMessageText, setEditedMessageText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  // SZKICE WIADOMOŚCI — osobne dla każdego użytkownika, kanału i rozmowy.
  const channelDraftKey = session?.user?.id && activeServerId && activeChannel
    ? `precord_draft_channel:${session.user.id}:${activeServerId}:${activeChannel}`
    : "";
  const dmDraftKey = session?.user?.id && activeDmId
    ? `precord_draft_dm:${session.user.id}:${activeDmId}`
    : "";
  const skipChannelDraftSaveRef = useRef(false);
  const skipDMDraftSaveRef = useRef(false);

  useEffect(() => {
    skipChannelDraftSaveRef.current = true;
    try {
      setMessage(channelDraftKey ? localStorage.getItem(channelDraftKey) || "" : "");
    } catch (error) {
      console.warn("Nie udało się odczytać szkicu kanału:", error);
      setMessage("");
    }
  }, [channelDraftKey]);

  useEffect(() => {
    if (skipChannelDraftSaveRef.current) {
      skipChannelDraftSaveRef.current = false;
      return;
    }
    if (!channelDraftKey) return;
    try {
      if (message.trim()) localStorage.setItem(channelDraftKey, message);
      else localStorage.removeItem(channelDraftKey);
    } catch (error) {
      console.warn("Nie udało się zapisać szkicu kanału:", error);
    }
  }, [message, channelDraftKey]);

  useEffect(() => {
    skipDMDraftSaveRef.current = true;
    try {
      setDmMessage(dmDraftKey ? localStorage.getItem(dmDraftKey) || "" : "");
    } catch (error) {
      console.warn("Nie udało się odczytać szkicu DM:", error);
      setDmMessage("");
    }
  }, [dmDraftKey]);

  useEffect(() => {
    if (skipDMDraftSaveRef.current) {
      skipDMDraftSaveRef.current = false;
      return;
    }
    if (!dmDraftKey) return;
    try {
      if (dmMessage.trim()) localStorage.setItem(dmDraftKey, dmMessage);
      else localStorage.removeItem(dmDraftKey);
    } catch (error) {
      console.warn("Nie udało się zapisać szkicu DM:", error);
    }
  }, [dmMessage, dmDraftKey]);

  const profileRef = useRef(null);
  const serverSearchInputRef = useRef(null);
  const dmSearchInputRef = useRef(null);
  const channelMenuRef = useRef(null);
  const notificationsRef = useRef(null);
  const chatNotificationsRef = useRef(null);
  const dmMessagesEndRef = useRef(null);
  const dmMessagesAreaRef = useRef(null);
  const dmScrollPositionRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem("precord_pinned_messages", JSON.stringify(pinnedMessages));
    } catch (error) {
      console.warn("Nie udało się zapisać przypiętych wiadomości:", error);
    }
  }, [pinnedMessages]);

  useEffect(() => {
    const handleGlobalShortcuts = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (activeNavigation === "dm") {
          dmSearchInputRef.current?.focus();
          dmSearchInputRef.current?.select?.();
        } else {
          if (!searchOpen) setSearchOpen(true);
          window.setTimeout(() => {
            serverSearchInputRef.current?.focus();
            serverSearchInputRef.current?.select?.();
          }, 0);
        }
        return;
      }
      if (event.key === "Escape") {
        if (messageContextMenu) setMessageContextMenu(null);
        if (pinnedPanelOpen) setPinnedPanelOpen(false);
        if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery("");
        }
      }
    };
    window.addEventListener("keydown", handleGlobalShortcuts);
    return () => window.removeEventListener("keydown", handleGlobalShortcuts);
  }, [activeNavigation, searchOpen, messageContextMenu, pinnedPanelOpen]);

  const activePinnedMessages = pinnedMessages.filter((item) =>
    item.userId === session?.user?.id && (
      activeNavigation === "dm"
        ? item.source === "dm" && item.conversationId === activeDmId
        : item.source === "channel" && item.serverId === activeServerId && item.channel === activeChannel
    )
  );

  const activeDmIdRef = useRef(activeDmId);
  activeDmIdRef.current = activeDmId;
  const dmTypingChannelRef = useRef(null);
  const dmTypingReadyRef = useRef(false);
  const dmTypingLastSentAtRef = useRef(0);
  const dmTypingTimeoutRef = useRef(null);
  const serverTypingChannelRef = useRef(null);
  const serverTypingReadyRef = useRef(false);
  const serverTypingLastSentAtRef = useRef(0);
  const serverTypingTimeoutRef = useRef(null);
  const messageSendLimiterRef = useRef({
    timestamps: [],
    lastSentAt: 0,
    inFlight: false,
  });

  const activeDM = dmConversations.find((item) => item.id === activeDmId);
  const dmConversationsRef = useRef(dmConversations);
  dmConversationsRef.current = dmConversations;

function playNotificationSound({ mention = false } = {}) {
  if (!settings.notifications || !settings.sound) return;

  // „Nie przeszkadzać” wycisza wszystkie dźwięki.
  if (userStatus === "dnd") return;

  // „Tylko wzmianki” przepuszcza wyłącznie dźwięki @wzmianek.
  if (userStatus === "mentions" && !mention) return;

  if (!audioUnlockedRef.current) {
    console.log("Audio nie zostało jeszcze odblokowane.");
    return;
  }

  try {
    // Osobny dźwięk dla wzmianek @, zwykły dla pozostałych wiadomości.
    const soundFile = mention ? "wzm.mp3" : "pow.mp3";
    const audio = new Audio(`${import.meta.env.BASE_URL}sounds/${soundFile}`);
    audio.volume = 0.55;

    audio.play().catch((error) => {
      console.error(`BŁĄD DŹWIĘKU (${soundFile}):`, error);
    });
  } catch (error) {
    console.error("BŁĄD AUDIO:", error);
  }
}

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) {
      serverUnreadStorageUserRef.current = "";
      setServerUnreadCounts({});
      return;
    }

    serverUnreadStorageUserRef.current = userId;
    try {
      const saved = JSON.parse(
        localStorage.getItem(`precord_server_unread_${userId}`) || "{}"
      );
      setServerUnreadCounts(
        saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {}
      );
    } catch {
      setServerUnreadCounts({});
    }
  }, [session?.user?.id]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || serverUnreadStorageUserRef.current !== userId) return;

    try {
      localStorage.setItem(
        `precord_server_unread_${userId}`,
        JSON.stringify(serverUnreadCounts)
      );
    } catch (error) {
      console.error("Nie udało się zapisać powiadomień serwerów:", error);
    }
  }, [serverUnreadCounts, session?.user?.id]);

  const joinedServerIdsKey = servers.map((server) => server.id).sort().join(",");

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || !joinedServerIdsKey) return;

    const joinedServerIds = new Set(joinedServerIdsKey.split(","));
    const channel = supabase
      .channel(`server-notifications-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "server_messages",
        },
        (payload) => {
          const message = payload.new;
          if (
            !message?.server_id ||
            !joinedServerIds.has(message.server_id) ||
            message.user_id === userId
          ) {
            return;
          }

          const isViewingServer =
            activeNavigationRef.current !== "dm" &&
            activeServerIdRef.current === message.server_id;
          if (isViewingServer) return;

          setServerUnreadCounts((previous) => ({
            ...previous,
            [message.server_id]: (previous[message.server_id] || 0) + 1,
          }));

          const mentionedUsernames =
            (message.text || "").match(/@[a-zA-Z0-9_]+/g) || [];
          const isMention = mentionedUsernames.some(
            (mention) =>
              mention.slice(1).toLowerCase() === uniqueUsername.toLowerCase()
          );

          playNotificationSound({ mention: isMention });
        }
      )
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [
    session?.user?.id,
    joinedServerIdsKey,
    settings.notifications,
    settings.sound,
    userStatus,
    uniqueUsername,
  ]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;

    const channel = supabase
      .channel(`dm-notifications-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "direct_messages",
          filter: `receiver_id=eq.${userId}`,
        },
        (payload) => {
  console.log("DM REALTIME — OTRZYMANO ZDARZENIE:", payload);

  const message = payload.new;

  console.log("WIADOMOŚĆ:", message);
  console.log("USER ID ODBIORCY:", userId);
  console.log("ZNAJOMI:", friends);
          if (!message?.sender_id || message.receiver_id !== userId) return;

          const friend = friends.find((item) => item.userId === message.sender_id);
          if (!friend) return;

          const isOpenConversation =
            activeNavigationRef.current === "dm" &&
            activeDmIdRef.current === friend.tag;
          if (isOpenConversation) return;

          const existingConversation = dmConversationsRef.current.find(
            (conversation) => conversation.id === friend.tag
          );
          const isMuted = Boolean(existingConversation?.muted);

          setDmConversations((previous) => {
            const existing = previous.find((conversation) => conversation.id === friend.tag);
            if (existing) {
              return previous.map((conversation) =>
                conversation.id === friend.tag
                  ? {
                      ...conversation,
                      unread: true,
                      unreadCount:
                        (conversation.unreadCount || (conversation.unread ? 1 : 0)) + 1,
                      lastActivity: message.created_at,
                    }
                  : conversation
              );
            }

            return [
              ...previous,
              {
                id: friend.tag,
                tag: friend.tag,
                name: friend.name,
                messages: [],
                muted: false,
                unread: true,
                unreadCount: 1,
                lastActivity: message.created_at,
              },
            ];
          });

          const mentionedUsernames =
            (message.text || "").match(/@[a-zA-Z0-9_]+/g) || [];
          const isMention = mentionedUsernames.some(
            (mention) =>
              mention.slice(1).toLowerCase() === uniqueUsername.toLowerCase()
          );

          if (!isMuted) {
            console.log("NOWA WIADOMOŚĆ — ODTWARZAM DŹWIĘK");
            playNotificationSound({ mention: isMention });
          }
        }
      )
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [
    session?.user?.id,
    friends,
    settings.notifications,
    settings.sound,
    userStatus,
    uniqueUsername,
  ]);

  useEffect(() => {
    if (activeNavigation === "dm" || !activeServerId || !serverUnreadCounts[activeServerId]) {
      return;
    }

    setServerUnreadCounts((previous) => {
      if (!previous[activeServerId]) return previous;
      const next = { ...previous };
      delete next[activeServerId];
      return next;
    });
  }, [activeNavigation, activeServerId, serverUnreadCounts]);

  useEffect(() => {
    if (!friends.length && !username) return;

    const friendsByTag = new Map(friends.map((friend) => [friend.tag, friend]));

    setDmConversations((previous) => previous.map((conversation) => {
      const friend = friendsByTag.get(conversation.tag);
      const currentName = friend?.name || conversation.name;
      let messagesChanged = false;
      const messages = (conversation.messages || []).map((message) => {
        const currentMessageName = message.isOwn ? username : currentName;
        if (!currentMessageName || message.name === currentMessageName) return message;
        messagesChanged = true;
        return { ...message, name: currentMessageName };
      });

      if (conversation.name === currentName && !messagesChanged) return conversation;
      return { ...conversation, name: currentName, messages };
    }));
  }, [friends, username]);

  const statusOptions = [
    { id: "online", name: "Dostępny", color: "#3ed58b" },
    { id: "away", name: "Zaraz wracam", color: "#e9aa38" },
    { id: "dnd", name: "Nie przeszkadzać", color: "#ff4545" },
    { id: "mentions", name: "Tylko wzmianki", color: "#a78bfa" },
    { id: "invisible", name: "Offline", color: "#777777" },
  ];

const searchResults = Object.entries(channelMessages)
  .flatMap(([channel, messages]) =>
    (messages || [])
      .filter((msg) =>
        (msg.text || "")
          .toLowerCase()
          .includes(searchQuery.trim().toLowerCase())
      )
      .map((msg) => ({ ...msg, channel }))
  );

  const unreadDMCount = dmConversations.filter(
    (conversation) => conversation.unread && !conversation.muted
  ).length;

  const notificationCount = settings.notifications
    ? receivedFriendRequests.length + pendingServerInvites.length + unreadDMCount
    : 0;

  const sortedFriends = [...friends].sort((a, b) => {
    const order = { online: 0, away: 1, dnd: 2, mentions: 3, invisible: 4, offline: 5 };
    return (order[a.status || "offline"] ?? 4) - (order[b.status || "offline"] ?? 4);
  });
  const friendsAvailableForServerInvite = friends.filter(
    (friend) => !blockedUsers.includes(friend.tag)
  );

  const filteredConversations = dmConversations.filter((conversation) => {
    const query = dmSearchQuery.trim().toLowerCase();
    if (!query) return true;
    const nameMatches = (conversation.name || "").toLowerCase().includes(query);
    const tagMatches = (conversation.tag || "").toLowerCase().includes(query);
    const messageMatches = (conversation.messages || []).some((msg) =>
      (msg.text || "").toLowerCase().includes(query)
    );
    return nameMatches || tagMatches || messageMatches;
  });

  const searchResultsMatchCurrentDM =
    dmSearchHistory.conversationId === activeDM?.id &&
    dmSearchHistory.query === dmMessageSearch.trim() &&
    Array.isArray(dmSearchHistory.results);

  const filteredDMMessages = searchResultsMatchCurrentDM
    ? dmSearchHistory.results
    : (activeDM?.messages || []).filter((msg) =>
        (msg.text || "").toLowerCase().includes(dmMessageSearch.trim().toLowerCase())
      );
useEffect(() => {
  const savedScrollPosition = dmScrollPositionRef.current;

  if (savedScrollPosition && dmMessagesAreaRef.current) {
    const messagesArea = dmMessagesAreaRef.current;
    messagesArea.scrollTop =
      savedScrollPosition.scrollTop +
      (messagesArea.scrollHeight - savedScrollPosition.scrollHeight);
    dmScrollPositionRef.current = null;
    return;
  }

  dmMessagesEndRef.current?.scrollIntoView({
    behavior: "smooth",
  });
}, [activeDM?.tag, activeDM?.messages]);






  // ZAPIS DANYCH
  useEffect(() => {
  if (!session?.user?.id || !profileLoaded) return;

  async function saveProfile() {
    const { error } = await supabase
      .from("profiles")
      .update({
        username: uniqueUsername,
        display_name: username,
        description: profileDescription,
        avatar_url: avatar,
        status: userStatus,
        custom_status: customStatus,
        share_activity: shareActivity,
        activity_text: activityText,
        activity_image: activityImage,
      })
      .eq("id", session.user.id);

    if (error) {
      console.error("Błąd zapisywania profilu:", error);
      showToast("Nie udało się zapisać profilu w bazie.", "error");
    }
  }

  saveProfile();
}, [
  session,
  profileLoaded,
  uniqueUsername,
  username,
  profileDescription,
  avatar,
  userStatus,
  customStatus,
  shareActivity,
  activityText,
  activityImage,
]);
useEffect(() => {
  if (!session?.user?.id || !profileLoaded) return;

  const updateLastSeen = async () => {
    const { error } = await supabase
      .from("profiles")
      .update({ last_seen: new Date().toISOString() })
      .eq("id", session.user.id);

    if (error) {
      console.error("Błąd aktualizacji aktywności:", error);
    }
  };

  updateLastSeen();

  const interval = setInterval(updateLastSeen, 30000);

  return () => clearInterval(interval);
}, [session?.user?.id, profileLoaded]);
  useEffect(() => localStorage.setItem("precord_servers", JSON.stringify(servers)), [servers]);
  useEffect(() => localStorage.setItem("precord_active_server", activeServerId), [activeServerId]);
  useEffect(() => localStorage.setItem("precord_active_channel", activeChannel), [activeChannel]);
  useEffect(() => localStorage.setItem("precord_username", username), [username]);
  useEffect(() => localStorage.setItem("precord_description", profileDescription), [profileDescription]);
  useEffect(() => localStorage.setItem("precord_status", userStatus), [userStatus]);
useEffect(() => localStorage.setItem("precord_custom_status", customStatus), [customStatus]);
useEffect(() => localStorage.setItem("precord_share_activity", String(shareActivity)), [shareActivity]);
  useEffect(() => localStorage.setItem("precord_active_navigation", activeNavigation), [activeNavigation]);
  useEffect(() => localStorage.setItem("precord_active_dm", activeDmId), [activeDmId]);

  useEffect(() => {
    try {
      localStorage.setItem("precord_avatar", avatar);
    } catch {
      showToast("Avatar jest zbyt duży, aby zapisać go w przeglądarce.", "error");
    }
  }, [avatar]);


useEffect(() => {
  const conversationsToSave = dmConversations.map(
    ({ messages, ...conversation }) => ({
      ...conversation,
      messages: [],
    })
  );

  let serialized;

  // Najpierw sprawdzamy, czy dane dają się zamienić na JSON.
  try {
    serialized = JSON.stringify(conversationsToSave);
  } catch (error) {
    console.error("Błąd serializacji rozmów prywatnych:", {
      name: error?.name,
      message: error?.message,
      error,
    });

    showToast("Nie udało się przygotować rozmów do zapisu.", "error");
    return;
  }

  // Dopiero potem zapisujemy dane w przeglądarce.
  try {
    localStorage.setItem("precord_dm_conversations", serialized);
  } catch (error) {
    console.error("Błąd localStorage rozmów prywatnych:", {
      name: error?.name,
      message: error?.message,
      serializedLength: serialized.length,
      error,
    });

    showToast("Nie udało się zapisać rozmów prywatnych.", "error");
  }
}, [dmConversations]);

useEffect(() => {
  try {
    localStorage.setItem(
      "precord_dm_groups",
      JSON.stringify(dmGroups)
    );
  } catch (error) {
    console.error("Błąd zapisu grup DM:", error);
    showToast("Nie udało się zapisać grup prywatnych.", "error");
  }
}, [dmGroups]);


useEffect(() => {
  localStorage.setItem(
    "precord_dm_group_assignments",
    JSON.stringify(dmGroupAssignments)
  );
}, [dmGroupAssignments]);



  
useEffect(() => {
  if (!session?.user?.id) {
    setPendingServerInvites([]);
    setServerInvitePromptOpen(false);
    return;
  }

  let cancelled = false;
  const userId = session.user.id;

  async function loadPendingServerInvites() {
    const { data, error } = await supabase
      .from("server_invite_deliveries")
      .select("id, server_id, sender_id, invite_code, server_name, sender_name, sender_username, created_at")
      .eq("recipient_id", userId)
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Błąd pobierania zaproszeń do serwerów:", error);
      return;
    }

    if (cancelled) return;
    setPendingServerInvites(data || []);
    setServerInvitePromptOpen((isOpen) => isOpen || (data || []).length > 0);
  }

  loadPendingServerInvites();

  const invitationChannel = supabase
    .channel(`server-invites-${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "server_invite_deliveries",
        filter: `recipient_id=eq.${userId}`,
      },
      (payload) => {
        if (cancelled) return;
        const invitation = payload.new || payload.old;
        if (!invitation?.id) return;

        if (payload.eventType === "INSERT" && invitation.status === "pending") {
          setPendingServerInvites((previous) =>
            previous.some((item) => item.id === invitation.id)
              ? previous
              : [...previous, invitation].sort(
                  (a, b) => new Date(a.created_at) - new Date(b.created_at)
                )
          );
          setServerInvitePromptOpen(true);
          return;
        }

        if (payload.eventType === "UPDATE" && invitation.status === "pending") {
          setPendingServerInvites((previous) =>
            previous.map((item) => item.id === invitation.id ? invitation : item)
          );
          return;
        }

        setPendingServerInvites((previous) =>
          previous.filter((item) => item.id !== invitation.id)
        );
      }
    )
    .subscribe();

  return () => {
    cancelled = true;
    supabase.removeChannel(invitationChannel);
  };
}, [session?.user?.id]);


  useEffect(() => localStorage.setItem("precord_friends", JSON.stringify(friends)), [friends]);
  useEffect(() => localStorage.setItem("precord_friend_requests", JSON.stringify(friendRequests)), [friendRequests]);
  useEffect(() => localStorage.setItem("precord_received_friend_requests", JSON.stringify(receivedFriendRequests)), [receivedFriendRequests]);
  useEffect(() => localStorage.setItem("precord_settings", JSON.stringify(settings)), [settings]);

  // Jednorazowe usunięcie starych testowych kanałów i wiadomości.
  useEffect(() => {
    localStorage.removeItem("precord_channels");
    localStorage.removeItem("precord_messages");
  }, []);

  // Naprawa nieaktualnego wyboru serwera po usunięciu.
  useEffect(() => {
    if (servers.length > 0 && !servers.some((server) => server.id === activeServerId)) {
      const firstServer = servers[0];
      setActiveServerId(firstServer.id);
      setActiveChannel(firstServer.channels?.[0] || "");
    }
    if (servers.length === 0 && activeServerId) {
      setActiveServerId("");
      setActiveChannel("");
    }
  }, [servers, activeServerId]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileMenuOpen(false);
        setStatusMenuOpen(false);
      }
      if (channelMenuRef.current && !channelMenuRef.current.contains(event.target)) {
        setChannelMenu(null);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(event.target)) {
        setNotificationsOpen(false);
      }
      if (chatNotificationsRef.current && !chatNotificationsRef.current.contains(event.target)) {
        setChatNotificationsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

function handleServerIconUpload(event, setIcon) {
  const file = event.target.files?.[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    showToast("Wybierz plik graficzny.", "error");
    event.target.value = "";
    return;
  }

  if (file.size > 1024 * 1024) {
    showToast("Ikona może mieć maksymalnie 1 MB.", "error");
    event.target.value = "";
    return;
  }

  const reader = new FileReader();

  reader.onload = () => {
    setIcon(reader.result);
  };

  reader.onerror = () => {
    showToast("Nie udało się odczytać obrazka.", "error");
  };

  reader.readAsDataURL(file);
  event.target.value = "";
}

function handleServerIconUpload(event, setIcon) {
  const file = event.target.files?.[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    showToast("Wybierz plik graficzny.", "error");
    event.target.value = "";
    return;
  }

  if (file.size > 1024 * 1024) {
    showToast("Ikona może mieć maksymalnie 1 MB.", "error");
    event.target.value = "";
    return;
  }

  const reader = new FileReader();

  reader.onload = () => setIcon(reader.result);
  reader.onerror = () => showToast("Nie udało się odczytać obrazka.", "error");

  reader.readAsDataURL(file);
  event.target.value = "";
}

function handleServerEmojiUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    showToast("Wybierz plik graficzny.", "error");
    event.target.value = "";
    return;
  }

  if (file.size > 1024 * 1024) {
    showToast("Emoji może mieć maksymalnie 1 MB.", "error");
    event.target.value = "";
    return;
  }

  const reader = new FileReader();

  reader.onload = () => setNewServerEmojiImage(reader.result);
  reader.onerror = () => showToast("Nie udało się odczytać obrazka.", "error");

  reader.readAsDataURL(file);
  event.target.value = "";
}

function addServerEmoji() {
  if (!activeServer) return;

  const name = newServerEmojiName.trim().toLowerCase();

  if (!name || !newServerEmojiImage) {
    showToast("Podaj nazwę emoji i wybierz obrazek.", "error");
    return;
  }

  if (!/^[a-z0-9_]{2,24}$/.test(name)) {
    showToast("Nazwa może zawierać 2–24 znaki: litery, cyfry i podkreślenia.", "error");
    return;
  }

  const currentEmojis = serverEmojis[activeServer.id] || [];

  if (currentEmojis.some((emoji) => emoji.name === name)) {
    showToast("Emoji o takiej nazwie już istnieje.", "error");
    return;
  }

  const updatedEmojis = {
    ...serverEmojis,
    [activeServer.id]: [
      ...currentEmojis,
      {
        id: crypto.randomUUID(),
        name,
        image: newServerEmojiImage,
      },
    ],
  };

  setServerEmojis(updatedEmojis);
  localStorage.setItem("precord_server_emojis", JSON.stringify(updatedEmojis));

  setNewServerEmojiName("");
  setNewServerEmojiImage("");
}

function deleteServerEmoji(emojiId) {
  if (!activeServer) return;

  const updatedEmojis = {
    ...serverEmojis,
    [activeServer.id]: (serverEmojis[activeServer.id] || []).filter(
      (emoji) => emoji.id !== emojiId
    ),
  };

  setServerEmojis(updatedEmojis);
  localStorage.setItem("precord_server_emojis", JSON.stringify(updatedEmojis));
}

  // SERWERY
 
async function createServer() {
  const name = newServerName.trim();

  if (!name) {
    showToast("Wpisz nazwę serwera.", "error");
    return;
  }

  if (!session?.user?.id) {
    showToast("Zaloguj się, aby utworzyć serwer.", "error");
    return;
  }

  const { data, error } = await supabase.rpc("create_server_with_owner", {
    p_name: name,
    p_description: newServerDescription.trim(),
    p_icon: newServerIcon || "🌐",
  });

  if (error) {
    console.error("Błąd tworzenia serwera:", error);
    showToast(error.message || "Nie udało się utworzyć serwera.", "error");
    return;
  }

  const server = {
    id: data.id,
    ownerId: data.owner_id,
    name: data.name,
    description: data.description || "",
    icon: data.icon || "🌐",
    channels: ["ogólny"],
    categories: [],
    channelMessages: { ogólny: [] },
    createdAt: data.created_at,
    invites: [],
    roles: [],
    memberRoles: {},
  };

  setServers((previous) => [...previous, server]);
  setActiveServerId(server.id);
  setActiveChannel("ogólny");
  setActiveNavigation("precord");
  setMessage("");
  setChannelReplyTo(null);
  setEditingMessageId(null);
  setCreateServerOpen(false);
  setNewServerName("");
  setNewServerDescription("");
  setNewServerIcon("🌐");
}


 
async function createServerRole() {
  if (!hasServerPermission("manageRoles")) {
    showToast("Nie masz uprawnień do zarządzania rolami!", "error");
    return;
  }

  const name = newRoleName.trim();

  if (!name || !activeServer) return;

  const { data, error } = await supabase
    .from("server_roles")
    .insert({
      server_id: activeServer.id,
      name,
      color: newRoleColor,
      permissions: {},
    })
    .select()
    .single();

  if (error) {
    console.error("Błąd tworzenia roli:", error);
    showToast("Nie udało się utworzyć roli: " + error.message, "error");
    return;
  }

  const role = {
    id: data.id,
    name: data.name,
    color: data.color,
    permissions: data.permissions || {},
  };

console.log("SESJA:", session?.user?.id);
console.log("CURRENT USER:", currentUser.id);
console.log("DATABASE MEMBERS:", JSON.stringify(databaseMembers, null, 2));
console.log("SERVER MEMBERS:", JSON.stringify(serverMembers, null, 2));



  setServers((previous) =>
    previous.map((server) =>
      server.id === activeServer.id
        ? {
            ...server,
            roles: [...(server.roles || []), role],
          }
        : server
    )
  );

  setNewRoleName("");
  setNewRoleColor("#ffad46");
  showToast("Utworzono rolę!");
}

 

async function toggleMemberRole(memberId, roleId) {
  const userId = actorUserId;

  if (!hasServerPermission("manageRoles")) {
    setPermissionMessage("Nie masz uprawnień do zarządzania rolami!");
    return;
  }

  if (!userId || !activeServer) return;

  if (
    memberId === userId &&
    activeServer.ownerId !== userId
  ) {
    setPermissionMessage("Nie możesz samodzielnie zmieniać swoich ról!");
    return;
  }

  if (
    memberId === activeServer.ownerId &&
    activeServer.ownerId !== userId
  ) {
    setPermissionMessage("Nie możesz zmieniać ról właściciela serwera!");
    return;
  }

  const roles = activeServer.roles || [];
  const myRoles = activeServer.memberRoles?.[userId] || [];
  const targetRoles = activeServer.memberRoles?.[memberId] || [];

  const myHighestRoleIndex = roles.findIndex((role) =>
    myRoles.includes(role.id)
  );

  const targetHighestRoleIndex = roles.findIndex((role) =>
    targetRoles.includes(role.id)
  );

  const selectedRoleIndex = roles.findIndex(
    (role) => role.id === roleId
  );

  if (selectedRoleIndex === -1) return;

  if (activeServer.ownerId !== userId) {
    if (myHighestRoleIndex === -1) {
      setPermissionMessage("Nie masz przypisanej żadnej rangi!");
      return;
    }

    if (
      targetHighestRoleIndex !== -1 &&
      targetHighestRoleIndex <= myHighestRoleIndex
    ) {
      setPermissionMessage("Nie możesz zarządzać członkiem o wyższej randze!");
      return;
    }

    if (selectedRoleIndex <= myHighestRoleIndex) {
      setPermissionMessage("Nie możesz nadawać ani odbierać rangi wyższej od swojej!");
      return;
    }
  }

  const hasRole = targetRoles.includes(roleId);

  if (hasRole) {
    const { error } = await supabase
      .from("server_member_roles")
      .delete()
      .eq("server_id", activeServer.id)
      .eq("role_id", roleId)
      .eq("user_id", memberId);

    if (error) {
      console.error("Błąd odbierania roli:", error);
      showToast("Nie udało się odebrać roli.", "error");
      return;
    }
  } else {
    const { error } = await supabase
      .from("server_member_roles")
      .insert({
        server_id: activeServer.id,
        role_id: roleId,
        user_id: memberId,
      });

    if (error) {
      console.error("Błąd przypisywania roli:", error);
      showToast("Nie udało się przypisać roli.", "error");
      return;
    }
  }

  setServers((previous) =>
    previous.map((server) => {
      if (server.id !== activeServer.id) return server;

      const currentRoles = server.memberRoles?.[memberId] || [];

      return {
        ...server,
        memberRoles: {
          ...(server.memberRoles || {}),
          [memberId]: hasRole
            ? currentRoles.filter((id) => id !== roleId)
            : [...currentRoles, roleId],
        },
      };
    })
  );

  setPermissionMessage("");
  showToast(hasRole ? "Odebrano rolę." : "Przypisano rolę.");
}





function deleteServerRole(roleId) {
  if (!hasServerPermission("manageRoles")) {
    showToast("Nie masz uprawnień do zarządzania rolami!", "error");
    return;
  }

  const roles = activeServer?.roles || [];

  const selectedRoleIndex = roles.findIndex(
    (role) => role.id === roleId
  );

  if (selectedRoleIndex === -1) return;

  if (activeServer.ownerId !== actorUserId) {
    const myRoles = activeServer.memberRoles?.[actorUserId] || [];

    const myHighestRoleIndex = roles.findIndex((role) =>
      myRoles.includes(role.id)
    );

   if (
  myHighestRoleIndex === -1 ||
  selectedRoleIndex <= myHighestRoleIndex
) {
      showToast("Nie możesz usuwać ról równych lub wyższych od swojej!", "error");
      return;
    }
  }

  setServers((previous) =>
    previous.map((server) =>
      server.id === activeServerId
        ? {
            ...server,
            roles: (server.roles || []).filter(
              (role) => role.id !== roleId
            ),
          }
        : server
    )
  );
}

function moveServerRole(roleId, direction) {
  if (!hasServerPermission("manageRoles")) {
    showToast("Nie masz uprawnień do zarządzania rolami!", "error");
    return;
  }

  if (activeServer?.ownerId !== actorUserId) {
    const roles = activeServer?.roles || [];
    const myRoles = activeServer?.memberRoles?.[actorUserId] || [];

    const myHighestRoleIndex = roles.findIndex((role) =>
      myRoles.includes(role.id)
    );

    const selectedRoleIndex = roles.findIndex(
      (role) => role.id === roleId
    );

    const targetIndex = selectedRoleIndex + direction;

    if (
  myHighestRoleIndex === -1 ||
  selectedRoleIndex <= myHighestRoleIndex ||
  targetIndex <= myHighestRoleIndex
) {
      showToast("Nie możesz przesuwać ról równych lub wyższych od swojej!", "error");
      return;
    }
  }

  setServers((previous) =>
    previous.map((server) => {
      if (server.id !== activeServerId) return server;

      const roles = [...(server.roles || [])];
      const index = roles.findIndex((role) => role.id === roleId);
      const targetIndex = index + direction;

      if (
        index === -1 ||
        targetIndex < 0 ||
        targetIndex >= roles.length
      ) {
        return server;
      }

      [roles[index], roles[targetIndex]] = [
        roles[targetIndex],
        roles[index],
      ];

      return {
        ...server,
        roles,
      };
    })
  );
}


async function updateServerRolePermission(roleId, permission, enabled) {
  if (!hasServerPermission("manageRoles")) {
    showToast("Nie masz uprawnień do zarządzania rolami!", "error");
    return;
  }

  const roles = activeServer?.roles || [];

  const selectedRoleIndex = roles.findIndex(
    (role) => role.id === roleId
  );

  if (selectedRoleIndex === -1) return;

  if (activeServer.ownerId !== actorUserId) {
    const myRoles = activeServer.memberRoles?.[actorUserId] || [];

    const myHighestRoleIndex = roles.findIndex((role) =>
      myRoles.includes(role.id)
    );

   if (
  myHighestRoleIndex === -1 ||
  selectedRoleIndex <= myHighestRoleIndex
) {
      showToast("Nie możesz edytować uprawnień roli równej lub wyższej od swojej!", "error");
      return;
    }
  }

  const selectedRole = roles[selectedRoleIndex];
  const updatedPermissions = {
    ...(selectedRole.permissions || {}),
    [permission]: enabled,
  };

  const { error } = await supabase
    .from("server_roles")
    .update({ permissions: updatedPermissions })
    .eq("server_id", activeServer.id)
    .eq("id", roleId)
    .select("id")
    .single();

  if (error) {
    console.error("Błąd zapisywania uprawnień roli:", error);
    showToast("Nie udało się zapisać uprawnień roli.", "error");
    return;
  }

  setServers((previous) =>
    previous.map((server) =>
      server.id === activeServerId
        ? {
            ...server,
            roles: (server.roles || []).map((role) =>
              role.id === roleId
                ? {
                    ...role,
                    permissions: updatedPermissions,
                  }
                : role
            ),
          }
        : server
    )
  );
}


function canManageMember(targetMemberId) {
  if (!activeServer) return false;

  if (activeServer.ownerId === actorUserId) return true;

  if (
    targetMemberId === actorUserId ||
    targetMemberId === activeServer.ownerId
  ) {
    return false;
  }

  const roles = activeServer.roles || [];
  const myRoles = activeServer.memberRoles?.[actorUserId] || [];
  const targetRoles = activeServer.memberRoles?.[targetMemberId] || [];

  const myHighestRole = roles.findIndex((role) =>
    myRoles.includes(role.id)
  );

  const targetHighestRole = roles.findIndex((role) =>
    targetRoles.includes(role.id)
  );

  if (myHighestRole === -1) return false;
  if (targetHighestRole === -1) return true;

  return myHighestRole < targetHighestRole;
}





function hasServerPermission(permission) {
  if (!activeServer) return false;

  // Właściciel zawsze ma pełne uprawnienia
  if (activeServer.ownerId === actorUserId) return true;

  const currentMember = serverMembers.find(
    (member) => member.id === actorUserId
  );

  if (!currentMember) return false;

  const assignedRoles =
    activeServer.memberRoles?.[currentMember.id] || [];

  return (activeServer.roles || []).some(
    (role) =>
      assignedRoles.includes(role.id) &&
      role.permissions?.[permission] === true
  );
}




function kickServerMember(memberId) {
  if (!hasServerPermission("kickMembers")) {
    showToast("Nie masz uprawnień do wyrzucania członków!", "error");
    return;
  }

  if (!canManageMember(memberId)) {
    showToast("Nie możesz wyrzucić tego członka z serwera!", "error");
    return;
  }

  if (memberId === activeServer?.ownerId || memberId === currentUserId) {
    return;
  }

  const member = serverMembers.find((item) => item.id === memberId);
  if (!member) return;

  setKickConfirmMember(member);
}

async function uploadAvatar(file) {
  if (!session?.user?.id) return null;

  if (file.type.toLowerCase() === "image/gif" || /\.gif$/i.test(file.name)) {
    showToast("GIF-y nie mogą być używane jako zdjęcie profilowe.", "error");
    return null;
  }

  if (!file.type.startsWith("image/")) {
    showToast("Wybierz plik graficzny!", "error");
    return null;
  }

  if (file.size > 5 * 1024 * 1024) {
    showToast("Zdjęcie może mieć maksymalnie 5 MB.", "error");
    return null;
  }

  let optimizedFile;

  try {
    const image = await createImageBitmap(file);
    const cropSize = Math.min(image.width, image.height);
    const cropX = (image.width - cropSize) / 2;
    const cropY = (image.height - cropSize) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Nie można utworzyć kontekstu obrazu.");
    context.drawImage(
      image,
      cropX,
      cropY,
      cropSize,
      cropSize,
      0,
      0,
      canvas.width,
      canvas.height
    );
    image.close();

    optimizedFile = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.82)
    );
  } catch (error) {
    console.error("Błąd optymalizacji avatara:", error);
    showToast("Nie udało się przygotować zdjęcia.", "error");
    return null;
  }

  if (!optimizedFile) {
    showToast("Nie udało się przygotować zdjęcia.", "error");
    return null;
  }

  const filePath = `${session.user.id}/${Date.now()}.webp`;

  const { error } = await supabase.storage
    .from("avatars")
    .upload(filePath, optimizedFile, {
      upsert: true,
      contentType: "image/webp",
    });

  if (error) {
    console.error("Błąd przesyłania avatara:", error);
    showToast("Nie udało się przesłać zdjęcia.", "error");
    return null;
  }

  const { data } = supabase.storage
    .from("avatars")
    .getPublicUrl(filePath);

  return data.publicUrl;
}






async function handleAuth() {
  setAuthError("");

  if (!authEmail.trim() || !authPassword) {
    setAuthError("Wypełnij adres e-mail i hasło.");
    return;
  }

  if (authPassword.length < 6) {
    setAuthError("Hasło musi mieć minimum 6 znaków.");
    return;
  }

  const { error } = isRegistering
    ? await supabase.auth.signUp({
        email: authEmail.trim(),
        password: authPassword,
      })
    : await supabase.auth.signInWithPassword({
        email: authEmail.trim(),
        password: authPassword,
      });

if (error) {
  setAuthError(error.message);
  return;
}

if (isRegistering) {
  setUserStatus("online");
localStorage.setItem("precord_status", "online");
  setAuthSuccess(
    `Wysłaliśmy link aktywacyjny na adres ${authEmail.trim()}. Kliknij go, aby potwierdzić konto. Jeśli nie znajdziesz go w głownej skrzynce sprawdz folder SPAM.`
  );
  setAuthPassword("");
  return;
}

setAuthPassword("");

const { data: sessionData } = await supabase.auth.getSession();

console.log("SESJA PO LOGOWANIU:", sessionData.session);
console.log(
  "ZAPIS W LOCALSTORAGE:",
  localStorage.getItem("precord_supabase_session")
);
}





async function toggleBlockedUser(userTag) {
  if (!userTag || userTag === currentUserId) return;

  if (!session?.user?.id) {
    showToast("Musisz być zalogowany.", "error");
    return;
  }

  const friend = friends.find((item) => item.tag === userTag);

  if (!friend?.userId) {
    showToast("Nie znaleziono konta użytkownika.", "error");
    return;
  }

  const isBlocked = blockedUsers.includes(userTag);

  const { error } = isBlocked
    ? await supabase
        .from("user_blocks")
        .delete()
        .eq("blocker_id", session.user.id)
        .eq("blocked_id", friend.userId)
    : await supabase
        .from("user_blocks")
        .insert({
          blocker_id: session.user.id,
          blocked_id: friend.userId,
        });

  if (error) {
    console.error("Błąd blokowania:", error);
    showToast("Nie udało się zmienić blokady.", "error");
    return;
  }

  setBlockedUsers((prev) =>
    isBlocked
      ? prev.filter((tag) => tag !== userTag)
      : [...prev, userTag]
  );

  showToast(
    isBlocked
      ? "Użytkownik został odblokowany."
      : "Użytkownik został zablokowany.",
    "success"
  );
}



function muteServerMember(memberId) {
  if (!hasServerPermission("muteMembers")) {
    showToast("Nie masz uprawnień do wyciszania członków!", "error");
    return;
  }

  if (!canManageMember(memberId)) {
    showToast("Nie możesz zarządzać tym członkiem!", "error");
    return;
  }

  if (memberId === activeServer?.ownerId || memberId === currentUserId) {
    return;
  }

  const isMuted = (mutedMembers[activeServerId] || []).some(
    (item) => item.id === memberId
  );

  if (isMuted) {
    setMutedMembers((previous) => ({
      ...previous,
      [activeServerId]: (previous[activeServerId] || []).filter(
        (item) => item.id !== memberId
      ),
    }));

    showToast("Użytkownik został odciszony.", "success");
    setSelectedMember(null);
    setShowMemberRoles(false);
    return;
  }

  const member = serverMembers.find((item) => item.id === memberId);
  if (!member) return;

  setMuteConfirmMember(member);
}
function banServerMember(memberId) {
  if (!hasServerPermission("banMembers")) {
    showToast("Nie masz uprawnień do banowania członków!", "error");
    return;
  }

  if (!canManageMember(memberId)) {
    showToast("Nie możesz zarządzać tym członkiem!", "error");
    return;
  }

  if (memberId === activeServer?.ownerId || memberId === currentUserId) {
    return;
  }

  const member = serverMembers.find((item) => item.id === memberId);
  if (!member) return;

  setBanConfirmMember(member);
}
  

async function createServerInvite() {
  if (!activeServer) return;

  if (!hasServerPermission("manageInvites")) {
    showToast("Nie masz uprawnień do zarządzania zaproszeniami!", "error");
    return;
  }

  const inviteCode = createId();

  const { data, error } = await supabase
    .from("server_invites")
    .insert({
      server_id: activeServer.id,
      code: inviteCode,
      created_by: session.user.id,
    })
    .select()
    .single();

  if (error) {
    console.error("Błąd tworzenia zaproszenia:", error);
    showToast("Nie udało się utworzyć zaproszenia: " + error.message, "error");
    return;
  }

  const invite = {
    code: data.code,
    createdAt: data.created_at,
    uses: data.uses,
  };

  setServers((previous) =>
    previous.map((server) =>
      server.id === activeServerId
        ? {
            ...server,
            invites: [...(server.invites || []), invite],
          }
        : server
    )
  );

  return inviteCode;
}


async function sendServerInviteToFriend(invite, friend) {
  if (!activeServer || !friend?.userId || !invite?.code) return;

  if (blockedUsers.includes(friend.tag)) {
    showToast("Nie możesz zaprosić zablokowanego użytkownika.", "error");
    return;
  }

  if (!hasServerPermission("manageInvites")) {
    showToast("Nie masz uprawnień do wysyłania zaproszeń.", "error");
    return;
  }

  setSendingServerInviteTo(`${invite.code}:${friend.userId}`);

  const { error } = await supabase.rpc("send_server_invite_to_friend", {
    p_server_id: activeServer.id,
    p_recipient_id: friend.userId,
    p_invite_code: invite.code,
  });

  setSendingServerInviteTo("");

  if (error) {
    console.error("Błąd wysyłania zaproszenia do znajomego:", error);
    showToast(
      error.message?.includes("already pending")
        ? "To zaproszenie jest już wysłane do tej osoby."
        : error.message?.includes("already a member")
          ? "Ta osoba jest już członkiem serwera."
          : "Nie udało się wysłać zaproszenia.",
      "error"
    );
    return;
  }

  const inviteLink = `${window.location.origin}/invite/${invite.code}`;
  const { error: messageError } = await supabase.from("direct_messages").insert({
    sender_id: session.user.id,
    receiver_id: friend.userId,
    text: `Zapraszam Cię do serwera ${activeServer.name}!\n${inviteLink}`,
    attachment: {
      type: "server_invite",
      code: invite.code,
      url: inviteLink,
      serverName: activeServer.name,
      serverIcon: activeServer.icon || "",
    },
    reply_to: null,
  });

  if (messageError) {
    console.error("Zaproszenie zapisano, ale nie udało się wysłać linku w DM:", messageError);
    showToast("Zaproszenie wysłano, ale link nie dotarł w wiadomości prywatnej.", "error");
  } else {
    showToast(`Wysłano link zaproszenia do: ${friend.name}.`, "success");
  }

  setSentServerInviteTo((previous) => {
    const sentKey = `${invite.code}:${friend.userId}`;
    return previous.includes(sentKey) ? previous : [...previous, sentKey];
  });
}


async function respondToServerInvite(invitation, accept) {
  if (!invitation?.id || !session?.user?.id) return;

  setRespondingServerInviteId(invitation.id);

  const { data: response, error } = await supabase.rpc(
    "respond_to_server_invite",
    {
      p_delivery_id: invitation.id,
      p_accept: accept,
    }
  );

  setRespondingServerInviteId("");

  if (error) {
    console.error("Błąd odpowiedzi na zaproszenie do serwera:", error);
    showToast("Nie udało się obsłużyć zaproszenia.", "error");
    return;
  }

  setPendingServerInvites((previous) =>
    previous.filter((item) => item.id !== invitation.id)
  );

  if (response?.status === "expired") {
    showToast("To zaproszenie jest już nieaktualne.", "error");
  } else if (accept && response?.server_id) {
    serverToOpenAfterReloadRef.current = response.server_id;
    setActiveNavigation("precord");
    setServerReloadVersion((version) => version + 1);
    showToast(
      response.already_member
        ? "Już należysz do tego serwera."
        : "Dołączono do serwera!",
      "success"
    );
  } else if (!accept) {
    showToast("Zaproszenie odrzucone.", "success");
  }

  setServerInvitePromptOpen(pendingServerInvites.length > 1);
}

async function joinServerFromInviteLink(inviteCode = pendingInviteCode) {
  if (!inviteCode || !session?.user?.id || joiningInviteLink) return;

  setJoiningInviteLink(true);
  try {
    const { data: redemption, error } = await supabase.rpc(
      "redeem_server_invite",
      { p_code: inviteCode }
    );

    if (error || !redemption?.server_id) {
      console.error("Błąd używania zaproszenia:", error);
      showToast(error?.message || "Nie znaleziono takiego zaproszenia.", "error");
      return;
    }

    serverToOpenAfterReloadRef.current = redemption.server_id;
    setActiveNavigation("precord");
    setServerReloadVersion((version) => version + 1);

    const linkedDelivery = pendingServerInvites.find(
      (invitation) => invitation.invite_code === inviteCode
    );
    if (linkedDelivery) {
      const { error: deliveryError } = await supabase.rpc(
        "respond_to_server_invite",
        { p_delivery_id: linkedDelivery.id, p_accept: true }
      );
      if (deliveryError) {
        console.error("Nie udało się zamknąć powiązanego zaproszenia:", deliveryError);
      } else {
        setPendingServerInvites((previous) =>
          previous.filter((invitation) => invitation.id !== linkedDelivery.id)
        );
        setServerInvitePromptOpen(pendingServerInvites.length > 1);
      }
    }

    if (inviteCode === pendingInviteCode) {
      window.history.replaceState({}, "", "/");
      setPendingInviteCode("");
    }

    showToast(
      redemption.already_member
        ? "Już należysz do tego serwera."
        : "Dołączono do serwera!",
      "success"
    );
  } catch (error) {
    console.error("Błąd obsługi zaproszenia:", error);
    showToast("Nie udało się użyć zaproszenia. Spróbuj ponownie.", "error");
  } finally {
    setJoiningInviteLink(false);
  }
}

function renderServerInviteCard(invite) {
  const icon = invite?.serverIcon || "";
  const iconIsImage = /^(https?:\/\/|data:image\/|\/|\.\/)/i.test(icon);

  return (
    <div
      className="dm-server-invite-card"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="dm-server-invite-icon">
        {iconIsImage ? (
          <img src={icon} alt="" />
        ) : icon ? (
          <span>{icon}</span>
        ) : (
          <Users size={22} />
        )}
      </div>
      <div className="dm-server-invite-details">
        <span>Zaproszenie do serwera</span>
        <strong>{invite?.serverName || "Serwer PreCORD"}</strong>
      </div>
      <button
        type="button"
        className="dm-server-invite-join"
        disabled={joiningInviteLink}
        onClick={() => joinServerFromInviteLink(invite.code)}
      >
        {joiningInviteLink ? "Dołączanie…" : "Dołącz"}
      </button>
    </div>
  );
}



  function switchServer(server) {
    setActiveVoiceChannel(null);
    setActiveServerId(server.id);
    setActiveChannel(server.channels?.[0] || "");
    setActiveNavigation("precord");
    setMessage("");
    setChannelReplyTo(null);
    setEditingMessageId(null);
    setChannelMenu(null);
    setReactionPickerOpen(null);
    setSearchQuery("");
  }

  function openServerSettings() {
    if (!activeServer) return;
    if (!hasServerPermission("viewServerSettings")) {
      showToast("Nie masz uprawnień do wglądu w ustawienia serwera.", "error");
      return;
    }
    setEditingServerName(activeServer.name || "");
    setEditingServerDescription(activeServer.description || "");
    setEditingServerIcon(activeServer.icon || DEFAULT_LOGO);
    setServerSettingsOpen(true);
  } 

  function saveServerSettings() {
    const name = editingServerName.trim();
    if (!name || !activeServerId) {
      showToast("Nazwa serwera nie może być pusta.", "error");
      return;
    }

    setServers((previous) =>
      previous.map((server) =>
        server.id === activeServerId
          ? {
              ...server,
              name,
              description: editingServerDescription.trim(),
              icon: editingServerIcon.trim() || "🌐",
            }
          : server
      )
    );
    setServerSettingsOpen(false);
  }

async function confirmDeleteServer() {
  if (!activeServer) return;

  // Tylko właściciel może usunąć serwer
  if (activeServer.ownerId !== session?.user?.id) {
    showToast("Tylko właściciel może usunąć serwer.", "error");
    setDeleteServerConfirm(false);
    return;
  }

  const { error } = await supabase
    .from("servers")
    .delete()
    .eq("id", activeServer.id);

  if (error) {
    console.error("Błąd usuwania serwera:", error);
    showToast("Nie udało się usunąć serwera.", "error");
    return;
  }

  const remaining = servers.filter(
    (server) => server.id !== activeServer.id
  );

  setServers(remaining);
  setDeleteServerConfirm(false);
  setServerSettingsOpen(false);

  if (remaining.length > 0) {
    setActiveServerId(remaining[0].id);
    setActiveChannel(remaining[0].channels?.[0] || "");
  } else {
    setActiveServerId("");
    setActiveChannel("");
    setActiveNavigation("precord");
  }

  setMessage("");
  setChannelReplyTo(null);
  setEditingMessageId(null);
  setChannelMenu(null);

  showToast("Serwer został usunięty.");
}

    // USTAWIENIA OGÓLNE
function copyText(text, label = "Skopiowano!") {
  if (!navigator.clipboard?.writeText) {
    showToast("Schowek nie jest dostępny w tej przeglądarce.", "error");
    return;
  }

  navigator.clipboard.writeText(text)
    .then(() => showToast(label, "success"))
    .catch(() => showToast("Nie udało się skopiować tekstu.", "error"));
}

    function toggleSetting(key) {
      setSettings((previous) => ({ ...previous, [key]: !previous[key] }));
    }

    // WIADOMOŚCI PRYWATNE

async function sendWithRateLimit(sendRequest) {
  const now = Date.now();
  const limiter = messageSendLimiterRef.current;
  limiter.timestamps = limiter.timestamps.filter((timestamp) => now - timestamp < 10000);

  if (limiter.inFlight) {
    showToast("Wysyłanie poprzedniej wiadomości jeszcze trwa.", "error");
    return null;
  }

  const cooldownRemaining = 750 - (now - limiter.lastSentAt);
  if (cooldownRemaining > 0) {
    showToast(`Odczekaj ${Math.ceil(cooldownRemaining / 100) / 10} s przed kolejną wiadomością.`, "error");
    return null;
  }

  if (limiter.timestamps.length >= 6) {
    const waitSeconds = Math.ceil((10000 - (now - limiter.timestamps[0])) / 1000);
    showToast(`Limit wiadomości: 6 na 10 s. Spróbuj za ${waitSeconds} s.`, "error");
    return null;
  }

  limiter.inFlight = true;
  limiter.lastSentAt = now;
  limiter.timestamps.push(now);

  try {
    return await sendRequest();
  } finally {
    limiter.inFlight = false;
  }
}

async function sendDMMessage() {
  const text = dmMessage.trim();

  if ((!text && !pendingAttachment) || !activeDmId) return;

  if (blockedUsers.includes(activeDmId)) {
    showToast("Nie możesz wysłać wiadomości do zablokowanego użytkownika.", "error");
    return;
  }

  if (!session?.user?.id) {
    showToast("Musisz być zalogowany.", "error");
    return;
  }

  const friend = friends.find((item) => item.tag === activeDmId);

  if (!friend?.userId) {
    showToast("Nie znaleziono konta odbiorcy.", "error");
    return;
  }

  const result = await sendWithRateLimit(() =>
    supabase
      .from("direct_messages")
      .insert({
        sender_id: session.user.id,
        receiver_id: friend.userId,
        text,
        attachment: pendingAttachment,
        reply_to: dmReplyTo
          ? {
              id: dmReplyTo.id,
              name: dmReplyTo.name,
              text: dmReplyTo.text || dmReplyTo.attachment?.name || "Załącznik",
            }
          : null,
      })
      .select()
      .single()
  );

  if (!result) return;
  const { data, error } = result;

if (error) {
  console.error("Błąd wysyłania DM:", error);

  if (error.message?.includes("MESSAGE_RATE_LIMIT:")) {
    showToast(error.message.split("MESSAGE_RATE_LIMIT:").pop().trim(), "error");
  } else if (error.message?.includes("Nie możesz wysłać wiadomości")) {
    showToast("Ten użytkownik Cię zablokował.", "error");
  } else {
    showToast("Nie udało się wysłać wiadomości.", "error");
  }

  return;
}

  const newMessage = {
    id: data.id,
    name: username,
    isOwn: true,
    time: new Date(data.created_at).toLocaleTimeString("pl-PL", {
      hour: "2-digit",
      minute: "2-digit",
    }),
    createdAt: data.created_at,
    text: data.text,
    attachment: data.attachment,
    replyTo: data.reply_to,
  };

  setDmConversations((previous) =>
    previous.map((conversation) => {
      if (conversation.id !== activeDmId) return conversation;

      const currentMessages = conversation.messages || [];

      const alreadyExists = currentMessages.some(
        (item) => String(item.id) === String(newMessage.id)
      );

      return {
        ...conversation,
        messages: alreadyExists
          ? currentMessages
          : [...currentMessages, newMessage],
        unread: false,
        lastActivity: data.created_at,
      };
    })
  );

  if (dmDraftKey) {
    try { localStorage.removeItem(dmDraftKey); } catch {}
  }
  setDmMessage("");
  setDmMentionQuery(null);
  setPendingAttachment(null);
  setDmReplyTo(null);
}


async function loadOlderDMMessages() {
  if (
    !activeDM ||
    !activeDMFriend?.userId ||
    dmHistoryState.conversationId !== activeDM.id ||
    !dmHistoryState.hasMore ||
    dmHistoryState.loadingOlder
  ) {
    return;
  }

  const oldestMessage = activeDM.messages?.[0];
  if (!oldestMessage?.createdAt) return;

  const userId = session?.user?.id;
  const friendId = activeDMFriend.userId;
  if (!userId) return;

  setDmHistoryState((previous) => ({ ...previous, loadingOlder: true }));

  const { data, error } = await supabase
    .from("direct_messages")
    .select("*")
    .or(
      `and(sender_id.eq.${userId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${userId})`
    )
    .lt("created_at", oldestMessage.createdAt)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    console.error("Błąd pobierania starszych DM:", error);
    setDmHistoryState((previous) =>
      previous.conversationId === activeDM.id
        ? { ...previous, loadingOlder: false }
        : previous
    );
    return;
  }

  const deletedMessageIds = loadDeletedDMMessageIds(userId);
  const olderMessages = (data || [])
    .filter((message) => !deletedMessageIds.has(String(message.id)))
    .map((message) => {
    const isOwn = message.sender_id === userId;

    return {
      id: message.id,
      name: isOwn ? username : activeDMFriend.name,
      isOwn,
      avatar: isOwn ? avatar : activeDMFriend.avatar,
      time: new Date(message.created_at).toLocaleTimeString("pl-PL", {
        hour: "2-digit",
        minute: "2-digit",
      }),
      createdAt: message.created_at,
      text: message.text,
      attachment: message.attachment,
      replyTo: message.reply_to,
    };
    }).reverse();

  const isStillActive = activeDmIdRef.current === activeDM.id;
  const messagesArea = isStillActive ? dmMessagesAreaRef.current : null;
  dmScrollPositionRef.current = messagesArea
    ? { scrollHeight: messagesArea.scrollHeight, scrollTop: messagesArea.scrollTop }
    : null;

  setDmConversations((previous) =>
    previous.map((conversation) => {
      if (conversation.id !== activeDM.id) return conversation;

      return {
        ...conversation,
        messages: [...olderMessages, ...(conversation.messages || [])].filter(
          (message, index, allMessages) =>
            allMessages.findIndex((item) => item.id === message.id) === index
        ),
      };
    })
  );

  setDmHistoryState((previous) =>
    previous.conversationId === activeDM.id
      ? {
          conversationId: activeDM.id,
          hasMore: (data || []).length === 50,
          loadingOlder: false,
        }
      : previous
  );
}

 function openDMConversation(conversationId) {
    setMobileTab("messages");
    setActiveDmId(conversationId);
    setDmMessage("");
    setDmMessageSearch("");
    setDmConversations((previous) =>
      previous.map((conversation) =>
        conversation.id === conversationId ? { ...conversation, unread: false, unreadCount: 0 } : conversation
      )
    );
  }

  function toggleMuteConversation(conversationId) {
    setDmConversations((previous) =>
      previous.map((conversation) =>
        conversation.id === conversationId
          ? { ...conversation, muted: !conversation.muted }
          : conversation
      )
    );
  }

  function markConversationUnread(conversationId) {
  setDmConversations((previous) =>
    previous.map((conversation) =>
      conversation.id === conversationId
        ? {
            ...conversation,
            unread: true,
            unreadCount:
              (conversation.unreadCount || (conversation.unread ? 1 : 0)) + 1,
          }
        : conversation
    )
  );

  if (activeDmId === conversationId) setActiveDmId("");
}

  function deleteDMConversation(conversationId) {
    const conversation = dmConversations.find((item) => item.id === conversationId);
    if (conversation) setDeleteDMConfirm(conversation);
  }

  function confirmDeleteDMConversation() {
    if (!deleteDMConfirm) return;
    const conversationId = deleteDMConfirm.id;
    setDmConversations((previous) => previous.filter((item) => item.id !== conversationId));
    if (activeDmId === conversationId) setActiveDmId("");
    setDeleteDMConfirm(null);
  }

  // WYSZUKIWANIE UŻYTKOWNIKÓW
// WYSZUKIWANIE UŻYTKOWNIKÓW
async function lookupUser() {
  const tag = dmUserSearch.trim().toLowerCase();
  const searchedUsername = tag.slice(1);

  setFriendRequestError("");
  setUserLookupResult(null);

  if (!/^@[a-z0-9_]{3,24}$/.test(tag)) {
    setFriendRequestError("Wpisz poprawny identyfikator, np. @xpreatos.");
    return;
  }

  if (tag === userTag.toLowerCase()) {
    setFriendRequestError("To Twój własny identyfikator.");
    return;
  }

  if (!session?.user?.id) {
    setFriendRequestError("Musisz być zalogowany, aby wyszukiwać użytkowników.");
    return;
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, username, display_name, description, avatar_url, status, custom_status, share_activity, activity_text, last_seen")
    .eq("username", searchedUsername)
    .maybeSingle();

  if (error) {
    console.error("Błąd wyszukiwania użytkownika:", error);
    setFriendRequestError("Nie udało się wyszukać użytkownika.");
    return;
  }

  if (!profile) {
    setFriendRequestError("Nie znaleziono użytkownika o takim identyfikatorze.");
    return;
  }

  setUserLookupResult({
    id: profile.id,
    tag: `@${profile.username}`,
    name: profile.display_name || (profile.username ? `@${profile.username}` : "Nieznany użytkownik"),
    avatar: profile.avatar_url || "",
    status: profile.status || "offline",
    state: "Znaleziono użytkownika",
  });
}

  
async function sendFriendRequest() {
  setFriendRequestError("");
  setFriendRequestMessage("");

  if (!session?.user?.id) {
    setFriendRequestError("Musisz być zalogowany.");
    return;
  }

  if (!userLookupResult?.id) {
    setFriendRequestError("Najpierw wyszukaj użytkownika.");
    return;
  }

  if (!settings.friendRequests) {
    setFriendRequestError("Wysyłanie zaproszeń jest wyłączone w Twoich ustawieniach.");
    return;
  }

  if (friends.some((item) => item.tag?.toLowerCase() === userLookupResult.tag.toLowerCase())) {
    setFriendRequestError("Ten użytkownik jest już Twoim znajomym.");
    return;
  }

  const { error } = await supabase
    .from("friend_requests")
    .insert({
      sender_id: session.user.id,
      receiver_id: userLookupResult.id,
    });

  if (error) {
    console.error("Błąd wysyłania zaproszenia:", error);

    if (error.code === "23505") {
      setFriendRequestError("Zaproszenie do tego użytkownika już istnieje.");
    } else {
      setFriendRequestError("Nie udało się wysłać zaproszenia.");
    }
    return;
  }

  setFriendRequestMessage(`Wysłano zaproszenie do ${userLookupResult.tag}.`);
  setDmUserSearch("");
  setUserLookupResult(null);
}


  function cancelFriendRequest(requestId) {
    setFriendRequests((previous) => previous.filter((request) => request.id !== requestId));
  }



async function acceptFriendRequest(requestId) {
  const request = receivedFriendRequests.find(
    (item) => item.id === requestId
  );

  if (!request || !session?.user?.id || !request.userId) return;

  const [user1_id, user2_id] = [
    session.user.id,
    request.userId,
  ].sort();

  const { error: friendshipError } = await supabase
    .from("friendships")
    .insert({ user1_id, user2_id });

  if (friendshipError && friendshipError.code !== "23505") {
    console.error("Błąd zapisywania znajomości:", friendshipError);
    setFriendRequestError("Nie udało się zapisać znajomości.");
    return;
  }

  const { error } = await supabase
    .from("friend_requests")
    .update({ status: "accepted" })
    .eq("id", requestId)
    .eq("receiver_id", session.user.id);

  if (error) {
    console.error("Błąd akceptowania zaproszenia:", error);
    setFriendRequestError("Nie udało się zaakceptować zaproszenia.");
    return;
  }

  setReceivedFriendRequests((previous) =>
    previous.filter((item) => item.id !== requestId)
  );

  setFriends((previous) =>
    previous.some((item) => item.id === request.userId)
      ? previous
      : [...previous, {
          id: request.userId,
          userId: request.userId,
          tag: request.tag,
          name: request.name,
          status: request.status || "offline",
          lastSeen: new Date().toISOString(),
        }]
  );

  setActiveDmId(request.tag);
  setDmMessage("");
  setFriendRequestMessage(`Dodano ${request.name} do znajomych.`);
  setFriendRequestError("");
}


  
async function rejectFriendRequest(requestId) {
  if (!session?.user?.id) return;

  const { error } = await supabase
    .from("friend_requests")
    .update({ status: "rejected" })
    .eq("id", requestId)
    .eq("receiver_id", session.user.id);

  if (error) {
    console.error("Błąd odrzucania zaproszenia:", error);
    setFriendRequestError("Nie udało się odrzucić zaproszenia.");
    return;
  }

  setReceivedFriendRequests((previous) =>
    previous.filter((item) => item.id !== requestId)
  );

  setFriendRequestError("");
  setFriendRequestMessage("Odrzucono zaproszenie.");
}


  function openFriendDM(friend) {
    if (blockedUsers.includes(friend.tag)) {
  showToast("Nie możesz otworzyć rozmowy z zablokowanym użytkownikiem.", "error");
  return;
}
    setDmConversations((previous) => {
      if (previous.some((item) => item.tag === friend.tag)) return previous;
      return [...previous, {
        id: friend.tag, tag: friend.tag, name: friend.name,
        status: friend.status || "offline", lastSeen: friend.lastSeen || null,
        messages: [], muted: false, unread: false,
      }];
    });
    setActiveDmId(friend.tag);
    setMobileTab("messages");
    setDmMessage("");
    setDmMessageSearch("");
  }

 async function removeFriend(friend) {
  if (!window.confirm(`Czy na pewno usunąć ${friend.name} ze znajomych?`)) {
    return;
  }

  const userId = session?.user?.id;
  const friendId = friend.userId || friend.id;

  if (!userId || !friendId) {
    console.error("Brak ID:", { userId, friend });
    return;
  }

  const [user1_id, user2_id] = [userId, friendId].sort();

  const { data, error } = await supabase
    .from("friendships")
    .delete()
    .eq("user1_id", user1_id)
    .eq("user2_id", user2_id)
    .select();

  if (error) {
    console.error("Błąd usuwania znajomości:", error);
    alert("Błąd Supabase podczas usuwania znajomego.");
    return;
  }

  if (!data || data.length === 0) {
    console.error("Supabase nie usunął żadnego rekordu.", {
      user1_id,
      user2_id,
    });
    alert("Nie usunięto znajomości. Sprawdź polityki RLS tabeli friendships.");
    return;
  }

const { error: requestDeleteError } = await supabase
  .from("friend_requests")
  .delete()
  .eq("status", "accepted")
  .or(
    `and(sender_id.eq.${userId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${userId})`
  );

if (requestDeleteError) {
  console.error("Błąd usuwania starego zaproszenia:", requestDeleteError);
}



  setFriends((previous) =>
    previous.filter((item) => item.userId !== friendId)
  );

  setProfileViewUser(null);

  console.log("Usunięto znajomość:", data);
}

  function closeNewDMModal() {
    setNewDMOpen(false);
    setDmUserSearch("");
    setFriendRequestError("");
    setFriendRequestMessage("");
    setUserLookupResult(null);
  }

  function handleAttachmentChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Na razie obsługiwane są pliki graficzne.", "error");
      event.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast("Obraz może mieć maksymalnie 5 MB.", "error");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPendingAttachment({
      name: file.name, type: file.type, data: reader.result, size: file.size,
    });
    reader.onerror = () => showToast("Nie udało się odczytać pliku.", "error");
    reader.readAsDataURL(file);
    event.target.value = "";
  }



  function handleImagePaste(event) {
  const items = event.clipboardData?.items;
  if (!items) return;

  for (const item of items) {
    if (!item.type.startsWith("image/")) continue;

    const file = item.getAsFile();
    if (!file) continue;

    if (file.size > 5 * 1024 * 1024) {
      showToast("Obraz może mieć maksymalnie 5 MB.", "error");
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      setPendingAttachment({
        name: `wklejony-obraz-${Date.now()}.png`,
        type: file.type,
        data: reader.result,
        size: file.size,
      });

      showToast("Obraz dodany do załączników!", "success");
    };

    reader.onerror = () => {
      showToast("Nie udało się odczytać obrazu.", "error");
    };

    reader.readAsDataURL(file);
    return;
  }
}

  function isMessagePinned(messageItem, source = "channel") {
    const messageId = String(messageItem?.id ?? "");
    return pinnedMessages.some((item) =>
      item.userId === session?.user?.id && item.source === source &&
      item.messageId === messageId && (
        source === "dm"
          ? item.conversationId === activeDmId
          : item.serverId === activeServerId && item.channel === activeChannel
      )
    );
  }

  function togglePinnedMessage(messageItem, source = "channel") {
    if (!session?.user?.id || !messageItem?.id) return;
    const messageId = String(messageItem.id);
    const existing = pinnedMessages.some((item) =>
      item.userId === session.user.id && item.source === source && item.messageId === messageId && (
        source === "dm"
          ? item.conversationId === activeDmId
          : item.serverId === activeServerId && item.channel === activeChannel
      )
    );
    if (existing) {
      setPinnedMessages((previous) => previous.filter((item) => !(
        item.userId === session.user.id && item.source === source && item.messageId === messageId && (
          source === "dm"
            ? item.conversationId === activeDmId
            : item.serverId === activeServerId && item.channel === activeChannel
        )
      )));
      showToast("Wiadomość została odpięta.", "success");
    } else {
      const pinned = {
        userId: session.user.id,
        source,
        messageId,
        conversationId: source === "dm" ? activeDmId : null,
        serverId: source === "channel" ? activeServerId : null,
        channel: source === "channel" ? activeChannel : null,
        author: messageItem.name || "Użytkownik",
        text: messageItem.text || messageItem.attachment?.name || "Załącznik",
        pinnedAt: new Date().toISOString(),
      };
      setPinnedMessages((previous) => [pinned, ...previous]);
      showToast("Wiadomość została przypięta.", "success");
    }
    setMessageContextMenu(null);
  }

  function openMessageContextMenu(event, messageItem, source = "channel") {
    event.preventDefault();
    setMessageContextMenu({
      x: Math.min(event.clientX, window.innerWidth - 220),
      y: Math.min(event.clientY, window.innerHeight - 230),
      message: messageItem,
      source,
    });
  }

  function copyMessageText(messageItem) {
    const content = [messageItem.text, messageItem.attachment?.name].filter(Boolean).join("\n");
    copyText(content || "Załącznik", "Skopiowano wiadomość!");
    setMessageContextMenu(null);
  }

  function replyToMessage(messageItem, source = "channel") {
    if (source === "dm") setDmReplyTo(messageItem);
    else setChannelReplyTo(messageItem);
    setMessageContextMenu(null);
  }

  async function deleteDMMessage(messageId) {
    if (!activeDmId || !messageId) {
      showToast("Nie udało się ustalić, którą wiadomość usunąć.", "error");
      return;
    }

    const { data: deletion, error } = await supabase.rpc("delete_direct_message", {
      p_message_id: messageId,
    });

    if (error) {
      console.error("Błąd usuwania wiadomości prywatnej:", error);
      showToast(
        error.code === "42501"
          ? "Możesz usuwać tylko własne wiadomości."
          : "Nie udało się usunąć wiadomości prywatnej.",
        "error"
      );
      return;
    }

    if (String(deletion?.id) !== String(messageId)) {
      console.error("Supabase nie potwierdził usunięcia DM:", deletion);
      showToast("Baza nie potwierdziła usunięcia wiadomości.", "error");
      return;
    }

    rememberDeletedDMMessageId(session?.user?.id, messageId);
    setDmConversations((previous) => previous.map((conversation) =>
      conversation.id === activeDmId
        ? {
            ...conversation,
            messages: (conversation.messages || []).filter(
              (item) => String(item.id) !== String(messageId)
            ),
          }
        : conversation
    ));
    setMessageContextMenu(null);
    showToast("Wiadomość została usunięta.", "success");
  }

function renderMessageWithEmojis(text, serverId) {
  const emojis = serverEmojis[serverId] || [];

  if (!emojis.length) return text;

  const emojiMap = new Map(
    emojis.map((emoji) => [emoji.name.toLowerCase(), emoji.image])
  );

  return String(text || "").split(/(:[a-z0-9_]{2,24}:)/gi).map((part, index) => {
    const match = part.match(/^:([a-z0-9_]{2,24}):$/i);

    if (!match) return part;

    const image = emojiMap.get(match[1].toLowerCase());

    if (!image) return part;

    return (
      <img
        key={`${serverId}-${index}`}
        src={image}
        alt={part}
        title={part}
        style={{
          width: 24,
          height: 24,
          objectFit: "contain",
          verticalAlign: "middle",
          display: "inline-block",
          margin: "0 2px",
        }}
      />
    );
  });
}

function renderDMTextWithLinks(text) {
  return String(text || "")
    .split(/(https?:\/\/[^\s]+|@[a-zA-Z0-9_]+)/gi)
    .map((part, index) => {
      if (/^https?:\/\//i.test(part)) {
        return (
          <a
            key={`dm-link-${index}`}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: "#ffbd70", overflowWrap: "anywhere" }}
          >
            {part}
          </a>
        );
      }

      if (/^@[a-zA-Z0-9_]+$/.test(part)) {
        return (
          <span key={`dm-mention-${index}`} className="precord-mention">
            {part}
          </span>
        );
      }

      return part;
    });
}


  // WIADOMOŚCI NA KANAŁACH
  async function sendMessage() {
    const text = message.trim();
    const databaseChannel = databaseChannels.find(
  (channel) => channel.name === activeChannel
);

if (!databaseChannel) {
  showToast("Nie znaleziono kanału w bazie danych.", "error");
  return;
}
    if ((!text && !pendingAttachment) || !activeServerId || !activeChannel) return;
    if (!hasServerPermission("sendMessages")) {
      showToast("Nie masz uprawnień do wysyłania wiadomości na tym serwerze.", "error");
      return;
    }

    const currentMute = (mutedMembers[activeServerId] || []).find(
  (item) => item.id === currentUserId
);

if (
  currentMute &&
  (currentMute.until === null || currentMute.until > Date.now())
) {
  showToast(
    "Jesteś wyciszony na tym serwerze i nie możesz wysyłać wiadomości.",
    "error"
  );
  return;
}

    const newMessage = {
      id: Date.now(),
      name: username,
      isOwn: true,
      time: new Date().toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" }),
      text,
      attachment: pendingAttachment,
      replyTo: channelReplyTo
        ? { id: channelReplyTo.id, name: channelReplyTo.name, text: channelReplyTo.text || channelReplyTo.attachment?.name || "Załącznik" }
        : null,
      reactions: [],
    };

const result = await sendWithRateLimit(() =>
  supabase
    .from("server_messages")
    .insert({
      server_id: activeServerId,
      channel_id: databaseChannel.id,
      user_id: session.user.id,
      content: text,
    })
    .select()
    .single()
);

if (!result) return;
const { data: savedMessage, error } = result;

if (error) {
  console.error("Błąd zapisywania wiadomości:", error);
  if (error.message?.includes("MESSAGE_RATE_LIMIT:")) {
    showToast(error.message.split("MESSAGE_RATE_LIMIT:").pop().trim(), "error");
  } else {
    showToast("Nie udało się wysłać wiadomości.", "error");
  }
  return;
}

setDatabaseMessages((previous) => [
  ...previous,
  savedMessage,
]);
    if (channelDraftKey) {
      try { localStorage.removeItem(channelDraftKey); } catch {}
    }
    setMessage("");
    setPendingAttachment(null);
    setChannelReplyTo(null);
  }

 
async function saveEditedMessage() {
  const content = editedMessageText.trim();
  if (!content || !activeChannel || !editingMessageId) return;

  const messageToEdit = databaseMessages.find(
    (msg) => String(msg.id) === String(editingMessageId)
  );

  if (!messageToEdit) {
    showToast("Nie znaleziono wiadomości do edycji.", "error");
    return;
  }

  if (
    messageToEdit.user_id !== session?.user?.id &&
    !hasServerPermission("manageMessages")
  ) {
    showToast("Nie masz uprawnień do edytowania cudzych wiadomości!", "error");
    return;
  }

  const { data: updatedMessage, error } = await supabase.rpc("edit_server_message", {
    p_message_id: editingMessageId,
    p_content: content,
  });

  if (error) {
    console.error("Błąd edytowania wiadomości:", error);
    showToast(
      error.code === "42501"
        ? "Nie masz uprawnień do edytowania tej wiadomości."
        : "Nie udało się zapisać wiadomości.",
      "error"
    );
    return;
  }

  setDatabaseMessages((previous) =>
    previous.map((msg) =>
      String(msg.id) === String(updatedMessage.id)
        ? { ...msg, content: updatedMessage.content, edited_at: updatedMessage.edited_at }
        : msg
    )
  );
  setChannelMessages((previous) => ({
    ...previous,
    [activeChannel]: (previous[activeChannel] || []).map((msg) =>
      String(msg.id) === String(editingMessageId)
        ? { ...msg, text: content, edited: true }
        : msg
    ),
  }));

  setEditingMessageId(null);
  setEditedMessageText("");
}


async function deleteMessage(messageId) {
  if (!messageId) {
    showToast("Nie udało się ustalić, którą wiadomość usunąć.", "error");
    return;
  }

  showToast("Usuwanie wiadomości…");

  let messageToDelete = databaseMessages.find(
    (msg) => String(msg.id) === String(messageId)
  );

  if (!messageToDelete) {
    const { data, error } = await supabase
      .from("server_messages")
      .select("id, user_id, server_id, channel_id")
      .eq("id", messageId)
      .maybeSingle();

    if (error) {
      console.error("Nie udało się odszukać wiadomości przed usunięciem:", error);
      showToast("Nie udało się pobrać wiadomości z bazy.", "error");
      return;
    }
    messageToDelete = data;
  }

  if (!messageToDelete) {
    console.error("Nie znaleziono wiadomości w bazie ani w pamięci:", messageId);
    showToast("Nie znaleziono tej wiadomości w bazie. Odśwież kanał i spróbuj ponownie.", "error");
    return;
  }

  const isOwnMessage = messageToDelete.user_id === session?.user?.id;

  if (!isOwnMessage && !hasServerPermission("manageMessages")) {
    showToast("Nie masz uprawnień do usuwania cudzych wiadomości!", "error");
    return;
  }

  if (messageToDelete) {
    const { data: deletion, error } = await supabase.rpc("delete_server_message", {
      p_message_id: messageToDelete.id,
    });

    if (error) {
      console.error("Błąd usuwania wiadomości:", error);
      showToast(
        error.code === "42501"
          ? "Nie masz uprawnień do usuwania tej wiadomości."
          : "Nie udało się usunąć wiadomości.",
        "error"
      );
      return;
    }

    if (String(deletion?.id) !== String(messageToDelete.id)) {
      console.error("Supabase nie potwierdził usunięcia wiadomości:", deletion);
      showToast("Baza nie potwierdziła usunięcia wiadomości.", "error");
      return;
    }

    const { data: remainingMessage, error: verifyError } = await supabase
      .from("server_messages")
      .select("id")
      .eq("id", messageToDelete.id)
      .maybeSingle();

    if (verifyError || remainingMessage) {
      console.error("Wiadomość nadal istnieje w bazie po usunięciu:", {
        verifyError,
        remainingMessage,
      });
      showToast("Supabase nadal zwraca tę wiadomość. Sprawdź log usuwania.", "error");
      return;
    }

    setDatabaseMessages((previous) =>
      previous.filter((msg) => String(msg.id) !== String(messageId))
    );
  }

  setChannelMessages((previous) => ({
    ...previous,
    [activeChannel]: (previous[activeChannel] || []).filter(
      (msg) => String(msg.id) !== String(messageId)
    ),
  }));
  setReactionPickerOpen((current) => current === messageId ? null : current);
  showToast("Wiadomość została usunięta.", "success");
}

async function toggleDMReaction(messageId, emoji) {
  const { data: message, error: fetchError } = await supabase
    .from("direct_messages")
    .select("reactions")
    .eq("id", messageId)
    .single();

  if (fetchError) {
    console.error("Błąd pobierania reakcji DM:", fetchError);
    showToast("Nie udało się pobrać reakcji.", "error");
    return;
  }

  const currentReactions = Array.isArray(message.reactions)
    ? message.reactions
    : [];

  const updatedReactions = currentReactions.includes(emoji)
    ? currentReactions.filter((item) => item !== emoji)
    : [...currentReactions, emoji];

  const { error } = await supabase
    .from("direct_messages")
    .update({ reactions: updatedReactions })
    .eq("id", messageId);

  if (error) {
    console.error("Błąd zapisywania reakcji DM:", error);
    showToast("Nie udało się zapisać reakcji.", "error");
    return;
  }

  setDmConversations((previous) =>
    previous.map((conversation) =>
      conversation.id !== activeDmId
        ? conversation
        : {
            ...conversation,
            messages: (conversation.messages || []).map((msg) =>
              String(msg.id) === String(messageId)
                ? { ...msg, reactions: updatedReactions }
                : msg
            ),
          }
    )
  );

  setReactionPickerOpen(null);
}






  function startEditing(msg) {
    setEditingMessageId(msg.id);
    setEditedMessageText(msg.text || "");
  }

// KANAŁY
function deleteChannel(channel) {
  if (!hasServerPermission("manageChannels")) {
    showToast("Nie masz uprawnień do zarządzania kanałami!", "error");
    setChannelMenu(null);
    return;
  }

  if (channels.length <= 1) {
    showToast("Musisz mieć przynajmniej jeden kanał.", "error");
    setChannelMenu(null);
    return;
  }

  setDeleteChannelConfirm(channel);
  setChannelMenu(null);
}




async function confirmDeleteChannel() {
  if (!hasServerPermission("manageChannels")) {
    showToast("Nie masz uprawnień do zarządzania kanałami!", "error");
    setDeleteChannelConfirm(null);
    return;
  }

  const channel = deleteChannelConfirm;
  if (!channel || !activeServer) return;

  const { error } = await supabase
    .from("server_channels")
    .delete()
    .eq("server_id", activeServer.id)
    .eq("name", channel);

  if (error) {
    console.error("Błąd usuwania kanału:", error);
    showToast("Nie udało się usunąć kanału.", "error");
    return;
  }

  const remaining = channels.filter((item) => item !== channel);

  setChannels(remaining);

  setCategories((previous) =>
    previous.map((category) => ({
      ...category,
      channels: (category.channels || []).filter(
        (name) => name !== channel
      ),
    }))
  );

  setChannelMessages((previous) => {
    const updated = { ...previous };
    delete updated[channel];
    return updated;
  });

  if (activeChannel === channel) {
    setActiveChannel(remaining[0] || "");
  }

  setDeleteChannelConfirm(null);
  showToast("Kanał został usunięty.");
}





function confirmRenameChannel() {
  if (!hasServerPermission("manageChannels")) {
    showToast("Nie masz uprawnień do zarządzania kanałami!", "error");
    setRenameChannel(null);
    return;
  }
  const name = newChannelName.trim();

  if (!name || !renameChannel) return;

  if (
    channels.some(
      (channel) =>
        channel.toLowerCase() === name.toLowerCase() &&
        channel !== renameChannel
    )
  ) {
    showToast("Kanał o takiej nazwie już istnieje!", "error");
    return;
  }

  const oldName = renameChannel;

  setChannels((previous) =>
    previous.map((item) => item === oldName ? name : item)
  );

  // Zachowaj kategorię po zmianie nazwy kanału
  setCategories((previous) =>
    previous.map((category) => ({
      ...category,
      channels: (category.channels || []).map(
        (item) => item === oldName ? name : item
      ),
    }))
  );

  setChannelMessages((previous) => {
    const updated = { ...previous };
    updated[name] = updated[oldName] || [];
    delete updated[oldName];
    return updated;
  });

  if (activeChannel === oldName) {
    setActiveChannel(name);
  }

  setRenameChannel(null);
  setNewChannelName("");
}


  function openProfile(user) {
    if (!user) return;
    const userId = user.userId || user.id;
    const databaseProfile = databaseMembers.find((item) => item.id === userId);
    const friendProfile = friends.find((item) => item.userId === userId || item.tag === user.tag);
    const isOwnProfile = userId && userId === session?.user?.id;
    const source = isOwnProfile
  ? currentUser
  : { ...user, ...(friendProfile || {}), ...(databaseProfile || {}) };
  console.log("DEBUG PROFIL:", {
  user,
  databaseProfile,
  friendProfile,
  currentUser,
  customStatus: databaseProfile?.customStatus,
  custom_status: databaseProfile?.custom_status,
});
    setProfileViewUser({
      ...source,
      id: userId || source.id,
      userId: userId || source.userId || source.id,
      name: source.name || source.display_name || "Użytkownik",
      tag: source.tag || (source.uniqueUsername ? `@${source.uniqueUsername}` : ""),
      avatar: source.avatar || source.avatar_url || "",
      description: source.description || "",
      customStatus: databaseProfile?.customStatus || databaseProfile?.custom_status || friendProfile?.customStatus || friendProfile?.custom_status || (isOwnProfile ? currentUser.customStatus || currentUser.custom_status : "") || "",
      shareActivity: source.shareActivity !== false && source.share_activity !== false,
      activityText:
  (isOwnProfile || onlineUserIds.includes(userId))
    ? (source.activityText || source.activity_text || "")
    : "",

activityImage:
  (isOwnProfile || onlineUserIds.includes(userId))
    ? (source.activityImage || source.activity_image || (isOwnProfile ? activityImage : "") || "")
    : "",
status: isOwnProfile
  ? userStatus
  : onlineUserIds.includes(userId)
    ? (
        !["online", "away", "dnd"].includes(source.status)
          ? "online"
          : source.status
      )
    : (
        ["online", "away", "dnd"].includes(source.status)
          ? source.status
          : "offline"
      ),
    });
  }

  

  function openEditProfile() {
    setNewUsername(username);
    setNewAvatar(avatar);
    setNewProfileDescription(profileDescription);
    setNewCustomStatus(customStatus);
    setEditProfileOpen(true);
    setProfileMenuOpen(false);
  }

  function openNotifications() {
    setNotificationsOpen((open) => !open);
  }

  function goToFriendRequests() {
    setActiveNavigation("dm");
    setFriendsTab("requests");
    setNotificationsOpen(false);
  }

  function goToUnreadConversation(conversation) {
    openDMConversation(conversation.id);
    setActiveNavigation("dm");
    setNotificationsOpen(false);
  }
if (authLoading) {
  return (
    <div className="precord-loading-screen">
      <div className="precord-loading-content">
        <img src={DEFAULT_LOGO} alt="PreCORD" />

        <strong>PreCORD</strong>

        <div className="precord-loading-bar">
          <span />
        </div>

        <span className="precord-loading-label">
          Ładowanie...
        </span>
      </div>
    </div>
  );
}
if (!session) {
  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="auth-brand">
          <img src={DEFAULT_LOGO} alt="Logo PreCORD" />
          <div className="auth-brand-copy">
            <strong>PreCORD</strong>
            <span>Twoje miejsce do rozmów</span>
          </div>
        </div>

        <div className="auth-divider" />

        <div className="auth-heading">
          <span>{isRegistering ? "DOŁĄCZ DO SPOŁECZNOŚCI" : "MIŁO CIĘ ZNOWU WIDZIEĆ"}</span>
          <h1>{isRegistering ? "Utwórz konto" : "Witaj ponownie"}</h1>
          <p>
            {isRegistering
              ? "Załóż konto i zacznij rozmawiać ze znajomymi."
              : "Zaloguj się, aby wrócić do swoich rozmów."}
          </p>
        </div>

        <input
          type="email"
          autoComplete="email"
          placeholder="Adres e-mail"
          value={authEmail}
          onChange={(e) => setAuthEmail(e.target.value)}
        />

        <input
          type="password"
          autoComplete={isRegistering ? "new-password" : "current-password"}
          placeholder="Hasło"
          value={authPassword}
          onChange={(e) => setAuthPassword(e.target.value)}
        />
          {authError && (
    <div className="auth-error">
      {authError}
    </div>
  )}
  {authSuccess && (
  <div className="auth-success">
    <MailCheck size={18} />
    <div>
      <strong>Sprawdź swoją pocztę!</strong>
      <p>{authSuccess}</p>
    </div>
  </div>
)}

        <button className="auth-submit" type="button" onClick={handleAuth}>
    {isRegistering ? "Zarejestruj się" : "Zaloguj się"}
  </button>

          <button
            className="auth-toggle"
            type="button"
            onClick={() => {
              setIsRegistering((registering) => !registering);
              setAuthSuccess("");
              setAuthError("");
            }}
          >
            {isRegistering
              ? "Masz już konto? Zaloguj się"
              : "Nie masz jeszcze konta? Zarejestruj się"}
          </button>
        </div>
      </div>
    );
  }




  return (
        <div className={`app navigation-${["android", "ios"].includes(Capacitor.getPlatform()) ? "bottom" : (settings.navigationPosition || "bottom")} ${settings.compactMode ? "compact-mode" : ""} mobile-tab-${mobileTab}`}>
        {Capacitor.getPlatform() === "android" && <AndroidUpdater />}
        {incomingDMCall && (
  <div className="dm-incoming-call-overlay">
    <div className="dm-incoming-call">
      <div className="dm-incoming-call-icon">
        <Phone size={28} />
      </div>

      <h2>Połączenie przychodzące</h2>

      <div className="dm-incoming-caller">
        {incomingDMCall.callerAvatar ? (
          <img src={incomingDMCall.callerAvatar} alt="" />
        ) : (
          <span>{incomingDMCall.callerName.charAt(0).toUpperCase()}</span>
        )}
      </div>

      <p>{incomingDMCall.callerName}</p>

      <div className="dm-incoming-call-actions">
        <button
          type="button"
          className="dm-call-accept"
          onClick={() => respondToDMCall(true)}
        >
          <Phone size={18} />
          Odbierz
        </button>

        <button
          type="button"
          className="dm-call-reject"
          onClick={() => respondToDMCall(false)}
        >
          <PhoneOff size={18} />
          Odrzuć
        </button>
      </div>
    </div>
  </div>
)}
          {permissionMessage && (
  <div
    style={{
      position: "fixed",
      top: 20,
      left: "50%",
      transform: "translateX(-50%)",
      zIndex: 99999,
      display: "flex",
      alignItems: "center",
      gap: 12,
      padding: "13px 18px",
      background: "#351919",
      border: "1px solid #ff4545",
      borderLeft: "4px solid #ff4545",
      borderRadius: 9,
      color: "#ff7777",
      boxShadow: "0 8px 30px #0008",
      maxWidth: "90%",
      minWidth: 280,
    }}
  >
    <span style={{ fontSize: 18 }}>⚠</span>
    <span style={{ fontSize: 13, flex: 1 }}>
      {permissionMessage}
    </span>
    <button
      onClick={() => setPermissionMessage("")}
      style={{
        background: "transparent",
        border: 0,
        color: "#ff7777",
        cursor: "pointer",
        fontSize: 17,
      }}
    >
      ✕
    </button>
  </div>
)}
      <header className="topbar">
        <div className="brand">
          <img className="brand-logo" src={DEFAULT_LOGO} alt="PreCORD" />
          <span>PreCORD</span>
        </div>

        

        <div className="topbar-actions">
          <div className="topbar-profile" ref={profileRef}>
{customStatus.trim() && (
  <div className="profile-description-bubble">{customStatus}</div>
)}

            <button
              type="button"
              className="topbar-profile-trigger"
              onClick={() => setProfileMenuOpen((open) => !open)}
            >
              <div className="avatar">
                {avatar ? (
                  <img src={avatar} alt="Avatar" style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />
                ) : (
                  <span className="default-avatar-letter">{username.charAt(0).toUpperCase()}</span>
                )}
                <span className={`profile-status-dot ${userStatus}`} />
              </div>
              <span className="topbar-profile-identity">
                <span className="topbar-profile-name">{username}</span>
                <span className="topbar-profile-tag">{userTag}</span>
              </span>
            </button>

            {profileMenuOpen && (
              <div className="profile-menu">
                <div className="profile-menu-header">
                  <strong>{username}</strong>
                  <div className="profile-tag-row">
                    <span>{userTag}</span>
                    <button className="copy-tag-button" title="Kopiuj identyfikator" onClick={() => copyText(userTag, "Skopiowano identyfikator!")}>
                      <Copy size={13} />
                    </button>
                  </div>
                </div>

                <button onClick={openEditProfile}><Pencil size={15} /> Edytuj profil</button>
                <button onClick={() => {
  setActiveNavigation("dm");
  setProfileMenuOpen(false);
}}>
  <MessageCircle size={15} />
  Wiadomości prywatne
  {dmConversations.reduce(
    (total, conversation) =>
      total + (conversation.unreadCount || (conversation.unread ? 1 : 0)),
    0
  ) > 0 && (
    <span className="dm-unread-count">
      {dmConversations.reduce(
        (total, conversation) =>
          total + (conversation.unreadCount || (conversation.unread ? 1 : 0)),
        0
      )}
    </span>
  )}
</button>

                <button onClick={() => setStatusMenuOpen((open) => !open)}>
                  <Eye size={15} /> Zmień status
                </button>

                {statusMenuOpen && (
                  <div className="status-submenu">
                    <div className="status-submenu-title">Wybierz status</div>
                    <div className="status-options">
                      {statusOptions.map((status) => (
                        <button key={status.id} onClick={() => {
                         setUserStatus(status.id);
localStorage.setItem("precord_status", status.id);
setStatusMenuOpen(false);
                        }}>
                          <span className="status-color" style={{ background: status.color }} />
                          {status.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <button onClick={() => {
                  setSettingsOpen(true);
                  setProfileMenuOpen(false);
                }}>
                  <Settings size={15} /> Ustawienia
                </button>
                <div className="profile-menu-divider" />
                <button
  className="logout-button"
  onClick={async () => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      showToast("Nie udało się wylogować.", "error");
      return;
    }

    setProfileMenuOpen(false);
    setStatusMenuOpen(false);
  }}
>
  Wyloguj się
</button>
              </div>
            )}
          </div>

          <div className="notifications-wrapper" ref={notificationsRef} style={{ position: "relative", zIndex: 99999 }}>
            <button
              type="button"
              className={`notifications-button ${notificationsOpen ? "active" : ""}`}
              title="Powiadomienia"
              onClick={openNotifications}
              style={{ position: "relative" }}
            >
              <Bell size={20} />
              {notificationCount > 0 && (
                <span className="precord-notification-badge">
                  {notificationCount > 99 ? "99+" : notificationCount}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="notifications-panel precord-notifications-panel">
                <div className="notifications-header">
                  <h3>Powiadomienia</h3>
                  <span>Ostatnie aktywności</span>
                </div>

                <div className="notifications-list">
                  {pendingServerInvites.length > 0 && (
                    <button
                      type="button"
                      className="notification-item precord-notification-action"
                      onClick={() => {
                        setServerInvitePromptOpen(true);
                        setNotificationsOpen(false);
                      }}
                    >
                      <div className="notification-icon"><Users size={17} /></div>
                      <div className="notification-content">
                        <strong>Zaproszenia do serwera</strong>
                        <p>Masz {pendingServerInvites.length} oczekujących zaproszeń.</p>
                        <span>Sprawdź zaproszenia</span>
                      </div>
                    </button>
                  )}

                  {receivedFriendRequests.length > 0 && (
                    <button type="button" className="notification-item precord-notification-action" onClick={goToFriendRequests}>
                      <div className="notification-icon"><UserPlus size={17} /></div>
                      <div className="notification-content">
                        <strong>Nowe zaproszenia</strong>
                        <p>Masz {receivedFriendRequests.length} oczekujących zaproszeń.</p>
                        <span>Otwórz zaproszenia</span>
                      </div>
                    </button>
                  )}

                  {dmConversations.filter((conversation) => conversation.unread).map((conversation) => (
                    <button
                      type="button"
                      className="notification-item precord-notification-action"
                      key={conversation.id}
                      onClick={() => goToUnreadConversation(conversation)}
                    >
                      <div className="notification-icon"><MessageCircle size={17} /></div>
                      <div className="notification-content">
                        <strong>Nieprzeczytana rozmowa: {conversation.name}</strong>
                        <p>Masz nieprzeczytane wiadomości w tej rozmowie.</p>
                        <span>Otwórz rozmowę</span>
                      </div>
                    </button>
                  ))}

                  {receivedFriendRequests.length === 0 && pendingServerInvites.length === 0 && unreadDMCount === 0 && (
                    <div className="precord-no-notifications">
                      <CheckCheck size={25} />
                      <strong>Wszystko przeczytane!</strong>
                      <span>Nie masz nowych powiadomień.</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            title="Otwórz ustawienia"
            onClick={() => setSettingsOpen(true)}
            style={{ background: "transparent", border: 0, color: "#aaa", cursor: "pointer", display: "flex" }}
          >
            <Settings size={20} />
          </button>
                    <div className="window-controls">
            <button
              type="button"
              title="Minimalizuj"
              onClick={() => window.precordWindow?.minimize()}
            >
              −
            </button>

            <button
              type="button"
              title="Maksymalizuj / Przywróć"
              onClick={() => window.precordWindow?.maximize()}
            >
              □
            </button>

            <button
              type="button"
              className="window-close"
              title="Ukryj do zasobnika"
              onClick={() => window.precordWindow?.close()}
            >
              ×
            </button>
          </div>
        </div>
      </header>
{/* MOBILNY EKRAN SERWERÓW */}
{mobileTab === "servers" && (
  <section className="mobile-server-screen">
    <div className="mobile-screen-heading">
      <div>
        <span>PRECORD</span>
        <h2>Serwery</h2>
      </div>

      <button
        type="button"
        onClick={() => {
          setNewServerName("");
          setNewServerDescription("");
          setNewServerIcon(DEFAULT_LOGO);
          setCreateServerOpen(true);
        }}
      >
        <Plus size={20} />
      </button>
    </div>

    <div className="mobile-server-list">
      {servers.length === 0 ? (
        <p>Nie należysz jeszcze do żadnego serwera.</p>
      ) : (
        servers.map((server) => (
          <button
            type="button"
            key={server.id}
            className={`mobile-server-item ${activeServerId === server.id ? "active" : ""}`}
            onClick={() => switchServer(server)}
          >
            <img src={server.icon || DEFAULT_LOGO} alt="" />
            <span>{server.name}</span>
            {activeServerId === server.id && <Check size={17} />}
          </button>
        ))
      )}
    </div>

    {activeServer && (
      <div className="mobile-channel-section">
        <div className="mobile-channel-heading">
          <span>KANAŁY — {activeServer.name}</span>
        </div>

        {Array.from(new Set([
          ...(activeServer.channels || []),
          ...databaseChannels
            .filter((channel) => !String(channel.name || "").startsWith("voice:"))
            .map((channel) => channel.name)
        ])).map((channel) => (
          <button
            type="button"
            key={channel}
            className={`mobile-channel-item ${activeChannel === channel ? "active" : ""}`}
            onClick={() => {
              setActiveChannel(channel);
              setActiveNavigation("precord");
              setMobileTab("server-chat");
            }}
          >
            <Hash size={17} />
            <span>{channel}</span>
            {activeChannel === channel && <Check size={16} />}
          </button>
        ))}
      </div>
    )}
  </section>
)}

{/* MOBILNY PROFIL */}
{mobileTab === "profile" && (
  <section className="mobile-profile-screen">
    <div className="mobile-profile-card">
      <div className="mobile-profile-avatar">
        {avatar ? (
          <img src={avatar} alt="Avatar" />
        ) : (
          <span>{username.charAt(0).toUpperCase()}</span>
        )}
        <span className={`profile-status-dot ${userStatus}`} />
      </div>

      <h2>{username}</h2>
      <span className="mobile-profile-tag">{userTag}</span>

      {profileDescription && (
        <p>{profileDescription}</p>
      )}

      <button
        type="button"
        onClick={openEditProfile}
      >
        <Pencil size={17} />
        Edytuj profil
      </button>

      <button
        type="button"
        onClick={() => setSettingsOpen(true)}
      >
        <Settings size={17} />
        Ustawienia
      </button>
    </div>
  </section>
)}
      {activeNavigation === "dm" ? (
        <main className="main-layout">
          <aside className={`channels-panel dm-sidebar mobile-dm-section-${friendsTab}`}>
            <div className="dm-sidebar-heading">
              <span>WIADOMOŚCI PRYWATNE</span>
              <button
                type="button"
                title="Dodaj znajomego"
                onClick={() => {
                  setDmUserSearch("");
                  setFriendRequestError("");
                  setFriendRequestMessage("");
                  setUserLookupResult(null);
                  setNewDMOpen(true);
                }}
              >
                <UserPlus size={17} />
              </button>
            </div>
            <div className="dm-people-tabs">
                <button
  type="button"
  className={`mobile-only-dm-tab ${friendsTab === "conversations" ? "active" : ""}`}
  onClick={() => setFriendsTab("conversations")}
>
  <MessageCircle size={15} />
  <span>Rozmowy</span>
</button>
                <button
                  type="button"
                  className={friendsTab === "friends" ? "active" : ""}
                  onClick={() => setFriendsTab("friends")}
                >
                  <Users size={15} />
                  <span>Znajomi</span>
                  <span className="dm-pending-count">{friends.length}</span>
                </button>

                <button
                  type="button"
                  className={friendsTab === "requests" ? "active" : ""}
                  onClick={() => setFriendsTab("requests")}
                >
                  <UserPlus size={15} />
                  <span>Zaproszenia</span>
                  {(receivedFriendRequests.length + friendRequests.length) > 0 && (
                    <span className="dm-pending-count">
                      {receivedFriendRequests.length + friendRequests.length}
                    </span>
                  )}
                </button>
              </div>

            <div className="dm-search-box">
              <Search size={16} />
              <input
                type="text"
                placeholder="Szukaj rozmowy..."
                value={dmSearchQuery}
                onChange={(event) => setDmSearchQuery(event.target.value)}
              />
              {dmSearchQuery && (
                <button type="button" onClick={() => setDmSearchQuery("")} title="Wyczyść">
                  <X size={14} />
                </button>
              )}
            </div>

{dmGroupToDelete && (
  <div className="modal-overlay">
    <div className="modal-content dm-confirm-modal">
      <div className="dm-confirm-icon">
        <Trash2 size={24} />
      </div>

      <h3>Usuń grupę?</h3>

      <p>
        Czy na pewno chcesz usunąć grupę
        <strong> „{dmGroupToDelete.name}”</strong>?
      </p>

      <p className="dm-confirm-note">
        Rozmowy z tej grupy zostaną przeniesione do „Wszystkie”.
      </p>

      <div className="modal-actions">
        <button
          type="button"
          onClick={() => setDmGroupToDelete(null)}
        >
          Anuluj
        </button>

        <button
          type="button"
          className="dm-danger-button"
          onClick={confirmDeleteDMGroup}
        >
          Usuń grupę
        </button>
      </div>
    </div>
  </div>
)}







{showCreateDMGroup && (
  <div className="modal-overlay">
    <div className="modal-content">
      <h3>Nowa grupa DM</h3>

      <input
        type="text"
        placeholder="Nazwa grupy..."
        value={newDMGroupName}
        maxLength={30}
        autoFocus
        onChange={(event) => setNewDMGroupName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") createDMGroup();
          if (event.key === "Escape") setShowCreateDMGroup(false);
        }}
      />

      <div className="modal-actions">
        <button
          type="button"
          onClick={() => setShowCreateDMGroup(false)}
        >
          Anuluj
        </button>

        <button
          type="button"
          onClick={createDMGroup}
          disabled={!newDMGroupName.trim()}
        >
          Utwórz
        </button>
      </div>
    </div>
  </div>
)}


           <div className="dm-conversation-list">
  <div className="dm-groups-toolbar">
    <span>GRUPY ROZMÓW</span>
<button
  type="button"
  title="Utwórz grupę"
  onClick={() => setShowCreateDMGroup(true)}
>
  +
</button>
  </div>

 {filteredConversations.length === 0 && (
  <div className="dm-empty-list">
    <MessageCircle size={28} />
    <p>
      {dmConversations.length === 0
        ? "Nie masz jeszcze żadnych rozmów."
        : "Nie znaleziono rozmów."}
    </p>
  </div>
)}

{dmGroups.map((group) => {
      const groupConversations = filteredConversations.filter(
        (conversation) =>
          (dmGroupAssignments[conversation.id] || "default") === group.id
      );

      return (
        <div className="dm-group" key={group.id}>
         {group.id !== "default" && (
  <div className="dm-group-header">
    <button
      type="button"
      className="dm-group-toggle"
      onClick={() => toggleDMGroup(group.id)}
    >
      <span className="dm-group-arrow">
        {group.collapsed ? "›" : "⌄"}
      </span>

      <span>{group.name}</span>

      <span className="dm-group-count">
        {groupConversations.length}
      </span>
    </button>

    <div className="dm-group-actions">
      <button
        type="button"
        title="Zmień nazwę"
        onClick={() => renameDMGroup(group.id)}
      >
        ✎
      </button>

      <button
        type="button"
        title="Usuń grupę"
        onClick={() => deleteDMGroup(group.id)}
      >
        <Trash2 size={13} />
      </button>
    </div>
  </div>
)}

          {(group.id === "default" || !group.collapsed) && (
            <div className="dm-group-conversations">
              {groupConversations.map((conversation) => {
                const lastMessage =
                  conversation.messages?.[conversation.messages.length - 1];

                const friend = friends.find(
                  (item) => item.tag === conversation.tag
                );

                const currentStatus =
                  friend?.status || conversation.status || "offline";

                return (
                  <div
                    className={`dm-conversation-row ${
                      activeDmId === conversation.id ? "active" : ""
                    }`}
                    key={conversation.id}
                  >
                    <button
                      type="button"
                      className={`dm-conversation ${
                        activeDmId === conversation.id ? "active" : ""
                      }`}
                      onClick={() => openDMConversation(conversation.id)}
                      style={{ flex: 1, minWidth: 0 }}
                    >
                      <div className="dm-avatar">
                        {friend?.avatar ? (
                          <img
                            src={friend.avatar}
                            alt={friend.name || conversation.name}
                            className="dm-avatar-image"
                          />
                        ) : (
                          (friend?.name || conversation.name)
                            .charAt(0)
                            .toUpperCase()
                        )}

                        <span className={`status-dot ${currentStatus}`} />
                      </div>

                      <div className="dm-conversation-info">
                        <strong>
                          {friend?.name || conversation.name}
                        </strong>

                        <span className="dm-user-status">
                          {currentStatus === "offline"
                            ? "Offline"
                            : statusOptions.find(
                                (status) => status.id === currentStatus
                              )?.name || "Offline"}
                        </span>

                        <span>
                          {conversation.muted ? "Wyciszono rozmowę · " : ""}
                          {lastMessage
                            ? `${lastMessage.isOwn ? "Ty: " : ""}${
                                lastMessage.text ||
                                lastMessage.attachment?.name ||
                                "Załącznik"
                              }`
                            : "Rozpocznij rozmowę"}
                        </span>
                      </div>

                      {(conversation.unreadCount ||
                        (conversation.unread ? 1 : 0)) > 0 && (
                        <span
                          className="dm-unread-count"
                          style={{ position: "relative", top: "10px" }}
                        >
                          {conversation.unreadCount || 1}
                        </span>
                      )}
                    </button>

                    <div className="dm-row-actions">
                     <div className="dm-move-wrapper">
  <button
    type="button"
    className="dm-move-button"
    title="Przenieś do grupy"
    onClick={() =>
      setOpenDMGroupMenu(
        openDMGroupMenu === conversation.id ? null : conversation.id
      )
    }
  >
    <FolderInput size={14} />
  </button>

  {openDMGroupMenu === conversation.id && (
    <div className="dm-move-menu">
      <div className="dm-move-menu-title">
        PRZENIEŚ DO
      </div>

      {dmGroups.map((group) => {
        const isSelected =
          (dmGroupAssignments[conversation.id] || "default") === group.id;

        return (
          <button
            type="button"
            key={group.id}
            className={`dm-move-option ${isSelected ? "selected" : ""}`}
            onClick={() => {
              setDmGroupAssignments((previous) => ({
                ...previous,
                [conversation.id]: group.id,
              }));

              setOpenDMGroupMenu(null);
            }}
          >
            <Folder size={14} />

            <span>
              {group.name}
            </span>

            {isSelected && <Check size={14} />}
          </button>
        );
      })}
    </div>
  )}
</div>
                      <button
                        type="button"
                        title={
                          conversation.muted
                            ? "Włącz powiadomienia"
                            : "Wycisz rozmowę"
                        }
                        onClick={() => toggleMuteConversation(conversation.id)}
                      >
                        {conversation.muted ? (
                          <VolumeX size={14} />
                        ) : (
                          <Volume2 size={14} />
                        )}
                      </button>

                      <button
                        type="button"
                        title="Oznacz jako nieprzeczytane"
                        onClick={() =>
                          markConversationUnread(conversation.id)
                        }
                      >
                        <EyeOff size={14} />
                      </button>

                      <button
                        type="button"
                        title="Usuń rozmowę"
                        onClick={() => deleteDMConversation(conversation.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    })}
</div>

            <div className="dm-pending-summary dm-people-panel">
              

              {friendsTab === "conversations" ? null : friendsTab === "friends" ? (
                <div className="dm-people-content">
                  {sortedFriends.length === 0 ? (
                    <p className="dm-friends-empty">Nie masz jeszcze znajomych.</p>
                  ) : (
                    sortedFriends.map((friend) => (
                      <div className="dm-pending-item dm-friend-item" key={friend.tag}>
                        <button type="button" className="dm-friend-name" onClick={() => openProfile(friend)}>
                        <span className="dm-friend-avatar">
  {friend.avatar ? (
    <img src={friend.avatar} alt={friend.name} />
  ) : (
    <span>{friend.name.charAt(0).toUpperCase()}</span>
  )}
</span>
                          <span className="dm-friend-details">
                            <strong>{friend.name}</strong>

{blockedUsers.includes(friend.tag) ? (
  <small style={{ color: "#ff7777" }}>Zablokowany</small>
) : (
  <small>{statusLabels[friend.status || "offline"]}</small>
)}
                          </span>
                        </button>
                        <div className="dm-friend-actions">
  {blockedUsers.includes(friend.tag) ? (
    <button
      type="button"
      title="Odblokuj użytkownika"
      onClick={() => toggleBlockedUser(friend.tag)}
      style={{ color: "#ff7777" }}
    >
      <Shield size={15} />
    </button>
  ) : (
    <>
      <button
        type="button"
        title="Kopiuj identyfikator"
        onClick={() => copyText(friend.tag, "Skopiowano identyfikator znajomego!")}
      >
        <Copy size={14} />
      </button>
      <button
        type="button"
        title={`Napisz do ${friend.name}`}
        onClick={() => openFriendDM(friend)}
      >
        <MessageCircle size={15} />
      </button>
    </>
  )}
</div>
                      </div>
                      
                    ))
                  )}
                </div>
                
              ) : (
                <div className="dm-people-content">
                  <div className="dm-request-section">
                    <div className="dm-pending-heading">
                      <UserPlus size={13} />
                      <span>OTRZYMANE</span>
                      <span className="dm-pending-count">{receivedFriendRequests.length}</span>
                    </div>

                    {receivedFriendRequests.length === 0 ? (
                      <p className="dm-friends-empty">Brak otrzymanych zaproszeń.</p>
                    ) : (
                      receivedFriendRequests.map((request) => (
                        <div className="dm-incoming-request" key={request.id}>
                          <div className="dm-incoming-request-info">
                            <strong>{request.name || request.tag}</strong>
                            <span>{request.tag}</span>
                          </div>
                          <div className="dm-incoming-request-actions">
                            <button type="button" title="Akceptuj" className="dm-accept-request" onClick={() => acceptFriendRequest(request.id)}>
                              <Check size={16} />
                            </button>
                            <button type="button" title="Odrzuć" className="dm-reject-request" onClick={() => rejectFriendRequest(request.id)}>
                              <X size={16} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="dm-request-section">
                    <div className="dm-pending-heading">
                      <Clock size={13} />
                      <span>WYSŁANE</span>
                      <span className="dm-pending-count">{friendRequests.length}</span>
                    </div>

                    {friendRequests.length === 0 ? (
                      <p className="dm-friends-empty">Brak wysłanych zaproszeń.</p>
                    ) : (
                      friendRequests.map((request) => (
                        <div className="dm-pending-item" key={request.id}>
                          <span>{request.tag}</span>
                          <button type="button" title="Anuluj zaproszenie" onClick={() => cancelFriendRequest(request.id)}>
                            <X size={14} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </aside>

          <section className="chat-panel dm-chat-panel">
            {activeDM ? (
              <>
                <div className="chat-header dm-chat-header">
                  <div className="chat-title">
  <div className="dm-header-avatar" role="button" tabIndex={0} title="Otwórz profil" onClick={() => openProfile(activeDMFriend)} onKeyDown={(event) => event.key === "Enter" && openProfile(activeDMFriend)} style={{ cursor: "pointer" }}>
    {activeDMFriend?.avatar ? (
      <img
        src={activeDMFriend.avatar}
        alt={activeDMFriend.name || activeDM.name}
        className="dm-header-avatar-image"
      />
       ) : (
      (activeDMFriend?.name || activeDM.name).charAt(0).toUpperCase()
    )}

    <span
  className={`status-dot ${activeDMFriend?.status || activeDM.status || "offline"}`}
  style={{
    position: "absolute",
    display: "block",
    width: "15px",
    height: "15px",
    right: "-2px",
    bottom: "-2px",
    border: "3px solid #181818",
    borderRadius: "50%",
    zIndex: 9999,
    boxSizing: "border-box"
  }}
/>
  </div>
  <div className="dm-header-info">
    <h2>{activeDMFriend?.name || activeDM.name}</h2>
    <span>
      {statusLabels[activeDMFriend?.status || activeDM.status || "offline"]}
      {(activeDMFriend?.status || activeDM.status || "offline") !== "online" &&
        (activeDMFriend?.lastSeen || activeDM.lastSeen)
        ? ` · ${formatLastSeen(activeDMFriend?.lastSeen || activeDM.lastSeen)}`
        : ""}
    </span>
  </div>
</div>
                  <div className="dm-header-actions">
                    <button type="button" className="chat-tool-button" title={`Przypięte wiadomości (${activePinnedMessages.length})`} onClick={() => setPinnedPanelOpen((open) => !open)} style={{ color: activePinnedMessages.length ? "#ffad46" : undefined }}>
                      <Pin size={18} />
                    </button>
                    <button
  type="button"
  className="dm-call-button"
  title="Rozpocznij rozmowę głosową"
  onClick={startDMCall}
>
  <Phone size={19} />
</button>
                    <div className="dm-message-search">
                      <Search size={15} />
                      <input
                        ref={dmSearchInputRef}
                        type="text"
                        placeholder="Szukaj wiadomości..."
                        value={dmMessageSearch}
                        onChange={(event) => setDmMessageSearch(event.target.value)}
                      />
                      {dmMessageSearch && (
                        <button type="button" onClick={() => setDmMessageSearch("")} title="Wyczyść wyszukiwanie">
                          <X size={13} />
                        </button>
                      )}  
                    </div>
                    <button type="button" title="Zobacz profil" onClick={() => openProfile(friends.find((item) => item.tag === activeDM.tag) || activeDM)} style={{ background: "transparent", border: 0, color: "#aaa", cursor: "pointer" }}>
                      <UserRound size={20} />
                    </button>
                    <button
  type="button"
  title={blockedUsers.includes(activeDM.tag) ? "Odblokuj użytkownika" : "Zablokuj użytkownika"}
  onClick={() => toggleBlockedUser(activeDM.tag)}
  style={{
    background: "transparent",
    border: 0,
    color: blockedUsers.includes(activeDM.tag) ? "#ff7777" : "#aaa",
    cursor: "pointer",
  }}
>
  <Shield size={20} />
</button>
                  </div>
                </div>
{pinnedPanelOpen && activeDmId && (
  <div style={{ padding: "10px 14px", background: "#1b1b1b", borderBottom: "1px solid #39332b", maxHeight: 190, overflowY: "auto" }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
      <strong style={{ color: "#ffbd70", fontSize: 12 }}>PRZYPIĘTE WIADOMOŚCI</strong>
      <button type="button" onClick={() => setPinnedPanelOpen(false)} style={{ background: "transparent", border: 0, color: "#aaa", cursor: "pointer" }}><X size={15} /></button>
    </div>
    {activePinnedMessages.length ? activePinnedMessages.map((item) => (
      <div key={`${item.source}-${item.messageId}`} style={{ display: "flex", gap: 10, alignItems: "center", padding: "7px 9px", marginBottom: 5, borderRadius: 7, background: "#252525" }}>
        <Pin size={13} color="#ffad46" />
        <div style={{ minWidth: 0, flex: 1 }}><strong style={{ fontSize: 11 }}>{item.author}</strong><div style={{ color: "#aaa", fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.text}</div></div>
        <button type="button" title="Odepnij" onClick={() => setPinnedMessages((previous) => previous.filter((pin) => pin !== item))} style={{ background: "transparent", border: 0, color: "#aaa", cursor: "pointer" }}><X size={14} /></button>
      </div>
    )) : <span style={{ color: "#888", fontSize: 12 }}>Nie przypięto jeszcze żadnych wiadomości.</span>}
  </div>
)}

{activeDMCall?.status === "calling" && (
  <div className="dm-calling-panel">
    <div className="dm-calling-info">
      <Phone size={20} />
      <div>
        <strong>Dzwonienie…</strong>
        <span>Oczekiwanie na odebranie przez {activeDMCall.peerName}</span>
      </div>
    </div>

    <button
      type="button"
      className="voice-leave-button"
      onClick={endDMCall}
    >
      <PhoneOff size={18} />
      Anuluj
    </button>
  </div>
)}

{activeDMCall?.status === "connected" && (
  <DMVoiceCall
    call={activeDMCall}
    userId={session?.user?.id}
    userName={username}
    userAvatar={avatar}
    onLeave={endDMCall}
  />
)}
                <div
                  className="messages-area dm-messages-area"
                  ref={dmMessagesAreaRef}
                >
                  {dmHistoryState.conversationId === activeDM.id &&
                    (dmHistoryState.hasMore || dmHistoryState.loadingOlder) && (
                      <button
                        type="button"
                        className="dm-load-older-button"
                        onClick={loadOlderDMMessages}
                        disabled={dmHistoryState.loadingOlder}
                      >
                        {dmHistoryState.loadingOlder
                          ? "Ładowanie starszych wiadomości…"
                          : "Załaduj starsze wiadomości"}
                      </button>
                    )}

                  {!dmMessageSearch && (
                    <div className="dm-start-message">
                     <div className="dm-start-avatar">
  {activeDMFriend?.avatar && (
    <img
      src={activeDMFriend.avatar}
      alt={activeDMFriend.name || activeDM.name}
    />
  )}
  {!activeDMFriend?.avatar && (
    (activeDMFriend?.name || activeDM.name).charAt(0).toUpperCase()
  )}
</div>
                      <h2>{activeDMFriend?.name || activeDM.name}</h2>
                      <p>To początek Twojej prywatnej rozmowy z {activeDMFriend?.name || activeDM.name}.</p>
                      {activeDM.tag && <span>{activeDM.tag}</span>}
                    </div>
                  )}

                  {dmMessageSearch && (
                    <div className="dm-search-results-label">
                      {dmSearchHistory.conversationId === activeDM.id &&
                      dmSearchHistory.query === dmMessageSearch.trim() &&
                      dmSearchHistory.loading
                        ? "Wyszukiwanie w historii…"
                        : `Wyniki wyszukiwania: ${filteredDMMessages.length}`}
                    </div>
                  )}

                  {filteredDMMessages.map((msg) => (
                    <div className={`message ${msg.isOwn ? "dm-own-message" : ""}`} key={msg.id} onContextMenu={(event) => openMessageContextMenu(event, msg, "dm")}>
<div className="message-avatar" role="button" tabIndex={0} title="Otwórz profil" onClick={() => openProfile(msg.isOwn ? currentUser : activeDMFriend)} onKeyDown={(event) => event.key === "Enter" && openProfile(msg.isOwn ? currentUser : activeDMFriend)} style={{ cursor: "pointer" }}>
  {(msg.isOwn ? avatar : activeDMFriend?.avatar || msg.avatar) ? (
    <img
      src={msg.isOwn ? avatar : activeDMFriend?.avatar || msg.avatar}
      alt="Avatar"
      style={{
        width: "100%",
        height: "100%",
        borderRadius: "50%",
        objectFit: "cover",
      }}
    />
  ) : (
    (msg.isOwn ? username : activeDMFriend?.name || msg.name).charAt(0).toUpperCase()
  )}
</div>
                      <div className="message-content">
                        <div className="message-meta">
                          <strong role="button" tabIndex={0} title="Otwórz profil" onClick={() => openProfile(msg.isOwn ? currentUser : activeDMFriend)} onKeyDown={(event) => event.key === "Enter" && openProfile(msg.isOwn ? currentUser : activeDMFriend)} style={{ cursor: "pointer" }}>{msg.isOwn ? username : activeDMFriend?.name || msg.name}</strong>
                          <span>{msg.time}</span>
                        </div>
                        {msg.replyTo && (
                          <div className="precord-reply-preview">
                            <Reply size={13} />
                            <strong>{msg.replyTo.name}</strong>
                            <span>{msg.replyTo.text}</span>
                          </div>
                        )}
                        {msg.attachment?.type === "server_invite" && msg.text && (
                          <p>{renderDMTextWithLinks(msg.text)}</p>
                        )}
{msg.attachment?.type === "server_invite" ? (
  renderServerInviteCard(msg.attachment)
) : msg.attachment && (
  <div className="precord-message-attachment">
    {msg.attachment.data && (
      <img
        src={msg.attachment.data}
        alt={msg.attachment.name || "Obraz"}
      />
    )}
    <span>{msg.attachment.name}</span>
  </div>
)}
                        {msg.text && msg.attachment?.type !== "server_invite" && (
  <p>{renderDMTextWithLinks(msg.text)}</p>
)}

<div className="message-reactions">
  {(msg.reactions || []).map((emoji) => (
    <button
      key={emoji}
      type="button"
      className="reaction-button reacted"
      onClick={() => toggleDMReaction(msg.id, emoji)}
    >
      {emoji} 1
    </button>
  ))}

  <div className="reaction-picker-wrapper">
    <button
      type="button"
      className="reaction-add-button"
      title="Dodaj reakcję"
      onClick={() =>
        setReactionPickerOpen(
          reactionPickerOpen === msg.id ? null : msg.id
        )
      }
    >
      <Smile size={16} />
    </button>

    {reactionPickerOpen === msg.id && (
      <div className="reaction-picker">
        {availableReactions.map((emoji) => (
          <button
            type="button"
            key={emoji}
            onClick={() => toggleDMReaction(msg.id, emoji)}
          >
            {emoji}
          </button>
        ))}
      </div>
    )}
  </div>
</div>
                      </div>
                    </div>
                  ))}

{dmMessageSearch && filteredDMMessages.length === 0 && (
  <div className="dm-no-search-results">Nie znaleziono wiadomości pasujących do wyszukiwania.</div>
)}

<div ref={dmMessagesEndRef} />
</div>

                {dmReplyTo && (
                  <div className="precord-reply-composer">
                    <span>Odpowiadasz: <strong>{dmReplyTo.name}</strong> — {dmReplyTo.text || dmReplyTo.attachment?.name || "Załącznik"}</span>
                    <button type="button" onClick={() => setDmReplyTo(null)} title="Anuluj odpowiedź"><X size={14} /></button>
                  </div>
                )}
                {pendingAttachment && (
                  <div className="precord-attachment-pending">
                    <Paperclip size={14} /> {pendingAttachment.name}
                    <button type="button" onClick={() => setPendingAttachment(null)}><X size={14} /></button>
                  </div>
                )}

                {dmTypingName && (
                  <div className="typing-indicator">{dmTypingName} pisze...</div>
                )}

                <div className="message-composer-wrap dm-message-composer-wrap">
                  {dmMentionQuery !== null &&
                    activeDMFriend?.tag &&
                    activeDMFriend.tag
                      .slice(1)
                      .toLowerCase()
                      .startsWith(dmMentionQuery.toLowerCase()) && (
                      <div className="mention-suggestions">
                        <button
                          type="button"
                          onClick={() => {
                            const mentionUsername = activeDMFriend.tag.slice(1);
                            const updatedMessage = dmMessage.replace(
                              /(?:^|\s)@[a-zA-Z0-9_]*$/,
                              (match) =>
                                match.replace(
                                  /@[a-zA-Z0-9_]*$/,
                                  `@${mentionUsername} `
                                )
                            );
                            setDmMessage(updatedMessage);
                            setDmMentionQuery(null);
                          }}
                        >
                          <div className="mention-avatar">
                            {activeDMFriend.avatar ? (
                              <img src={activeDMFriend.avatar} alt="" />
                            ) : (
                              activeDMFriend.name.charAt(0).toUpperCase()
                            )}
                          </div>
                          <div className="mention-user-info">
                            <strong>{activeDMFriend.name}</strong>
                            <span>{activeDMFriend.tag}</span>
                          </div>
                        </button>
                      </div>
                    )}

                  <div className="message-input-area">
                    <input ref={attachmentInputRef} type="file" accept="image/*" onChange={handleAttachmentChange} style={{ display: "none" }} />
                    <button className="add-attachment" type="button" title="Dodaj obraz" onClick={() => attachmentInputRef.current?.click()}><Plus size={22} /></button>
                    <input
                      value={dmMessage}
                      onPaste={handleImagePaste}
                      onChange={(event) => {
                        const value = event.target.value;
                        setDmMessage(value);
                        const mentionMatch = value.match(/(?:^|\s)@([a-zA-Z0-9_]*)$/);
                        setDmMentionQuery(mentionMatch ? mentionMatch[1] : null);
                        if (value.trim()) {
                          sendTypingBroadcast(
                            dmTypingChannelRef,
                            dmTypingReadyRef,
                            dmTypingLastSentAtRef
                          );
                        }
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey) {
                          event.preventDefault();

                          const canSelectMention =
                            dmMentionQuery !== null &&
                            activeDMFriend?.tag &&
                            activeDMFriend.tag
                              .slice(1)
                              .toLowerCase()
                              .startsWith(dmMentionQuery.toLowerCase());

                          if (canSelectMention) {
                            const mentionUsername = activeDMFriend.tag.slice(1);
                            setDmMessage((current) =>
                              current.replace(
                                /(?:^|\s)@[a-zA-Z0-9_]*$/,
                                (match) =>
                                  match.replace(
                                    /@[a-zA-Z0-9_]*$/,
                                    `@${mentionUsername} `
                                  )
                              )
                            );
                            setDmMentionQuery(null);
                          } else {
                            sendDMMessage();
                          }
                        }
                      }}
                      placeholder={`Napisz do ${activeDM.name}...`}
                    />
                    <button className="send-button" onClick={sendDMMessage} title="Wyślij wiadomość"><Send size={19} /></button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="chat-header">
                  <div className="chat-title">
                    <MessageCircle size={22} />
                    <h2>Wiadomości prywatne</h2>
                  </div>
                </div>
                <div className="messages-area dm-welcome">
                  <div className="welcome-message">
                    <div className="welcome-icon"><MessageCircle size={30} /></div>
                    <h1>Twoje wiadomości prywatne</h1>
                    <p>Wybierz rozmowę, aby rozpocząć czat.</p>
                  </div>
                </div>
              </>
            )}
          </section>

          <aside className="members-panel dm-info-panel">
            <h3>INFORMACJE</h3>
            {activeDM ? (
              <>
              
                <button type="button" onClick={() => openProfile(activeDMFriend || activeDM)} style={{ display: "flex", flexDirection: "column", alignItems: "center", border: 0, background: "transparent", color: "inherit", cursor: "pointer" }}>
              
              <div className="dm-info-avatar">
  {activeDMFriend?.avatar ? (
    <img
      src={activeDMFriend.avatar}
      alt={activeDMFriend.name || activeDM.name}
      className="dm-info-avatar-image"
    />
  ) : (
    (activeDMFriend?.name || activeDM.name).charAt(0).toUpperCase()
  )}
<span
  className={`status-dot ${
    activeDMFriend?.status || activeDM.status || "offline"
  }`}
/>
</div>
                  <strong className="dm-info-name">{activeDMFriend?.name || activeDM.name}</strong>
                  <span className="dm-info-username">{activeDMFriend?.tag || activeDM.tag}</span>
                  {(activeDMFriend?.shareActivity ?? activeDM?.shareActivity) &&
  (activeDMFriend?.activityText || activeDM?.activityText)?.trim() && (
    <span
      className="dm-info-game-activity"
      style={{
        marginTop: "6px",
        fontSize: "12px",
        color: "#ffad46",
        textAlign: "center",
      }}
    >
      {(activeDMFriend?.activityText || activeDM?.activityText)}
    </span>
  )}
                </button>
                <span className="dm-info-status">{statusLabels[activeDMFriend?.status || activeDM.status || "offline"]}</span>
                <p className="dm-info-description">
  {(activeDMFriend?.status || activeDM.status || "offline") === "online"
    ? "Aktywny/a teraz"
    : formatLastSeen(activeDMFriend?.lastSeen || activeDM?.lastSeen)}
</p>
                <p className="dm-info-description">Prywatna rozmowa w PreCORD.</p>
                {activeDM.tag && (
                  <button type="button" className="dm-copy-id" onClick={() => copyText(activeDM.tag, "Skopiowano identyfikator!")}>
                    <Copy size={14} /> Kopiuj identyfikator
                  </button>
                )}
                <button type="button" className="dm-info-mute-button" onClick={() => toggleMuteConversation(activeDM.id)}>
                  {activeDM.muted ? <><Volume2 size={15} /> Włącz powiadomienia</> : <><VolumeX size={15} /> Wycisz rozmowę</>}
                </button>
              </>
            ) : (
              <p>Wybierz rozmowę prywatną, aby zobaczyć szczegóły.</p>
            )}
          </aside>
        </main>
      ) : activeServer ? (
        <main className="main-layout">
          <aside className="channels-panel">

<div className="section-heading">
  <span>KANAŁY TEKSTOWE</span>

  {hasServerPermission("manageChannels") && (
    <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
      <button
        className="add-category-button"
        title="Utwórz kategorię"
        onClick={() => {
          setNewCategoryName("");
          setCreateCategoryOpen(true);
        }}
      >
        <FolderPlus size={17} />
      </button>

      <button
        className="add-channel-button"
        onClick={() => {
          setNewChannelName("");
          setNewChannelCategoryId(null);
          setCreateChannelOpen(true);
        }}
      >
        <Plus size={17} />
      </button>
    </div>
  )}
</div>

<div className="section-heading voice-section-heading">
  <span>KANAŁY GŁOSOWE</span>
  {hasServerPermission("manageChannels") && (
    <button className="add-channel-button" title="Utwórz kanał głosowy" onClick={() => { setNewVoiceChannelName(""); setCreateVoiceChannelOpen(true); }}>
      <Plus size={17} />
    </button>
  )}
</div>
<div className="voice-channel-list">
  {voiceChannels.map((channel) => (
    <div className={`voice-channel-item ${activeVoiceChannel === channel.displayName ? "active" : ""}`} key={channel.id}>
      <button type="button" className="voice-channel-select" onClick={() => { setActiveVoiceChannel(channel.displayName); setActiveNavigation("precord"); }}>
        <Volume2 size={17} /><span>{channel.displayName}</span>
      </button>
      <button type="button" className="voice-channel-join" title="Dołącz" onClick={() => { setActiveVoiceChannel(channel.displayName); setActiveNavigation("precord"); }}>Dołącz</button>
      {activeVoiceChannel === channel.displayName && voiceParticipants.length > 0 && (
        <div className="voice-channel-participants">
          {voiceParticipants.map((person) => (
            <div className="voice-channel-participant" key={person.id} title={person.name}>
              <span className="voice-channel-participant-avatar">
                {person.avatar ? (
                  <img src={person.avatar} alt={person.name} />
                ) : (
                  (person.name || "U").charAt(0).toUpperCase()
                )}
              </span>
              <span>{person.name}{person.id === session?.user?.id ? " (Ty)" : ""}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  ))}
  {voiceChannels.length === 0 && <p className="voice-channel-empty">Brak kanałów głosowych</p>}
</div>

<div ref={channelMenuRef}>
  {/* KANAŁY BEZ KATEGORII */}
  {[...new Set(channels)]
  .filter(
    (channel) =>
      !(activeServer?.categories || []).some((category) =>
        (category.channels || []).includes(channel)
      )
  )
    .map((channel) => (
      <div className="channel-wrapper" key={channel}>
        <button
          className={`channel ${activeChannel === channel ? "active" : ""}`}
          onClick={() => {
            setActiveChannel(channel);
            setEditingMessageId(null);
            setChannelMenu(null);
            setReactionPickerOpen(null);
          }}
        >
          <Hash size={18} />
          <span>{channel}</span>
        </button>

       {hasServerPermission("manageChannels") && (
  <button
    className="channel-settings-button"
    onClick={() =>
      setChannelMenu(channelMenu === channel ? null : channel)
    }
    title="Ustawienia kanału"
  >
    <Settings size={15} />
  </button>
)}

        {hasServerPermission("manageChannels") && channelMenu === channel && (
          <div className="channel-context-menu">
            <div className="channel-move-option">
              <label>Przenieś do kategorii</label>
              <select
                value=""
                onChange={(event) => {
                  moveChannelToCategory(channel, event.target.value || null);
                  setChannelMenu(null);
                }}
              >
                <option value="">Bez kategorii</option>
                {(activeServer?.categories || []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <button onClick={() => {
              setRenameChannel(channel);
              setNewChannelName(channel);
              setChannelMenu(null);
            }}>
              <Pencil size={15} /> Zmień nazwę
            </button>

            <button
              className="delete-category-confirm-button"
              onClick={() => deleteChannel(channel)}
            >
              <Trash2 size={15} /> Usuń kanał
            </button>
          </div>
        )}
      </div>
    ))}

{/* KATEGORIE */}
{(activeServer?.categories || []).map((category) => (
  <div key={category.id}>
    <div className="category-heading">
      <span>{category.name.toUpperCase()}</span>

      {hasServerPermission("manageChannels") && (
        <div className="category-actions">
          <button
            className="category-action-button"
            title="Zmień nazwę kategorii"
            onClick={() => renameCategory(category.id)}
          >
            <Pencil size={14} />
          </button>

          <button
            className="category-action-button"
            title="Usuń kategorię"
            onClick={() => deleteCategory(category.id)}
          >
            <Trash2 size={14} />
          </button>

          <button
            className="add-category-channel-button"
            title="Dodaj kanał do tej kategorii"
            onClick={() => {
              setNewChannelName("");
              setNewChannelCategoryId(category.id);
              setCreateChannelOpen(true);
            }}
          >
            <Plus size={14} />
          </button>
        </div>
      )}
    </div>

    {(category.channels || [])
      .filter((channel) => channels.includes(channel))
      .map((channel) => (
        <div className="channel-wrapper" key={`${category.id}-${channel}`}>
          <button
            className={`channel ${activeChannel === channel ? "active" : ""}`}
            onClick={() => {
              setActiveChannel(channel);
              setEditingMessageId(null);
              setChannelMenu(null);
              setReactionPickerOpen(null);
            }}
          >
            <Hash size={18} />
            <span>{channel}</span>
          </button>

          {hasServerPermission("manageChannels") && (
            <button
              className="channel-settings-button"
              onClick={() =>
                setChannelMenu(channelMenu === channel ? null : channel)
              }
              title="Ustawienia kanału"
            >
              <Settings size={15} />
            </button>
          )}

          {hasServerPermission("manageChannels") && channelMenu === channel && (
            <div className="channel-context-menu">
              <div className="channel-move-option">
                <label>Przenieś do kategorii</label>
                <select
                  value={category.id}
                  onChange={(event) => {
                    moveChannelToCategory(channel, event.target.value || null);
                    setChannelMenu(null);
                  }}
                >
                  <option value="">Bez kategorii</option>
                  {(activeServer?.categories || []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                onClick={() => {
                  setRenameChannel(channel);
                  setNewChannelName(channel);
                  setChannelMenu(null);
                }}
              >
                <Pencil size={15} /> Zmień nazwę
              </button>

              <button
                className="delete-category-confirm-button"
                onClick={() => deleteChannel(channel)}
              >
                <Trash2 size={15} /> Usuń kanał
              </button>
            </div>
          )}
        </div>
      ))}
  </div>
))}
</div>


            <div className="server-heading">
              <div style={{ minWidth: 0, flex: 1 }}>
                <h2 style={{ display: "flex", alignItems: "center", gap: 9 }}>
  <img
    src={activeServer.icon || DEFAULT_LOGO}
    alt="Ikona serwera"
    style={{
      width: 28,
      height: 28,
      borderRadius: 8,
      objectFit: "cover",
    }}
  />
  {activeServer.name}
</h2>
                {activeServer.description && <p>{activeServer.description}</p>} 
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>

<button
  type="button"
  className="server-invite-button"
  title="Zaproś osoby"
  onClick={async () => {
    const code = await createServerInvite();

    if (code) {
      setGeneratedInvite(code);
      setInviteModalOpen(true);
    }
  }}
  style={{
    background: "transparent",
    border: 0,
    color: "#aaa",
    cursor: "pointer",
    transition: "color 0.18s ease"
  }}
>
  <UserPlus size={17} />
</button>


  {hasServerPermission("viewServerSettings") && <button
    type="button"
    title="Ustawienia serwera"
    onClick={openServerSettings}
    style={{ background: "transparent", border: 0, color: "#aaa", cursor: "pointer" }}
  >
    <Settings size={17} />
  </button>}
</div>
            </div>
          </aside>

          <section className="chat-panel">
            {activeVoiceChannel ? (
              <VoiceRoom
                serverId={activeServer.id}
                channelName={activeVoiceChannel}
                userId={session?.user?.id}
                userName={username}
                userAvatar={avatar}
                onParticipantsChange={setVoiceParticipants}
                onLeave={() => { setActiveVoiceChannel(null); setVoiceParticipants([]); }}
              />
            ) : (
            <>
            <div className="chat-header">
              <div className="chat-title">
                <Hash size={22} />
                <h2>{activeChannel}</h2>
              </div>
              <div className="chat-tools">
                <div ref={chatNotificationsRef} style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <button type="button" className="chat-tool-button" title="Powiadomienia" onClick={() => setChatNotificationsOpen((open) => !open)}>
                    <Bell size={19} />
                  </button>
                  {chatNotificationsOpen && (
                    <div className="notifications-panel" style={{
                      position: "absolute", top: "calc(100% + 10px)", right: 0,
                      width: "320px", background: "#181818",
                      border: "1px solid rgba(255,173,70,0.4)", borderRadius: "12px",
                      padding: "15px", zIndex: 999999, color: "white",
                    }}>
                      <div className="notifications-header">
                        <h3>Powiadomienia</h3>
                        <span>Ostatnie aktywności</span>
                      </div>
                      <p>Witaj w PreCORD! Twój serwer jest gotowy.</p>
                    </div>
                  )}
                </div>
                <Users size={20} />
                <button type="button" className="chat-tool-button" title={`Przypięte wiadomości (${activePinnedMessages.length})`} onClick={() => setPinnedPanelOpen((open) => !open)} style={{ color: activePinnedMessages.length ? "#ffad46" : undefined }}>
                  <Pin size={18} />
                </button>
                <button
  type="button"
  className={`chat-tool-button ${searchOpen ? "active" : ""}`}
  title="Szukaj na serwerze"
  onClick={() => {
  setSearchOpen((open) => {
    if (open) setSearchQuery("");
    return !open;
  });
}}
>
  <Search size={19} />
</button>
              </div>
            </div>

                        {pinnedPanelOpen && activeNavigation !== "dm" && (
              <div style={{ padding: "10px 14px", background: "#1b1b1b", borderBottom: "1px solid #39332b", maxHeight: 190, overflowY: "auto" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <strong style={{ color: "#ffbd70", fontSize: 12 }}>PRZYPIĘTE WIADOMOŚCI</strong>
                  <button type="button" onClick={() => setPinnedPanelOpen(false)} style={{ background: "transparent", border: 0, color: "#aaa", cursor: "pointer" }}><X size={15} /></button>
                </div>
                {activePinnedMessages.length ? activePinnedMessages.map((item) => (
                  <div key={`${item.source}-${item.messageId}`} style={{ display: "flex", gap: 10, alignItems: "center", padding: "7px 9px", marginBottom: 5, borderRadius: 7, background: "#252525" }}>
                    <Pin size={13} color="#ffad46" />
                    <div style={{ minWidth: 0, flex: 1 }}><strong style={{ fontSize: 11 }}>{item.author}</strong><div style={{ color: "#aaa", fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.text}</div></div>
                    <button type="button" title="Odepnij" onClick={() => setPinnedMessages((previous) => previous.filter((pin) => pin !== item))} style={{ background: "transparent", border: 0, color: "#aaa", cursor: "pointer" }}><X size={14} /></button>
                  </div>
                )) : <span style={{ color: "#888", fontSize: 12 }}>Nie przypięto jeszcze żadnych wiadomości.</span>}
              </div>
            )}

                        {searchOpen && (
              <div className="server-search-box">
                <Search size={17} />
                <input
                  ref={serverSearchInputRef}
                  type="text"
                  placeholder="Szukaj wiadomości na tym serwerze..."
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSearchOpen(false);
                  }}
                  title="Zamknij wyszukiwanie"
                >
                  ×
                </button>
              </div>
            )}

            <div className="messages-area">
              {searchQuery.trim() ? (
                <>
                  <div className="welcome-message">
                    <h1>Wyniki wyszukiwania</h1>
                    <p>Znaleziono: {searchResults.length}</p>
                  </div>
                  {searchResults.map((msg) => (
                    <div className="message" key={`${msg.channel}-${msg.id}`} onClick={() => {
                      setActiveChannel(msg.channel);
                      setSearchQuery("");
                      setEditingMessageId(null);
                    }} style={{ cursor: "pointer" }}>
                      <div className="message-avatar">
                        {msg.avatar || (msg.isOwn && avatar) ? <img src={msg.avatar || avatar} alt="Avatar" /> : msg.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="message-content">
                        <div className="message-meta">
                          <strong>{msg.name}</strong>
                          <span>{msg.time} · #{msg.channel}</span>
                        </div>
                        <p>{renderMessageWithEmojis(msg.text, activeServerId)}</p>
                      </div>
                    </div>
                  ))}
                  {searchResults.length === 0 && <p>Nie znaleziono żadnych wiadomości.</p>}
                </>
              ) : (
                <>
                  <div className="welcome-message">
                    <div className="welcome-icon"><MessageCircle size={30} /></div>
                    <h1>Witaj na #{activeChannel}!</h1>
                    <p>To początek tej rozmowy. Napisz coś!</p>
                  </div>

                  {databaseMessages.map((dbMessage) => {
  const localMessage = (channelMessages[activeChannel] || []).find(
    (item) => String(item.id) === String(dbMessage.id)
  );

  const author =
    dbMessage.user_id === session?.user?.id
      ? currentUser
      : databaseMembers.find((member) => member.id === dbMessage.user_id);

  const msg = {
    ...(localMessage || {}),
    id: dbMessage.id,
    name: author?.name || "Użytkownik",
    avatar: author?.avatar || "",
    isOwn: dbMessage.user_id === session?.user?.id,
    time: new Date(dbMessage.created_at).toLocaleTimeString("pl-PL", {
      hour: "2-digit",
      minute: "2-digit",
    }),
    text: dbMessage.content,
    attachment: localMessage?.attachment || null,
    replyTo: localMessage?.replyTo || null,
    reactions: Array.isArray(dbMessage.reactions)
  ? dbMessage.reactions
  : [],
    edited: Boolean(dbMessage.edited_at) || Boolean(localMessage?.edited),
  };

  const reactions = msg.reactions || [];

  return (
                      <div className={`message ${msg.isOwn ? "precord-own-message" : ""}`} key={msg.id} onContextMenu={(event) => openMessageContextMenu(event, msg, "channel")}>
                        <div className="message-avatar" role="button" tabIndex={0} title="Otwórz profil" onClick={() => openProfile(author || (msg.isOwn ? currentUser : null))} onKeyDown={(event) => event.key === "Enter" && openProfile(author || (msg.isOwn ? currentUser : null))} style={{ cursor: "pointer" }}>
                          {msg.avatar || (msg.isOwn && avatar) ? <img src={msg.avatar || avatar} alt="Avatar" /> : msg.name.charAt(0).toUpperCase()}
                        </div>

                        <div className="message-content">
                          <div className="message-meta">
                            <strong role="button" tabIndex={0} title="Otwórz profil" onClick={() => openProfile(author || (msg.isOwn ? currentUser : null))} onKeyDown={(event) => event.key === "Enter" && openProfile(author || (msg.isOwn ? currentUser : null))} style={{ cursor: "pointer" }}>{msg.name}</strong>
                            <span>{msg.time}</span>
                          </div>

                          {msg.replyTo && (
                            <div className="precord-reply-preview">
                              <Reply size={13} /> <strong>{msg.replyTo.name}</strong>
                              <span>{msg.replyTo.text}</span>
                            </div>
                          )}
                          {msg.attachment && (
                            <div className="precord-message-attachment">
                              <img src={msg.attachment.data} alt={msg.attachment.name} />
                              <span>{msg.attachment.name}</span>
                            </div>
                          )}
                          {editingMessageId === msg.id ? (
                            <div className="message-edit">
                              <input
                                value={editedMessageText}
                                onChange={(event) => setEditedMessageText(event.target.value)}
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") saveEditedMessage();
                                  if (event.key === "Escape") {
                                    setEditingMessageId(null);
                                    setEditedMessageText("");
                                  }
                                }}
                                autoFocus
                              />
                              <button type="button" onClick={saveEditedMessage}>Zapisz</button>
                              <button type="button" onClick={() => {
                                setEditingMessageId(null);
                                setEditedMessageText("");
                              }}>Anuluj</button>
                            </div>
                          ) : (
        msg.text && (
  <p>
    {msg.text.split(/(:[a-zA-Z0-9_]+:|@[a-zA-Z0-9_]+)/g).map((part, index) => {
      const emoji = (serverEmojis[activeServer.id] || []).find(
        (item) => item.name.toLowerCase() === part.slice(1, -1).toLowerCase()
      );

      const mentionedMember = part.startsWith("@")
        ? serverMembers.find(
            (member) =>
              member.uniqueUsername?.toLowerCase() ===
              part.slice(1).toLowerCase()
          )
        : null;

      if (emoji) {
        return (
          <img
            key={index}
            src={emoji.image}
            alt={part}
            title={part}
            className="custom-message-emoji"
          />
        );
      }

      if (mentionedMember) {
        return (
          <span key={index} className="precord-mention">
            {part}
          </span>
        );
      }

      return <span key={index}>{part}</span>;
    })}

    {msg.edited && (
      <span style={{ fontSize: 11, color: "#888", marginLeft: 6 }}>
        (edytowano)
      </span>
    )}
  </p>
)
                          )}

                          <div className="message-reactions">
                            {reactions.map((emoji) => (
                              <button key={emoji} type="button" className="reaction-button reacted" onClick={() => toggleReaction(msg.id, emoji)}>
                                {emoji} 1
                              </button>
                            ))}
                            <div className="reaction-picker-wrapper">
                              <button type="button" className="reaction-add-button" title="Dodaj reakcję" onClick={() => setReactionPickerOpen(reactionPickerOpen === msg.id ? null : msg.id)}>
                                <Smile size={16} />
                              </button>
                              {reactionPickerOpen === msg.id && (
                                <div className="reaction-picker">
                                  {availableReactions.map((emoji) => (
                                    <button type="button" key={emoji} onClick={() => toggleReaction(msg.id, emoji)}>{emoji}</button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          {msg.isOwn && (
                            <div className="precord-hover-actions">
                              {editingMessageId !== msg.id && (
                                <button type="button" title="Edytuj wiadomość" onClick={() => startEditing(msg)}>
                                  <Pencil size={14} />
                                </button>
                              )}
                              <button type="button" title="Usuń wiadomość" onClick={() => deleteMessage(msg.id)}>
                                <Trash2 size={14} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>

            {channelReplyTo && (
              <div className="precord-reply-composer">
                <span>Odpowiadasz: <strong>{channelReplyTo.name}</strong> — {channelReplyTo.text || channelReplyTo.attachment?.name || "Załącznik"}</span>
                <button type="button" onClick={() => setChannelReplyTo(null)} title="Anuluj odpowiedź"><X size={14} /></button>
              </div>
            )}
            {pendingAttachment && (
              <div className="precord-attachment-pending">
                <Paperclip size={14} /> {pendingAttachment.name}
                <button type="button" onClick={() => setPendingAttachment(null)}><X size={14} /></button>
              </div>
            )}

            <div className="message-composer-wrap">
  {mentionQuery !== null && (
    <div className="mention-suggestions">
      {serverMembers
        .filter((member) =>
          member.uniqueUsername
            ?.toLowerCase()
            .startsWith(mentionQuery.toLowerCase())
        )
        .map((member) => (
          <button
            key={member.id}
            type="button"
            onClick={() => {
              const updatedMessage = message.replace(
                /(?:^|\s)@[a-zA-Z0-9_]*$/,
                (match) =>
                  match.replace(
                    /@[a-zA-Z0-9_]*$/,
                    `@${member.uniqueUsername} `
                  )
              );

              setMessage(updatedMessage);
              setMentionQuery(null);
            }}
          >
            <div className="mention-avatar">
              {(member.id === session?.user?.id ? avatar : member.avatar) ? (
                <img
                  src={member.id === session?.user?.id ? avatar : member.avatar}
                  alt=""
                />
              ) : (
                member.name.charAt(0).toUpperCase()
              )}
            </div>

            <div className="mention-user-info">
              <strong>{member.name}</strong>
              <span>@{member.uniqueUsername}</span>
            </div>
          </button>
        ))}
    </div>
  )}

  {serverTypingName && (
    <div className="typing-indicator">{serverTypingName} pisze...</div>
  )}

  <div className="message-input-area">
    <input
      ref={attachmentInputRef}
      type="file"
      accept="image/*"
      disabled={!hasServerPermission("sendMessages")}
      onChange={handleAttachmentChange}
      style={{ display: "none" }}
    />

    <button
      className="add-attachment"
      type="button"
      disabled={!hasServerPermission("sendMessages")}
      title="Dodaj obraz"
      onClick={() => attachmentInputRef.current?.click()}
    >
      <Plus size={22} />
    </button>

    <input
      disabled={!hasServerPermission("sendMessages")}
      value={message}
      onChange={(event) => {
        const value = event.target.value;
        setMessage(value);
        if (value.trim() && hasServerPermission("sendMessages")) {
          sendTypingBroadcast(
            serverTypingChannelRef,
            serverTypingReadyRef,
            serverTypingLastSentAtRef
          );
        }

        const match = value.match(/(?:^|\s)@([a-zA-Z0-9_]*)$/);
        setMentionQuery(match ? match[1] : null);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") sendMessage();
      }}
      placeholder={`Napisz na #${activeChannel}...`}
    />

    <button
      className="send-button"
      disabled={!hasServerPermission("sendMessages")}
      onClick={sendMessage}
    >
      <Send size={19} />
    </button>
  </div>
</div>
            </>
            )}
          </section>

          <aside className="members-panel">
            <h3>WSZYSCY — {serverMembers.length}</h3>
            
  
{(() => {
const visibleMembers = serverMembers.map((member) => {
  const isMe = member.id === session?.user?.id;
  const isOnline = onlineUserIds.includes(member.id);

return {
  ...member,
  status: isMe
    ? userStatus
    : !isOnline
      ? "offline"
      : (onlineUserStatuses[member.id] || member.status || "online"),
};
});

const invisibleMembers = visibleMembers.filter(
  (member) =>
    (member.id === session?.user?.id ? userStatus : member.status) ===
    "invisible"
);

const onlineMembers = visibleMembers.filter(
  (member) =>
    (member.id === session?.user?.id ? userStatus : member.status) !==
    "invisible"
);

const roles = activeServer?.roles || [];

const groups = roles
  .map((role) => ({
    id: role.id,
    name: role.name,
    color: role.color,
    members: onlineMembers.filter((member) => {
    

const assignedRoles =
  activeServer?.memberRoles?.[member.id] || [];

const highestRole = roles.find((item) =>
  assignedRoles.includes(item.id)
);

return highestRole?.id === role.id;
      }),
    }))
    .filter((group) => group.members.length > 0);


const unassignedMembers = onlineMembers.filter((member) => {
  const assignedRoles =
    activeServer?.memberRoles?.[member.id] || [];

  return !roles.some((role) => assignedRoles.includes(role.id));
});


  if (unassignedMembers.length > 0) {
    groups.push({
      id: "no-role",
      name: "UŻYTKOWNICY",
      color: "#999",
      members: unassignedMembers,
    });
  }

  if (invisibleMembers.length > 0) {
  groups.push({
    id: "invisible",
    name: "OFFLINE",
    color: "#777777",
    members: invisibleMembers,
  });
}

  return groups.map((group) => (
    <div key={group.id} style={{ marginBottom: 14 }}>
      <div
        style={{
          color: group.color,
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: 0.8,
          marginBottom: 7,
          paddingLeft: 3,
        }}
      >
        {group.name.toUpperCase()} — {group.members.length}
      </div>

      {group.members.map((member) => (
        <div
          className="member"
          key={member.id}
          onClick={() =>
            setSelectedMember(
              selectedMember === member.id ? null : member.id
            )
          }
          style={{ cursor: "pointer" }}
        >
        <div className="member-avatar" role="button" tabIndex={0} title="Otwórz profil" onClick={(event) => { event.stopPropagation(); openProfile({ ...member, userId: member.id, tag: member.uniqueUsername ? `@${member.uniqueUsername}` : "" }); }} onKeyDown={(event) => { if (event.key === "Enter") { event.stopPropagation(); openProfile({ ...member, userId: member.id, tag: member.uniqueUsername ? `@${member.uniqueUsername}` : "" }); } }} style={{ cursor: "pointer" }}>
  {member.avatar ? (
    <img src={member.avatar} alt="Avatar" />
  ) : (
    <span className="default-avatar-letter">
      {member.name.charAt(0).toUpperCase()}
    </span>
  )}

  <span
    className={`status-dot ${member.status}`}
  />
</div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
            <span>
              {member.id === currentUserId ? username : member.name}
            </span>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 4,
              }}
            >
              {roles
                .filter((role) =>
                  (activeServer?.memberRoles?.[member.id] || []).includes(
                    role.id
                  )
                )
                .map((role) => (
                  <span
                    key={role.id}
                    style={{
                      color: role.color,
                      border: `1px solid ${role.color}66`,
                      background: `${role.color}15`,
                      borderRadius: 4,
                      padding: "2px 6px",
                      fontSize: 10,
                    }}
                  >
                    {role.name}
                  </span>
                ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  ));
})()}
  

            {selectedMember && (
              <div
                style={{
                  marginTop: 15,
                  padding: 15,
                  background: "#191919",
                  border: "1px solid #444",
                  borderRadius: 9,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 15,
                  }}
                >
                 <strong>
  {serverMembers.find((member) => member.id === selectedMember)?.id === currentUserId
    ? username
    : serverMembers.find((member) => member.id === selectedMember)?.name || selectedMember}
</strong>

                  <button
                    onClick={() => setSelectedMember(null)}
                    style={{
                      background: "transparent",
                      border: 0,
                      color: "#999",
                      cursor: "pointer",
                    }}
                  >
                    ✕
                  </button>
                </div>

{hasServerPermission("manageRoles") &&
  canManageMember(selectedMember) &&
  (selectedMember !== actorUserId || activeServer?.ownerId === actorUserId) &&
  (selectedMember !== activeServer?.ownerId || activeServer?.ownerId === actorUserId) && (
    <button
      onClick={() => setShowMemberRoles(true)}
      style={{
        width: "100%",
        padding: 10,
        background: "#292929",
        color: "#ffad46",
        border: "1px solid #444",
        borderRadius: 7,
        cursor: "pointer",
        textAlign: "left",
      }}
    >
      <Shield size={16} style={{ marginRight: 8 }} />
      Zarządzaj rolami
    </button>
  )}

{hasServerPermission("muteMembers") &&
  canManageMember(selectedMember) &&
  selectedMember !== currentUserId &&
  selectedMember !== activeServer?.ownerId && (
    <button
      onClick={() => muteServerMember(selectedMember)}
      style={{
        width: "100%",
        padding: 10,
        marginTop: 9,
        background: (mutedMembers[activeServerId] || []).some(
          (item) =>
            item.id === selectedMember &&
            (item.until === null || item.until > Date.now())
        )
          ? "#292929"
          : "#302817",
        color: (mutedMembers[activeServerId] || []).some(
          (item) =>
            item.id === selectedMember &&
            (item.until === null || item.until > Date.now())
        )
          ? "#aaa"
          : "#ffad46",
        border: "1px solid #66502b",
        borderRadius: 7,
        cursor: "pointer",
        textAlign: "left",
      }}
    >
      <Shield size={16} style={{ marginRight: 8 }} />
      {(mutedMembers[activeServerId] || []).some(
        (item) =>
          item.id === selectedMember &&
          (item.until === null || item.until > Date.now())
      )
        ? "Odcisz użytkownika"
        : "Wycisz użytkownika"}
    </button>
  )}


  <button
  onClick={() => toggleBlockedUser(selectedMember)}
  style={{
    width: "100%",
    padding: 10,
    marginTop: 9,
    background: blockedUsers.includes(selectedMember)
      ? "#292929"
      : "#301d1d",
    color: blockedUsers.includes(selectedMember)
      ? "#aaa"
      : "#ff7777",
    border: "1px solid #663535",
    borderRadius: 7,
    cursor: "pointer",
    textAlign: "left",
  }}
>
  <Shield size={16} style={{ marginRight: 8 }} />
  {blockedUsers.includes(selectedMember)
    ? "Odblokuj użytkownika"
    : "Zablokuj użytkownika"}
</button>


{hasServerPermission("banMembers") &&
  canManageMember(selectedMember) &&
  selectedMember !== currentUserId &&
  selectedMember !== activeServer?.ownerId && (
    <button
      onClick={() => banServerMember(selectedMember)}
      style={{
        width: "100%",
        padding: 10,
        marginTop: 9,
        background: "#301d20",
        color: "#ff6868",
        border: "1px solid #71383d",
        borderRadius: 7,
        cursor: "pointer",
        textAlign: "left",
      }}
    >
      <Shield size={16} style={{ marginRight: 8 }} />
      Zbanuj użytkownika
    </button>
  )}


               {hasServerPermission("kickMembers") &&
  canManageMember(selectedMember) &&
  selectedMember !== currentUserId &&
  selectedMember !== activeServer?.ownerId && (
    <button
      onClick={() => kickServerMember(selectedMember)}
      style={{
        width: "100%",
        padding: 10,
        marginTop: 9,
        background: "#351b1b",
        color: "#ff5555",
        border: "1px solid #713333",
        borderRadius: 7,
        cursor: "pointer",
        textAlign: "left",
      }}
    >
      <Trash2 size={16} style={{ marginRight: 8 }} />
      Wyrzuć z serwera
    </button>
  )}
{showMemberRoles && selectedMember && (
  <>
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 15,
      }}
    >
      <strong>Zarządzaj rolami</strong>

      <button
        onClick={() => setShowMemberRoles(false)}
        style={{
          background: "transparent",
          border: 0,
          color: "#aaa",
          cursor: "pointer",
        }}
      >
        ✕
      </button>
    </div>
   

<p style={{ color: "#999", fontSize: 12, marginBottom: 12 }}>
  Członek: {serverMembers.find((member) => member.id === selectedMember)?.id === currentUserId
    ? username
    : serverMembers.find((member) => member.id === selectedMember)?.name || selectedMember}
</p>

    {(activeServer?.roles || []).length === 0 ? (
      <p style={{ color: "#888" }}>Nie utworzono jeszcze żadnych ról.</p>
    ) : (
      (activeServer.roles || []).map((role) => (
        <label
          key={role.id}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "9px 0",
            color: role.color,
            cursor: "pointer",
          }}
        >
          <input
  type="checkbox"
  checked={(activeServer.memberRoles?.[selectedMember] || []).includes(role.id)}
  onClick={(event) => event.stopPropagation()}
  onChange={() => toggleMemberRole(selectedMember, role.id)}
/>
          {role.name}
        </label>
      ))
    )}
   </>
)}
              </div>
            )}
          </aside>
        </main>
      ) : (
        <main className="main-layout">
          <section className="chat-panel">
            <div className="messages-area dm-welcome">
              <div className="welcome-message">
                <div className="welcome-icon"><Users size={30} /></div>
                <h1>Nie masz jeszcze żadnego serwera</h1>
                <p>Utwórz własny serwer, aby rozpocząć rozmowy.</p>
                <button
                  type="button"
                  className="save-profile-button"
                  onClick={() => setCreateServerOpen(true)}
                  style={{ marginTop: 16, padding: "11px 18px", display: "inline-flex", alignItems: "center", gap: 8 }}
                >
                  <Plus size={17} /> Utwórz pierwszy serwer
                </button>
              </div>
            </div>
          </section>
        </main>
      )}
      

      <style>{`
        .precord-message-context-menu button {
          display:flex; align-items:center; gap:9px; width:100%; padding:9px 10px;
          color:#eee; background:transparent; border:0; border-radius:6px; text-align:left;
          cursor:pointer; font:inherit; font-size:13px;
        }
        .precord-message-context-menu button:hover { background:#34302a; color:#ffad46; }
        .precord-reply-preview {
          display:flex; align-items:center; gap:6px; max-width:100%; overflow:hidden;
          margin:3px 0 7px; padding:6px 9px; border-left:2px solid #ffad46;
          background:#242424; border-radius:0 6px 6px 0; color:#aaa; font-size:12px;
        }
        .precord-reply-preview strong { color:#ffbd70; flex-shrink:0; }
        .precord-reply-preview span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .precord-message-attachment { display:flex; flex-direction:column; align-items:flex-start; gap:5px; width:min(360px,100%); margin-top:7px; color:#999; font-size:11px; }
        .precord-message-attachment img { display:block; width:100%; height:220px; object-fit:contain; border-radius:8px; border:1px solid #383838; background:#181818; }
        .precord-reply-composer,.precord-attachment-pending {
          display:flex; align-items:center; justify-content:space-between; gap:10px;
          padding:8px 12px; margin:0 14px 7px; border-left:2px solid #ffad46;
          background:#222; color:#bbb; border-radius:5px; font-size:12px;
        }
        .precord-reply-composer span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .precord-reply-composer strong { color:#ffbd70; }
        .precord-reply-composer button,.precord-attachment-pending button {
          display:flex; align-items:center; border:0; background:transparent; color:#aaa; cursor:pointer;
        }
      `}</style>

{messageContextMenu && (
  <div
    className="precord-message-context-backdrop"
    onClick={() => setMessageContextMenu(null)}
    onContextMenu={(event) => {
      event.preventDefault();
      setMessageContextMenu(null);
    }}
    style={{ position: "fixed", inset: 0, zIndex: 100000 }}
  >
    <div
      className="precord-message-context-menu"
      style={{
        position: "fixed",
        left: messageContextMenu.x,
        top: messageContextMenu.y,
        minWidth: 190,
        padding: 6,
        borderRadius: 9,
        border: "1px solid #444",
        background: "#202020",
        boxShadow: "0 12px 35px #0009",
        display: "grid",
        gap: 3,
        zIndex: 100001,
      }}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => replyToMessage(messageContextMenu.message, messageContextMenu.source)}
      >
        <Reply size={14} /> Odpowiedz
      </button>

      <button
        type="button"
        onClick={() => copyMessageText(messageContextMenu.message)}
      >
        <Copy size={14} /> Kopiuj treść
      </button>

      <button
        type="button"
        onClick={() => togglePinnedMessage(messageContextMenu.message, messageContextMenu.source)}
      >
        <Pin size={14} /> {isMessagePinned(messageContextMenu.message, messageContextMenu.source) ? "Odepnij wiadomość" : "Przypnij wiadomość"}
      </button>

      {messageContextMenu.source === "channel" &&
        (messageContextMenu.message.isOwn || hasServerPermission("manageMessages")) && (
          <>
            <button
              type="button"
              onClick={() => {
                startEditing(messageContextMenu.message);
                setMessageContextMenu(null);
              }}
            >
              <Pencil size={14} /> Edytuj
            </button>

            <button
              type="button"
              onClick={() => {
                deleteMessage(messageContextMenu.message.id);
                setMessageContextMenu(null);
              }}
            >
              <Trash2 size={14} /> Usuń
            </button>
          </>
        )}

      {messageContextMenu.message.isOwn &&
        messageContextMenu.source === "dm" && (
          <button
            type="button"
            onClick={() => {
              deleteDMMessage(messageContextMenu.message.id);
              setMessageContextMenu(null);
            }}
          >
            <Trash2 size={14} /> Usuń
          </button>
        )}
    </div>
  </div>
)}

      {/* DODAWANIE ZNAJOMEGO */}
      {newDMOpen && (
        <div className="modal-overlay" onClick={closeNewDMModal}>
          <div className="edit-profile-modal" onClick={(event) => event.stopPropagation()} style={{ width: "min(440px, calc(100vw - 32px))", maxHeight: "80vh", overflowY: "auto", position: "relative" }}>
            <button type="button" onClick={closeNewDMModal} title="Zamknij" style={{ position: "absolute", top: 16, right: 16, background: "transparent", border: 0, color: "#aaa", cursor: "pointer" }}>
              <X size={19} />
            </button>
            <h2>Dodaj znajomego</h2>
            <p>Wyszukaj użytkownika po jego unikalnym identyfikatorze.</p>

            <div style={{ display: "flex", alignItems: "center", gap: 10, background: "#202020", border: "1px solid #393939", borderRadius: 9, padding: "0 12px", margin: "18px 0 10px" }}>
              <Search size={18} color="#999" />
              <input
                type="text"
                value={dmUserSearch}
                onChange={(event) => {
                  setDmUserSearch(event.target.value);
                  setFriendRequestError("");
                  setFriendRequestMessage("");
                  setUserLookupResult(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") lookupUser();
                }}
                placeholder="@nazwa_użytkownika"
                autoFocus
                style={{ flex: 1, minWidth: 0, background: "transparent", border: 0, outline: "none", color: "#fff", padding: "12px 0" }}
              />
            </div>

            <button type="button" onClick={lookupUser} style={{ width: "100%", padding: 10, border: "1px solid #444", borderRadius: 8, background: "#292929", color: "#ddd", cursor: "pointer", marginBottom: 12 }}>
              <Search size={15} style={{ verticalAlign: "middle", marginRight: 7 }} />
              Wyszukaj użytkownika
            </button>

            {userLookupResult && (
              <div style={{ padding: 12, borderRadius: 9, background: "#242424", border: "1px solid #444", marginBottom: 12 }}>
                <strong>{userLookupResult.name}</strong>
                <p style={{ color: "#aaa", margin: "4px 0" }}>{userLookupResult.tag}</p>
                <span style={{ color: "#ffad46", fontSize: 12 }}>{userLookupResult.state}</span>
              </div>
            )}

            <p style={{ fontSize: 12, color: "#888", margin: "0 0 16px" }}>
              Przykład: @cactokinfkiepski.
            </p>

            {friendRequestError && <div style={{ color: "#ff7777", background: "rgba(255,70,70,0.08)", border: "1px solid rgba(255,70,70,0.25)", borderRadius: 8, padding: 10, marginBottom: 12, fontSize: 13 }}>{friendRequestError}</div>}
            {friendRequestMessage && <div style={{ color: "#3ed58b", background: "rgba(62,213,139,0.08)", border: "1px solid rgba(62,213,139,0.25)", borderRadius: 8, padding: 10, marginBottom: 12, fontSize: 13 }}>{friendRequestMessage}</div>}

            <button type="button" onClick={sendFriendRequest} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 9, width: "100%", padding: 12, border: 0, borderRadius: 9, background: "#ffad46", color: "#171717", fontWeight: 700, cursor: "pointer" }}>
              <UserPlus size={17} /> Wyślij zaproszenie
            </button>

          

            {friendRequests.length > 0 && (
              <div style={{ marginTop: 24 }}>
                <h3 style={{ fontSize: 12, color: "#aaa", letterSpacing: "0.7px", marginBottom: 10 }}>WYSŁANE ZAPROSZENIA — {friendRequests.length}</h3>
                {friendRequests.map((request) => (
                  <div key={request.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: 11, border: "1px solid #333", borderRadius: 9, marginBottom: 7, background: "#202020" }}>
                    <UserPlus size={16} color="#ffad46" />
                    <div style={{ flex: 1 }}>
                      <strong style={{ display: "block", fontSize: 13 }}>{request.tag}</strong>
                      <span style={{ fontSize: 11, color: "#e9aa38" }}>Oczekuje na akceptację</span>
                    </div>
                    <button type="button" title="Anuluj" onClick={() => cancelFriendRequest(request.id)} style={{ background: "transparent", border: 0, color: "#999", cursor: "pointer" }}>
                      <X size={16} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* POTWIERDZENIE USUNIĘCIA ROZMOWY */}
      {deleteDMConfirm && (
        <div className="modal-overlay" onClick={() => setDeleteDMConfirm(null)}>
          <div className="edit-profile-modal create-channel-modal" onClick={(event) => event.stopPropagation()}>
            <div className="delete-confirm-icon"><Trash2 size={24} /></div>
            <h2>Usuń rozmowę</h2>
            <p>Czy na pewno chcesz usunąć rozmowę z <strong>{deleteDMConfirm.name}</strong>? Usunięta rozmowa zniknie z Twojej listy.</p>
            <div className="modal-actions">
              <button onClick={() => setDeleteDMConfirm(null)}>Anuluj</button>
              <button className="delete-confirm-button" onClick={confirmDeleteDMConversation}>Usuń rozmowę</button>
            </div>
          </div>
        </div>
      )}

      {/* PODGLĄD PROFILU */}
      {profileViewUser && (
        <div className="modal-overlay" onClick={() => setProfileViewUser(null)}>
          <div className="edit-profile-modal" onClick={(event) => event.stopPropagation()} style={{ width: "min(400px, calc(100vw - 32px))", position: "relative", textAlign: "center" }}>
            <button type="button" onClick={() => setProfileViewUser(null)} style={{ position: "absolute", top: 14, right: 14, background: "transparent", border: 0, color: "#aaa", cursor: "pointer" }}>
              <X size={19} />
            </button>
            <div style={{ width: 90, height: 90, borderRadius: "50%", margin: "10px auto 14px", background: "#393939", border: "2px solid #ffad46", display: "grid", placeItems: "center", fontSize: 36, fontWeight: 700, position: "relative", overflow: "visible" }}>
              {profileViewUser.avatar ? (
                <img
                  src={profileViewUser.avatar}
                  alt={`Avatar użytkownika ${profileViewUser.name || "PreCORD"}`}
                  style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%", display: "block" }}
                />
              ) : (
                (profileViewUser.name || "?").charAt(0).toUpperCase()
              )}
              <span
  className={`status-dot ${profileViewUser.status || "offline"}`}
  style={{
    position: "absolute",
    width: 15,
    height: 15,
    borderRadius: "50%",
    right: -2,
    bottom: -2,
    border: "3px solid #202020",
    zIndex: 5,
  }}
/>
            </div>
            <h2 style={{ marginBottom: 5 }}>{profileViewUser.name}</h2>
            <p style={{ color: "#ffad46", margin: "0 0 10px" }}>{profileViewUser.tag || "Brak identyfikatora"}</p>
            {profileViewUser.customStatus?.trim() && (
              <div style={{ margin: "10px auto", padding: "9px 12px", maxWidth: 320, borderRadius: 10, background: "rgba(255,173,70,.10)", border: "1px solid rgba(255,173,70,.22)", color: "#f2c27d", fontSize: 13, overflowWrap: "anywhere" }}>
                {profileViewUser.customStatus}
              </div>
            )}
            <p style={{ color: "#888", fontSize: 12 }}>Status: {statusLabels[profileViewUser.status || "offline"]}</p>
            {profileViewUser.shareActivity && profileViewUser.activityText?.trim() && (
  <div style={{
    margin: "10px 0",
    padding: 10,
    borderRadius: 10,
    background: "rgba(62,213,139,.08)",
    border: "1px solid rgba(62,213,139,.18)",
    textAlign: "left",
    overflow: "hidden"
  }}>
    <span style={{
      display: "block",
      color: "#888",
      fontSize: 10,
      letterSpacing: 1,
      marginBottom: 7
    }}>
      AKTYWNOŚĆ
    </span>

    <span style={{
      display: "block",
      color: "#ddd",
      fontSize: 13,
      marginBottom: profileViewUser.activityImage ? 10 : 0
    }}>
      {profileViewUser.activityText}
    </span>

    {profileViewUser.activityImage && (
      <img
        src={profileViewUser.activityImage}
        alt="Grafika aktualnie uruchomionej gry"
        onError={(event) => {
          event.currentTarget.style.display = "none";
        }}
        style={{
          width: "100%",
          maxHeight: 150,
          objectFit: "cover",
          borderRadius: 7,
          display: "block"
        }}
      />
    )}
  </div>
)}
            <p style={{ color: "#888", fontSize: 12 }}>
              {profileViewUser.status === "online" ? "Aktywny/a teraz" : formatLastSeen(profileViewUser.lastSeen)}
            </p>

            <div className="modal-actions" style={{ justifyContent: "center", flexWrap: "wrap" }}>
              {profileViewUser.tag && (
                <button onClick={() => copyText(profileViewUser.tag, "Skopiowano identyfikator!")}>
                  <Copy size={15} style={{ verticalAlign: "middle", marginRight: 5 }} /> Kopiuj ID
                </button>
              )}
              <button onClick={() => {
                openFriendDM(profileViewUser);
                setProfileViewUser(null);
                setActiveNavigation("dm");
              }}>
                <MessageCircle size={15} style={{ verticalAlign: "middle", marginRight: 5 }} /> Wiadomość
              </button>
              {friends.some((item) => item.tag === profileViewUser.tag) && (
                <button onClick={() => removeFriend(profileViewUser)} style={{ color: "#ff7777" }}>
                  Usuń znajomego
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* USTAWIENIA */}
      {settingsOpen && (
        <div className="modal-overlay" onClick={() => setSettingsOpen(false)}>
          <div className="edit-profile-modal" onClick={(event) => event.stopPropagation()} style={{ width: "min(480px, calc(100vw - 32px))", position: "relative" }}>
            <button type="button" onClick={() => setSettingsOpen(false)} style={{ position: "absolute", top: 16, right: 16, background: "transparent", border: 0, color: "#aaa", cursor: "pointer" }}>
              <X size={19} />
            </button>
            <h2>Ustawienia PreCORD</h2>
            <p>Dostosuj działanie aplikacji do swoich potrzeb.</p>
            <div style={{
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "14px 0",
  marginBottom: 8,
  borderBottom: "1px solid #333"
}}>
  <div>
    <strong style={{
      display: "block",
      fontSize: 14,
      marginBottom: 5
    }}>
      Wersja PreCORD
    </strong>

    <span style={{
      color: "#888",
      fontSize: 12
    }}>
      Aktualnie używana wersja aplikacji.
    </span>
  </div>

<div style={{
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-end",
  gap: 5
}}>
  <span style={{
    color: "#ffad46",
    fontSize: 13,
    fontWeight: 700,
    background: "rgba(255,173,70,0.10)",
    padding: "6px 11px",
    borderRadius: 7
  }}>
    v{appVersion}
  </span>

  <span style={{
    fontSize: 11,
    fontWeight: 600,
    color:
      latestVersion === null
        ? "#888"
        : latestVersion === appVersion
          ? "#65d68a"
          : "#ffad46"
  }}>
    {latestVersion === null
      ? "Sprawdzanie aktualizacji..."
      : latestVersion === appVersion
        ? "Najnowsza"
        : `Nowsza wersja: ${latestVersion}`}
  </span>
</div>
</div>

{!["android", "ios"].includes(Capacitor.getPlatform()) && (
<div className="navigation-position-setting" style={{ padding: "15px 0", borderBottom: "1px solid #333" }}>
  <strong style={{ display: "block", fontSize: 14, marginBottom: 5 }}>
    Pozycja paska nawigacji
  </strong>

  <span style={{ color: "#888", fontSize: 12 }}>
    Wybierz miejsce wyświetlania ikon serwerów i wiadomości prywatnych.
  </span>

  <select
    value={settings.navigationPosition || "bottom"}
    onChange={(event) =>
      setSettings((previous) => ({
        ...previous,
        navigationPosition: event.target.value,
      }))
    }
    style={{
      display: "block",
      width: "100%",
      marginTop: 12,
      padding: 10,
      background: "#242424",
      color: "#fff",
      border: "1px solid #444",
      borderRadius: 7,
    }}
  >
    <option value="left">Lewo</option>
    <option value="bottom">Dół</option>
  </select>
</div>
)}








            {[
              { key: "notifications", title: "Powiadomienia", description: "Włącz lub wyłącz powiadomienia aplikacji", icon: Bell },
              { key: "friendRequests", title: "Zaproszenia do znajomych", description: "Zezwalaj na wysyłanie zaproszeń w prototypie", icon: UserPlus },
              { key: "showOnlineStatus", title: "Pokazuj status", description: "Pozwól wyświetlać Twój status dostępności", icon: Eye },
              { key: "compactMode", title: "Kompaktowy interfejs", description: "Włącz bardziej zwartą prezentację elementów", icon: Settings },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.key} style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 0", borderBottom: "1px solid #333" }}>
                  <Icon size={19} color="#ffad46" />
                  <div style={{ flex: 1 }}>
                    <strong style={{ display: "block", fontSize: 14 }}>{item.title}</strong>
                    <span style={{ color: "#888", fontSize: 12 }}>{item.description}</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings[item.key]}
                    onClick={() => toggleSetting(item.key)}
                    style={{
                      width: 43, height: 24, borderRadius: 20, border: 0,
                      background: settings[item.key] ? "#ffad46" : "#444",
                      padding: 3, cursor: "pointer", position: "relative",
                    }}
                  >
                    <span style={{
                      display: "block", width: 18, height: 18, borderRadius: "50%",
                      background: "#fff", transition: "transform 0.18s",
                      transform: settings[item.key] ? "translateX(19px)" : "translateX(0)",
                    }} />
                  </button>
                </div>
              );
            })}

            <div className="modal-actions">
              <button onClick={() => setSettingsOpen(false)}>Zamknij</button>
              <button className="save-profile-button" onClick={() => {
                localStorage.setItem("precord_settings", JSON.stringify(settings));
                setSettingsOpen(false);
              }}>Zapisz ustawienia</button>
            </div>
          </div>
        </div>
      )}

      {/* EDYCJA PROFILU */}
      {editProfileOpen && (
        <div className="modal-overlay" onClick={() => setEditProfileOpen(false)}>
          <div className="edit-profile-modal" onClick={(event) => event.stopPropagation()}>
            <h2>Edytuj profil</h2>
            <p>Zmień swoją nazwę wyświetlaną w PreCORD.</p>

            <div style={{ marginBottom: 18 }}>
              {newAvatar ? (
                <img src={newAvatar} alt="Podgląd avatara" style={{ width: 90, height: 90, borderRadius: "50%", objectFit: "cover", border: "2px solid #ffad46" }} />
              ) : (
                <div className="avatar">
                  <span className="default-avatar-letter">{newUsername.charAt(0).toUpperCase()}</span>
                  <span className={`profile-status-dot ${userStatus}`} />
                </div>
              )}
            </div>

            <label>ZDJĘCIE PROFILOWE</label>
<div className="avatar-buttons-row">
  <label className="avatar-upload-button">
    <span>Wybierz zdjęcie</span>
    <input
      type="file"
      accept="image/jpeg,image/png,image/webp,image/avif,image/bmp"
      onChange={(event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        if (file.type.toLowerCase() === "image/gif" || /\.gif$/i.test(file.name)) {
          showToast("GIF-y nie mogą być używane jako zdjęcie profilowe.", "error");
          event.target.value = "";
          return;
        }
        if (!file.type.startsWith("image/")) {
          showToast("Wybierz plik graficzny!", "error");
          event.target.value = "";
          return;
        }
uploadAvatar(file).then((url) => {
  if (url) {
    setNewAvatar(url);
  }
});
      }}
    />
  </label>

  {newAvatar && (
    <button
      type="button"
      className="reset-avatar-button"
      onClick={() => setNewAvatar(null)}
    >
      Zresetuj zdjęcie profilowe
    </button>
  )}
</div>



            <label>NAZWA WYŚWIETLANA</label>
            
<input
  className="unique-username-input"
  type="text"
  value={newUsername}
  onChange={(event) => setNewUsername(event.target.value)}
  placeholder="Nazwa wyświetlana"
  maxLength={32}
/>

            <label>UNIKALNA NAZWA UŻYTKOWNIKA</label>
<input
  type="text"
  value={uniqueUsername}
  onChange={(event) =>
    setUniqueUsername(
      event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "")
    )
  }
  placeholder="np. olek_123"
  maxLength={20}
/>
<p style={{ fontSize: 11, color: "#888" }}>
  Twój unikalny identyfikator: @{uniqueUsername}
</p>
            <label>OPIS PROFILU</label>
            <textarea
  value={newProfileDescription}
  onChange={(event) => setNewProfileDescription(event.target.value)}
  placeholder="Napisz coś o sobie..."
  maxLength={100}
/>
<div style={{ textAlign: "right", fontSize: 11, color: "#888", marginTop: 4 }}>
  {newProfileDescription.length}/100
</div>

            <label>WŁASNY STATUS</label>
            <input
              type="text"
              value={newCustomStatus}
              onChange={(event) => setNewCustomStatus(event.target.value.slice(0, 60))}
              placeholder="Np. 🎮 Gram ze znajomymi"
              maxLength={60}
            />
            <div style={{ textAlign: "right", fontSize: 11, color: "#888", marginTop: 4 }}>
              {newCustomStatus.length}/60
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 16, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={shareActivity}
                onChange={(event) => setShareActivity(event.target.checked)}
              />
              Pokazuj innym, w co gram
            </label>

            <div className="modal-actions">
              <button onClick={() => {
                setEditProfileOpen(false);
                setNewAvatar(avatar);
                setNewCustomStatus(customStatus);
              }}>Anuluj</button>
            <button
  className="save-profile-button"
  onClick={() => {
    if (!newUsername.trim()) {
     showToast("Nazwa wyświetlana nie może być pusta!", "error");
      return;
    }

if (uniqueUsername.trim().length < 3) {
  showToast("@username musi mieć minimum 3 znaki!", "error");
  return;
}


if (uniqueUsername.trim().length > 20) {
  showToast("@username może mieć maksymalnie 20 znaków!", "error");
  return;
}

if (!/[a-z0-9]/.test(uniqueUsername)) {
  showToast("@username musi zawierać przynajmniej jedną literę lub cyfrę!", "error");
  return;
}
    setUsername(newUsername.trim());
    localStorage.setItem("precord_username", newUsername.trim());
    setUniqueUsername(uniqueUsername.trim());
    localStorage.setItem("precord_unique_username", uniqueUsername.trim());

    setProfileDescription(newProfileDescription.trim().slice(0, 100));
localStorage.setItem(
  "precord_description",
  newProfileDescription.trim().slice(0, 100)
);
setCustomStatus(newCustomStatus.trim().slice(0, 60));
localStorage.setItem("precord_custom_status", newCustomStatus.trim().slice(0, 60));

setAvatar(newAvatar || "");
localStorage.setItem("precord_avatar", newAvatar || "");

    setEditProfileOpen(false);
  }}

  
>
  Zapisz zmiany
</button>
            </div>
          </div>
        </div>
      )}

      

      {/* TWORZENIE SERWERA */}
      {createServerOpen && (
        <div className="modal-overlay" onClick={() => setCreateServerOpen(false)}>
          <div className="edit-profile-modal create-channel-modal" onClick={(event) => event.stopPropagation()}>
            <button type="button" onClick={() => setCreateServerOpen(false)} title="Zamknij" style={{ position: "absolute", top: 16, right: 16, background: "transparent", border: 0, color: "#aaa", cursor: "pointer" }}>
              <X size={19} />
            </button>
            <h2>Utwórz serwer</h2>
            <p>Stwórz własne miejsce do rozmów ze znajomymi.</p>

            <label>IKONA SERWERA</label>

<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, margin: "12px 0 18px" }}>
  <img
    src={newServerIcon || DEFAULT_LOGO}
    alt="Podgląd ikony serwera"
    style={{
      width: 90,
      height: 90,
      borderRadius: 22,
      objectFit: "cover",
      background: "#292929",
      border: "2px solid #ffad46",
    }}
  />

  <label className="avatar-upload-button">
    <span>Wybierz ikonę z komputera</span>
    <input
      type="file"
      accept="image/*"
      onChange={(event) => handleServerIconUpload(event, setNewServerIcon)}
    />
  </label>

</div>

            <label>NAZWA SERWERA</label>
            <input
              type="text"
              value={newServerName}
              onChange={(event) => setNewServerName(event.target.value)}
              placeholder="np. Ekipa"
              maxLength={40}
              autoFocus
            />

            <label>OPIS SERWERA</label>
            <textarea
              value={newServerDescription}
              onChange={(event) => setNewServerDescription(event.target.value)}
              placeholder="Krótki opis serwera (opcjonalnie)"
              maxLength={120}
            />

            <div className="modal-actions">
              <button onClick={() => setCreateServerOpen(false)}>Anuluj</button>
              <button className="save-profile-button" onClick={createServer}>Utwórz serwer</button>
            </div>
          </div>
        </div>
      )}

      {/* ZAPRASZANIE OSÓB */}
{inviteModalOpen && (
  <div
    className="modal-overlay"
    onClick={() => setInviteModalOpen(false)}
  >
    <div
      className="edit-profile-modal create-channel-modal"
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => setInviteModalOpen(false)}
        title="Zamknij"
        style={{
          position: "absolute",
          top: 16,
          right: 16,
          background: "transparent",
          border: 0,
          color: "#aaa",
          cursor: "pointer",
        }}
      >
        <X size={19} />
      </button>

      <h2>Zaproś osoby</h2>
      <p>Udostępnij znajomym link, aby mogli dołączyć do serwera.</p>

      <label>LINK ZAPROSZENIA</label>

      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <input
          type="text"
          readOnly
          value={`${window.location.origin}/invite/${generatedInvite}`}
        />

        <button
          type="button"
          className="save-profile-button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(
                `${window.location.origin}/invite/${generatedInvite}`
              );
              showToast("Skopiowano link zaproszenia!", "success");
            } catch (error) {
              console.error("Błąd kopiowania zaproszenia:", error);
              showToast("Nie udało się skopiować linku.", "error");
            }
          }}
        >
          <Copy size={16} />
        </button>
      </div>

      <p style={{ fontSize: 12, color: "#888", marginTop: 14 }}>
        Kod zaproszenia: {generatedInvite}
      </p>

      <label style={{ display: "block", marginTop: 20 }}>WYŚLIJ ZNAJOMYM</label>
      <p style={{ margin: "6px 0 10px", color: "#999", fontSize: 12 }}>
        Wybierz osoby, które mają dostać zaproszenie z przyciskiem „Dołącz”.
      </p>
      {friendsAvailableForServerInvite.length === 0 ? (
        <div style={{ color: "#888", fontSize: 12, padding: "10px 0" }}>
          {friends.length === 0
            ? "Nie masz jeszcze znajomych, których możesz zaprosić."
            : "Zablokowani znajomi nie mogą otrzymać zaproszenia."}
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            maxHeight: 220,
            overflowY: "auto",
            overscrollBehavior: "contain",
            paddingRight: 4,
          }}
        >
          {friendsAvailableForServerInvite.map((friend) => {
            const sendKey = `${generatedInvite}:${friend.userId}`;
            const isSending = sendingServerInviteTo === sendKey;
            const wasSent = sentServerInviteTo.includes(sendKey);

            return (
              <div
                key={friend.userId}
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexShrink: 0 }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 9, flex: 1, minWidth: 0 }}>
                  {friend.avatar ? (
                    <img
                      src={friend.avatar}
                      alt=""
                      style={{ width: 32, height: 32, flex: "0 0 32px", borderRadius: "50%", objectFit: "cover" }}
                    />
                  ) : (
                    <span style={{ width: 32, height: 32, flex: "0 0 32px", borderRadius: "50%", display: "grid", placeItems: "center", background: "#343434", color: "#ffad46", fontSize: 13, fontWeight: 700 }}>
                      {friend.name.charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span style={{ color: "#ccc", fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{friend.name}</span>
                </div>
                <button
                  type="button"
                  disabled={isSending || wasSent}
                  onClick={() => sendServerInviteToFriend({ code: generatedInvite }, friend)}
                  style={{
                    padding: "6px 10px",
                    border: 0,
                    borderRadius: 6,
                    background: wasSent ? "#343434" : isSending ? "#555" : "#ffad46",
                    color: wasSent ? "#aaa" : "#171717",
                    cursor: isSending ? "wait" : wasSent ? "default" : "pointer",
                  }}
                >
                  {wasSent ? "Wysłano" : isSending ? "Wysyłanie…" : "Zaproś"}
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="modal-actions">
        <button onClick={() => setInviteModalOpen(false)}>
          Zamknij
        </button>
      </div>
    </div>
  </div>
)}

{pendingInviteCode && session?.user?.id && (
  <div
    className="modal-overlay"
    onClick={() => {
      window.history.replaceState({}, "", "/");
      setPendingInviteCode("");
    }}
  >
    <div
      className="edit-profile-modal"
      onClick={(event) => event.stopPropagation()}
      style={{ width: "min(430px, calc(100vw - 32px))", textAlign: "center", position: "relative" }}
    >
      <div style={{ width: 58, height: 58, margin: "4px auto 16px", borderRadius: 18, display: "grid", placeItems: "center", background: "rgba(255, 173, 70, 0.12)", color: "#ffad46" }}>
        <Users size={29} />
      </div>
      <h2>Zaproszenie do serwera</h2>
      <p style={{ color: "#aaa", lineHeight: 1.55, marginTop: 10 }}>
        Otrzymano zaproszenie do serwera. Dołączysz teraz?
      </p>
      <div className="modal-actions" style={{ justifyContent: "center", marginTop: 22 }}>
        <button
          type="button"
          disabled={joiningInviteLink}
          onClick={() => {
            window.history.replaceState({}, "", "/");
            setPendingInviteCode("");
          }}
        >
          Anuluj
        </button>
        <button
          type="button"
          disabled={joiningInviteLink}
          className="save-profile-button"
          onClick={joinServerFromInviteLink}
        >
          {joiningInviteLink ? "Dołączanie…" : "Dołącz do serwera"}
        </button>
      </div>
    </div>
  </div>
)}

{serverInvitePromptOpen && pendingServerInvites[0] && !pendingInviteCode && (
  <div
    className="modal-overlay"
    onClick={() => setServerInvitePromptOpen(false)}
  >
    <div
      className="edit-profile-modal"
      onClick={(event) => event.stopPropagation()}
      style={{ width: "min(430px, calc(100vw - 32px))", textAlign: "center", position: "relative" }}
    >
      <button
        type="button"
        title="Później"
        onClick={() => setServerInvitePromptOpen(false)}
        style={{ position: "absolute", top: 12, right: 12, border: 0, background: "transparent", color: "#999", cursor: "pointer" }}
      >
        <X size={18} />
      </button>

      <div style={{ width: 54, height: 54, margin: "4px auto 16px", borderRadius: 16, display: "grid", placeItems: "center", background: "rgba(255, 173, 70, 0.12)", color: "#ffad46" }}>
        <Users size={27} />
      </div>
      <h2>Zaproszenie do serwera</h2>
      <p style={{ color: "#aaa", lineHeight: 1.55, marginTop: 10 }}>
        <strong style={{ color: "#eee" }}>
          {pendingServerInvites[0].sender_username &&
          pendingServerInvites[0].sender_name === pendingServerInvites[0].sender_username
            ? `@${pendingServerInvites[0].sender_username}`
            : pendingServerInvites[0].sender_name}
        </strong>
        {" zaprasza Cię do serwera "}
        <strong style={{ color: "#ffbd69" }}>{pendingServerInvites[0].server_name}</strong>
        . Dołączyć?
      </p>
      {pendingServerInvites.length > 1 && (
        <p style={{ color: "#888", fontSize: 12, marginTop: 8 }}>
          Pozostałe zaproszenia pojawią się po odpowiedzi.
        </p>
      )}
      <div className="modal-actions" style={{ justifyContent: "center", marginTop: 22 }}>
        <button
          type="button"
          disabled={respondingServerInviteId === pendingServerInvites[0].id}
          onClick={() => respondToServerInvite(pendingServerInvites[0], false)}
        >
          Odrzuć
        </button>
        <button
          type="button"
          disabled={respondingServerInviteId === pendingServerInvites[0].id}
          className="save-profile-button"
          onClick={() => respondToServerInvite(pendingServerInvites[0], true)}
        >
          {respondingServerInviteId === pendingServerInvites[0].id ? "Chwila…" : "Dołącz do serwera"}
        </button>
      </div>
    </div>
  </div>
)}

{/* USTAWIENIA SERWERA */}
{serverSettingsOpen && activeServer && hasServerPermission("viewServerSettings") && (
  <div className="modal-overlay" onClick={() => setServerSettingsOpen(false)}>
    <div
      className="edit-profile-modal"
      onClick={(event) => event.stopPropagation()}
      style={{
        width: "760px",
        maxWidth: "95vw",
        minHeight: 480,
        padding: 0,
        display: "flex",
        overflow: "hidden",
        position: "relative",
      }}
    >
      {/* ZAMKNIJ */}
      <button
        type="button"
        onClick={() => setServerSettingsOpen(false)}
        title="Zamknij"
        style={{
          position: "absolute",
          top: 16,
          right: 16,
          zIndex: 5,
          background: "transparent",
          border: 0,
          color: "#aaa",
          cursor: "pointer",
        }}
      >
        <X size={19} />
      </button>

      {/* LEWE MENU */}
      <div
        style={{
          width: 205,
          minWidth: 205,
          background: "#191919",
          borderRight: "1px solid #333",
          padding: "28px 12px",
        }}
      >
        <p style={{ color: "#888", fontSize: 11, fontWeight: 700, padding: "0 10px", letterSpacing: 1 }}>
          USTAWIENIA SERWERA
        </p>

        {[
          { id: "general", label: "Ogólne" },
          { id: "appearance", label: "Wygląd" },
          { id: "emoji", label: "Emoji" },
          { id: "permissions", label: "Role i uprawnienia" },
          { id: "invites", label: "Zaproszenia" },
          { id: "banned", label: "Zbanowani członkowie" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveServerSettingsTab(tab.id)}
            style={{
              width: "100%",
              display: "block",
              textAlign: "left",
              padding: "11px 12px",
              marginTop: 5,
              border: "none",
              borderRadius: 7,
              cursor: "pointer",
              color: activeServerSettingsTab === tab.id ? "#ffad46" : "#aaa",
              background: activeServerSettingsTab === tab.id ? "rgba(255,173,70,0.10)" : "transparent",
              fontWeight: activeServerSettingsTab === tab.id ? 600 : 400,
              fontSize: 13,
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* PRAWA ZAWARTOŚĆ */}
      <div style={{ flex: 1, padding: "30px 28px", minWidth: 0 }}>
        {activeServerSettingsTab === "general" && (
          <>
            <h2>Ogólne</h2>
            <p>Zarządzaj podstawowymi informacjami o serwerze.</p>

            <label>NAZWA SERWERA</label>
            <input
              type="text"
              value={editingServerName}
              onChange={(event) => setEditingServerName(event.target.value)}
              maxLength={40}
            />

            <label>OPIS SERWERA</label>
            <textarea
              value={editingServerDescription}
              onChange={(event) => setEditingServerDescription(event.target.value)}
              maxLength={120}
            />


<div className="modal-actions" style={{ marginTop: 18 }}>
  <button
    className="save-profile-button"
    onClick={saveServerSettings}
  >
    Zapisz zmiany
  </button>
</div>



{activeServer?.ownerId === session?.user?.id && (
  <div style={{ marginTop: 35, borderTop: "1px solid #383838", paddingTop: 20 }}>
    <h3 style={{ color: "#ff6464", fontSize: 15 }}>Strefa niebezpieczna</h3>
    <p>Usunięcie serwera jest nieodwracalne.</p>
    <button
      className="delete-confirm-button"
      onClick={() => setDeleteServerConfirm(true)}
    >
      <Trash2 size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
      Usuń serwer
    </button>
  </div>
)}
          </>
        )}

{activeServerSettingsTab === "banned" && (
  <>
    <h2>Zbanowani członkowie</h2>
    <p>Zarządzaj użytkownikami zbanowanymi na tym serwerze.</p>

    <div style={{ marginTop: 22 }}>
      {(bannedMembers[activeServerId] || []).length === 0 ? (
        <p style={{ color: "#888" }}>
          Na tym serwerze nie ma zbanowanych członków.
        </p>
      ) : (
        (bannedMembers[activeServerId] || []).map((ban) => {
          const member = members.find((item) => item.id === ban.id);

          return (
            <div
              key={ban.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                padding: 12,
                marginBottom: 8,
                background: "#292929",
                borderRadius: 8,
              }}
            >
              <div>
                <div>{member?.name || ban.id}</div>
                <div style={{ color: "#999", fontSize: 12, marginTop: 4 }}>
                  {ban.until === null
                    ? "Ban bezterminowy"
                    : `Ban do: ${new Date(ban.until).toLocaleString("pl-PL")}`}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setBannedMembers((previous) => ({
                    ...previous,
                    [activeServerId]: (previous[activeServerId] || []).filter(
                      (item) => item.id !== ban.id
                    ),
                  }));

                  showToast("Użytkownik został odbanowany.", "success");
                }}
                style={{
                  padding: "8px 12px",
                  background: "rgba(62, 213, 139, 0.1)",
                  color: "#3ed58b",
                  border: "1px solid rgba(62, 213, 139, 0.3)",
                  borderRadius: 7,
                  cursor: "pointer",
                }}
              >
                Odbanuj
              </button>
            </div>
          );
        })
      )}
    </div>
  </>
)}







        {activeServerSettingsTab === "appearance" && (
          <>
            <h2>Wygląd</h2>
            <p>Zmień wygląd i ikonę swojego serwera.</p>

            <label>IKONA SERWERA</label>

            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, margin: "20px 0" }}>
              <img
                src={editingServerIcon || DEFAULT_LOGO}
                alt="Podgląd ikony serwera"
                style={{
                  width: 100,
                  height: 100,
                  borderRadius: 22,
                  objectFit: "cover",
                  background: "#292929",
                  border: "2px solid #ffad46",
                }}
              />

              <label className="avatar-upload-button">
                <span>Wybierz nową ikonę</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => handleServerIconUpload(event, setEditingServerIcon)}
                />
              </label>
            </div>
          </>
        )}

        {activeServerSettingsTab === "emoji" && (
  <>
    <h2>Emoji serwera</h2>
    <p>Dodawaj i zarządzaj własnymi emoji.</p>

    <div style={{ marginTop: 22 }}>
      <label>NAZWA EMOJI</label>
      <input
        type="text"
        placeholder="np. smile"
        value={newServerEmojiName}
        onChange={(event) => setNewServerEmojiName(event.target.value)}
        maxLength={24}
      />

      <label>OBRAZ EMOJI</label>

      <div style={{ display: "flex", alignItems: "center", gap: 15, marginTop: 12 }}>
        {newServerEmojiImage ? (
          <img
            src={newServerEmojiImage}
            alt="Podgląd emoji"
            style={{ width: 56, height: 56, objectFit: "contain" }}
          />
        ) : (
          <div style={{
            width: 56,
            height: 56,
            borderRadius: 10,
            background: "#292929",
            display: "grid",
            placeItems: "center",
            color: "#777",
            fontSize: 12,
          }}>
            Brak
          </div>
        )}

        <label className="avatar-upload-button">
          <span>Wybierz obraz</span>
          <input
            type="file"
            accept="image/*"
            onChange={handleServerEmojiUpload}
          />
        </label>
      </div>

      <button
        className="save-profile-button"
        style={{ marginTop: 18 }}
        onClick={addServerEmoji}
      >
        Dodaj emoji
      </button>
    </div>

    <div style={{ borderTop: "1px solid #333", marginTop: 25, paddingTop: 18 }}>
      <h3>Dodane emoji</h3>

      {(serverEmojis[activeServer.id] || []).length === 0 ? (
        <p style={{ color: "#888", marginTop: 15 }}>Nie dodano jeszcze żadnych emoji.</p>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 15 }}>
          {(serverEmojis[activeServer.id] || []).map((emoji) => (
            <div
              key={emoji.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: 9,
                background: "#292929",
                borderRadius: 9,
              }}
            >
              <img
                src={emoji.image}
                alt={emoji.name}
                title={emoji.name}
                style={{ width: 30, height: 30, objectFit: "contain" }}
              />
              <span style={{ fontSize: 12 }}>{emoji.name}</span>
              <button
                type="button"
                title="Usuń emoji"
                onClick={() => deleteServerEmoji(emoji.id)}
                style={{
                  background: "transparent",
                  border: 0,
                  color: "#ff6464",
                  cursor: "pointer",
                }}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  </>
)}




{activeServerSettingsTab === "permissions" && (
  <>
    <h2>Role serwera</h2>

    <p style={{ marginTop: 10, color: "#999" }}>
      Twórz role i zarządzaj ich uprawnieniami.
    </p>

    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(220px, 0.8fr) minmax(280px, 1.5fr)",
        gap: 20,
        marginTop: 25,
        alignItems: "start",
      }}
    >
      {/* LEWA KOLUMNA */}
      <div>
        <div
          style={{
            padding: 18,
            background: "#191919",
            border: "1px solid #333",
            borderRadius: 10,
          }}
        >
          <h3 style={{ marginBottom: 15 }}>Utwórz nową rolę</h3>

          <label style={{ display: "block", marginBottom: 8 }}>
            Nazwa roli
          </label>

          <input
            type="text"
            value={newRoleName}
            onChange={(e) => setNewRoleName(e.target.value)}
            placeholder="Np. VIP, Grafik, Support..."
            maxLength={32}
            style={{
              width: "100%",
              padding: 12,
              background: "#242424",
              border: "1px solid #444",
              borderRadius: 7,
              color: "#fff",
              outline: "none",
              boxSizing: "border-box",
            }}
          />

          <label style={{ display: "block", marginTop: 18, marginBottom: 8 }}>
            Kolor roli
          </label>

          <input
            type="color"
            value={newRoleColor}
            onChange={(e) => setNewRoleColor(e.target.value)}
            style={{
              width: 65,
              height: 40,
              padding: 3,
              background: "#242424",
              border: "1px solid #444",
              borderRadius: 7,
              cursor: "pointer",
            }}
          />

          <button
            onClick={createServerRole}
            disabled={!newRoleName.trim()}
            style={{
              display: "block",
              width: "100%",
              marginTop: 18,
              padding: 11,
              background: newRoleName.trim() ? "#ffad46" : "#444",
              color: "#171717",
              border: "none",
              borderRadius: 7,
              fontWeight: 700,
              cursor: newRoleName.trim() ? "pointer" : "not-allowed",
            }}
          >
            + Utwórz rolę
          </button>
        </div>

        <div
          style={{
            marginTop: 18,
            padding: 18,
            background: "#191919",
            border: "1px solid #333",
            borderRadius: 10,
          }}
        >
          <h3 style={{ marginBottom: 15 }}>
            Role ({(activeServer.roles || []).length})
          </h3>

          {(activeServer.roles || []).length === 0 ? (
            <p style={{ color: "#888", fontSize: 13 }}>
              Nie utworzono jeszcze żadnych ról.
            </p>
          ) : (
            (activeServer.roles || []).map((role) => {
              const isSelected =
                role.id ===
                ((activeServer.roles || []).find(
                  (item) => item.id === selectedRoleId
                ) || (activeServer.roles || [])[0]).id;

              return (

<div
  key={role.id}
  style={{
    display: "flex",
    alignItems: "center",
    gap: 6,
    marginBottom: 7,
  }}
>
  <button
    onClick={() => setSelectedRoleId(role.id)}
    style={{
      display: "flex",
      alignItems: "center",
      gap: 10,
      flex: 1,
      minWidth: 0,
      padding: "12px 10px",
      textAlign: "left",
      background: isSelected ? "#30271e" : "#222",
      border: isSelected
        ? "1px solid #ffad46"
        : "1px solid #383838",
      borderRadius: 7,
      color: role.color,
      cursor: "pointer",
    }}
  >
    <span
      style={{
        width: 9,
        height: 9,
        borderRadius: "50%",
        background: role.color,
      }}
    />
    <span style={{ flex: 1 }}>{role.name}</span>
  </button>

  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
    <button
      type="button"
      title="Przesuń rolę wyżej"
      onClick={() => moveServerRole(role.id, -1)}
      style={{
        background: "#292929",
        border: "1px solid #444",
        borderRadius: 4,
        color: "#fff",
        cursor: "pointer",
        padding: "2px 7px",
      }}
    >
      ↑
    </button>

    <button
      type="button"
      title="Przesuń rolę niżej"
      onClick={() => moveServerRole(role.id, 1)}
      style={{
        background: "#292929",
        border: "1px solid #444",
        borderRadius: 4,
        color: "#fff",
        cursor: "pointer",
        padding: "2px 7px",
      }}
    >
      ↓
    </button>
  </div>
</div>

              );
            })
          )}
        </div>
      </div>

      {/* PRAWA KOLUMNA */}
      <div
        style={{
          padding: 20,
          background: "#191919",
          border: "1px solid #333",
          borderRadius: 10,
          minHeight: 300,
        }}
      >
        {(() => {
          const selectedRole =
            (activeServer.roles || []).find(
              (role) => role.id === selectedRoleId
            ) || (activeServer.roles || [])[0];

          if (!selectedRole) {
            return (
              <div style={{ color: "#888", textAlign: "center", padding: 35 }}>
                Utwórz rolę, aby móc edytować jej uprawnienia.
              </div>
            );
          }

          return (
            <>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 22,
                }}
              >
                <div>
                  <p style={{ color: "#888", fontSize: 12, marginBottom: 6 }}>
                    EDYCJA ROLI
                  </p>
                  <h3 style={{ color: selectedRole.color }}>
                    {selectedRole.name}
                  </h3>
                </div>

                <button
                  onClick={() => deleteServerRole(selectedRole.id)}
                  style={{
                    padding: "8px 12px",
                    background: "#392020",
                    color: "#ff7777",
                    border: "1px solid #633333",
                    borderRadius: 6,
                    cursor: "pointer",
                  }}
                >
                  Usuń rolę
                </button>
              </div>

              <div
                style={{
                  borderTop: "1px solid #333",
                  paddingTop: 18,
                }}
              >
                <h4 style={{ marginBottom: 17, color: "#ddd" }}>
                  Uprawnienia
                </h4>

                {[
                  { key: "sendMessages", label: "Wysyłanie wiadomości" },
                  { key: "manageMessages", label: "Zarządzanie wiadomościami" },
                  { key: "manageChannels", label: "Zarządzanie kanałami" },
                  { key: "manageRoles", label: "Zarządzanie rolami" },
                  { key: "kickMembers", label: "Wyrzucanie członków" },
                  { key: "muteMembers", label: "Wyciszanie członków" },
                  { key: "banMembers", label: "Banowanie członków" },
                  { key: "manageInvites", label: "Zarządzanie zaproszeniami" },
                  { key: "viewServerSettings", label: "Wgląd w ustawienia serwera" },
                ].map((permission) => {
                  const enabled = Boolean(
                    selectedRole.permissions?.[permission.key]
                  );

                  return (
                    <div
                      key={permission.key}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                        padding: "13px 0",
                        borderBottom: "1px solid #2d2d2d",
                      }}
                    >
                      <span style={{ color: "#ccc", fontSize: 13 }}>
                        {permission.label}
                      </span>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() =>
                          updateServerRolePermission(
                            selectedRole.id,
                            permission.key,
                            !enabled
                          )
                        }
                        style={{
                          width: 42,
                          height: 23,
                          padding: 3,
                          flexShrink: 0,
                          border: "none",
                          borderRadius: 20,
                          background: enabled ? "#ffad46" : "#484848",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: enabled ? "flex-end" : "flex-start",
                        }}
                      >
                        <span
                          style={{
                            width: 17,
                            height: 17,
                            borderRadius: "50%",
                            background: "#fff",
                          }}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          );
        })()}
      </div>
    </div>





<div style={{ marginTop: 35 }}>
  <h3 style={{ marginBottom: 15 }}>
    Przypisywanie ról członkom
  </h3>

  <p style={{ color: "#999", marginBottom: 18 }}>
    Wybierz użytkownika, któremu chcesz przypisać lub odebrać role.
  </p>

  <button
    type="button"
    onClick={() => setShowMemberRolePicker(!showMemberRolePicker)}
    style={{
      padding: "11px 16px",
      background: "#252525",
      border: "1px solid #444",
      borderRadius: 7,
      color: "#fff",
      cursor: "pointer",
      marginBottom: 15,
    }}
  >
{selectedMemberForRoles
  ? `Wybrany użytkownik: ${
      serverMembers.find((member) => member.id === selectedMemberForRoles)?.name || selectedMemberForRoles
    } ▾`
  : "＋ Przypisz rolę"}
  </button>




  {showMemberRolePicker && (
    <div
    
      style={{
        maxHeight: 220,
        overflowY: "auto",
        background: "#191919",
        border: "1px solid #333",
        borderRadius: 8,
        marginBottom: 20,
      }}
    >
      <input
  type="text"
  placeholder="Szukaj użytkownika..."
  value={memberRoleSearch}
  onChange={(e) => setMemberRoleSearch(e.target.value)}
  style={{
    width: "100%",
    boxSizing: "border-box",
    padding: 11,
    marginBottom: 10,
    background: "#191919",
    border: "1px solid #444",
    borderRadius: 7,
    color: "#fff",
    outline: "none",
  }}
/>
      {serverMembers
  .filter((member) =>
    (member.id === currentUserId ? username : member.name)
      .toLowerCase()
      .includes(memberRoleSearch.toLowerCase())
  )
  .map((member) => (
        <button
          key={member.id}
          type="button"
          onClick={() => {
            setSelectedMemberForRoles(member.id);
            setShowMemberRolePicker(false);
            setMemberRoleSearch("");
          }}
          style={{
            display: "block",
            width: "100%",
            padding: "12px 15px",
            textAlign: "left",
            background:
              selectedMemberForRoles === member.id
                ? "#303030"
                : "transparent",
            border: "none",
            borderBottom: "1px solid #2b2b2b",
            color: "#fff",
            cursor: "pointer",
          }}
        >
          {member.id === currentUserId ? username : member.name}
        </button>
      ))}
    </div>
  )}

  {selectedMemberForRoles && (
    <div
      style={{
        padding: 16,
        background: "#191919",
        border: "1px solid #333",
        borderRadius: 8,
      }}
    >
<div style={{ fontWeight: 600, marginBottom: 15 }}>
  Role użytkownika:{" "}
  {serverMembers.find(
    (member) => member.id === selectedMemberForRoles
  )?.id === currentUserId
    ? username
    : serverMembers.find(
        (member) => member.id === selectedMemberForRoles
      )?.name}
</div>

      {(activeServer.roles || []).length === 0 ? (
        <span style={{ color: "#888", fontSize: 13 }}>
          Najpierw utwórz jakąś rolę.
        </span>
      ) : (
        (activeServer.roles || []).map((role) => {
          const hasRole = (
            activeServer.memberRoles?.[selectedMemberForRoles] || []
          ).includes(role.id);

          return (
            <button
              key={role.id}
              type="button"
              onClick={() =>
                toggleMemberRole(selectedMemberForRoles, role.id)
              }
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 12px",
                margin: "0 8px 8px 0",
                background: hasRole ? "#303030" : "#202020",
                border: `1px solid ${hasRole ? role.color : "#444"}`,
                borderRadius: 7,
                color: role.color,
                cursor: "pointer",
              }}
            >
              <span>{hasRole ? "✓" : "+"}</span>
              {role.name}
            </button>
          );
        })
      )}
    </div>
  )}
</div>
  </>
)}
        


{activeServerSettingsTab === "invites" && (
  <>
    <h2>Zaproszenia</h2>

    <p style={{ marginTop: 10, color: "#999" }}>
      Zarządzaj linkami zaproszeniowymi do tego serwera.
    </p>

    {(activeServer?.invites || []).length === 0 ? (
      <div
        style={{
          padding: 25,
          border: "1px dashed #444",
          borderRadius: 10,
          textAlign: "center",
          marginTop: 25,
          color: "#888",
        }}
      >
        Brak aktywnych zaproszeń.
      </div>
    ) : (
      <div
        style={{
          marginTop: 20,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        {activeServer.invites.map((invite) => (
          <div
            key={invite.code}
            style={{
              padding: 15,
              background: "#202127",
              border: "1px solid #34363f",
              borderRadius: 9,
            }}
          >
            <div style={{ fontWeight: 600, color: "#eee" }}>
              {invite.code}
            </div>

            <div style={{ fontSize: 12, color: "#999", marginTop: 7 }}>
              Użycia: {invite.uses || 0}
            </div>

            <div style={{ fontSize: 12, color: "#777", marginTop: 4 }}>
              Utworzono: {new Date(invite.createdAt).toLocaleString("pl-PL")}
            </div>

            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `${window.location.origin}/invite/${invite.code}`
                    );
                    showToast("Skopiowano link zaproszenia!", "success");
                  } catch (error) {
                    console.error("Błąd kopiowania zaproszenia:", error);
                    showToast("Nie udało się skopiować linku.", "error");
                  }
                }}
                style={{
                  padding: "7px 12px",
                  background: "rgba(255, 173, 70, 0.10)",
                  border: "1px solid rgba(255, 173, 70, 0.25)",
                  borderRadius: 6,
                  color: "#ffad46",
                  cursor: "pointer",
                }}
              >
                <Copy size={14} /> Kopiuj link
              </button>

              <button
                type="button"
                onClick={() =>
                  setServerInviteFriendPicker((currentCode) =>
                    currentCode === invite.code ? "" : invite.code
                  )
                }
                style={{
                  padding: "7px 12px",
                  background: "rgba(255, 173, 70, 0.10)",
                  border: "1px solid rgba(255, 173, 70, 0.25)",
                  borderRadius: 6,
                  color: "#ffad46",
                  cursor: "pointer",
                }}
              >
                <UserPlus size={14} /> Zaproś znajomego
              </button>

             
<button
  type="button"
  onClick={async () => {
    if (!hasServerPermission("manageInvites")) {
      showToast("Nie masz uprawnień do zarządzania zaproszeniami!", "error");
      return;
    }

    const { error } = await supabase
      .from("server_invites")
      .delete()
      .eq("server_id", activeServerId)
      .eq("code", invite.code);

    if (error) {
      console.error("Błąd unieważniania zaproszenia:", error);
      showToast("Nie udało się unieważnić zaproszenia.", "error");
      return;
    }

    setServers((previous) =>
      previous.map((server) =>
        server.id === activeServerId
          ? {
              ...server,
              invites: (server.invites || []).filter(
                (item) => item.code !== invite.code
              ),
            }
          : server
      )
    );

    showToast("Zaproszenie zostało unieważnione.", "success");
  }}
  style={{
    padding: "7px 12px",
    background: "rgba(255, 69, 69, 0.10)",
    border: "1px solid rgba(255, 69, 69, 0.25)",
    borderRadius: 6,
    color: "#ff6565",
    cursor: "pointer",
  }}
>
  Unieważnij
</button>

            </div>

            {serverInviteFriendPicker === invite.code && (
              <div
                style={{
                  marginTop: 12,
                  padding: 12,
                  borderRadius: 8,
                  background: "#18191d",
                  border: "1px solid #34363f",
                }}
              >
                <div style={{ color: "#ddd", fontSize: 13, marginBottom: 8 }}>
                  Wyślij zaproszenie do znajomego
                </div>
                {friendsAvailableForServerInvite.length === 0 ? (
                  <div style={{ color: "#888", fontSize: 12 }}>
                    {friends.length === 0
                      ? "Nie masz jeszcze znajomych, których możesz zaprosić."
                      : "Zablokowani znajomi nie mogą otrzymać zaproszenia."}
                  </div>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      maxHeight: 220,
                      overflowY: "auto",
                      overscrollBehavior: "contain",
                      paddingRight: 4,
                    }}
                  >
                    {friendsAvailableForServerInvite.map((friend) => {
                      const sendKey = `${invite.code}:${friend.userId}`;
                      const isSending = sendingServerInviteTo === sendKey;

                      return (
                        <div
                          key={friend.userId}
                          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexShrink: 0 }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 9, flex: 1, minWidth: 0 }}>
                            {friend.avatar ? (
                              <img src={friend.avatar} alt="" style={{ width: 32, height: 32, flex: "0 0 32px", borderRadius: "50%", objectFit: "cover" }} />
                            ) : (
                              <span style={{ width: 32, height: 32, flex: "0 0 32px", borderRadius: "50%", display: "grid", placeItems: "center", background: "#343434", color: "#ffad46", fontSize: 13, fontWeight: 700 }}>
                                {friend.name.charAt(0).toUpperCase()}
                              </span>
                            )}
                            <span style={{ color: "#ccc", fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{friend.name}</span>
                          </div>
                          <button
                            type="button"
                            disabled={isSending}
                            onClick={() => sendServerInviteToFriend(invite, friend)}
                            style={{
                              padding: "6px 10px",
                              border: 0,
                              borderRadius: 6,
                              background: isSending ? "#555" : "#ffad46",
                              color: "#171717",
                              cursor: isSending ? "wait" : "pointer",
                            }}
                          >
                            {isSending ? "Wysyłanie…" : "Wyślij"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    )}
  </>
)}
      </div>
    </div>
  </div>
)}

{/* POTWIERDZENIE USUNIĘCIA SERWERA */}
{deleteServerConfirm && activeServer && (
  <div className="modal-overlay" onClick={() => setDeleteServerConfirm(false)}>
    <div className="edit-profile-modal create-channel-modal" onClick={(event) => event.stopPropagation()}>
      <div className="delete-confirm-icon"><Trash2 size={24} /></div>
      <h2>Usuń serwer</h2>
      <p>
        Czy na pewno chcesz usunąć serwer <strong>{activeServer.name}</strong>?
        Wszystkie jego kanały i wiadomości zostaną usunięte. Tej operacji nie można cofnąć.
      </p>
      <div className="modal-actions">
        <button onClick={() => setDeleteServerConfirm(false)}>Anuluj</button>
        <button className="delete-confirm-button" onClick={confirmDeleteServer}>Usuń serwer</button>
      </div>
    </div>
  </div>
)}

  {/* TWORZENIE KANAŁU */}
  {createChannelOpen && activeServer && hasServerPermission("manageChannels") && (
    <div className="modal-overlay" onClick={() => setCreateChannelOpen(false)}>
      <div className="edit-profile-modal create-channel-modal" onClick={(event) => event.stopPropagation()}>
        <h2>Utwórz kanał</h2>
        <p>Wybierz nazwę nowego kanału tekstowego.</p>
        <input type="text" placeholder="np. propozycje" value={newChannelName} onChange={(event) => setNewChannelName(event.target.value)} autoFocus />
        <div className="modal-actions">
          <button onClick={() => setCreateChannelOpen(false)}>Anuluj</button>
         
<button
  className="save-profile-button"
  onClick={async () => {
    if (!hasServerPermission("manageChannels")) {
      showToast("Nie masz uprawnień do zarządzania kanałami!", "error");
      return;
    }

    const name = newChannelName.trim().toLowerCase();

    if (!name) return;

    if (channels.includes(name)) {
      showToast("Taki kanał już istnieje!", "error");
      return;
    }

    const { error } = await supabase
      .from("server_channels")
      .insert({
        server_id: activeServer.id,
        name: name,
      });

    if (error) {
      console.error("Błąd tworzenia kanału:", error);
      showToast("Nie udało się utworzyć kanału: " + error.message, "error");
      return;
    }

    setChannels((previous) => [...previous, name]);
    setChannelMessages((previous) => ({ ...previous, [name]: [] }));

    if (newChannelCategoryId) {
      setCategories((previous) =>
        previous.map((category) =>
          category.id === newChannelCategoryId
            ? {
                ...category,
                channels: [...(category.channels || []), name],
              }
            : category
        )
      );
    }

    setActiveChannel(name);
    setNewChannelName("");
    setCreateChannelOpen(false);
    showToast("Kanał został utworzony!");
  }}
>
  Utwórz kanał
</button>

        </div>
      </div>
    </div>
  )}


{/* ZMIANA NAZWY KATEGORII */}
{renameCategoryOpen && (
  <div
    className="modal-overlay"
    onClick={() => setRenameCategoryOpen(false)}
  >
    <div
      className="edit-profile-modal create-channel-modal"
      onClick={(event) => event.stopPropagation()}
    >
      <h2>Zmień nazwę kategorii</h2>
      <p>Wpisz nową nazwę kategorii.</p>

      <input
        type="text"
        placeholder="np. INFORMACJE"
        value={editingCategoryName}
        onChange={(event) => setEditingCategoryName(event.target.value)}
        autoFocus
      />

      <div className="modal-actions">
        <button onClick={() => setRenameCategoryOpen(false)}>
          Anuluj
        </button>

        <button
          className="save-profile-button"
          onClick={saveCategoryName}
        >
          Zapisz
        </button>
      </div>
    </div>
  </div>
)}


{/* USUWANIE KATEGORII */}
{deleteCategoryOpen && (
  <div
    className="modal-overlay"
    onClick={() => setDeleteCategoryOpen(false)}
  >
    <div
      className="edit-profile-modal create-channel-modal"
      onClick={(event) => event.stopPropagation()}
    >
      <h2>Usuń kategorię</h2>

      <p>
        Czy na pewno chcesz usunąć kategorię
        <strong> „{editingCategoryName}”</strong>?
        Kanały pozostaną na serwerze.
      </p>

      <div className="modal-actions">
        <button onClick={() => setDeleteCategoryOpen(false)}>
          Anuluj
        </button>

        <button
          className="delete-category-confirm-button"
          onClick={confirmDeleteCategory}
        >
          Usuń kategorię
        </button>
      </div>
    </div>
  </div>
)}


{/* TWORZENIE KANAŁU GŁOSOWEGO */}
{createVoiceChannelOpen && activeServer && hasServerPermission("manageChannels") && (
  <div className="modal-overlay" onClick={() => setCreateVoiceChannelOpen(false)}>
    <div className="edit-profile-modal create-channel-modal" onClick={(event) => event.stopPropagation()}>
      <h2>Utwórz kanał głosowy</h2>
      <p>Wpisz nazwę nowego kanału głosowego.</p>
      <input type="text" placeholder="np. Pogaduchy" value={newVoiceChannelName} onChange={(event) => setNewVoiceChannelName(event.target.value)} autoFocus />
      <div className="modal-actions">
        <button onClick={() => setCreateVoiceChannelOpen(false)}>Anuluj</button>
        <button className="save-profile-button" onClick={async () => {
          if (!hasServerPermission("manageChannels")) return;
          const name = newVoiceChannelName.trim().replace(/^voice:/i, "");
          if (!name) return;
          const exists = databaseChannels.some((item) => item.name.toLowerCase() === `voice:${name.toLowerCase()}`);
          if (exists) { showToast("Taki kanał głosowy już istnieje!", "error"); return; }
          const { data, error } = await supabase.from("server_channels").insert({ server_id: activeServer.id, name: `voice:${name}` }).select("id, server_id, name").single();
          if (error) { console.error("Błąd tworzenia kanału głosowego:", error); showToast("Nie udało się utworzyć kanału głosowego: " + error.message, "error"); return; }
          setDatabaseChannels((previous) => [...previous, data]);
          setNewVoiceChannelName("");
          setCreateVoiceChannelOpen(false);
          showToast("Kanał głosowy został utworzony!");
        }}>Utwórz kanał</button>
      </div>
    </div>
  </div>
)}

{/* TWORZENIE KATEGORII */}
{createCategoryOpen && activeServer && (
  <div className="modal-overlay" onClick={() => setCreateCategoryOpen(false)}>
    <div
      className="edit-profile-modal create-channel-modal"
      onClick={(event) => event.stopPropagation()}
    >
      <h2>Utwórz kategorię</h2>
      <p>Wybierz nazwę nowej kategorii.</p>

      <input
        type="text"
        placeholder="np. INFORMACJE"
        value={newCategoryName}
        onChange={(event) => setNewCategoryName(event.target.value)}
        autoFocus
      />

      <div className="modal-actions">
        <button onClick={() => setCreateCategoryOpen(false)}>
          Anuluj
        </button>

        <button
          className="save-profile-button"
          onClick={() => {
            if (!hasServerPermission("manageChannels")) {
  showToast("Nie masz uprawnień do zarządzania kategoriami!", "error");
  return;
}

            const name = newCategoryName.trim();
            if (!name) return;

            if (
              (activeServer?.categories || []).some(
                (category) =>
                  category.name.toLowerCase() === name.toLowerCase()
              )
            ) {
              showToast("Kategoria o takiej nazwie już istnieje!", "error");
              return;
            }

            setCategories((previous) => [
              ...previous,
              {
                id: createId(),
                name,
                channels: [],
              },
            ]);

            setNewCategoryName("");
            setCreateCategoryOpen(false);
          }}
        >
          Utwórz kategorię
        </button>
      </div>
    </div>
  </div>
)}


{/* ZMIANA NAZWY KANAŁU */}
{renameChannel !== null && (
  <div className="modal-overlay" onClick={() => setRenameChannel(null)}>
    <div className="edit-profile-modal create-channel-modal" onClick={(event) => event.stopPropagation()}>
      <h2>Zmień nazwę kanału</h2>
      <p>Wpisz nową nazwę kanału tekstowego.</p>
      <input type="text" placeholder="np. propozycje" value={newChannelName} onChange={(event) => setNewChannelName(event.target.value)} autoFocus />
      <div className="modal-actions">
        <button onClick={() => setRenameChannel(null)}>Anuluj</button>
        <button className="save-profile-button" onClick={confirmRenameChannel}>Zapisz</button>
      </div>
    </div>
  </div>
)}

{/* USUWANIE KANAŁU */}
{deleteChannelConfirm !== null && (
  <div className="modal-overlay" onClick={() => setDeleteChannelConfirm(null)}>
    <div className="edit-profile-modal create-channel-modal" onClick={(event) => event.stopPropagation()}>
      <h2>Usuń kanał</h2>
      <p>Czy na pewno chcesz usunąć kanał #{deleteChannelConfirm}? Tej operacji nie można cofnąć.</p>
      <div className="modal-actions">
        <button onClick={() => setDeleteChannelConfirm(null)}>Anuluj</button>
        <button className="delete-confirm-button" onClick={confirmDeleteChannel}>Usuń kanał</button>
      </div>
    </div>
  </div>
)}

{/* DOLNY PASEK SERWERÓW */}
<footer className="server-bar">
  <button
    className={`server-icon ${activeNavigation === "dm" ? "selected" : ""}`}
    title="Wiadomości prywatne"
    onClick={() => setActiveNavigation("dm")}
    style={{ background: activeNavigation === "dm" ? "#ffad46" : "#444444", color: "#ffffff" }}
  >
    <MessageCircle size={22} />
    {notificationCount > 0 && <span className="server-notification-dot" />}
  </button>

  <div className="server-divider" />

  {servers.map((server) => (
    <button
      key={server.id}
      className={`server-icon ${activeNavigation !== "dm" && activeServerId === server.id ? "selected" : ""}`}
      title={server.name}
      onClick={() => switchServer(server)}
      style={{
        background: activeNavigation !== "dm" && activeServerId === server.id ? "#ffad46" : "#444444",
        color: "#ffffff",
      }}
    >
      <img
        src={server.icon || DEFAULT_LOGO}
        alt={server.name}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          borderRadius: "inherit",
        }}
      />  
    </button>
  ))}






  <button
    className="server-icon add-server"
    title="Utwórz serwer"
    onClick={() => {
      setNewServerName("");
      setNewServerDescription("");
      setNewServerIcon(DEFAULT_LOGO);
      setCreateServerOpen(true);
    }}
  >
    <Plus size={23} />
  </button>
</footer>
{/* MOBILNA NAWIGACJA */}

{/* MOBILNA NAWIGACJA */}
<nav className="mobile-bottom-nav">

  <button
    type="button"
    className={mobileTab === "friends" || mobileTab === "messages" ? "active" : ""}
    onClick={() => {
      setActiveNavigation("dm");
      setFriendsTab("conversations");
      setMobileTab("friends");
    }}
  >
    <MessageCircle size={21} />
    <span>Wiadomości</span>
    {notificationCount > 0 && (
      <i className="mobile-nav-indicator" />
    )}
  </button>

  <button
    type="button"
    className={mobileTab === "servers" || mobileTab === "server-chat" ? "active" : ""}
    onClick={() => {
      setMobileTab("servers");
    }}
  >
    <Folder size={21} />
    <span>Serwery</span>
  </button>

  <button
    type="button"
    className={mobileTab === "profile" ? "active" : ""}
    onClick={() => setMobileTab("profile")}
  >
    <UserRound size={21} />
    <span>Profil</span>
  </button>

</nav>

{kickConfirmMember && (
  <div
    className="modal-overlay"
    onClick={() => setKickConfirmMember(null)}
  >
    <div
      className="edit-profile-modal"
      onClick={(event) => event.stopPropagation()}
      style={{ maxWidth: 420, width: "90%" }}
    >
      <h2>Wyrzuć użytkownika</h2>

      <p>
        Czy na pewno chcesz wyrzucić użytkownika{" "}
        <strong>{kickConfirmMember.name}</strong> z serwera?
      </p>

      <div className="modal-actions" style={{ marginTop: 24 }}>
        <button
          type="button"
          onClick={() => setKickConfirmMember(null)}
        >
          Anuluj
        </button>

        <button
          type="button"
          className="delete-confirm-button"
          onClick={() => {
            const memberId = kickConfirmMember.id;

            setKickedMembers((previous) => ({
              ...previous,
              [activeServerId]: [
                ...(previous[activeServerId] || []),
                memberId,
              ],
            }));

            setKickConfirmMember(null);
            setSelectedMember(null);
            setShowMemberRoles(false);
            setPermissionMessage("");

            showToast("Użytkownik został wyrzucony z serwera.", "success");
          }}
        >
          Wyrzuć
        </button>
      </div>
    </div>
  </div>
)}

{muteConfirmMember && (
  <div
    className="modal-overlay"
    onClick={() => setMuteConfirmMember(null)}
  >
    <div
      className="edit-profile-modal"
      onClick={(event) => event.stopPropagation()}
      style={{ maxWidth: 420, width: "90%" }}
    >
      <h2>Wycisz użytkownika</h2>

      <p>
        Na jak długo wyciszyć użytkownika{" "}
        <strong>{muteConfirmMember.name}</strong>?
      </p>

      <select
        value={muteDuration}
        onChange={(event) => setMuteDuration(event.target.value)}
        style={{
          width: "100%",
          padding: 12,
          marginTop: 12,
          background: "#191919",
          color: "#fff",
          border: "1px solid #444",
          borderRadius: 7,
        }}
      >
        <option value="300000">5 minut</option>
        <option value="3600000">1 godzina</option>
        <option value="86400000">24 godziny</option>
        <option value="forever">Bezterminowo</option>
      </select>

      <div className="modal-actions" style={{ marginTop: 24 }}>
        <button
          type="button"
          onClick={() => setMuteConfirmMember(null)}
        >
          Anuluj
        </button>

        <button
          type="button"
          className="delete-confirm-button"
          onClick={() => {
            const memberId = muteConfirmMember.id;
            const until =
              muteDuration === "forever"
                ? null
                : Date.now() + Number(muteDuration);

            setMutedMembers((previous) => ({
              ...previous,
              [activeServerId]: [
                ...(previous[activeServerId] || []),
                { id: memberId, until },
              ],
            }));

            setMuteConfirmMember(null);
            setSelectedMember(null);
            setShowMemberRoles(false);

            showToast("Użytkownik został wyciszony.", "success");
          }}
        >
          Wycisz
        </button>
      </div>
    </div>
  </div>
)}




{banConfirmMember && (
  <div
    className="modal-overlay"
    onClick={() => setBanConfirmMember(null)}
  >
    <div
      className="edit-profile-modal"
      onClick={(event) => event.stopPropagation()}
      style={{ maxWidth: 420, width: "90%" }}
    >
      <h2>Zbanuj użytkownika</h2>

      <p>
        Na jak długo zbanować użytkownika{" "}
        <strong>{banConfirmMember.name}</strong>?
      </p>

      <select
        value={banDuration}
        onChange={(event) => setBanDuration(event.target.value)}
        style={{
          width: "100%",
          padding: 12,
          marginTop: 12,
          background: "#191919",
          color: "#fff",
          border: "1px solid #444",
          borderRadius: 7,
        }}
      >
        <option value="300000">5 minut</option>
        <option value="3600000">1 godzina</option>
        <option value="86400000">24 godziny</option>
        <option value="forever">Bezterminowo</option>
      </select>

      <div className="modal-actions" style={{ marginTop: 24 }}>
        <button
          type="button"
          onClick={() => setBanConfirmMember(null)}
        >
          Anuluj
        </button>

        <button
          type="button"
          className="delete-confirm-button"
          onClick={() => {
            const memberId = banConfirmMember.id;
            const until =
              banDuration === "forever"
                ? null
                : Date.now() + Number(banDuration);

            setBannedMembers((previous) => ({
              ...previous,
              [activeServerId]: [
                ...(previous[activeServerId] || []),
                { id: memberId, until },
              ],
            }));

            setBanConfirmMember(null);
            setSelectedMember(null);
            setShowMemberRoles(false);

            showToast("Użytkownik został zbanowany.", "success");
          }}
        >
          Zbanuj
        </button>
      </div>
    </div>
  </div>
)}






{toast && (
  <div className={`precord-toast ${toast.type}`}>
    <span className="precord-toast-icon">
      {toast.type === "success" ? "✓" : "!"}
    </span>
    <span>{toast.message}</span>
  </div>
)}

</div>
);
}
