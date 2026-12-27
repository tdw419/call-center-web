import { describe, expect, it } from "vitest";
import { CallCenterClient } from "../api/client";
import {
  INITIAL_ROULETTE_STATE,
  RouletteSnapshotState,
  runChallengeNextFlow,
  runDebateSpinFlow,
} from "../state/rouletteMachine";

function jsonResp(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("call_center_web Debate Arena & Ladder flows", () => {
  it("runs debate spin flow and loads assigned motion, side, and opponent rank", async () => {
    const calls: string[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);

      if (url.endsWith("/v1/public/register")) {
        return jsonResp(200, {
          user_id: "u-deb-1",
          tenant_id: "t-pub",
          reputation_score: 100,
          access_token: "acc-deb-1",
        });
      }
      if (url.endsWith("/v1/debate/enqueue")) {
        return jsonResp(200, {
          session_id: "s-deb-1",
          session_token: "tok-deb-1",
          state: "queued",
          initial_mode: "chat",
          join_gate_mode: "pre_match",
          join_gate_status: "pending",
          peer_blurred: true,
          challenge_up: false,
          topics: ["technology"],
          profile: {
            user_id: "u-deb-1",
            points: 0,
            level: 1,
            level_name: "Novice",
            next_level_points: 100,
            wins: 0,
            losses: 0,
            draws: 0,
            win_streak: 0,
            best_streak: 0,
            challenge_up_active: false,
            last_opponent_points: null,
          },
        });
      }
      if (url.endsWith("/v1/sessions/s-deb-1/join-gate")) {
        return jsonResp(200, {
          check_id: "chk-d1",
          decision: "pass",
          join_gate_status: "passed",
          peer_blurred: true,
          waiting_for_peer: false,
          provider: "stub",
          nsfw_score: 0.01,
          violence_score: 0.01,
          labels: [],
          upgraded_identities: [],
        });
      }
      if (url.endsWith("/v1/sessions/s-deb-1")) {
        return jsonResp(200, {
          id: "s-deb-1",
          state: "matched",
          room_name: "room-deb-1",
          matching_mode: "symmetric_random",
          initial_mode: "chat",
          join_gate_mode: "pre_match",
          join_gate_status: "passed",
          join_gate_checked_at: "2026-12-26T00:00:00Z",
          peer_blurred: false,
          video_opt_in: false,
          video_escalated: false,
          joined_participants: [],
          topics: ["technology"],
        });
      }
      if (url.endsWith("/v1/sessions/s-deb-1/token")) {
        return jsonResp(200, {
          livekit_url: "ws://localhost:7880",
          room_name: "room-deb-1",
          token: "lk-deb-jwt-1",
          initial_mode: "chat",
          video_escalated: false,
          join_gate_status: "passed",
          peer_blurred: false,
        });
      }
      if (url.endsWith("/v1/debate/matches/by-session/s-deb-1")) {
        return jsonResp(200, {
          match_id: "m-1",
          room_name: "room-deb-1",
          status: "active",
          topic: "technology",
          motion: "Frontier AI models should be open-weight by default.",
          max_rounds: 3,
          your_side: "pro",
          pro_session_id: "s-deb-1",
          con_session_id: "s-deb-2",
          your_starting_points: 0,
          your_starting_level: 1,
          opponent_display_name: "Bob",
          opponent_starting_points: 10,
          opponent_starting_level: 1,
          opponent_starting_level_name: "Novice",
          winner_side: null,
          you_won: false,
          resolution_type: null,
          pro_score: null,
          con_score: null,
          pro_points_delta: 0,
          con_points_delta: 0,
          your_points_delta: 0,
          judge_provider: null,
          judge_feedback: {},
          challenge_next_level_unlocked: false,
          arguments: [],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const client = new CallCenterClient("", fakeFetch);
    let state: RouletteSnapshotState = { ...INITIAL_ROULETTE_STATE };

    const res = await runDebateSpinFlow({
      client,
      deviceToken: "web-debate-token-001",
      displayName: "Alice",
      topics: ["technology"],
      captureFrameB64: async () => "iVBORw0KGgo=",
      onProgress: (patch) => {
        state = { ...state, ...patch };
      },
      pollIntervalMs: 5,
    });

    expect(res.outcome).toBe("connected");
    expect(res.debateMatch?.match_id).toBe("m-1");
    expect(res.debateMatch?.your_side).toBe("pro");
    expect(state.phase).toBe("connected");
    expect(calls).toEqual([
      "/v1/public/register",
      "/v1/debate/enqueue",
      "/v1/sessions/s-deb-1/join-gate",
      "/v1/sessions/s-deb-1",
      "/v1/sessions/s-deb-1/token",
      "/v1/debate/matches/by-session/s-deb-1",
    ]);
  });

  it("runs Challenge Next Level flow after winning to pair against a higher-ranked opponent", async () => {
    const calls: string[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);

      if (url.endsWith("/v1/debate/matches/m-1/challenge-next")) {
        return jsonResp(200, {
          new_session_id: "s-deb-climb",
          session_token: "tok-deb-climb",
          state: "queued",
          join_gate_mode: "pre_match",
          join_gate_status: "pending",
          peer_blurred: true,
          challenge_up: true,
          topics: ["technology"],
          profile: {
            user_id: "u-deb-1",
            points: 25,
            level: 1,
            level_name: "Novice",
            next_level_points: 100,
            wins: 1,
            losses: 0,
            draws: 0,
            win_streak: 1,
            best_streak: 1,
            challenge_up_active: true,
            last_opponent_points: 0,
          },
        });
      }
      if (url.endsWith("/v1/sessions/s-deb-climb/join-gate")) {
        return jsonResp(200, {
          check_id: "chk-climb",
          decision: "pass",
          join_gate_status: "passed",
          peer_blurred: true,
          waiting_for_peer: false,
          provider: "stub",
          nsfw_score: 0.01,
          violence_score: 0.01,
          labels: [],
          upgraded_identities: [],
        });
      }
      if (url.endsWith("/v1/sessions/s-deb-climb")) {
        return jsonResp(200, {
          id: "s-deb-climb",
          state: "matched",
          room_name: "room-deb-lvl2",
          matching_mode: "symmetric_random",
          initial_mode: "chat",
          join_gate_mode: "pre_match",
          join_gate_status: "passed",
          join_gate_checked_at: "2026-12-26T00:00:00Z",
          peer_blurred: false,
          video_opt_in: false,
          video_escalated: false,
          joined_participants: [],
          topics: ["technology"],
        });
      }
      if (url.endsWith("/v1/sessions/s-deb-climb/token")) {
        return jsonResp(200, {
          livekit_url: "ws://localhost:7880",
          room_name: "room-deb-lvl2",
          token: "lk-deb-jwt-lvl2",
          initial_mode: "chat",
          video_escalated: false,
          join_gate_status: "passed",
          peer_blurred: false,
        });
      }
      if (url.endsWith("/v1/debate/matches/by-session/s-deb-climb")) {
        return jsonResp(200, {
          match_id: "m-2",
          room_name: "room-deb-lvl2",
          status: "active",
          topic: "technology",
          motion: "Autonomous vehicles will save more lives than they endanger.",
          max_rounds: 3,
          your_side: "pro",
          pro_session_id: "s-deb-climb",
          con_session_id: "s-contender",
          your_starting_points: 25,
          your_starting_level: 1,
          opponent_display_name: "Contender",
          opponent_starting_points: 120,
          opponent_starting_level: 2,
          opponent_starting_level_name: "Contender",
          winner_side: null,
          you_won: false,
          resolution_type: null,
          pro_score: null,
          con_score: null,
          pro_points_delta: 0,
          con_points_delta: 0,
          your_points_delta: 0,
          judge_provider: null,
          judge_feedback: {},
          challenge_next_level_unlocked: false,
          arguments: [],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const client = new CallCenterClient("", fakeFetch);
    const res = await runChallengeNextFlow({
      client,
      accessToken: "acc-deb-1",
      userId: "u-deb-1",
      sessionToken: "tok-deb-1",
      matchId: "m-1",
      topics: ["technology"],
      captureFrameB64: async () => "iVBORw0KGgo=",
      onProgress: () => {},
      pollIntervalMs: 5,
    });

    expect(res.outcome).toBe("connected");
    expect(res.debateMatch?.match_id).toBe("m-2");
    expect(res.debateMatch?.opponent_starting_level).toBe(2);
    expect(res.debateMatch?.opponent_starting_points).toBe(120);
    expect(calls).toEqual([
      "/v1/debate/matches/m-1/challenge-next",
      "/v1/sessions/s-deb-climb/join-gate",
      "/v1/sessions/s-deb-climb",
      "/v1/sessions/s-deb-climb/token",
      "/v1/debate/matches/by-session/s-deb-climb",
    ]);
  });
});
