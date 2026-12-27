import type { PersistentMessage } from "../api/client";

export type MessagingSocketEvent =
  | { type: "connected"; user_id: string }
  | { type: "pong" }
  | { type: "message.new"; message: PersistentMessage }
  | { type: "message.ack"; message: PersistentMessage }
  | { type: "message.moderated"; message: PersistentMessage }
  | {
      type: "message.receipt";
      conversation_id: string;
      status: "delivered" | "read";
      message_id?: string;
      message_ids?: string[];
      reader_user_id?: string;
    }
  | { type: "typing"; conversation_id: string; user_id: string; is_typing: boolean }
  | {
      type: "chaperone.event";
      event: string;
      meeting_id: string;
      chaperone_display_name: string;
      note?: string;
      conversation_id?: string;
      message?: PersistentMessage | null;
    }
  | { type: "error"; detail: string; status?: number };

export function buildMessagingWsUrl(apiBase: string, token: string): string {
  const encoded = encodeURIComponent(token);
  if (apiBase) {
    const normalized = apiBase.replace(/\/+$/, "").replace(/^http/i, "ws");
    return `${normalized}/v1/messaging/ws?token=${encoded}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/v1/messaging/ws?token=${encoded}`;
}

export class MessagingSocketClient {
  private ws: WebSocket | null = null;

  connect(
    apiBase: string,
    token: string,
    onEvent: (ev: MessagingSocketEvent) => void,
    onState?: (connected: boolean) => void
  ): void {
    this.disconnect();
    const url = buildMessagingWsUrl(apiBase, token);
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => onState?.(true);
    ws.onclose = () => onState?.(false);
    ws.onerror = () => onState?.(false);
    ws.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.data)) as MessagingSocketEvent;
        onEvent(parsed);
      } catch {
        // Ignore malformed frames
      }
    };
  }

  sendTyping(conversationId: string, isTyping: boolean): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: "typing",
        conversation_id: conversationId,
        is_typing: isTyping,
      })
    );
  }

  sendMessage(conversationId: string, body: string, clientMsgId?: string): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(
      JSON.stringify({
        type: "send",
        conversation_id: conversationId,
        body,
        client_msg_id: clientMsgId ?? null,
      })
    );
    return true;
  }

  sendRead(conversationId: string, upToMessageId?: string): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: "read",
        conversation_id: conversationId,
        up_to_message_id: upToMessageId ?? null,
      })
    );
  }

  disconnect(): void {
    if (!this.ws) return;
    const current = this.ws;
    this.ws = null;
    try {
      current.close();
    } catch {
      // Ignore close errors
    }
  }
}
