export type JoinGateMode = "disabled" | "pre_match" | "blur_overlay";
export type JoinGateStatus =
  | "not_required"
  | "pending"
  | "passed"
  | "review"
  | "rejected";
export type SessionState =
  | "queued"
  | "matched"
  | "connecting"
  | "active"
  | "ended"
  | "abandoned";

export interface PublicRegisterResponse {
  user_id: string;
  tenant_id: string;
  reputation_score: number;
  access_token: string;
}

export interface PublicEnqueueResponse {
  session_id: string;
  session_token: string;
  state: SessionState;
  initial_mode: "chat" | "audio" | "video";
  join_gate_mode: JoinGateMode;
  join_gate_status: JoinGateStatus;
  peer_blurred: boolean;
  topics: string[];
}

export interface JoinGateResponse {
  check_id: string;
  decision: "pass" | "review";
  join_gate_status: JoinGateStatus;
  peer_blurred: boolean;
  waiting_for_peer: boolean;
  provider: string;
  nsfw_score: number;
  violence_score: number;
  labels: string[];
  upgraded_identities: string[];
  incident_id?: string;
}

export interface SessionInfoResponse {
  id: string;
  state: SessionState;
  room_name: string | null;
  matching_mode: "asymmetric_agent" | "symmetric_random";
  initial_mode: "chat" | "audio" | "video";
  join_gate_mode: JoinGateMode;
  join_gate_status: JoinGateStatus;
  join_gate_checked_at: string | null;
  peer_blurred: boolean;
  video_opt_in: boolean;
  video_escalated: boolean;
  joined_participants: string[];
  topics: string[];
}

export interface LiveKitTokenResponse {
  livekit_url: string;
  room_name: string;
  token: string;
  initial_mode: "chat" | "audio" | "video";
  video_escalated: boolean;
  join_gate_status: JoinGateStatus;
  peer_blurred: boolean;
}

export interface EscalateVideoResponse {
  video_escalated: boolean;
  waiting_for_peer: boolean;
  peer_blurred?: boolean;
  upgraded_identities: string[];
}

export interface NextMatchResponse {
  new_session_id: string;
  session_token: string;
  state: SessionState;
  join_gate_mode: JoinGateMode;
  join_gate_status: JoinGateStatus;
  peer_blurred: boolean;
}

export interface DebateProfile {
  user_id: string;
  points: number;
  level: number;
  level_name: string;
  next_level_points: number | null;
  wins: number;
  losses: number;
  draws: number;
  win_streak: number;
  best_streak: number;
  challenge_up_active: boolean;
  last_opponent_points: number | null;
}

export interface DebateLeaderboardEntry {
  rank: number;
  user_id: string;
  display_name: string;
  points: number;
  level: number;
  level_name: string;
  wins: number;
  losses: number;
  draws: number;
  win_streak: number;
  best_streak: number;
}

export interface DebateEnqueueResponse {
  session_id: string;
  session_token: string;
  state: SessionState;
  initial_mode: "chat" | "audio" | "video";
  join_gate_mode: JoinGateMode;
  join_gate_status: JoinGateStatus;
  peer_blurred: boolean;
  challenge_up: boolean;
  topics: string[];
  profile: DebateProfile;
}

export interface DebateArgument {
  id: string;
  side: "pro" | "con";
  round_number: number;
  body: string;
  created_at: string;
}

export interface DebateMatchInfo {
  match_id: string;
  room_name: string;
  status: "active" | "judging" | "completed" | "abandoned";
  topic: string;
  motion: string;
  max_rounds: number;
  your_side: "pro" | "con";
  pro_session_id: string;
  con_session_id: string;
  your_starting_points: number;
  your_starting_level: number;
  opponent_display_name: string;
  opponent_starting_points: number;
  opponent_starting_level: number;
  opponent_starting_level_name: string;
  winner_side: "pro" | "con" | "draw" | null;
  you_won: boolean;
  resolution_type: "concession" | "ai_judge" | "draw" | null;
  pro_score: number | null;
  con_score: number | null;
  pro_points_delta: number;
  con_points_delta: number;
  your_points_delta: number;
  judge_provider: string | null;
  judge_feedback: {
    rubric?: Record<string, Record<string, number>>;
    feedback_pro?: string;
    feedback_con?: string;
    reasoning?: string;
  };
  challenge_next_level_unlocked: boolean;
  arguments: DebateArgument[];
}

