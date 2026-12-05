# Voice Communication Architecture

**Version:** 0.1 · **Updated:** 2026-12-06
**Status:** beta feature, opt-in, off by default on mobile data.
**Read with:** [Security](security.md) · [Audio design](../design/animation-audio.md)

## 1. Goals and constraints

Goals:

- Let 3–8 friends talk while playing without leaving the browser.
- No paid media server for the default path.
- Push-to-talk by default so the table stays usable.
- Music and SFX duck under speech automatically.
- Clear consent and disclosure before any microphone is opened.

Constraints:

- Free-first: no monthly bill.
- 8-player full mesh is 28 peer connections; viable only if few people talk at once.
- Integrated graphics and 8 GB RAM; voice must not starve the game.
- Cloudflare Workers cannot relay media affordably; media must be P2P or use a free TURN relay.

## 2. Topology: full mesh with push-to-talk

```
        A ──────────── B
        │ ╲          ╱ │
        │   ╲      ╱   │
        │     ╲  ╱     │
        │      ╳       │
        │     ╱  ╲      │
        │   ╱      ╲    │
        │ ╱          ╲  │
        C ──────────── D
```

- Each talking peer sends one audio stream to every other voice-enabled peer.
- Peers only transmit when PTT is held (or voice activity is above threshold in open-mic mode).
- Non-talking peers send nothing, so upload bandwidth is bounded by one encoder per speaker.
- Signaling (SDP offers/answers, ICE candidates) is relayed by the table's Durable Object.
- Media never touches the server.

Why mesh, not SFU:

| Option | Cost | Fit |
|---|---|---|
| Mesh (chosen) | Free | Good for ≤ 8 with PTT; simple; no media server |
| LiveKit Cloud | 5,000 participant-min/ month free | Too small for a free public game |
| Self-hosted SFU (mediasoup, LiveKit OSS) | Needs an always-on VPS | Breaks free-first; ops burden |
| Cloudflare Calls | Paid product | Not free |

An SFU is the documented upgrade path if mesh fails at 8 players; see §9.

## 3. Modes

| Mode | Default | Behavior |
|---|---|---|
| Off | yes on first load | No mic permission, no peers |
| Push-to-talk | yes when voice enabled | Mic hot only while the PTT key/button is held |
| Open mic | opt-in per table | Voice-activity detection with a noise gate |
| Listen only | per player | Receives audio, never transmits |
| Relay only | per player | Forces TURN; hides IP from peers at a bandwidth cost |

The host chooses whether voice is allowed in the lobby. Each player chooses their own mode and
input device. Voice is never required to play.

## 4. Signaling flow

```
Client A                    DO (TableRoom)                 Client B
   │  VOICE_JOIN                  │                             │
   ├─────────────────────────────►│  roster update              │
   │                              ├────────────────────────────►│
   │                              │                             │
   │  OFFER (to B)                │                             │
   ├─────────────────────────────►├────────────────────────────►│
   │                              │        ANSWER (to A)        │
   │◄─────────────────────────────┼─────────────────────────────┤
   │                              │                             │
   │  ICE candidate (to B)        │                             │
   ├─────────────────────────────►├────────────────────────────►│
   │                              │                             │
   │◄══════════════ DTLS-SRTP media (P2P) ═════════════════════►│
```

Rules:

- The DO relays only `VOICE_JOIN`, `VOICE_LEAVE`, `OFFER`, `ANSWER`, `ICE`, `MUTE`, `PTT`.
- Messages are addressed to a specific `playerId`; the DO checks both are in the same table and
  voice is enabled.
- SDP is capped at 8 KB; ICE at 1 KB; 40 signaling messages per player per minute.
- The DO never parses or logs SDP bodies beyond size and type.
- If a peer is eliminated, the DO may keep them connected to a “gallery” roster (see §7) but removes
  them from the active table roster.
- Signaling is best-effort; a failed peer is retried with a full renegotiation, then dropped.

### Perfect negotiation

