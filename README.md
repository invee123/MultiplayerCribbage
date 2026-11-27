# Multiplayer Cribbage

A Svelte 5 + TypeScript Cribbage board and full-game card engine supporting **2 or 3 teams** of **1 or 2 players per team** (2–6 total players), locally or across devices over MQTT.

## Play Modes

- **Board Only (Physical Deck)**: Bring your own real cards and peg scores on a 3-street S-curve 121-point (or 61-point) board—either on a single local device or synced across phones/tablets. Includes quick-peg buttons, direct hole tapping, Undo/Redo, dealer rotation, and a pegging log.
- **Full Game (Card Engine)**: Complete Cribbage rules across devices or via local pass-and-play (with hand-reveal privacy curtains): cut for deal (with tie-breakers), 2–6 player dealing & crib discards, starter cut with His Heels (+2), pegging (`31`, `Go`, `Last Card`, pairs/runs/15s), and itemized hand/crib counting with immediate sudden-death win checks.

## Multiplayer Architecture

Uses [`mqtt-multiplayer-messaging`](https://github.com/invee123/MQTT-Mulitplayer-Messaging) for star-topology, host-authoritative rooms over MQTT-over-WSS:

- 4-character room codes with built-in QR code invite links
- Per-peer state sanitization so guests receive only their own seat's cards (displays and lobby baselines never receive unrevealed hands)
- Read-only **TV Display Mode** & 4-character TV pairing codes

## Commands

```bash
npm install
npm run dev      # Start local dev server (port 4180)
npm run check    # Svelte + TypeScript typecheck
npm test         # Run unit tests
npm run build    # Production build to dist/
```