export interface DebateSettlement {
  match_id: string;
  status: "completed";
  winner_side: "pro" | "con" | "draw";
  winner_user_id: string | null;
  resolution_type: "concession" | "ai_judge" | "draw";
  pro_score: number | null;
  con_score: number | null;
  pro_points_delta: number;
  con_points_delta: number;
  pro_points: number;
  con_points: number;
  pro_level: number;
  pro_level_name: string;
  con_level: number;
  con_level_name: string;
  challenge_next_level_unlocked: boolean;
  judge_provider: string | null;
  judge_feedback: {
    rubric?: Record<string, Record<string, number>>;
    feedback_pro?: string;
    feedback_con?: string;
    reasoning?: string;
  };
}

export interface ChallengeNextResponse {
  new_session_id: string;
  session_token: string;
  state: SessionState;
  join_gate_mode: JoinGateMode;
  join_gate_status: JoinGateStatus;
  peer_blurred: boolean;
  challenge_up: boolean;
  topics: string[];
  profile: DebateProfile;
}

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(`HTTP ${status}: ${detail}`);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

const DEVICE_TOKEN_KEY = "cc_device_token_v1";

export function getOrCreateDeviceToken(storage: Storage = window.localStorage): string {
  const existing = storage.getItem(DEVICE_TOKEN_KEY);
  if (existing && existing.length >= 16) return existing;
  const bytes = new Uint8Array(24);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const token =
    "web-" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  storage.setItem(DEVICE_TOKEN_KEY, token);
  return token;
}