Use the standard “perfect negotiation” pattern to avoid glare when both sides offer at once:

- Each peer has a `polite` flag (deterministic: lower playerId is polite).
- On collision, the polite peer rolls back and accepts the remote offer; the impolite peer ignores
  the incoming offer.
- ICE restart on network change (`iceconnectionstate = disconnected` for > 3 s).
- A new peer connection is created if renegotiation fails twice.

## 5. ICE, STUN, TURN

- **STUN:** free public STUN is acceptable for discovery, but do not depend on a single host. Use
  two well-known STUN servers and allow an override.
- **TURN:** needed for symmetric NAT and restrictive networks. Use Metered Open Relay
  (20 GB/month free) or a self-hosted coturn on a free-tier VM if terms allow. Credentials are
  minted server-side:

```
username = `${expiry}:${playerId}`
password = HMAC-SHA1(turnSecret, username)   // coturn REST convention
ttl      = 3600 s
```

- Never ship the TURN secret to the client. The gateway returns `{ urls, username, credential, ttl }`.
- Prefer `turns:` (TLS) on 443 for restrictive networks; include `turn:` UDP as a fallback.
- Relay-only mode forces `iceTransportPolicy: "relay"`.
- Budget: one talking peer uplink ~40 kbps (Opus 32 kbps + overhead) × (n−1) peers. At 8 players
  that is ~280 kbps from one speaker; fine on broadband, poor on mobile. Warn on cellular.

## 6. Audio pipeline

```
getUserMedia({ audio: { echoCancellation, noiseSuppression, autoGainControl } })
  → MediaStreamAudioSourceNode
  → high-pass (80 Hz) → compressor → gain (PTT gate)
  → MediaStreamAudioDestinationNode → RTCRtpSender
```

- **Codec:** Opus, mono, 32 kbps target; `maxaveragebitrate=32000`, `useinbandfec=1`,
  `ptime=20`, DTX on.
- **PTT gate:** a GainNode ramps 0 → 1 over 15 ms on press and 1 → 0 over 80 ms on release to
  avoid clicks. The mic track can stay live while muted at the sender; the receiver also applies a
  gate.
- **Receiver:** one `MediaStreamAudioSourceNode` per peer → gain → analyser (for active-speaker UI)
  → master voice bus.
- **Echo:** browser AEC is on by default; recommend headphones in the UI.
- **Noise:** browser suppression is on by default; a “raw” option is available for music-quality
  mics, at the cost of background noise.
- **Volume:** per-peer volume slider and per-peer mute, persisted locally.
- **Spatialization:** optional light stereo pan by seat position (±0.25), off by default to avoid
  fatigue. No HRTF.

### Ducking

