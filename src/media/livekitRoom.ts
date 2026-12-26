import {
  DataPacket_Kind,
  RemoteParticipant,
  RemoteTrack,
  Room,
  RoomEvent,
  Track,
} from "livekit-client";

export interface ChatMessage {
  id: string;
  sender: "me" | "stranger" | "system";
  text: string;
  ts: number;
}

export interface RoomCallbacks {
  onRemoteVideoTrack: (track: RemoteTrack | null) => void;
  onRemoteAudioTrack: (track: RemoteTrack | null) => void;
  onChatMessage: (msg: ChatMessage) => void;
  onPeerDisconnected: () => void;
  onDisconnected: (reason?: string) => void;
  onConnectionState?: (connected: boolean) => void;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Thin wrapper around livekit-client Room for SFU-only 1:1 media + DataChannel chat.
 * All media travels through LiveKit SFU (zero P2P ICE exposure).
 */
export class LiveKitRoomSession {
  private room: Room | null = null;

  async connect(
    livekitUrl: string,
    token: string,
    callbacks: RoomCallbacks
  ): Promise<void> {
    await this.disconnect();

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
    });
    this.room = room;

    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Video) {
        callbacks.onRemoteVideoTrack(track);
      } else if (track.kind === Track.Kind.Audio) {
        callbacks.onRemoteAudioTrack(track);
      }
    });

    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Video) {
        callbacks.onRemoteVideoTrack(null);
      } else if (track.kind === Track.Kind.Audio) {
        callbacks.onRemoteAudioTrack(null);
      }
    });

    room.on(
      RoomEvent.DataReceived,
      (payload: Uint8Array, participant?: RemoteParticipant) => {
        if (!participant) return;
        const text = decoder.decode(payload).trim();
        if (!text) return;
        callbacks.onChatMessage({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          sender: "stranger",
          text,
          ts: Date.now(),
        });
      }
    );

    room.on(RoomEvent.ParticipantDisconnected, () => {
      callbacks.onPeerDisconnected();
    });

    room.on(RoomEvent.Disconnected, (reason) => {
      callbacks.onConnectionState?.(false);
      callbacks.onDisconnected(reason !== undefined ? String(reason) : undefined);
    });

    await room.connect(livekitUrl, token);
    callbacks.onConnectionState?.(true);
  }

  async setCameraAndMicEnabled(camera: boolean, mic: boolean): Promise<void> {
    if (!this.room) return;
    await this.room.localParticipant.setCameraEnabled(camera);
    await this.room.localParticipant.setMicrophoneEnabled(mic);
  }

  async sendChat(text: string): Promise<void> {
    if (!this.room) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    await this.room.localParticipant.publishData(encoder.encode(trimmed), {
      reliable: true,
    });
  }

  async disconnect(): Promise<void> {
    if (!this.room) return;
    const current = this.room;
    this.room = null;
    try {
      await current.disconnect();
    } catch {
      // Ignore cleanup errors on already-closed rooms
    }
  }
}

export { DataPacket_Kind };
