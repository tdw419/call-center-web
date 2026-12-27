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

export interface ChaperonedEnqueueResponse {
  session_id: string;
  session_token: string;
  state: SessionState;
  matching_mode: "curated_chaperoned";
  initial_mode: "chat" | "audio" | "video";
  join_gate_mode: JoinGateMode;
  join_gate_status: JoinGateStatus;
  peer_blurred: boolean;
  topics: string[];
  intent: string;
}

export interface LobbyCandidate {
  session_id: string;
  user_id: string;
  display_name: string;
  reputation_score: number;
  strike_count: number;
  topics: string[];
  intent: string;
  bio: string;
  join_gate_status: JoinGateStatus;
  ready_to_pair: boolean;
  queued_at: string;
}

export interface ChaperonedMeetingSummary {
  meeting_id: string;
  room_name: string;
  conversation_id: string | null;
  session_a_id?: string;
  session_b_id?: string;
  user_a_id?: string;
  user_b_id?: string;
  user_a_display_name?: string;
  user_b_display_name?: string;
  peer_display_name?: string;
  peer_user_id?: string;
  chaperone_visible: boolean;
  chaperone_display_name?: string;
  chaperone_joined: boolean;
  chaperone_speaking: boolean;
  status: "active" | "paused" | "ended" | "terminated_by_chaperone";
  intro_note: string;
  end_reason: string | null;
}

export interface ConversationMember {
  user_id: string;
  display_name: string;
  member_role: "participant" | "chaperone";
}

export interface PersistentMessage {
  id: string;
  conversation_id: string;
  sender_user_id: string;
  sender_role: "participant" | "chaperone" | "system";
  sender_display_name: string;
  message_type: "text" | "chaperone_notice" | "system";
  body: string;
  client_msg_id: string | null;
  status: "sent" | "delivered" | "read";
  flagged: boolean;
  flagged_reason: string | null;
  redacted: boolean;
  created_at: string;
}

export interface ConversationSummary {
  conversation_id: string;
  kind: "direct" | "chaperoned";
  title: string;
  meeting_id: string | null;
  chaperone_user_id: string | null;
  chaperone_display_name: string | null;
  unread_count: number;
  members: ConversationMember[];
  last_message: PersistentMessage | null;
  last_message_at: string | null;
  created_at: string;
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

  // ---------- Human-Curated Matchmaking & Visible Digital Chaperone ----------

