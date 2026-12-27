import { useCallback, useEffect, useRef, useState } from "react";
import {
  CallCenterClient,
  ConversationSummary,
  PersistentMessage,
} from "../api/client";
import {
  MessagingSocketClient,
  MessagingSocketEvent,
} from "../media/messagingSocket";
import { classifyApiError } from "../state/rouletteMachine";

interface MessagesPanelProps {
  client: CallCenterClient;
  apiBase: string;
  accessToken: string | null;
  userId: string | null;
  initialConversationId: string | null;
  tokenOverride: string | null;
  ensureRegistered: () => Promise<{ accessToken: string; userId: string }>;
}

function receiptTicks(status: PersistentMessage["status"]): string {
  if (status === "read") return "✓✓";
  if (status === "delivered") return "✓✓";
  return "✓";
}

export function MessagesPanel({
  client,
  apiBase,
  accessToken,
  userId,
  initialConversationId,
  tokenOverride,
  ensureRegistered,
}: MessagesPanelProps) {
  const effectiveToken = tokenOverride || accessToken;
  const socketRef = useRef<MessagingSocketClient>(new MessagingSocketClient());

  const [wsConnected, setWsConnected] = useState(false);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(initialConversationId);
  const [messages, setMessages] = useState<PersistentMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [peerIdInput, setPeerIdInput] = useState("");
  const [typingByConv, setTypingByConv] = useState<Record<string, boolean>>({});
  const [statusNote, setStatusNote] = useState("SMS & WhatsApp-style persistent messaging.");

  useEffect(() => {
    if (initialConversationId) {
      setActiveConvId(initialConversationId);
    }
  }, [initialConversationId]);

  const loadInbox = useCallback(
    async (tok?: string) => {
      const useTok = tok ?? effectiveToken;
      if (!useTok) return;
      try {
        const list = await client.listConversations(useTok);
        setConversations(list);
        if (!activeConvId && list.length > 0) {
          setActiveConvId(list[0].conversation_id);
        }
      } catch (err) {
        setStatusNote(classifyApiError(err).message);
      }
    },
    [activeConvId, client, effectiveToken]
  );

  const loadThread = useCallback(
    async (convId: string, tok?: string) => {
      const useTok = tok ?? effectiveToken;
      if (!useTok) return;
      try {
        const rows = await client.listMessages(useTok, convId);
        setMessages(rows);
        if (rows.length > 0) {
          await client
            .markConversationRead(useTok, convId, rows[rows.length - 1].id)
            .catch(() => {});
        }
      } catch (err) {
        setStatusNote(classifyApiError(err).message);
      }
    },
    [client, effectiveToken]
  );

  // Connect live WebSocket whenever authenticated
  useEffect(() => {
    if (!effectiveToken) return;
    void loadInbox(effectiveToken);

    const handleWsEvent = (ev: MessagingSocketEvent) => {
      if (ev.type === "message.new" || ev.type === "message.ack") {
        const msg = ev.message;
        setMessages((prev) => {
          if (msg.conversation_id !== activeConvId) return prev;
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        if (ev.type === "message.new" && msg.conversation_id === activeConvId) {
          socketRef.current.sendRead(msg.conversation_id, msg.id);
        }
        void loadInbox(effectiveToken);
      } else if (ev.type === "message.moderated") {
        const mod = ev.message;
        setMessages((prev) => prev.map((m) => (m.id === mod.id ? mod : m)));
      } else if (ev.type === "message.receipt") {
        const ids = new Set(ev.message_ids ?? (ev.message_id ? [ev.message_id] : []));
        setMessages((prev) =>
          prev.map((m) => (ids.has(m.id) ? { ...m, status: ev.status } : m))
        );
      } else if (ev.type === "typing") {
        setTypingByConv((prev) => ({ ...prev, [ev.conversation_id]: ev.is_typing }));
      } else if (ev.type === "chaperone.event") {
        if (ev.message && ev.message.conversation_id === activeConvId) {
          const notice = ev.message;
          setMessages((prev) =>
            prev.some((m) => m.id === notice.id) ? prev : [...prev, notice]
          );
        }
        void loadInbox(effectiveToken);
      }
    };

    socketRef.current.connect(apiBase, effectiveToken, handleWsEvent, setWsConnected);
    return () => {
      socketRef.current.disconnect();
    };
  }, [activeConvId, apiBase, effectiveToken, loadInbox]);

  useEffect(() => {
    if (activeConvId && effectiveToken) {
      void loadThread(activeConvId, effectiveToken);
    }
  }, [activeConvId, effectiveToken, loadThread]);

  const handleConnectAccount = async () => {
    try {
      const auth = await ensureRegistered();
      await loadInbox(auth.accessToken);
      setStatusNote(`Signed in (Your User ID: ${auth.userId})`);
    } catch (err) {
      setStatusNote(classifyApiError(err).message);
    }
  };

  const handleStartDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = peerIdInput.trim();
    if (!target) return;
    try {
      const tok = effectiveToken ?? (await ensureRegistered()).accessToken;
      const conv = await client.createDirectConversation(tok, target);
      setPeerIdInput("");
      setActiveConvId(conv.conversation_id);
      await loadInbox(tok);
      await loadThread(conv.conversation_id, tok);
    } catch (err) {
      setStatusNote(classifyApiError(err).message);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !activeConvId || !effectiveToken) return;
    setDraft("");
    socketRef.current.sendTyping(activeConvId, false);
    const clientMsgId = `web-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    // Prefer instant WebSocket send when connected, fall back to REST seamlessly
    const sentOverWs = socketRef.current.sendMessage(activeConvId, text, clientMsgId);
    if (!sentOverWs) {
      try {
        const msg = await client.sendMessage(effectiveToken, activeConvId, text, clientMsgId);
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        await loadInbox(effectiveToken);
      } catch (err) {
        setStatusNote(classifyApiError(err).message);
      }
    }
  };

  const activeConv = conversations.find((c) => c.conversation_id === activeConvId) ?? null;

  return (
    <section className="messages-grid">
      <aside className="panel-card">
        <div className="chat-header">
          <strong>Messages</strong>
          <span className={`pill ${wsConnected ? "pill-connected" : ""}`}>
            {wsConnected ? "Live WS" : "Offline"}
          </span>
        </div>
        <p className="meta-small">{statusNote}</p>
        {userId && (
          <p className="meta-small">
            Your User ID: <code>{userId}</code>
          </p>
        )}
        {!effectiveToken && (
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleConnectAccount()}
          >
            Activate Messaging Profile
          </button>
        )}

        <form className="chat-form" onSubmit={(e) => void handleStartDirect(e)}>
          <input
            className="field"
            value={peerIdInput}
            onChange={(e) => setPeerIdInput(e.target.value)}
            placeholder="Start direct chat (Peer User UUID)..."
          />
          <button type="submit" className="btn-secondary" disabled={!peerIdInput.trim()}>
            New
          </button>
        </form>

        <div className="inbox-list">
          {conversations.length === 0 ? (
            <p className="meta-small">No conversations yet.</p>
          ) : (
            conversations.map((c) => (
              <button
                key={c.conversation_id}
                type="button"
                className={`inbox-item ${c.conversation_id === activeConvId ? "selected" : ""}`}
                onClick={() => setActiveConvId(c.conversation_id)}
              >
                <div className="inbox-top">
                  <strong>{c.title || "Conversation"}</strong>
                  {c.unread_count > 0 && (
                    <span className="unread-badge">{c.unread_count}</span>
                  )}
                </div>
                <div className="inbox-meta">
                  {c.kind === "chaperoned" ? (
                    <span className="side-badge side-pro">
                      Chaperoned · {c.chaperone_display_name}
                    </span>
                  ) : (
                    <span className="meta-small">Direct SMS</span>
                  )}
                </div>
                {c.last_message && (
                  <div className="inbox-preview">{c.last_message.body}</div>
                )}
              </button>
            ))
          )}
        </div>
      </aside>

      <div className="panel-card thread-pane">
        {activeConv ? (
          <>
            <div className="chat-header">
              <div>
                <strong>{activeConv.title}</strong>
                {activeConv.kind === "chaperoned" && (
                  <div className="meta-small">
                    Visibly Chaperoned by {activeConv.chaperone_display_name}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => void loadThread(activeConv.conversation_id)}
              >
                Refresh
              </button>
            </div>

            <div className="thread-messages">
              {messages.length === 0 ? (
                <p className="chat-empty">No messages yet. Say hello!</p>
              ) : (
                messages.map((m) => {
                  const mine = userId !== null && m.sender_user_id === userId;
                  const isNotice =
                    m.message_type === "chaperone_notice" || m.message_type === "system";
                  return (
                    <div
                      key={m.id}
                      className={`bubble ${isNotice ? "bubble-notice" : mine ? "bubble-me" : "bubble-them"}`}
                    >
                      <div className="bubble-sender">
                        {m.sender_display_name}
                        {m.sender_role === "chaperone" ? " (Chaperone)" : ""}
                      </div>
                      <div className={m.redacted ? "redacted-body" : ""}>{m.body}</div>
                      <div className="bubble-footer">
                        <span>
                          {new Date(m.created_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {mine && (
                          <span
                            className={`ticks ticks-${m.status}`}
                            title={`Status: ${m.status}`}
                          >
                            {receiptTicks(m.status)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              {typingByConv[activeConv.conversation_id] && (
                <div className="meta-small">Typing...</div>
              )}
            </div>

            <form className="chat-form" onSubmit={(e) => void handleSend(e)}>
              <input
                className="field"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  socketRef.current.sendTyping(
                    activeConv.conversation_id,
                    e.target.value.length > 0
                  );
                }}
                placeholder="Write a message..."
              />
              <button type="submit" className="btn-primary" disabled={!draft.trim()}>
                Send
              </button>
            </form>
          </>
        ) : (
          <p className="chat-empty">
            Select a direct or chaperoned conversation, or start a new chat by User ID.
          </p>
        )}
      </div>
    </section>
  );
}