The voice bus feeds an analyser. When speech is detected above threshold for > 120 ms, music and
ambience duck by −9 dB over 250 ms and recover over 600 ms. SFX duck by −3 dB. See
[Audio design](../design/animation-audio.md#buses) for the bus graph and
[ducking](../design/animation-audio.md#ducking) for the voice ramp.

## 7. Table, gallery, and spectators

- **Active voice roster:** active players who enabled voice.
- **Gallery roster:** eliminated players and spectators. Separate mesh or a one-way listen feed.
- Default: eliminated players are moved to the gallery and cannot talk to active players, to avoid
  leaking hidden information after death.
- Host can allow “table talk” (eliminated players stay in the main roster) as a casual option. It is
  labeled as a hidden-information risk.
- Spectators are listen-only and never in the active roster.
- A player who mutes themselves remains in the roster but sends silence.

## 8. Permissions and UX

- Voice is **off** until the player clicks “Enable voice”. The click is the user gesture required
  for `getUserMedia` and for resuming the AudioContext.
- Before the browser prompt, show a short disclosure:
  - “Voice is peer-to-peer. Other players can see your IP address. Use headphones. Nothing is
    recorded.”
  - Buttons: Enable, Enable relay-only, Not now.
- If permission is denied, show how to re-enable in browser settings; do not nag.
- Device picker: input device, output device (where supported), test tone, level meter.
- A persistent mic indicator shows when the mic is hot. PTT state is visible to the table.
- On mobile, PTT is a large thumb button; open mic is discouraged on cellular.
- Auto-disable transmit when the tab is hidden (unless the player pins it).

## 9. Failure modes and fallbacks

| Failure | Response |
|---|---|
| Mic permission denied | Listen-only; game unaffected |
| `getUserMedia` missing (insecure context) | Voice disabled with explanation |
| ICE fails for a peer | Retry with TURN; then show “voice unavailable with X” |
| TURN quota exhausted | Relay-only peers fail; direct peers continue; warn |
| Peer connection drops | Reconnect once, then drop that peer only |
| CPU overload (many speakers) | Reduce to mono, lower bitrate, suggest PTT |
| 8-player mesh unstable | Cap voice at 6, or move to SFU |
| Network change (Wi-Fi → cell) | ICE restart; renegotiate |
| Suspended AudioContext | Resume on next gesture |
| Echo | Prompt headphones; enable AEC; per-peer mute |

### SFU upgrade path

If mesh at 8 players fails measured tests (CPU > 30% on the dev machine, packet loss > 5%, or
audible breakup):

1. Cap active voice at 4–6 players per table; gallery listen-only.
2. Or self-host LiveKit OSS / mediasoup on a small VPS (not free, but cheap) and keep the same
   client signaling shape behind a flag.
3. Or use LiveKit Cloud’s free tier only for small tables, accepting the 5,000 participant-minute
   ceiling.

The client should hide the topology behind a `VoiceTransport` interface so the switch is not a
rewrite. The DO relays signaling either way.

## 10. Moderation and safety

- Host can mute a player (server-enforced roster flag) and remove them from voice.
- Kicked players are removed from the roster and their signaling is dropped.
- No recording, no transcription, no server-side monitoring.
- Rate-limit signaling to prevent SDP floods.
- Do not auto-join voice; do not auto-play remote audio before a gesture.
- Report path is a mailto link; voice is explicitly “friends only” in v1.

## 11. Testing

| Test | Method |
|---|---|
| Two-client audio | Playwright with fake media (`--use-fake-device-for-media-stream`) |
| PTT gating | Unit test the gain ramp and track enabled state |
| Ducking | Analyser-driven test with synthetic speech tone |
| Signaling validation | Integration test: bad target, oversized SDP, rate limit |
| TURN credential minting | Unit test HMAC + expiry; assert secret absent from bundle |
| Mesh at 8 | Manual matrix: Chrome/Firefox/Safari, wired/Wi-Fi/cell, NAT types |
| Network change | Chrome DevTools offline/online, ICE restart |
| Echo/feedback | Manual with speakers and headphones |
| CPU impact | Performance trace with 8 peers, one speaker; frame budget check |

## 12. Decisions

| ID | Decision | Why |
|---|---|---|
| V-01 | Full mesh, PTT default | Free, simple, viable at 8 when few speak |
| V-02 | Signaling via the table DO | No extra service; same auth boundary |
| V-03 | Metered Open Relay TURN, server-minted credentials | Free 20 GB/month, no secret in client |
| V-04 | Eliminated players move to gallery voice | Prevents hidden-info leakage |
| V-05 | Voice off by default, explicit consent | Privacy, browser gestures, mobile data |
| V-06 | `VoiceTransport` abstraction | SFU upgrade without a rewrite |
| V-07 | Opus 32 kbps mono, DTX, FEC | Quality/bandwidth balance for speech |
| V-08 | −9 dB music duck under speech | Clear speech without killing atmosphere |

## 13. Open questions

- Does the chosen TURN provider permit this use under its free terms at expected volume? Verify
  before M5.
- Should eliminated players hear the active table (listen-only) or be fully separated? Default is
  separated; confirm with playtests.
- Is stereo pan by seat worth the fatigue? Default off; A/B in M4.
- Mobile Safari PTT reliability with the screen locked is unknown; test early and document limits.
