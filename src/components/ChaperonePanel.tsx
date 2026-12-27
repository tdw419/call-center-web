import { useCallback, useEffect, useState } from "react";
import {
  CallCenterClient,
  ChaperonedMeetingSummary,
  LobbyCandidate,
} from "../api/client";
import { classifyApiError } from "../state/rouletteMachine";

interface ChaperonePanelProps {
  client: CallCenterClient;
  accessToken: string | null;
  devAdminKey: string;
  ensureRegistered: () => Promise<{ accessToken: string; userId: string }>;
  captureFrameB64: () => Promise<string>;
  onOpenConversation: (conversationId: string, tokenOverride?: string) => void;
  onConnectRoom: (livekitUrl: string, token: string) => Promise<void>;
}

export function ChaperonePanel({
  client,
  accessToken,
  devAdminKey,
  ensureRegistered,
  captureFrameB64,
  onOpenConversation,
  onConnectRoom,
}: ChaperonePanelProps) {
  const [subTab, setSubTab] = useState<"participant" | "matchmaker">("participant");

  // Participant lobby state
  const [intent, setIntent] = useState("honest conversation");
  const [bio, setBio] = useState("");
  const [topics, setTopics] = useState("books,music");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [participantMeeting, setParticipantMeeting] =
    useState<ChaperonedMeetingSummary | null>(null);
  const [participantStatus, setParticipantStatus] = useState(
    "Enter the curated lobby — a human matchmaker will pair you and visibly chaperone the meeting."
  );

  // Matchmaker / Chaperone Desk state
  const [chaperoneToken, setChaperoneToken] = useState("");
  const [chaperoneName, setChaperoneName] = useState("");
  const [candidates, setCandidates] = useState<LobbyCandidate[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [introNote, setIntroNote] = useState(
    "Welcome! I'm visibly chaperoning this meeting to keep the conversation clean and honest."
  );
  const [meetings, setMeetings] = useState<ChaperonedMeetingSummary[]>([]);
  const [warnText, setWarnText] = useState("");
  const [deskStatus, setDeskStatus] = useState("Authenticate as a matchmaker to curate pairs.");

  const refreshParticipantMatch = useCallback(async () => {
    if (!sessionId || !sessionToken) return;
    try {
      const m = await client.getChaperonedMeetingBySession(sessionToken, sessionId);
      setParticipantMeeting(m);
      setParticipantStatus(
        `Matched with ${m.peer_display_name} — visibly chaperoned by ${m.chaperone_display_name}.`
      );
    } catch {
      // Still waiting in curated lobby
    }
  }, [client, sessionId, sessionToken]);

  useEffect(() => {
    if (!sessionId || !sessionToken || participantMeeting) return;
    const id = window.setInterval(() => {
      void refreshParticipantMatch();
    }, 2000);
    return () => window.clearInterval(id);
  }, [participantMeeting, refreshParticipantMatch, sessionId, sessionToken]);

  const handleJoinLobby = async () => {
    try {
      setParticipantStatus("Registering & entering curated lobby...");
      const auth = accessToken ? { accessToken } : await ensureRegistered();
      const cleanTopics = topics
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const enq = await client.enqueueChaperoned(auth.accessToken, {
        topics: cleanTopics,
        intent,
        bio,
      });
      setSessionId(enq.session_id);
      setSessionToken(enq.session_token);
      setParticipantMeeting(null);

      if (enq.join_gate_mode !== "disabled") {
        setParticipantStatus("Clearing safety join gate...");
        const frame = await captureFrameB64();
        const gate = await client.submitJoinGate(
          enq.session_token,
          enq.session_id,
          frame
        );
        if (gate.status === 202 || gate.data.join_gate_status === "review") {
          setParticipantStatus("Held for safety review before matchmaker pairing.");
          return;
        }
      }
      setParticipantStatus(
        "Verified & waiting in curated lobby for a human matchmaker to pair you..."
      );
    } catch (err) {
      setParticipantStatus(classifyApiError(err).message);
    }
  };

  const handleJoinSupervisedVideo = async () => {
    if (!sessionId || !sessionToken) return;
    try {
      const tok = await client.mintLiveKitToken(sessionToken, sessionId);
      await onConnectRoom(tok.livekit_url, tok.token);
      setParticipantStatus(`Connected to supervised room ${tok.room_name}.`);
    } catch (err) {
      setParticipantStatus(classifyApiError(err).message);
    }
  };

  const refreshDesk = useCallback(
    async (tokOverride?: string) => {
      const tok = tokOverride ?? chaperoneToken;
      if (!tok) return;
      try {
        const [lobby, list] = await Promise.all([
          client.getChaperoneLobby(tok),
          client.listChaperoneMeetings(tok),
        ]);
        setCandidates(lobby);
        setMeetings(list);
        setDeskStatus(`Loaded ${lobby.length} waiting candidates and ${list.length} meetings.`);
      } catch (err) {
        setDeskStatus(classifyApiError(err).message);
      }
    },
    [chaperoneToken, client]
  );

  const handleDevChaperoneAuth = async () => {
    try {
      const key = devAdminKey || "dev-admin-api-key";
      const res = await client.issueDevChaperoneToken(key);
      setChaperoneToken(res.chaperone_token);
      setChaperoneName(res.display_name);
      await refreshDesk(res.chaperone_token);
    } catch (err) {
      setDeskStatus(classifyApiError(err).message);
    }
  };

  const toggleSelectCandidate = (sid: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(sid)) return prev.filter((x) => x !== sid);
      if (prev.length >= 2) return [prev[1], sid];
      return [...prev, sid];
    });
  };

  const handlePairSelected = async () => {
    if (selectedIds.length !== 2 || !chaperoneToken) return;
    try {
      const paired = await client.pairChaperoneCandidates(chaperoneToken, {
        sessionAId: selectedIds[0],
        sessionBId: selectedIds[1],
        introNote,
      });
      setSelectedIds([]);
      setDeskStatus(`Paired meeting ${paired.meeting_id} (Chaperone Visible).`);
      await refreshDesk();
    } catch (err) {
      setDeskStatus(classifyApiError(err).message);
    }
  };

  const handleChaperoneJoinRoom = async (meetingId: string) => {
    if (!chaperoneToken) return;
    try {
      const res = await client.mintChaperoneRoomToken(chaperoneToken, meetingId);
      await onConnectRoom(res.livekit_url, res.token);
      setDeskStatus(`Joined room ${res.room_name} VISIBLY (hidden=false).`);
      await refreshDesk();
    } catch (err) {
      setDeskStatus(classifyApiError(err).message);
    }
  };

  const handleIntervene = async (
    meetingId: string,
    action: "warn" | "toggle_speak" | "mute_participant" | "terminate",
    extra: { enabled?: boolean; targetSessionId?: string; applyStrike?: boolean } = {}
  ) => {
    if (!chaperoneToken) return;
    try {
      const res = await client.chaperoneIntervene(chaperoneToken, meetingId, {
        action,
        note: warnText.trim() || undefined,
        ...extra,
      });
      setWarnText("");
      setDeskStatus(res.note);
      await refreshDesk();
    } catch (err) {
      setDeskStatus(classifyApiError(err).message);
    }
  };

  return (
    <section className="chaperone-shell">
      <div className="subtab-bar">
        <button
          type="button"
          className={subTab === "participant" ? "tab-btn active" : "tab-btn"}
          onClick={() => setSubTab("participant")}
        >
          Join Chaperoned Lobby
        </button>
        <button
          type="button"
          className={subTab === "matchmaker" ? "tab-btn active" : "tab-btn"}
          onClick={() => setSubTab("matchmaker")}
        >
          Matchmaker / Chaperone Desk
        </button>
      </div>

      {subTab === "participant" ? (
        <div className="panel-card">
          <h3>Human-Curated &amp; Visibly Chaperoned Meeting</h3>
          <p className="meta-small">{participantStatus}</p>

          {participantMeeting ? (
            <div className="chaperone-banner">
              <div className="chaperone-disclosure">
                <span className="pill pill-connected">Chaperone Present (Visible)</span>
                <strong>{participantMeeting.chaperone_display_name}</strong>
              </div>
              <p className="motion-text">
                <strong>Introduction:</strong> {participantMeeting.intro_note}
              </p>
              <p className="meta-small">
                Matched with <strong>{participantMeeting.peer_display_name}</strong> · Status:{" "}
                {participantMeeting.status}
              </p>
              <div className="action-row">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void handleJoinSupervisedVideo()}
                >
                  Join Supervised Room
                </button>
                {participantMeeting.conversation_id && (
                  <button
                    type="button"
                    className="btn-accent"
                    onClick={() =>
                      onOpenConversation(participantMeeting.conversation_id!)
                    }
                  >
                    Open Chaperoned Messages
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="debate-form">
              <input
                className="field"
                value={intent}
                onChange={(e) => setIntent(e.target.value)}
                placeholder="Intent (e.g. honest conversation, mentorship, introduction)"
              />
              <input
                className="field"
                value={topics}
                onChange={(e) => setTopics(e.target.value)}
                placeholder="Interests (comma-separated, e.g. books,music)"
              />
              <textarea
                className="field arg-textarea"
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Short honest bio for the matchmaker..."
              />
              <div className="action-row">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void handleJoinLobby()}
                >
                  Enter Curated Lobby
                </button>
                {sessionId && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void refreshParticipantMatch()}
                  >
                    Check Match Status
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="chaperone-grid">
          <div className="panel-card">
            <h3>Matchmaker Queue ({candidates.length})</h3>
            <p className="meta-small">
              {chaperoneName ? `Signed in as ${chaperoneName}. ` : ""}
              {deskStatus}
            </p>
            <div className="controls-bar">
              <input
                className="field"
                value={chaperoneToken}
                onChange={(e) => setChaperoneToken(e.target.value)}
                placeholder="Paste chaperone JWT..."
              />
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void refreshDesk()}
              >
                Refresh Lobby
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => void handleDevChaperoneAuth()}
              >
                Dev Chaperone Login
              </button>
            </div>

            <div className="candidate-list">
              {candidates.length === 0 ? (
                <p className="meta-small">No candidates waiting in the curated lobby.</p>
              ) : (
                candidates.map((c) => {
                  const picked = selectedIds.includes(c.session_id);
                  return (
                    <div
                      key={c.session_id}
                      className={`candidate-row ${picked ? "selected" : ""}`}
                    >
                      <div>
                        <strong>{c.display_name}</strong>{" "}
                        <span className="meta-small">
                          Rep {c.reputation_score} · Gate: {c.join_gate_status}
                        </span>
                        <div className="meta-small">
                          Intent: {c.intent} · Topics: {c.topics.join(", ") || "none"}
                        </div>
                        {c.bio && <div className="meta-small">“{c.bio}”</div>}
                      </div>
                      <button
                        type="button"
                        className={picked ? "btn-accent" : "btn-secondary"}
                        disabled={!c.ready_to_pair}
                        onClick={() => toggleSelectCandidate(c.session_id)}
                      >
                        {picked ? "Selected" : "Select"}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <textarea
              className="field arg-textarea"
              rows={2}
              value={introNote}
              onChange={(e) => setIntroNote(e.target.value)}
              placeholder="Introduction & cleanliness/honesty reminder..."
            />
            <button
              type="button"
              className="btn-primary"
              disabled={selectedIds.length !== 2 || !chaperoneToken}
              onClick={() => void handlePairSelected()}
            >
              Pair Selected (2) &amp; Open Chaperoned Room
            </button>
          </div>

          <div className="panel-card">
            <h3>Supervised Meetings ({meetings.length})</h3>
            <input
              className="field"
              value={warnText}
              onChange={(e) => setWarnText(e.target.value)}
              placeholder="Optional reminder / warning / termination reason..."
            />
            <div className="candidate-list">
              {meetings.length === 0 ? (
                <p className="meta-small">No chaperoned meetings yet.</p>
              ) : (
                meetings.map((m) => (
                  <div key={m.meeting_id} className="meeting-row">
                    <div className="chat-header">
                      <strong>
                        {m.user_a_display_name} &amp; {m.user_b_display_name}
                      </strong>
                      <span className="pill">{m.status}</span>
                    </div>
                    <div className="meta-small">
                      Visible Chaperone · Joined: {m.chaperone_joined ? "Yes" : "No"} · Speaking:{" "}
                      {m.chaperone_speaking ? "On" : "Off"}
                    </div>
                    <div className="action-row">
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={m.status !== "active"}
                        onClick={() => void handleChaperoneJoinRoom(m.meeting_id)}
                      >
                        Join Visibly
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={m.status !== "active"}
                        onClick={() =>
                          void handleIntervene(m.meeting_id, "toggle_speak", {
                            enabled: !m.chaperone_speaking,
                          })
                        }
                      >
                        {m.chaperone_speaking ? "Mute Chaperone Mic" : "Speak / Intervene"}
                      </button>
                      <button
                        type="button"
                        className="btn-accent"
                        disabled={m.status !== "active"}
                        onClick={() => void handleIntervene(m.meeting_id, "warn")}
                      >
                        Send Reminder
                      </button>
                      {m.conversation_id && (
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() =>
                            onOpenConversation(m.conversation_id!, chaperoneToken)
                          }
                        >
                          Open Thread
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-danger"
                        disabled={m.status !== "active"}
                        onClick={() => void handleIntervene(m.meeting_id, "terminate")}
                      >
                        End Meeting
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
