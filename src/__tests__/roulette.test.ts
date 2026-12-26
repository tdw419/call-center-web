import { describe, expect, it } from "vitest";
import {
  ApiError,
  CallCenterClient,
  getOrCreateDeviceToken,
} from "../api/client";
import {
  classifyApiError,
  INITIAL_ROULETTE_STATE,
  isRemoteVideoUnblurred,
  RouletteSnapshotState,
  runNextFlow,
  runSpinFlow,
} from "../state/rouletteMachine";

function jsonResp(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("call_center_web roulette state machine & safety invariants", () => {
  it("runs full spin flow: register -> enqueue -> join-gate -> poll -> token", async () => {
    const calls: string[] = [];
    let pollCount = 0;

    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);

      if (url.endsWith("/v1/public/register")) {
        return jsonResp(200, {
          user_id: "u-1",
          tenant_id: "t-pub",
          reputation_score: 100,
          access_token: "acc-1",
        });
      }
      if (url.endsWith("/v1/public/enqueue")) {
        return jsonResp(200, {
          session_id: "s-1",
          session_token: "sess-tok-1",
          state: "queued",
          initial_mode: "chat",
          join_gate_mode: "pre_match",
          join_gate_status: "pending",
          peer_blurred: true,
          topics: ["music"],
        });
      }
      if (url.endsWith("/v1/sessions/s-1/join-gate")) {
        return jsonResp(200, {
          check_id: "chk-1",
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
      if (url.endsWith("/v1/sessions/s-1")) {
        pollCount += 1;
        return jsonResp(200, {
          id: "s-1",
          state: pollCount >= 2 ? "matched" : "queued",
          room_name: pollCount >= 2 ? "room-abc" : null,
          matching_mode: "symmetric_random",
          initial_mode: "chat",
          join_gate_mode: "pre_match",
          join_gate_status: "passed",
          join_gate_checked_at: "2026-12-26T00:00:00Z",
          peer_blurred: pollCount < 2,
          video_opt_in: false,
          video_escalated: false,
          joined_participants: [],
          topics: ["music"],
        });
      }
      if (url.endsWith("/v1/sessions/s-1/token")) {
        return jsonResp(200, {
          livekit_url: "ws://localhost:7880",
          room_name: "room-abc",
          token: "lk-jwt-1",
          initial_mode: "chat",
          video_escalated: false,
          join_gate_status: "passed",
          peer_blurred: false,
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const client = new CallCenterClient("", fakeFetch);
    let state: RouletteSnapshotState = { ...INITIAL_ROULETTE_STATE };

    const res = await runSpinFlow({
      client,
      deviceToken: "web-device-token-0001",
      displayName: "Alice",
      topics: ["music"],
      captureFrameB64: async () => "iVBORw0KGgo=",
      onProgress: (patch) => {
        state = { ...state, ...patch };
      },
      pollIntervalMs: 5,
      timeoutMs: 2000,
    });

    expect(res.outcome).toBe("connected");
    expect(res.livekit?.room_name).toBe("room-abc");
    expect(state.phase).toBe("connected");
    expect(isRemoteVideoUnblurred(state)).toBe(true);
    expect(calls).toEqual([
      "/v1/public/register",
      "/v1/public/enqueue",
      "/v1/sessions/s-1/join-gate",
      "/v1/sessions/s-1",
      "/v1/sessions/s-1",
      "/v1/sessions/s-1/token",
    ]);
  });

  it("holds fail-closed on 202 review without polling or unblurring", async () => {
    const calls: string[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/v1/public/enqueue")) {
        return jsonResp(200, {
          session_id: "s-rev",
          session_token: "tok-rev",
          state: "queued",
          initial_mode: "chat",
          join_gate_mode: "pre_match",
          join_gate_status: "pending",
          peer_blurred: true,
          topics: [],
        });
      }
      if (url.endsWith("/v1/sessions/s-rev/join-gate")) {
        return jsonResp(202, {
          check_id: "chk-rev",
          decision: "review",
          join_gate_status: "review",
          peer_blurred: true,
          waiting_for_peer: false,
          provider: "stub",
          nsfw_score: 0.55,
          violence_score: 0.02,
          labels: ["suggestive"],
          upgraded_identities: [],
          incident_id: "inc-1",
        });
      }
      throw new Error(`Unexpected call after 202 review: ${url}`);
    };

    const client = new CallCenterClient("", fakeFetch);
    let state: RouletteSnapshotState = { ...INITIAL_ROULETTE_STATE };

    const res = await runSpinFlow({
      client,
      deviceToken: "web-device-token-0002",
      displayName: "Bob",
      topics: [],
      existingAccessToken: "acc-existing",
      existingUserId: "u-existing",
      captureFrameB64: async () => "iVBORw0KGgo=",
      onProgress: (patch) => {
        state = { ...state, ...patch };
      },
      pollIntervalMs: 5,
    });

    expect(res.outcome).toBe("review_hold");
    expect(state.phase).toBe("review_hold");
    expect(state.peerBlurred).toBe(true);
    expect(isRemoteVideoUnblurred(state)).toBe(false);
    expect(calls).toEqual(["/v1/public/enqueue", "/v1/sessions/s-rev/join-gate"]);
  });

  it("runs fresh join-gate on Next before matching new session", async () => {
    const calls: string[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/v1/sessions/s-1/next")) {
        return jsonResp(200, {
          new_session_id: "s-2",
          session_token: "sess-tok-2",
          state: "queued",
          join_gate_mode: "pre_match",
          join_gate_status: "pending",
          peer_blurred: true,
        });
      }
      if (url.endsWith("/v1/sessions/s-2/join-gate")) {
        return jsonResp(200, {
          check_id: "chk-2",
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
      if (url.endsWith("/v1/sessions/s-2")) {
        return jsonResp(200, {
          id: "s-2",
          state: "matched",
          room_name: "room-next",
          matching_mode: "symmetric_random",
          initial_mode: "chat",
          join_gate_mode: "pre_match",
          join_gate_status: "passed",
          join_gate_checked_at: "2026-12-26T00:00:00Z",
          peer_blurred: false,
          video_opt_in: false,
          video_escalated: false,
          joined_participants: [],
          topics: [],
        });
      }
      if (url.endsWith("/v1/sessions/s-2/token")) {
        return jsonResp(200, {
          livekit_url: "ws://localhost:7880",
          room_name: "room-next",
          token: "lk-jwt-2",
          initial_mode: "chat",
          video_escalated: false,
          join_gate_status: "passed",
          peer_blurred: false,
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const client = new CallCenterClient("", fakeFetch);
    const res = await runNextFlow({
      client,
      accessToken: "acc-1",
      userId: "u-1",
      sessionId: "s-1",
      sessionToken: "sess-tok-1",
      captureFrameB64: async () => "iVBORw0KGgo=",
      onProgress: () => {},
      pollIntervalMs: 5,
    });

    expect(res.outcome).toBe("connected");
    expect(res.sessionId).toBe("s-2");
    expect(calls).toEqual([
      "/v1/sessions/s-1/next",
      "/v1/sessions/s-2/join-gate",
      "/v1/sessions/s-2",
      "/v1/sessions/s-2/token",
    ]);
  });

  it("enforces blur-shield invariant and classifies 403/429 errors", () => {
    expect(
      isRemoteVideoUnblurred({
        phase: "connected",
        joinGateMode: "blur_overlay",
        joinGateStatus: "passed",
        peerBlurred: true,
      })
    ).toBe(false);

    expect(
      isRemoteVideoUnblurred({
        phase: "connected",
        joinGateMode: "pre_match",
        joinGateStatus: "review",
        peerBlurred: false,
      })
    ).toBe(false);

    expect(
      isRemoteVideoUnblurred({
        phase: "connected",
        joinGateMode: "pre_match",
        joinGateStatus: "passed",
        peerBlurred: false,
      })
    ).toBe(true);

    expect(classifyApiError(new ApiError(429, "Skip rate limit exceeded"))).toEqual({
      phase: "rate_limited",
      message: "Skip rate limit exceeded",
    });
    expect(classifyApiError(new ApiError(403, "Join gate rejected"))).toEqual({
      phase: "blocked",
      message: "Join gate rejected",
    });
  });

  it("persists a stable device token in storage", () => {
    // jsdom in vitest may not enable window.localStorage (needs a URL origin);
    // use an in-memory Storage stub matching the Web Storage interface.
    const mem = new Map<string, string>();
    const storage: Storage = {
      get length() { return mem.size; },
      clear: () => mem.clear(),
      getItem: (k: string) => mem.get(k) ?? null,
      key: (i: number) => Array.from(mem.keys())[i] ?? null,
      removeItem: (k: string) => void mem.delete(k),
      setItem: (k: string, v: string) => void mem.set(k, v),
    };
    storage.clear();
    const t1 = getOrCreateDeviceToken(storage);
    const t2 = getOrCreateDeviceToken(storage);
    expect(t1).toBe(t2);
    expect(t1.startsWith("web-")).toBe(true);
    expect(t1.length).toBeGreaterThanOrEqual(32);
  });
});
