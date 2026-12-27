import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RemoteTrack } from "livekit-client";
import {
  CallCenterClient,
  DebateLeaderboardEntry,
  DebateMatchInfo,
  DebateProfile,
  getOrCreateDeviceToken,
} from "./api/client";
import { ChatMessage, LiveKitRoomSession } from "./media/livekitRoom";
import { captureJoinGateSnapshot } from "./media/snapshot";
import { ChaperonePanel } from "./components/ChaperonePanel";
import { MessagesPanel } from "./components/MessagesPanel";
import {
  classifyApiError,
  INITIAL_ROULETTE_STATE,
  isRemoteVideoUnblurred,
  RouletteSnapshotState,
  runChallengeNextFlow,
  runDebateSpinFlow,
  runNextFlow,
  runSpinFlow,
} from "./state/rouletteMachine";

const AGE_CONSENT_KEY = "cc_age18_consent_v1";
const DEBATE_TOPICS = ["technology", "philosophy", "economics", "science", "society", "education"];

export function App() {
  const apiBase = import.meta.env.VITE_API_BASE_URL ?? "";
  const devAdminKey = import.meta.env.VITE_DEV_ADMIN_KEY ?? "";

  const client = useMemo(() => new CallCenterClient(apiBase), [apiBase]);
  const roomRef = useRef<LiveKitRoomSession>(new LiveKitRoomSession());
  const abortRef = useRef<AbortController | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  const [ageAccepted, setAgeAccepted] = useState<boolean>(
    () => window.localStorage.getItem(AGE_CONSENT_KEY) === "granted"
  );
  const [declinedGate, setDeclinedGate] = useState<boolean>(false);
  const [showPrivacy, setShowPrivacy] = useState<boolean>(false);
  const [displayName, setDisplayName] = useState<string>("Guest");
  const [topicsInput, setTopicsInput] = useState<string>("music,tech");
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [camEnabled, setCamEnabled] = useState<boolean>(true);
  const [micEnabled, setMicEnabled] = useState<boolean>(true);
  const [state, setState] = useState<RouletteSnapshotState>(INITIAL_ROULETTE_STATE);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState<string>("");

  // App mode switcher: Random Roulette | Debate Arena | Chaperoned | Messages
  const [appMode, setAppMode] = useState<"roulette" | "debate" | "chaperoned" | "messages">("roulette");
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [messagingTokenOverride, setMessagingTokenOverride] = useState<string | null>(null);
  const [debateTopic, setDebateTopic] = useState<string>("technology");
  const [customMotion, setCustomMotion] = useState<string>("");
  const [debateProfile, setDebateProfile] = useState<DebateProfile | null>(null);
  const [debateMatch, setDebateMatch] = useState<DebateMatchInfo | null>(null);
  const [debateRound, setDebateRound] = useState<number>(1);
  const [argumentDraft, setArgumentDraft] = useState<string>("");
  const [showLeaderboard, setShowLeaderboard] = useState<boolean>(false);
  const [leaderboard, setLeaderboard] = useState<DebateLeaderboardEntry[]>([]);
  const [debateBusy, setDebateBusy] = useState<boolean>(false);

  const patchState = useCallback((patch: Partial<RouletteSnapshotState>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  const appendSystemMsg = useCallback((text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        sender: "system",
        text,
        ts: Date.now(),
      },
    ]);
  }, []);

  const startLocalPreview = useCallback(async () => {
    if (localStreamRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera API unavailable in this browser context.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: true,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      setCameraReady(true);
      setCameraError(null);
    } catch (err) {
      setCameraReady(false);
      setCameraError(
        err instanceof Error
          ? `Camera preview unavailable (${err.message}); text + dev fallback active.`
          : "Camera permission denied."
      );
    }
  }, []);

  const stopLocalPreview = useCallback(() => {
    if (!localStreamRef.current) return;
    for (const t of localStreamRef.current.getTracks()) {
      t.stop();
    }
    localStreamRef.current = null;
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  useEffect(() => {
    if (ageAccepted) {
      void startLocalPreview();
    }
    return () => {
      abortRef.current?.abort();
      void roomRef.current.disconnect();
      stopLocalPreview();
    };
  }, [ageAccepted, startLocalPreview, stopLocalPreview]);

  const attachLiveKit = useCallback(
    async (livekitUrl: string, token: string, videoEscalated: boolean) => {
      try {
        await roomRef.current.connect(livekitUrl, token, {
          onRemoteVideoTrack: (track: RemoteTrack | null) => {
            if (!remoteVideoRef.current) return;
            if (track) {
              track.attach(remoteVideoRef.current);
            } else {
              remoteVideoRef.current.srcObject = null;
            }
          },
          onRemoteAudioTrack: (track: RemoteTrack | null) => {
            if (!remoteAudioRef.current) return;
            if (track) {
              track.attach(remoteAudioRef.current);
            } else {
              remoteAudioRef.current.srcObject = null;
            }
          },
          onChatMessage: (msg) => {
            setMessages((prev) => [...prev, msg]);
          },
          onPeerDisconnected: () => {
            appendSystemMsg("Stranger disconnected. Click Next to meet someone new.");
          },
          onDisconnected: () => {
            appendSystemMsg("Disconnected from media room.");
          },
        });
        if (videoEscalated) {
          await roomRef.current.setCameraAndMicEnabled(camEnabled, micEnabled);
        }
      } catch (err) {
        appendSystemMsg(
          `SFU media connect skipped (${err instanceof Error ? err.message : "offline LiveKit"}). Session token is active.`
        );
      }
    },
    [appendSystemMsg, camEnabled, micEnabled]
  );

  const captureFrameB64 = useCallback(async (): Promise<string> => {
    const snap = await captureJoinGateSnapshot(localVideoRef.current);
    return snap.frameB64;
  }, []);

  const ensureRegistered = useCallback(async (): Promise<{
    accessToken: string;
    userId: string;
  }> => {
    if (state.accessToken && state.userId) {
      return { accessToken: state.accessToken, userId: state.userId };
    }
    const reg = await client.registerPublic({
      deviceToken: getOrCreateDeviceToken(),
      displayName: displayName.trim() || "Guest",
      ageVerified18: true,
    });
    patchState({ accessToken: reg.access_token, userId: reg.user_id });
    return { accessToken: reg.access_token, userId: reg.user_id };
  }, [client, displayName, patchState, state.accessToken, state.userId]);

  const handleOpenConversation = useCallback(
    (conversationId: string, tokenOverride?: string) => {
      setSelectedConversationId(conversationId);
      setMessagingTokenOverride(tokenOverride ?? null);
      setAppMode("messages");
    },
    []
  );

  const handleSpin = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    await roomRef.current.disconnect();
    setMessages([]);

    const topics = topicsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);

    try {
      const res = await runSpinFlow({
        client,
        deviceToken: getOrCreateDeviceToken(),
        displayName: displayName.trim() || "Guest",
        topics,
        captureFrameB64,
        onProgress: patchState,
        existingAccessToken: state.accessToken,
        existingUserId: state.userId,
        devAdminKey: devAdminKey || undefined,
        signal: controller.signal,
      });

      if (res.outcome === "connected" && res.livekit) {
        appendSystemMsg(`Joined room ${res.livekit.room_name}`);
        await attachLiveKit(
          res.livekit.livekit_url,
          res.livekit.token,
          res.livekit.video_escalated && !res.livekit.peer_blurred
        );
      }
    } catch (err) {
      const classified = classifyApiError(err);
      patchState({
        phase: classified.phase,
        peerBlurred: true,
        statusMessage: classified.message,
      });
    }
  }, [
    appendSystemMsg,
    attachLiveKit,
    captureFrameB64,
    client,
    devAdminKey,
    displayName,
    patchState,
    state.accessToken,
    state.userId,
    topicsInput,
  ]);

  const handleNext = useCallback(async () => {
    if (!state.sessionId || !state.sessionToken || !state.accessToken || !state.userId) {
      await handleSpin();
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    await roomRef.current.disconnect();
    setMessages([]);

    try {
      const res = await runNextFlow({
        client,
        accessToken: state.accessToken,
        userId: state.userId,
        sessionId: state.sessionId,
        sessionToken: state.sessionToken,
        captureFrameB64,
        onProgress: patchState,
        devAdminKey: devAdminKey || undefined,
        signal: controller.signal,
      });

      if (res.outcome === "connected" && res.livekit) {
        appendSystemMsg(`Joined room ${res.livekit.room_name}`);
        await attachLiveKit(
          res.livekit.livekit_url,
          res.livekit.token,
          res.livekit.video_escalated && !res.livekit.peer_blurred
        );
      }
    } catch (err) {
      const classified = classifyApiError(err);
      patchState({
        phase: classified.phase,
        peerBlurred: true,
        statusMessage: classified.message,
      });
    }
  }, [
    appendSystemMsg,
    attachLiveKit,
    captureFrameB64,
    client,
    devAdminKey,
    handleSpin,
    patchState,
    state.accessToken,
    state.sessionId,
    state.sessionToken,
    state.userId,
  ]);

  const handleStop = useCallback(async () => {
    abortRef.current?.abort();
    await roomRef.current.disconnect();
    setDebateMatch(null);
    patchState({
      phase: "idle",
      roomName: null,
      peerBlurred: true,
      videoOptIn: false,
      videoEscalated: false,
      statusMessage: "Stopped. Click Spin when ready.",
    });
  }, [patchState]);

  const refreshLeaderboard = useCallback(async () => {
    try {
      const rows = await client.getDebateLeaderboard(15);
      setLeaderboard(rows);
    } catch {
      // Non-fatal leaderboard fetch
    }
  }, [client]);

  const handleEnterDebate = useCallback(
    async (challengeHigher = false) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      await roomRef.current.disconnect();
      setMessages([]);
      setDebateMatch(null);
      setDebateRound(1);

      try {
        const res = await runDebateSpinFlow({
          client,
          deviceToken: getOrCreateDeviceToken(),
          displayName: displayName.trim() || "Guest",
          topics: [debateTopic],
          motion: customMotion.trim() || undefined,
          challengeHigher,
          captureFrameB64,
          onProgress: patchState,
          existingAccessToken: state.accessToken,
          existingUserId: state.userId,
          devAdminKey: devAdminKey || undefined,
          signal: controller.signal,
        });

        if (res.debateProfile) setDebateProfile(res.debateProfile);
        if (res.debateMatch) setDebateMatch(res.debateMatch);

        if (res.outcome === "connected" && res.livekit) {
          appendSystemMsg(
            res.debateMatch
              ? `Debate matched (${res.debateMatch.your_side.toUpperCase()}) vs ${res.debateMatch.opponent_display_name} (Lvl ${res.debateMatch.opponent_starting_level})`
              : `Joined debate room ${res.livekit.room_name}`
          );
          await attachLiveKit(
            res.livekit.livekit_url,
            res.livekit.token,
            res.livekit.video_escalated && !res.livekit.peer_blurred
          );
        }
      } catch (err) {
        const classified = classifyApiError(err);
        patchState({
          phase: classified.phase,
          peerBlurred: true,
          statusMessage: classified.message,
        });
      }
    },
    [
      appendSystemMsg,
      attachLiveKit,
      captureFrameB64,
      client,
      customMotion,
      debateTopic,
      devAdminKey,
      displayName,
      patchState,
      state.accessToken,
      state.userId,
    ]
  );

  const handleSubmitArgument = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!debateMatch || !state.sessionToken || !state.sessionId || !argumentDraft.trim()) {
        return;
      }
      setDebateBusy(true);
      try {
        await client.submitDebateArgument(
          state.sessionToken,
          debateMatch.match_id,
          debateRound,
          argumentDraft.trim()
        );
        setArgumentDraft("");
        const updated = await client.getDebateMatchBySession(
          state.sessionToken,
          state.sessionId
        );
        setDebateMatch(updated);
        if (debateRound < updated.max_rounds) {
          setDebateRound((r) => Math.min(updated.max_rounds, r + 1));
        }
        appendSystemMsg(`Submitted Round ${debateRound} argument.`);
      } catch (err) {
        patchState({ statusMessage: classifyApiError(err).message });
      } finally {
        setDebateBusy(false);
      }
    },
    [
      appendSystemMsg,
      argumentDraft,
      client,
      debateMatch,
      debateRound,
      patchState,
      state.sessionId,
      state.sessionToken,
    ]
  );

  const handleJudgeDebate = useCallback(async () => {
    if (!debateMatch || !state.sessionToken || !state.sessionId) return;
    setDebateBusy(true);
    try {
      await client.judgeDebate(state.sessionToken, debateMatch.match_id);
      const updated = await client.getDebateMatchBySession(
        state.sessionToken,
        state.sessionId
      );
      setDebateMatch(updated);
      if (state.accessToken) {
        setDebateProfile(await client.getDebateProfile(state.accessToken));
      }
      void refreshLeaderboard();
    } catch (err) {
      patchState({ statusMessage: classifyApiError(err).message });
    } finally {
      setDebateBusy(false);
    }
  }, [
    client,
    debateMatch,
    patchState,
    refreshLeaderboard,
    state.accessToken,
    state.sessionId,
    state.sessionToken,
  ]);

  const handleConcedeDebate = useCallback(async () => {
    if (!debateMatch || !state.sessionToken || !state.sessionId) return;
    setDebateBusy(true);
    try {
      await client.concedeDebate(state.sessionToken, debateMatch.match_id);
      const updated = await client.getDebateMatchBySession(
        state.sessionToken,
        state.sessionId
      );
      setDebateMatch(updated);
      if (state.accessToken) {
        setDebateProfile(await client.getDebateProfile(state.accessToken));
      }
      void refreshLeaderboard();
    } catch (err) {
      patchState({ statusMessage: classifyApiError(err).message });
    } finally {
      setDebateBusy(false);
    }
  }, [
    client,
    debateMatch,
    patchState,
    refreshLeaderboard,
    state.accessToken,
    state.sessionId,
    state.sessionToken,
  ]);

  const handleChallengeNext = useCallback(async () => {
    if (
      !debateMatch ||
      !state.sessionToken ||
      !state.accessToken ||
      !state.userId
    ) {
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    await roomRef.current.disconnect();
    setMessages([]);
    setDebateMatch(null);
    setDebateRound(1);

    try {
      const res = await runChallengeNextFlow({
        client,
        accessToken: state.accessToken,
        userId: state.userId,
        sessionToken: state.sessionToken,
        matchId: debateMatch.match_id,
        topics: [debateTopic],
        motion: customMotion.trim() || undefined,
        captureFrameB64,
        onProgress: patchState,
        devAdminKey: devAdminKey || undefined,
        signal: controller.signal,
      });
      if (res.debateProfile) setDebateProfile(res.debateProfile);
      if (res.debateMatch) setDebateMatch(res.debateMatch);
      if (res.outcome === "connected" && res.livekit) {
        appendSystemMsg(
          res.debateMatch
            ? `Level-Up Challenge matched vs ${res.debateMatch.opponent_display_name} (Lvl ${res.debateMatch.opponent_starting_level} · ${res.debateMatch.opponent_starting_points} pts)`
            : `Joined debate room ${res.livekit.room_name}`
        );
        await attachLiveKit(
          res.livekit.livekit_url,
          res.livekit.token,
          res.livekit.video_escalated && !res.livekit.peer_blurred
        );
      }
    } catch (err) {
      const classified = classifyApiError(err);
      patchState({
        phase: classified.phase,
        peerBlurred: true,
        statusMessage: classified.message,
      });
    }
  }, [
    appendSystemMsg,
    attachLiveKit,
    captureFrameB64,
    client,
    customMotion,
    debateMatch,
    debateTopic,
    devAdminKey,
    patchState,
    state.accessToken,
    state.sessionToken,
    state.userId,
  ]);

  const handleEscalateVideo = useCallback(async () => {
    if (!state.sessionId || !state.sessionToken) return;
    try {
      const res = await client.escalateVideo(state.sessionToken, state.sessionId);
      patchState({
        videoOptIn: true,
        videoEscalated: res.video_escalated,
        peerBlurred: res.peer_blurred ?? state.peerBlurred,
        statusMessage: res.video_escalated
          ? "Mutual video unlocked — camera active."
          : "Video opt-in sent — waiting for stranger to approve.",
      });
      if (res.video_escalated) {
        await roomRef.current.setCameraAndMicEnabled(camEnabled, micEnabled);
      }
    } catch (err) {
      const classified = classifyApiError(err);
      patchState({ statusMessage: classified.message });
    }
  }, [
    camEnabled,
    client,
    micEnabled,
    patchState,
    state.peerBlurred,
    state.sessionId,
    state.sessionToken,
  ]);

  const handleToggleCam = useCallback(async () => {
    const next = !camEnabled;
    setCamEnabled(next);
    if (state.videoEscalated) {
      await roomRef.current.setCameraAndMicEnabled(next, micEnabled);
    }
  }, [camEnabled, micEnabled, state.videoEscalated]);

  const handleToggleMic = useCallback(async () => {
    const next = !micEnabled;
    setMicEnabled(next);
    if (state.videoEscalated) {
      await roomRef.current.setCameraAndMicEnabled(camEnabled, next);
    }
  }, [camEnabled, micEnabled, state.videoEscalated]);

  const handleSendChat = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const text = draft.trim();
      if (!text) return;
      setDraft("");
      setMessages((prev) => [
        ...prev,
        { id: `${Date.now()}-me`, sender: "me", text, ts: Date.now() },
      ]);
      await roomRef.current.sendChat(text).catch(() => {});
    },
    [draft]
  );

  const handleGrantAge = () => {
    window.localStorage.setItem(AGE_CONSENT_KEY, "granted");
    setDeclinedGate(false);
    setAgeAccepted(true);
  };

  const handleWithdrawAge = async () => {
    await handleStop();
    stopLocalPreview();
    window.localStorage.removeItem(AGE_CONSENT_KEY);
    setAgeAccepted(false);
    setDeclinedGate(true);
  };

  // Symmetrical, dark-pattern-free 18+ & Safety Disclosure Gate (Blueprint §6)
  if (!ageAccepted) {
    return (
      <main className="gate-shell">
        <section className="gate-card" aria-labelledby="age-gate-title">
          <h1 id="age-gate-title">18+ Safety &amp; Privacy Notice</h1>
          <p className="gate-copy">
            This random 1:1 video chat service is strictly for adults aged{" "}
            <strong>18 and older</strong>.
          </p>
          <ul className="gate-list">
            <li>
              <strong>SFU-routed media:</strong> Video and audio pass through our
              server so strangers never receive your IP address.
            </li>
            <li>
              <strong>Automated safety moderation:</strong> An initial snapshot is
              checked behind a blur overlay (known CSAM hash matching and NSFW
              classification) before connecting.
            </li>
            <li>
              <strong>Zero tolerance:</strong> Nudity, harassment, commercial spam,
              and unauthorized recording result in immediate disconnection and bans.
            </li>
          </ul>
          {declinedGate && (
            <p className="gate-declined" role="status">
              Consent declined or withdrawn. No session or camera stream is active.
            </p>
          )}
          <div className="symmetric-actions">
            <button
              type="button"
              className="sym-btn"
              onClick={handleGrantAge}
            >
              I am 18+ &amp; Agree
            </button>
            <button
              type="button"
              className="sym-btn"
              onClick={() => setDeclinedGate(true)}
            >
              Decline &amp; Leave
            </button>
          </div>
        </section>
      </main>
    );
  }

  const unblurred = isRemoteVideoUnblurred(state);
  const busy =
    state.phase === "registering" ||
    state.phase === "checking_gate" ||
    state.phase === "searching" ||
    state.phase === "connecting";

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <strong>
            {appMode === "debate"
              ? "Debate Arena"
              : appMode === "chaperoned"
                ? "Chaperoned Matchmaking"
                : appMode === "messages"
                  ? "Messages"
                  : "Roulette"}
          </strong>
          <span className={`pill pill-${state.phase}`}>{state.phase}</span>
          <div className="mode-switch" role="tablist" aria-label="App mode">
            <button
              type="button"
              role="tab"
              aria-selected={appMode === "roulette"}
              className={appMode === "roulette" ? "tab-btn active" : "tab-btn"}
              onClick={() => setAppMode("roulette")}
            >
              Random Roulette
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={appMode === "debate"}
              className={appMode === "debate" ? "tab-btn active" : "tab-btn"}
              onClick={() => {
                setAppMode("debate");
                void refreshLeaderboard();
              }}
            >
              Debate Arena
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={appMode === "chaperoned"}
              className={appMode === "chaperoned" ? "tab-btn active" : "tab-btn"}
              onClick={() => setAppMode("chaperoned")}
            >
              Chaperoned
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={appMode === "messages"}
              className={appMode === "messages" ? "tab-btn active" : "tab-btn"}
              onClick={() => {
                setMessagingTokenOverride(null);
                setAppMode("messages");
              }}
            >
              Messages
            </button>
          </div>
        </div>
        <div className="top-actions">
          {appMode === "debate" && (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setShowLeaderboard((v) => !v);
                void refreshLeaderboard();
              }}
            >
              Leaderboard
            </button>
          )}
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setShowPrivacy((v) => !v)}
          >
            Privacy &amp; Safety
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => void handleWithdrawAge()}
          >
            Withdraw Consent
          </button>
        </div>
      </header>

      {appMode === "debate" && (
        <section className="ladder-bar" aria-label="Debate ladder status">
          <div className="ladder-stats">
            <strong>
              Level {debateProfile?.level ?? 1} · {debateProfile?.level_name ?? "Novice"}
            </strong>
            <span>{debateProfile?.points ?? 0} pts</span>
            <span>
              {debateProfile
                ? `${debateProfile.wins}W–${debateProfile.losses}L–${debateProfile.draws}D`
                : "0W–0L–0D"}
            </span>
            {debateProfile?.next_level_points != null && (
              <span className="meta-small">
                Next level at {debateProfile.next_level_points} pts
              </span>
            )}
          </div>
          {debateProfile?.challenge_up_active && (
            <span className="pill pill-connected">Challenge Next Level Unlocked!</span>
          )}
        </section>
      )}

      {appMode === "debate" && showLeaderboard && (
        <aside className="leaderboard-panel" aria-label="Debate leaderboard">
          <strong>Top Debaters</strong>
          {leaderboard.length === 0 ? (
            <p className="meta-small">No ranked debates completed yet.</p>
          ) : (
            <ol className="leaderboard-list">
              {leaderboard.map((row) => (
                <li key={row.user_id}>
                  <span>
                    #{row.rank} <strong>{row.display_name}</strong> (Lvl {row.level}{" "}
                    {row.level_name})
                  </span>
                  <span>
                    {row.points} pts · {row.wins}W-{row.losses}L
                  </span>
                </li>
              ))}
            </ol>
          )}
        </aside>
      )}

      {showPrivacy && (
        <aside className="privacy-banner" aria-label="Privacy and safety policy">
          <p>
            <strong>Privacy &amp; Safety:</strong> All calls route through LiveKit
            SFU (peer IPs hidden). Initial join frames are hash-matched and
            moderated behind the blur overlay before unblurring. Withdrawing consent
            above immediately disconnects media and clears local 18+ consent.
          </p>
        </aside>
      )}

      {appMode === "chaperoned" ? (
        <ChaperonePanel
          client={client}
          accessToken={state.accessToken}
          devAdminKey={devAdminKey}
          ensureRegistered={ensureRegistered}
          captureFrameB64={captureFrameB64}
          onOpenConversation={handleOpenConversation}
          onConnectRoom={async (url, tok) => {
            await attachLiveKit(url, tok, false);
          }}
        />
      ) : appMode === "messages" ? (
        <MessagesPanel
          client={client}
          apiBase={apiBase}
          accessToken={state.accessToken}
          userId={state.userId}
          initialConversationId={selectedConversationId}
          tokenOverride={messagingTokenOverride}
          ensureRegistered={ensureRegistered}
        />
      ) : (
      <main className="main-grid">
        <section className="stage-panel">
          <div className={`video-stage ${unblurred ? "unblurred" : "blurred"}`}>
            <video
              ref={remoteVideoRef}
              className="remote-video"
              autoPlay
              playsInline
            />
            <audio ref={remoteAudioRef} autoPlay />

            {!unblurred && (
              <div className="blur-shield" role="status">
                <div className="blur-shield-inner">
                  <span className="blur-title">
                    {state.phase === "review_hold"
                      ? "Held for Safety Review"
                      : state.phase === "blocked"
                        ? "Blocked by Join Gate"
                        : state.phase === "connected"
                          ? "Peer Blurred — Awaiting Verification"
                          : "Blur Shield Active"}
                  </span>
                  <span className="blur-sub">{state.statusMessage}</span>
                </div>
              </div>
            )}

            <div className="local-pip">
              <video
                ref={localVideoRef}
                className="local-video"
                autoPlay
                playsInline
                muted
              />
              <span className="pip-label">
                {cameraReady ? "You" : "Preview off"}
              </span>
            </div>
          </div>

          {cameraError && <p className="hint-warn">{cameraError}</p>}

          <div className="controls-bar">
            <input
              aria-label="Display name"
              className="field"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Display name"
              maxLength={64}
            />
            {appMode === "roulette" ? (
              <input
                aria-label="Topics"
                className="field"
                value={topicsInput}
                onChange={(e) => setTopicsInput(e.target.value)}
                placeholder="Topics (e.g. music,tech)"
              />
            ) : (
              <>
                <select
                  aria-label="Debate topic"
                  className="field"
                  value={debateTopic}
                  onChange={(e) => setDebateTopic(e.target.value)}
                >
                  {DEBATE_TOPICS.map((t) => (
                    <option key={t} value={t}>
                      Topic: {t}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Custom motion"
                  className="field"
                  value={customMotion}
                  onChange={(e) => setCustomMotion(e.target.value)}
                  placeholder="Optional custom motion..."
                  maxLength={240}
                />
              </>
            )}
          </div>

          <div className="action-row">
            {appMode === "roulette" ? (
              <>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={() => void handleSpin()}
                >
                  {busy ? "Spinning..." : "Spin"}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busy || !state.sessionId}
                  onClick={() => void handleNext()}
                >
                  Next
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={() => void handleEnterDebate(false)}
                >
                  {busy ? "Matching..." : "Enter Debate"}
                </button>
                <button
                  type="button"
                  className="btn-accent"
                  disabled={busy}
                  onClick={() => void handleEnterDebate(true)}
                >
                  Challenge Higher Opponent
                </button>
              </>
            )}
            <button
              type="button"
              className="btn-accent"
              disabled={state.phase !== "connected" || state.videoEscalated}
              onClick={() => void handleEscalateVideo()}
            >
              {state.videoEscalated
                ? "Video Active"
                : state.videoOptIn
                  ? "Waiting on Peer..."
                  : "Opt-In Video"}
            </button>
            {state.videoEscalated && (
              <>
                <button type="button" className="btn-ghost" onClick={() => void handleToggleCam()}>
                  {camEnabled ? "Cam On" : "Cam Off"}
                </button>
                <button type="button" className="btn-ghost" onClick={() => void handleToggleMic()}>
                  {micEnabled ? "Mic On" : "Mic Muted"}
                </button>
              </>
            )}
            <button
              type="button"
              className="btn-danger"
              disabled={state.phase === "idle"}
              onClick={() => void handleStop()}
            >
              Stop
            </button>
          </div>
        </section>

        <section className="chat-panel" aria-label={appMode === "debate" ? "Debate podium" : "Session chat"}>
          {appMode === "debate" && debateMatch ? (
            <div className="debate-card">
              <div className="chat-header">
                <span>
                  Side:{" "}
                  <strong className={`side-badge side-${debateMatch.your_side}`}>
                    {debateMatch.your_side.toUpperCase()}
                  </strong>
                </span>
                <span className="meta-small">
                  vs {debateMatch.opponent_display_name} (Lvl{" "}
                  {debateMatch.opponent_starting_level} ·{" "}
                  {debateMatch.opponent_starting_points} pts)
                </span>
              </div>
              <p className="motion-text">
                <strong>Motion:</strong> {debateMatch.motion}
              </p>

              <div className="chat-log">
                {debateMatch.arguments.length === 0 ? (
                  <p className="chat-empty">
                    Submit your Round 1 opening claim, evidence, and rebuttal below.
                  </p>
                ) : (
                  debateMatch.arguments.map((a) => (
                    <div key={a.id} className="arg-item">
                      <span className={`side-badge side-${a.side}`}>
                        {a.side.toUpperCase()} R{a.round_number}
                      </span>{" "}
                      <span>{a.body}</span>
                    </div>
                  ))
                )}
              </div>

              {debateMatch.status === "completed" ? (
                <div className="verdict-box">
                  <strong>
                    {debateMatch.winner_side === "draw"
                      ? "Draw"
                      : debateMatch.you_won
                        ? "Victory!"
                        : "Defeat"}
                    {" · "}PRO {debateMatch.pro_score ?? "-"} vs CON{" "}
                    {debateMatch.con_score ?? "-"} (
                    {debateMatch.your_points_delta >= 0 ? "+" : ""}
                    {debateMatch.your_points_delta} pts)
                  </strong>
                  {debateMatch.judge_feedback.reasoning && (
                    <p className="meta-small">{debateMatch.judge_feedback.reasoning}</p>
                  )}
                  <p className="coaching-note">
                    <strong>Skill Coaching:</strong>{" "}
                    {debateMatch.your_side === "pro"
                      ? debateMatch.judge_feedback.feedback_pro
                      : debateMatch.judge_feedback.feedback_con}
                  </p>
                  {debateMatch.challenge_next_level_unlocked ? (
                    <button
                      type="button"
                      className="btn-accent"
                      onClick={() => void handleChallengeNext()}
                    >
                      Challenge Next Level
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => void handleEnterDebate(false)}
                    >
                      Debate Again
                    </button>
                  )}
                </div>
              ) : (
                <form className="debate-form" onSubmit={(e) => void handleSubmitArgument(e)}>
                  <div className="row-inline">
                    <select
                      aria-label="Debate round"
                      className="field"
                      value={debateRound}
                      onChange={(e) => setDebateRound(Number(e.target.value))}
                    >
                      <option value={1}>Round 1 · Opening</option>
                      <option value={2}>Round 2 · Rebuttal</option>
                      <option value={3}>Round 3 · Closing</option>
                    </select>
                  </div>
                  <textarea
                    className="field arg-textarea"
                    rows={3}
                    value={argumentDraft}
                    onChange={(e) => setArgumentDraft(e.target.value)}
                    placeholder="Present your claim, evidence, and counter-argument..."
                    maxLength={2000}
                  />
                  <div className="action-row">
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={debateBusy || !argumentDraft.trim()}
                    >
                      Submit Argument
                    </button>
                    <button
                      type="button"
                      className="btn-accent"
                      disabled={debateBusy || debateMatch.arguments.length === 0}
                      onClick={() => void handleJudgeDebate()}
                    >
                      Request AI Verdict
                    </button>
                    <button
                      type="button"
                      className="btn-danger"
                      disabled={debateBusy}
                      onClick={() => void handleConcedeDebate()}
                    >
                      Concede
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <>
              <div className="chat-header">
                <span>{appMode === "debate" ? "Debate Podium" : "Chat"}</span>
                <span className="meta-small">
                  Gate: {state.joinGateStatus} · {unblurred ? "Unblurred" : "Blurred"}
                </span>
              </div>
              <div className="chat-log">
                {messages.length === 0 ? (
                  <p className="chat-empty">
                    {appMode === "debate"
                      ? "Pick a topic and click Enter Debate to sharpen your skills and climb the ladder."
                      : state.statusMessage}
                  </p>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={`msg msg-${m.sender}`}>
                      <strong>
                        {m.sender === "me"
                          ? "You"
                          : m.sender === "stranger"
                            ? "Stranger"
                            : "System"}
                        :
                      </strong>{" "}
                      {m.text}
                    </div>
                  ))
                )}
              </div>
              <form className="chat-form" onSubmit={(e) => void handleSendChat(e)}>
                <input
                  className="field"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={
                    state.phase === "connected"
                      ? "Type a message..."
                      : "Spin to start chatting..."
                  }
                  disabled={state.phase !== "connected"}
                />
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={state.phase !== "connected" || !draft.trim()}
                >
                  Send
                </button>
              </form>
            </>
          )}
        </section>
      </main>
      )}
    </div>
  );
}
export default App;
