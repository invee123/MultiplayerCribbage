import {
  PUBLIC_STATE_TTL_MS,
  ROOM_CODE_LENGTH,
  displayUrlFor,
  generateRoomCode,
  isDisplayPeerId as isLibDisplayPeerId,
  isExpiredPublicSnapshot,
  normalizeRoomCode,
  parseJoinCode,
  randomToken,
  readDisplayModeFromUrl,
  readRoomFromUrl,
  readTvPairFromUrl,
  roomUrlFor,
  tvPairUrlFor,
  writeRoomToUrl,
  type PublicStateSnapshot as LibPublicStateSnapshot,
  type RoomCallbacks as LibRoomCallbacks,
  type RoomInfo,
  type RoomRole,
  type RoomStatus,
  type RoomTransport as LibRoomTransport,
} from 'mqtt-multiplayer-messaging'
import type {
  AppMode,
  CardGameSecrets,
  CardGameState,
  PegLogEntry,
  Team,
} from './cribbageEngine'
import type { Card } from './cribbageScoring'

export {
  PUBLIC_STATE_TTL_MS,
  ROOM_CODE_LENGTH,
  displayUrlFor,
  generateRoomCode,
  isExpiredPublicSnapshot,
  normalizeRoomCode,
  parseJoinCode,
  randomToken,
  readDisplayModeFromUrl,
  readRoomFromUrl,
  readTvPairFromUrl,
  roomUrlFor,
  tvPairUrlFor,
  writeRoomToUrl,
  type RoomInfo,
  type RoomRole,
  type RoomStatus,
}

export type CribbagePlayer = {
  id: string
  name: string
  teamId: string | null
  isHost: boolean
}

export type CribbageRoomState = {
  stateSeq: number
  appMode: AppMode
  targetScore: number
  peerCount: number
  teams: Team[]
  dealerTeamIndex: number
  pegLog: PegLogEntry[]
  players: CribbagePlayer[]
  cardGame: CardGameState
  /** Remaining cards for the receiving peer's seat only (never populated in baseline). */
  myHand: Card[]
  /** Kept 4-card hand for the receiving peer's seat only (shown for reference during pegging). */
  myInitialHand: Card[]
  handCounts: Record<string, number>
  cribCount: number
  canUndo: boolean
  canRedo: boolean
}

export type CribbageIntent =
  | { type: 'join'; name: string }
  | { type: 'player-name'; name: string }
  | { type: 'pick-team'; teamId: string | null }
  | { type: 'set-app-mode'; appMode: AppMode }
  | { type: 'peg'; teamId: string; delta: number; reason?: string }
  | { type: 'set-score'; teamId: string; score: number }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'add-team' }
  | { type: 'remove-team'; teamId: string }
  | { type: 'rename-team'; teamId: string; name: string }
  | { type: 'set-team-members'; teamId: string; memberNames: string[] }
  | { type: 'rotate-dealer' }
  | { type: 'set-target'; targetScore: number }
  | { type: 'reset-board' }
  | { type: 'start-game' }
  | { type: 'cut-deal' }
  | { type: 'discard'; cardIds: string[] }
  | { type: 'cut-starter' }
  | { type: 'play-card'; cardId: string }
  | { type: 'say-go' }
  | { type: 'next-count' }
  | { type: 'rematch' }
  | { type: 'return-lobby' }

export const DISPLAY_PEER_PREFIX = 'cribbage-d-'

export function isDisplayPeerId(peerId: string): boolean {
  return isLibDisplayPeerId(peerId, DISPLAY_PEER_PREFIX)
}

export type PublicStateSnapshot = LibPublicStateSnapshot<CribbageRoomState>
export type RoomCallbacks = LibRoomCallbacks<CribbageRoomState, CribbageIntent, never>
export type RoomTransport = LibRoomTransport<
  CribbageRoomState,
  CribbageIntent,
  CardGameSecrets,
  never
>

function computeHandCounts(
  state: CribbageRoomState,
  secrets?: CardGameSecrets,
): Record<string, number> {
  if (!secrets) return { ...state.handCounts }
  const counts: Record<string, number> = {}
  for (const seat of state.cardGame.seats) {
    counts[seat.id] = secrets.hands[seat.id]?.length ?? 0
  }
  return counts
}

/**
 * Strips all private hands from the public lobby baseline snapshot.
 * Only already-revealed hands/crib from `counting` or `gameover` remain visible.
 */
export function sanitizeStateForBaseline(
  state: CribbageRoomState,
  secrets?: CardGameSecrets,
): CribbageRoomState {
  return {
    ...state,
    myHand: [],
    myInitialHand: [],
    handCounts: computeHandCounts(state, secrets),
    cribCount: secrets ? secrets.crib.length : state.cribCount,
  }
}

/**
 * Returns a tailored snapshot for `recipientId`:
 * - Display peers receive zero private hand cards.
 * - Player peers receive ONLY their own seat's `myHand` and `myInitialHand`.
 */
export function sanitizeStateForPeer(
  state: CribbageRoomState,
  secrets: CardGameSecrets | undefined,
  recipientId: string,
): CribbageRoomState {
  const handCounts = computeHandCounts(state, secrets)
  const cribCount = secrets ? secrets.crib.length : state.cribCount

  if (isDisplayPeerId(recipientId) || !secrets) {
    return {
      ...state,
      myHand: [],
      myInitialHand: [],
      handCounts,
      cribCount,
    }
  }

  const seat = state.cardGame.seats.find((s) => s.peerId === recipientId)
  if (!seat) {
    return {
      ...state,
      myHand: [],
      myInitialHand: [],
      handCounts,
      cribCount,
    }
  }

  return {
    ...state,
    myHand: [...(secrets.hands[seat.id] ?? [])],
    myInitialHand: [...(secrets.initialHands[seat.id] ?? [])],
    handCounts,
    cribCount,
  }
}
