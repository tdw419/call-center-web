import {
  ApiError,
  CallCenterClient,
  DebateMatchInfo,
  DebateProfile,
  JoinGateMode,
  JoinGateStatus,
  LiveKitTokenResponse,
  SessionInfoResponse,
  SessionState,
} from "../api/client";

export type RoulettePhase =
  | "idle"
  | "registering"
  | "checking_gate"
  | "review_hold"
  | "searching"
  | "connecting"
  | "connected"
  | "blocked"
  | "rate_limited"
  | "error";

export interface RouletteSnapshotState {
  phase: RoulettePhase;
  userId: string | null;
  accessToken: string | null;
  sessionId: string | null;
  sessionToken: string | null;
  roomName: string | null;
  sessionState: SessionState | null;
  joinGateMode: JoinGateMode;
  joinGateStatus: JoinGateStatus;
  peerBlurred: boolean;
  videoOptIn: boolean;
  videoEscalated: boolean;
  statusMessage: string;
}

export const INITIAL_ROULETTE_STATE: RouletteSnapshotState = {
  phase: "idle",
  userId: null,
  accessToken: null,
  sessionId: null,
  sessionToken: null,
  roomName: null,
  sessionState: null,
  joinGateMode: "pre_match",
  joinGateStatus: "pending",
  peerBlurred: true,
  videoOptIn: false,
  videoEscalated: false,
  statusMessage: "Ready to spin.",
};

const JOINABLE_STATES = new Set<SessionState>(["matched", "connecting", "active"]);

/**
 * Safety invariant (Blueprint §4):
 * Remote peer video MUST stay blurred unless connected AND join gate passed AND
 * server explicitly reports peer_blurred === false.
 */
export function isRemoteVideoUnblurred(state: {
  phase: RoulettePhase;
  joinGateMode: JoinGateMode;
  joinGateStatus: JoinGateStatus;
  peerBlurred: boolean;
}): boolean {
  if (state.phase !== "connected") return false;
  if (state.joinGateMode === "disabled") return !state.peerBlurred;
  return state.joinGateStatus === "passed" && state.peerBlurred === false;
}

export interface SpinOptions {
  client: CallCenterClient;
  deviceToken: string;
  displayName: string;
  topics: string[];
  captureFrameB64: () => Promise<string>;
  onProgress: (patch: Partial<RouletteSnapshotState>) => void;
  existingAccessToken?: string | null;
  existingUserId?: string | null;
  devAdminKey?: string;
  pollIntervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface SpinResult {
  outcome: "connected" | "review_hold" | "timeout" | "cancelled";
  accessToken: string;
  userId: string;
  sessionId: string;
  sessionToken: string;
  livekit?: LiveKitTokenResponse;
  sessionInfo?: SessionInfoResponse;
  debateMatch?: DebateMatchInfo;
  debateProfile?: DebateProfile;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true }
    );
  });
}