export class CallCenterClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(baseUrl = "", fetchImpl: typeof fetch = fetch) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.fetchImpl = fetchImpl;
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
    acceptStatuses: number[] = [200]
  ): Promise<{ status: number; data: T }> {
    const resp = await this.fetchImpl(`${this.baseUrl}${path}`, init);
    const body = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!acceptStatuses.includes(resp.status)) {
      const detail =
        typeof body.detail === "string"
          ? body.detail
          : `Request failed (${resp.status})`;
      throw new ApiError(resp.status, detail);
    }
    return { status: resp.status, data: body as unknown as T };
  }

  async registerPublic(params: {
    deviceToken: string;
    displayName: string;
    ageVerified18: boolean;
  }): Promise<PublicRegisterResponse> {
    const { data } = await this.request<PublicRegisterResponse>(
      "/v1/public/register",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device_token: params.deviceToken,
          display_name: params.displayName,
          age_verified_18: params.ageVerified18,
        }),
      }
    );
    return data;
  }

  async enqueuePublic(
    accessToken: string,
    params: { queueName?: string; topics?: string[] } = {}
  ): Promise<PublicEnqueueResponse> {
    const { data } = await this.request<PublicEnqueueResponse>(
      "/v1/public/enqueue",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          queue_name: params.queueName ?? "public-random",
          topics: params.topics ?? [],
        }),
      }
    );
    return data;
  }

  async submitJoinGate(
    sessionToken: string,
    sessionId: string,
    frameB64: string,
    contentType: "image/png" | "image/jpeg" | "image/webp" = "image/png"
  ): Promise<{ status: number; data: JoinGateResponse }> {
    return this.request<JoinGateResponse>(
      `/v1/sessions/${sessionId}/join-gate`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          frame_b64: frameB64,
          content_type: contentType,
        }),
      },
      [200, 202]
    );
  }

  async getSession(
    sessionToken: string,
    sessionId: string
  ): Promise<SessionInfoResponse> {
    const { data } = await this.request<SessionInfoResponse>(
      `/v1/sessions/${sessionId}`,
      {
        headers: { Authorization: `Bearer ${sessionToken}` },
      }
    );
    return data;
  }

  async mintLiveKitToken(
    sessionToken: string,
    sessionId: string
  ): Promise<LiveKitTokenResponse> {
    const { data } = await this.request<LiveKitTokenResponse>(
      `/v1/sessions/${sessionId}/token`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionToken}` },
      }
    );
    return data;
  }

  async escalateVideo(
    sessionToken: string,
    sessionId: string
  ): Promise<EscalateVideoResponse> {
    const { data } = await this.request<EscalateVideoResponse>(
      `/v1/sessions/${sessionId}/escalate-video`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionToken}` },
      }
    );
    return data;
  }

  async nextMatch(
    sessionToken: string,
    sessionId: string
  ): Promise<NextMatchResponse> {
    const { data } = await this.request<NextMatchResponse>(
      `/v1/sessions/${sessionId}/next`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionToken}` },
      }
    );
    return data;
  }

  async blockUser(
    accessToken: string,
    params: {
      blockedUserId: string;
      scope?: "global" | "tenant";
      reason?: string;
      reportAbuse?: boolean;
    }
  ): Promise<{ blocked: boolean; scope: string }> {
    const { data } = await this.request<{ blocked: boolean; scope: string }>(
      "/v1/users/block",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          blocked_user_id: params.blockedUserId,
          scope: params.scope ?? "global",
          reason: params.reason ?? "user_report",
          report_abuse: params.reportAbuse ?? true,
        }),
      }
    );
    return data;
  }

  async devAdminTick(adminKey: string): Promise<void> {
    await this.request(
      "/v1/admin/tick",
      {
        method: "POST",
        headers: { "X-Admin-API-Key": adminKey },
      },
      [200]
    );
  }

  // ---------- Ranked 1:1 Debate Arena & Ladder ----------

  async getDebateProfile(accessToken: string): Promise<DebateProfile> {
    const { data } = await this.request<DebateProfile>("/v1/debate/profile", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    return data;
  }

  async getDebateLeaderboard(limit = 20): Promise<DebateLeaderboardEntry[]> {
    const { data } = await this.request<{ leaderboard: DebateLeaderboardEntry[] }>(
      `/v1/debate/leaderboard?limit=${limit}`
    );
    return data.leaderboard;
  }

  async enqueueDebate(
    accessToken: string,
    params: { topics?: string[]; motion?: string; challengeHigher?: boolean } = {}
  ): Promise<DebateEnqueueResponse> {
    const { data } = await this.request<DebateEnqueueResponse>(
      "/v1/debate/enqueue",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          topics: params.topics ?? ["technology"],
          motion: params.motion || null,
          challenge_higher: params.challengeHigher ?? false,
        }),
      }
    );
    return data;
  }

  async getDebateMatchBySession(
    sessionToken: string,
    sessionId: string
  ): Promise<DebateMatchInfo> {
    const { data } = await this.request<DebateMatchInfo>(
      `/v1/debate/matches/by-session/${sessionId}`,
      {
        headers: { Authorization: `Bearer ${sessionToken}` },
      }
    );
    return data;
  }

  async submitDebateArgument(
    sessionToken: string,
    matchId: string,
    roundNumber: number,
    body: string
  ): Promise<{ argument_id: string; side: "pro" | "con"; round_number: number; body: string }> {
    const { data } = await this.request<{
      argument_id: string;
      side: "pro" | "con";
      round_number: number;
      body: string;
    }>(`/v1/debate/matches/${matchId}/arguments`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionToken}`,
      },
      body: JSON.stringify({ round_number: roundNumber, body }),
    });
    return data;
  }

  async concedeDebate(
    sessionToken: string,
    matchId: string
  ): Promise<DebateSettlement> {
    const { data } = await this.request<DebateSettlement>(
      `/v1/debate/matches/${matchId}/concede`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionToken}` },
      }
    );
    return data;
  }

  async judgeDebate(
    sessionToken: string,
    matchId: string
  ): Promise<DebateSettlement> {
    const { data } = await this.request<DebateSettlement>(
      `/v1/debate/matches/${matchId}/judge`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionToken}` },
      }
    );
    return data;
  }

  async challengeNextLevel(
    sessionToken: string,
    matchId: string,
    params: { topics?: string[]; motion?: string } = {}
  ): Promise<ChallengeNextResponse> {
    const { data } = await this.request<ChallengeNextResponse>(
      `/v1/debate/matches/${matchId}/challenge-next`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          topics: params.topics ?? null,
          motion: params.motion || null,
        }),
      }
    );
    return data;
  }
}