  async enqueueChaperoned(
    accessToken: string,
    params: { topics?: string[]; intent?: string; bio?: string } = {}
  ): Promise<ChaperonedEnqueueResponse> {
    const { data } = await this.request<ChaperonedEnqueueResponse>(
      "/v1/chaperoned/enqueue",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          topics: params.topics ?? [],
          intent: params.intent ?? "honest conversation",
          bio: params.bio ?? "",
        }),
      }
    );
    return data;
  }

  async getChaperoneLobby(chaperoneToken: string): Promise<LobbyCandidate[]> {
    const { data } = await this.request<{ candidates: LobbyCandidate[] }>(
      "/v1/chaperone/lobby",
      { headers: { Authorization: `Bearer ${chaperoneToken}` } }
    );
    return data.candidates;
  }

  async pairChaperoneCandidates(
    chaperoneToken: string,
    params: { sessionAId: string; sessionBId: string; introNote?: string }
  ): Promise<ChaperonedMeetingSummary> {
    const { data } = await this.request<ChaperonedMeetingSummary>(
      "/v1/chaperone/pair",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${chaperoneToken}`,
        },
        body: JSON.stringify({
          session_a_id: params.sessionAId,
          session_b_id: params.sessionBId,
          intro_note:
            params.introNote ||
            "Welcome! Your matchmaker is visibly chaperoning this meeting to keep the conversation clean and honest.",
        }),
      }
    );
    return data;
  }

  async listChaperoneMeetings(
    chaperoneToken: string
  ): Promise<ChaperonedMeetingSummary[]> {
    const { data } = await this.request<{ meetings: ChaperonedMeetingSummary[] }>(
      "/v1/chaperone/meetings",
      { headers: { Authorization: `Bearer ${chaperoneToken}` } }
    );
    return data.meetings;
  }

  async getChaperonedMeetingBySession(
    sessionToken: string,
    sessionId: string
  ): Promise<ChaperonedMeetingSummary> {
    const { data } = await this.request<ChaperonedMeetingSummary>(
      `/v1/chaperoned/meetings/by-session/${sessionId}`,
      { headers: { Authorization: `Bearer ${sessionToken}` } }
    );
    return data;
  }

  async mintChaperoneRoomToken(
    chaperoneToken: string,
    meetingId: string
  ): Promise<{
    livekit_url: string;
    room_name: string;
    token: string;
    hidden: boolean;
    chaperone_visible: boolean;
    chaperone_speaking: boolean;
  }> {
    const { data } = await this.request<{
      livekit_url: string;
      room_name: string;
      token: string;
      hidden: boolean;
      chaperone_visible: boolean;
      chaperone_speaking: boolean;
    }>(`/v1/chaperone/meetings/${meetingId}/token`, {
      method: "POST",
      headers: { Authorization: `Bearer ${chaperoneToken}` },
    });
    return data;
  }

  async chaperoneIntervene(
    chaperoneToken: string,
    meetingId: string,
    params: {
      action:
        | "warn"
        | "toggle_speak"
        | "mute_participant"
        | "unmute_participant"
        | "terminate";
      note?: string;
      enabled?: boolean;
      targetSessionId?: string;
      applyStrike?: boolean;
    }
  ): Promise<{ meeting_id: string; action: string; note: string; room_deleted: boolean }> {
    const { data } = await this.request<{
      meeting_id: string;
      action: string;
      note: string;
      room_deleted: boolean;
    }>(`/v1/chaperone/meetings/${meetingId}/intervene`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chaperoneToken}`,
      },
      body: JSON.stringify({
        action: params.action,
        note: params.note ?? "",
        enabled: params.enabled ?? true,
        target_session_id: params.targetSessionId ?? null,
        apply_strike: params.applyStrike ?? false,
      }),
    });
    return data;
  }

  async issueDevChaperoneToken(
    adminKey: string,
    tenantId = "00000000-0000-0000-0000-000000000001",
    chaperoneId = "44444444-4444-4444-4444-444444444444"
  ): Promise<{ chaperone_token: string; display_name: string; user_id: string }> {
    const { data } = await this.request<{
      chaperone_token: string;
      display_name: string;
      user_id: string;
    }>(`/v1/tenants/${tenantId}/chaperones/${chaperoneId}/token`, {
      method: "POST",
      headers: { "X-Admin-API-Key": adminKey },
    });
    return data;
  }

  // ---------- Persistent SMS / WhatsApp-Style Messaging ----------

  async createDirectConversation(
    accessToken: string,
    peerUserId: string
  ): Promise<{ conversation_id: string; kind: "direct"; title: string; peer_display_name: string }> {
    const { data } = await this.request<{
      conversation_id: string;
      kind: "direct";
      title: string;
      peer_display_name: string;
    }>("/v1/conversations/direct", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ peer_user_id: peerUserId }),
    });
    return data;
  }

  async listConversations(accessToken: string): Promise<ConversationSummary[]> {
    const { data } = await this.request<{ conversations: ConversationSummary[] }>(
      "/v1/conversations",
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    return data.conversations;
  }

  async listMessages(
    accessToken: string,
    conversationId: string,
    limit = 100
  ): Promise<PersistentMessage[]> {
    const { data } = await this.request<{ messages: PersistentMessage[] }>(
      `/v1/conversations/${conversationId}/messages?limit=${limit}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    return data.messages;
  }

  async sendMessage(
    accessToken: string,
    conversationId: string,
    body: string,
    clientMsgId?: string
  ): Promise<PersistentMessage> {
    const { data } = await this.request<PersistentMessage>(
      `/v1/conversations/${conversationId}/messages`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ body, client_msg_id: clientMsgId ?? null }),
      }
    );
    return data;
  }

  async markConversationRead(
    accessToken: string,
    conversationId: string,
    upToMessageId?: string
  ): Promise<{ conversation_id: string; marked_read: number }> {
    const { data } = await this.request<{ conversation_id: string; marked_read: number }>(
      `/v1/conversations/${conversationId}/read`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ up_to_message_id: upToMessageId ?? null }),
      }
    );
    return data;
  }

  async moderateMessage(
    chaperoneToken: string,
    conversationId: string,
    messageId: string,
    reason: string,
    redact = true
  ): Promise<PersistentMessage> {
    const { data } = await this.request<PersistentMessage>(
      `/v1/conversations/${conversationId}/messages/${messageId}/moderate`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${chaperoneToken}`,
        },
        body: JSON.stringify({ reason, redact }),
      }
    );
    return data;
  }
}