async function clearGateAndPoll(params: {
  client: CallCenterClient;
  accessToken: string;
  userId: string;
  sessionId: string;
  sessionToken: string;
  joinGateMode: JoinGateMode;
  captureFrameB64: () => Promise<string>;
  onProgress: (patch: Partial<RouletteSnapshotState>) => void;
  devAdminKey?: string;
  pollIntervalMs: number;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<SpinResult> {
  const {
    client,
    accessToken,
    userId,
    sessionId,
    sessionToken,
    joinGateMode,
    captureFrameB64,
    onProgress,
    devAdminKey,
    pollIntervalMs,
    timeoutMs,
    signal,
  } = params;

  if (joinGateMode !== "disabled") {
    onProgress({
      phase: "checking_gate",
      peerBlurred: true,
      statusMessage: "Running safety join-gate check...",
    });
    const frameB64 = await captureFrameB64();
    const gateResp = await client.submitJoinGate(sessionToken, sessionId, frameB64);

    if (gateResp.status === 202 || gateResp.data.join_gate_status === "review") {
      onProgress({
        phase: "review_hold",
        joinGateStatus: "review",
        peerBlurred: true,
        statusMessage:
          "Held for safety review — video remains blurred until cleared.",
      });
      return {
        outcome: "review_hold",
        accessToken,
        userId,
        sessionId,
        sessionToken,
      };
    }

    onProgress({
      joinGateStatus: gateResp.data.join_gate_status,
      peerBlurred: gateResp.data.peer_blurred,
    });
  }

  onProgress({
    phase: "searching",
    statusMessage: "Looking for a stranger...",
  });

  const deadline = Date.now() + timeoutMs;
  let info: SessionInfoResponse | null = null;

  while (Date.now() < deadline) {
    if (signal?.aborted) {
      return { outcome: "cancelled", accessToken, userId, sessionId, sessionToken };
    }
    if (devAdminKey) {
      await client.devAdminTick(devAdminKey).catch(() => {});
    }
    info = await client.getSession(sessionToken, sessionId);
    onProgress({
      sessionState: info.state,
      roomName: info.room_name,
      joinGateStatus: info.join_gate_status,
      peerBlurred: info.peer_blurred,
      videoOptIn: info.video_opt_in,
      videoEscalated: info.video_escalated,
    });
    if (JOINABLE_STATES.has(info.state) && info.room_name) {
      break;
    }
    try {
      await sleep(pollIntervalMs, signal);
    } catch {
      return { outcome: "cancelled", accessToken, userId, sessionId, sessionToken };
    }
  }

  if (!info || !JOINABLE_STATES.has(info.state) || !info.room_name) {
    onProgress({
      phase: "idle",
      statusMessage: "No partner matched yet — try spinning again.",
    });
    return { outcome: "timeout", accessToken, userId, sessionId, sessionToken };
  }

  onProgress({
    phase: "connecting",
    roomName: info.room_name,
    statusMessage: "Connecting to SFU room...",
  });
  const livekit = await client.mintLiveKitToken(sessionToken, sessionId);
  onProgress({
    phase: "connected",
    roomName: livekit.room_name,
    joinGateStatus: livekit.join_gate_status,
    peerBlurred: livekit.peer_blurred,
    videoEscalated: livekit.video_escalated,
    statusMessage: livekit.peer_blurred
      ? "Connected behind blur overlay (waiting for peer check)."
      : "Connected — verified clear.",
  });

  return {
    outcome: "connected",
    accessToken,
    userId,
    sessionId,
    sessionToken,
    livekit,
    sessionInfo: info,
  };
}

export async function runSpinFlow(opts: SpinOptions): Promise<SpinResult> {
  let accessToken = opts.existingAccessToken ?? null;
  let userId = opts.existingUserId ?? null;

  if (!accessToken || !userId) {
    opts.onProgress({
      phase: "registering",
      statusMessage: "Verifying 18+ session...",
    });
    const reg = await opts.client.registerPublic({
      deviceToken: opts.deviceToken,
      displayName: opts.displayName,
      ageVerified18: true,
    });
    accessToken = reg.access_token;
    userId = reg.user_id;
    opts.onProgress({ accessToken, userId });
  }

  const enq = await opts.client.enqueuePublic(accessToken, {
    queueName: "public-random",
    topics: opts.topics,
  });

  opts.onProgress({
    sessionId: enq.session_id,
    sessionToken: enq.session_token,
    sessionState: enq.state,
    joinGateMode: enq.join_gate_mode,
    joinGateStatus: enq.join_gate_status,
    peerBlurred: enq.peer_blurred,
    videoOptIn: false,
    videoEscalated: false,
    roomName: null,
  });

  return clearGateAndPoll({
    client: opts.client,
    accessToken,
    userId,
    sessionId: enq.session_id,
    sessionToken: enq.session_token,
    joinGateMode: enq.join_gate_mode,
    captureFrameB64: opts.captureFrameB64,
    onProgress: opts.onProgress,
    devAdminKey: opts.devAdminKey,
    pollIntervalMs: opts.pollIntervalMs ?? 500,
    timeoutMs: opts.timeoutMs ?? 30_000,
    signal: opts.signal,
  });
}

export async function runNextFlow(params: {
  client: CallCenterClient;
  accessToken: string;
  userId: string;
  sessionId: string;
  sessionToken: string;
  captureFrameB64: () => Promise<string>;
  onProgress: (patch: Partial<RouletteSnapshotState>) => void;
  devAdminKey?: string;
  pollIntervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<SpinResult> {
  const nxt = await params.client.nextMatch(params.sessionToken, params.sessionId);
  params.onProgress({
    sessionId: nxt.new_session_id,
    sessionToken: nxt.session_token,
    sessionState: nxt.state,
    joinGateMode: nxt.join_gate_mode,
    joinGateStatus: nxt.join_gate_status,
    peerBlurred: nxt.peer_blurred,
    videoOptIn: false,
    videoEscalated: false,
    roomName: null,
  });

  return clearGateAndPoll({
    client: params.client,
    accessToken: params.accessToken,
    userId: params.userId,
    sessionId: nxt.new_session_id,
    sessionToken: nxt.session_token,
    joinGateMode: nxt.join_gate_mode,
    captureFrameB64: params.captureFrameB64,
    onProgress: params.onProgress,
    devAdminKey: params.devAdminKey,
    pollIntervalMs: params.pollIntervalMs ?? 500,
    timeoutMs: params.timeoutMs ?? 30_000,
    signal: params.signal,
  });
}

export async function runDebateSpinFlow(
  opts: SpinOptions & { motion?: string; challengeHigher?: boolean }
): Promise<SpinResult> {
  let accessToken = opts.existingAccessToken ?? null;
  let userId = opts.existingUserId ?? null;

  if (!accessToken || !userId) {
    opts.onProgress({
      phase: "registering",
      statusMessage: "Verifying 18+ debate profile...",
    });
    const reg = await opts.client.registerPublic({
      deviceToken: opts.deviceToken,
      displayName: opts.displayName,
      ageVerified18: true,
    });
    accessToken = reg.access_token;
    userId = reg.user_id;
    opts.onProgress({ accessToken, userId });
  }

  const enq = await opts.client.enqueueDebate(accessToken, {
    topics: opts.topics,
    motion: opts.motion,
    challengeHigher: opts.challengeHigher,
  });

  opts.onProgress({
    sessionId: enq.session_id,
    sessionToken: enq.session_token,
    sessionState: enq.state,
    joinGateMode: enq.join_gate_mode,
    joinGateStatus: enq.join_gate_status,
    peerBlurred: enq.peer_blurred,
    videoOptIn: false,
    videoEscalated: false,
    roomName: null,
  });

  const spin = await clearGateAndPoll({
    client: opts.client,
    accessToken,
    userId,
    sessionId: enq.session_id,
    sessionToken: enq.session_token,
    joinGateMode: enq.join_gate_mode,
    captureFrameB64: opts.captureFrameB64,
    onProgress: opts.onProgress,
    devAdminKey: opts.devAdminKey,
    pollIntervalMs: opts.pollIntervalMs ?? 500,
    timeoutMs: opts.timeoutMs ?? 30_000,
    signal: opts.signal,
  });

  if (spin.outcome === "connected") {
    const debateMatch = await opts.client.getDebateMatchBySession(
      enq.session_token,
      enq.session_id
    );
    return { ...spin, debateMatch, debateProfile: enq.profile };
  }
  return { ...spin, debateProfile: enq.profile };
}

export async function runChallengeNextFlow(params: {
  client: CallCenterClient;
  accessToken: string;
  userId: string;
  sessionToken: string;
  matchId: string;
  topics?: string[];
  motion?: string;
  captureFrameB64: () => Promise<string>;
  onProgress: (patch: Partial<RouletteSnapshotState>) => void;
  devAdminKey?: string;
  pollIntervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<SpinResult> {
  const nxt = await params.client.challengeNextLevel(
    params.sessionToken,
    params.matchId,
    { topics: params.topics, motion: params.motion }
  );

  params.onProgress({
    sessionId: nxt.new_session_id,
    sessionToken: nxt.session_token,
    sessionState: nxt.state,
    joinGateMode: nxt.join_gate_mode,
    joinGateStatus: nxt.join_gate_status,
    peerBlurred: nxt.peer_blurred,
    videoOptIn: false,
    videoEscalated: false,
    roomName: null,
  });

  const spin = await clearGateAndPoll({
    client: params.client,
    accessToken: params.accessToken,
    userId: params.userId,
    sessionId: nxt.new_session_id,
    sessionToken: nxt.session_token,
    joinGateMode: nxt.join_gate_mode,
    captureFrameB64: params.captureFrameB64,
    onProgress: params.onProgress,
    devAdminKey: params.devAdminKey,
    pollIntervalMs: params.pollIntervalMs ?? 500,
    timeoutMs: params.timeoutMs ?? 30_000,
    signal: params.signal,
  });

  if (spin.outcome === "connected") {
    const debateMatch = await params.client.getDebateMatchBySession(
      nxt.session_token,
      nxt.new_session_id
    );
    return { ...spin, debateMatch, debateProfile: nxt.profile };
  }
  return { ...spin, debateProfile: nxt.profile };
}

export function classifyApiError(err: unknown): {
  phase: RoulettePhase;
  message: string;
} {
  if (err instanceof ApiError) {
    if (err.status === 429) {
      return { phase: "rate_limited", message: err.detail };
    }
    if (err.status === 403) {
      return { phase: "blocked", message: err.detail };
    }
    return { phase: "error", message: err.detail };
  }
  return {
    phase: "error",
    message: err instanceof Error ? err.message : "Unexpected error",
  };
}
