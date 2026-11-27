import {
  assignRoomToTvDisplay as libAssignRoomToTvDisplay,
  brokersForRoom as libBrokersForRoom,
  createMqttDisplayRoom as libCreateMqttDisplayRoom,
  createMqttGuestRoom as libCreateMqttGuestRoom,
  createMqttHostRoom as libCreateMqttHostRoom,
  createMqttTvListener as libCreateMqttTvListener,
  type MqttRoomConfig,
  type MqttRoomTimingOptions,
} from 'mqtt-multiplayer-messaging'
import type { CardGameSecrets } from './cribbageEngine'
import {
  DISPLAY_PEER_PREFIX,
  sanitizeStateForBaseline,
  sanitizeStateForPeer,
  type CribbageIntent,
  type CribbageRoomState,
  type RoomCallbacks,
  type RoomTransport,
} from './room'

export type { MqttRoomTimingOptions }

export type MqttHostRoomOptions = MqttRoomTimingOptions & {
  onJoin?: (
    peerId: string,
    info: { role: 'player' | 'display'; name?: string; playerToken?: string },
  ) => void
}

export type MqttGuestRoomOptions = MqttRoomTimingOptions & {
  peerId?: string
  getPlayerToken?: () => string | null | undefined
}

const CRIBBAGE_MQTT_CONFIG: MqttRoomConfig = {
  topicPrefix: 'cribbage/v1/room',
  peerPrefix: 'cribbage-',
  displayPeerPrefix: DISPLAY_PEER_PREFIX,
}

export function brokersForRoom(code: string, brokers?: readonly string[]): string[] {
  return libBrokersForRoom(code, brokers)
}

function publicBaselineView(state: CribbageRoomState): CribbageRoomState {
  return {
    ...state,
    myHand: [],
    myInitialHand: [],
  }
}

/**
 * Host a star-topology Cribbage room over MQTT.
 */
export function createMqttHostRoom(
  callbacks: RoomCallbacks,
  initialCode?: string,
  options: MqttHostRoomOptions = {},
): RoomTransport {
  const { onJoin, ...timing } = options
  return libCreateMqttHostRoom<CribbageRoomState, CribbageIntent, CardGameSecrets, never>(
    callbacks,
    {
      ...CRIBBAGE_MQTT_CONFIG,
      initialCode,
      timing,
      onJoin,
      sanitizeForPeer: (state, secrets, peerId) =>
        sanitizeStateForPeer(state, secrets, peerId),
      sanitizeForBaseline: (state, secrets) =>
        sanitizeStateForBaseline(state, secrets),
      createJoinIntent: (name) => ({ type: 'join', name }),
    },
  )
}

/** Join a Cribbage room hosted on another device via MQTT. */
export function createMqttGuestRoom(
  rawCode: string,
  callbacks: RoomCallbacks,
  options: MqttGuestRoomOptions = {},
): RoomTransport {
  const { peerId, getPlayerToken, ...timing } = options
  return libCreateMqttGuestRoom<CribbageRoomState, CribbageIntent, CardGameSecrets, never>(
    rawCode,
    callbacks,
    {
      ...CRIBBAGE_MQTT_CONFIG,
      timing,
      peerId,
      getPlayerToken,
      sanitizeBaselineOnReceive: publicBaselineView,
      getStateVersion: (state) => state.stateSeq,
    },
  )
}

/** Connect a read-only TV / big-screen display to a Cribbage room via MQTT. */
export function createMqttDisplayRoom(
  rawCode: string,
  callbacks: RoomCallbacks,
  timing: MqttRoomTimingOptions = {},
): RoomTransport {
  return libCreateMqttDisplayRoom<CribbageRoomState, CribbageIntent, CardGameSecrets, never>(
    rawCode,
    callbacks,
    {
      ...CRIBBAGE_MQTT_CONFIG,
      timing,
      sanitizeBaselineOnReceive: publicBaselineView,
      getStateVersion: (state) => state.stateSeq,
    },
  )
}

/** Listen on a 4-character TV pairing channel so another device can assign a room code. */
export function createMqttTvListener(
  tvCode: string,
  callbacks: {
    onReady?: () => void
    onAssignRoom: (roomCode: string) => void
    onDisconnect?: () => void
  },
): { close: () => void } {
  return libCreateMqttTvListener(tvCode, callbacks, CRIBBAGE_MQTT_CONFIG)
}

/** Send a room code to a TV display listening on its 4-character pairing channel. */
export function assignRoomToTvDisplay(
  tvCode: string,
  roomCode: string,
  options?: { timeoutMs?: number },
): Promise<boolean> {
  return libAssignRoomToTvDisplay(tvCode, roomCode, {
    ...CRIBBAGE_MQTT_CONFIG,
    ...options,
  })
}
