# call_center_web — Cross-Platform Web-First PWA

Web-first React + TypeScript + `livekit-client` Progressive Web App (iOS Safari,
Android Chrome, desktop browsers) built against the `call_center` SFU backend.

## Architecture

- **SFU-only media (`livekit-client`)**: Never exposes peer IP addresses directly.
- **T=0s Join Gate & Blur Shield**: Captures an initial PNG snapshot from the local
  camera (with dev fallback when no webcam is attached), posts to
  `POST /v1/sessions/{id}/join-gate`, and keeps remote video behind a blur overlay
  until the server confirms `join_gate_status === "passed"` and `peer_blurred === false`.
- **Symmetrical 18+ Onboarding & Consent (Blueprint §6)**: Identical-size,
  identical-weight accept/decline buttons with one-click consent withdrawal.
- **Mobile-first PWA**: `manifest.webmanifest`, network-first app-shell service
  worker (`public/sw.js`, never caches `/v1/*`), and `playsInline` + `muted`
  video attributes for iOS Safari WebRTC.

## Development

```bash
# 1. Start the call_center backend on :8000
# 2. Run the PWA dev server (proxies /v1 -> http://127.0.0.1:8000)
npm install
npm run dev
```

## Verification

```bash
npm run typecheck
npm test
npm run build
```
