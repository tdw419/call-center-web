# call-center-web — Cross-Platform Web-First PWA

Web-first **React + TypeScript + `livekit-client`** Progressive Web App (iOS Safari, Android Chrome, and Desktop browsers) for the [tdw419/call-center](https://github.com/tdw419/call-center) SFU backend.

## Modes & Capabilities

- **Random Roulette:** One-tap `Spin` / `Next` with T=0s camera snapshot join gate, frosted peer blur shield (`peer_blurred`), mutual video opt-in, and LiveKit DataChannel chat.
- **Ranked Debate Arena:** 1:1 structured debates with skill levels (Novice → Grandmaster), points & upset bonuses, Round 1–3 argument composer, AI Judge verdicts with coaching feedback, leaderboard, and winner-only **Challenge Next Level**.
- **Chaperoned Matchmaking:** Enter a human-curated lobby (with visible `Chaperone Present` disclosure) or operate the **Matchmaker / Chaperone Desk** to pair waiting candidates, join rooms visibly (`hidden=False`), send reminders, intervene, or end meetings.
- **SMS / WhatsApp-Style Messages:** Persistent direct and chaperoned conversations over live WebSocket (`/v1/messaging/ws`) with typing indicators, ✓ / ✓✓ read receipts, and chaperone notice/redaction rendering.
- **Compliance & Mobile Readiness:** Symmetrical 18+ onboarding gate with one-click consent withdrawal, PWA manifest + network-first service worker (`public/sw.js`, never caches `/v1/*`), and `playsInline` + `muted` iOS Safari WebRTC video attributes.

## Development

```bash
# 1. Start the call-center backend on http://127.0.0.1:8000
# 2. Run the PWA dev server (proxies HTTP + WebSocket /v1 -> :8000)
npm install
npm run dev
```

## Verification

```bash
npm run typecheck
npm test
npm run build
```
