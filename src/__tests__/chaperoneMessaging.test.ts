import { describe, expect, it } from "vitest";
import { CallCenterClient } from "../api/client";
import { buildMessagingWsUrl } from "../media/messagingSocket";

function jsonResp(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("call_center_web Chaperoned Matchmaking & SMS/WhatsApp Messaging client", () => {
  it("supports curated lobby enqueue, matchmaker pairing, visible room token, and intervention", async () => {
    const calls: string[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/v1/chaperoned/enqueue")) {
        return jsonResp(200, {
          session_id: "s-a",
          session_token: "tok-a",
          state: "queued",
          matching_mode: "curated_chaperoned",
          initial_mode: "chat",
          join_gate_mode: "pre_match",
          join_gate_status: "pending",
          peer_blurred: true,
          topics: ["books"],
          intent: "honest intro",
        });
      }
      if (url.endsWith("/v1/chaperone/lobby")) {
        return jsonResp(200, {
          candidates: [
            {
              session_id: "s-a",
              user_id: "u-a",
              display_name: "Alice",
              reputation_score: 100,
              strike_count: 0,
              topics: ["books"],
              intent: "honest intro",
              bio: "Hello",
              join_gate_status: "passed",
              ready_to_pair: true,
              queued_at: "2026-12-26T00:00:00Z",
            },
          ],
        });
      }
      if (url.endsWith("/v1/chaperone/pair")) {
        return jsonResp(200, {
          meeting_id: "m-chap-1",
          room_name: "room-chap-1",
          conversation_id: "conv-chap-1",
          chaperone_visible: true,
          chaperone_display_name: "Jordan",
          chaperone_joined: false,
          chaperone_speaking: false,
          status: "active",
          intro_note: "Welcome!",
          end_reason: null,
        });
      }
      if (url.endsWith("/v1/chaperone/meetings/m-chap-1/token")) {
        return jsonResp(200, {
          livekit_url: "ws://localhost:7880",
          room_name: "room-chap-1",
          token: "lk-chap-jwt",
          hidden: false,
          chaperone_visible: true,
          chaperone_speaking: false,
        });
      }
      if (url.endsWith("/v1/chaperone/meetings/m-chap-1/intervene")) {
        return jsonResp(200, {
          meeting_id: "m-chap-1",
          action: "warn",
          note: "Chaperone reminder: Keep it honest.",
          room_deleted: false,
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const client = new CallCenterClient("", fakeFetch);
    const enq = await client.enqueueChaperoned("acc-a", {
      topics: ["books"],
      intent: "honest intro",
    });
    expect(enq.matching_mode).toBe("curated_chaperoned");

    const lobby = await client.getChaperoneLobby("chap-tok");
    expect(lobby[0].ready_to_pair).toBe(true);

    const paired = await client.pairChaperoneCandidates("chap-tok", {
      sessionAId: "s-a",
      sessionBId: "s-b",
    });
    expect(paired.chaperone_visible).toBe(true);
    expect(paired.conversation_id).toBe("conv-chap-1");

    const tok = await client.mintChaperoneRoomToken("chap-tok", "m-chap-1");
    expect(tok.hidden).toBe(false);

    const warn = await client.chaperoneIntervene("chap-tok", "m-chap-1", {
      action: "warn",
      note: "Keep it honest.",
    });
    expect(warn.action).toBe("warn");
    expect(calls).toHaveLength(5);
  });

  it("supports direct SMS/WhatsApp messaging, read receipts, redaction, and WS URL construction", async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/v1/conversations/direct")) {
        return jsonResp(200, {
          conversation_id: "conv-1",
          kind: "direct",
          title: "Alice & Bob",
          peer_display_name: "Bob",
        });
      }
      if (url.endsWith("/v1/conversations/conv-1/messages")) {
        return jsonResp(200, {
          id: "msg-1",
          conversation_id: "conv-1",
          sender_user_id: "u-a",
          sender_role: "participant",
          sender_display_name: "Alice",
          message_type: "text",
          body: "Hey there!",
          client_msg_id: "c-1",
          status: "delivered",
          flagged: false,
          flagged_reason: null,
          redacted: false,
          created_at: "2026-12-26T00:00:00Z",
        });
      }
      if (url.endsWith("/v1/conversations/conv-1/read")) {
        return jsonResp(200, { conversation_id: "conv-1", marked_read: 1 });
      }
      if (url.endsWith("/v1/conversations/conv-1/messages/msg-1/moderate")) {
        return jsonResp(200, {
          id: "msg-1",
          conversation_id: "conv-1",
          sender_user_id: "u-a",
          sender_role: "participant",
          sender_display_name: "Alice",
          message_type: "text",
          body: "[Message removed by chaperone]",
          client_msg_id: "c-1",
          status: "read",
          flagged: true,
          flagged_reason: "Policy breach",
          redacted: true,
          created_at: "2026-12-26T00:00:00Z",
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const client = new CallCenterClient("", fakeFetch);
    const conv = await client.createDirectConversation("acc-a", "u-b");
    expect(conv.conversation_id).toBe("conv-1");

    const msg = await client.sendMessage("acc-a", "conv-1", "Hey there!", "c-1");
    expect(msg.status).toBe("delivered");

    const rd = await client.markConversationRead("acc-b", "conv-1", "msg-1");
    expect(rd.marked_read).toBe(1);

    const mod = await client.moderateMessage("chap-tok", "conv-1", "msg-1", "Policy breach", true);
    expect(mod.redacted).toBe(true);
    expect(mod.body).toBe("[Message removed by chaperone]");

    expect(buildMessagingWsUrl("https://chat.example.com", "jwt.tok")).toBe(
      "wss://chat.example.com/v1/messaging/ws?token=jwt.tok"
    );
  });
});
