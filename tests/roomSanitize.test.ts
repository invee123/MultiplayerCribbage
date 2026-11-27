import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  createDefaultTeams,
  dealRound,
  seatsFromTeams,
  startCardGame,
} from '../src/lib/cribbageEngine.ts'
import {
  DISPLAY_PEER_PREFIX,
  sanitizeStateForBaseline,
  sanitizeStateForPeer,
  type CribbageRoomState,
} from '../src/lib/room.ts'

describe('Room state sanitization', () => {
  it('never leaks other players hands, crib, or deck to peers, displays, or baseline', () => {
    const teams = createDefaultTeams(2)
    const rawSeats = seatsFromTeams(teams)
    const seats = [
      { ...rawSeats[0], peerId: 'cribbage-host-1' },
      { ...rawSeats[1], peerId: 'cribbage-g-guest1' },
    ]
    const started = startCardGame(seats, teams)
    const dealt = dealRound(started.cardGame)

    const roomState: CribbageRoomState = {
      stateSeq: 1,
      appMode: 'cards',
      targetScore: 121,
      peerCount: 2,
      teams: started.teams,
      dealerTeamIndex: 0,
      pegLog: [],
      players: [],
      cardGame: dealt.cardGame,
      myHand: [],
      myInitialHand: [],
      handCounts: {},
      cribCount: 0,
      canUndo: false,
      canRedo: false,
    }

    const baseline = sanitizeStateForBaseline(roomState, dealt.secrets)
    assert.equal(baseline.myHand.length, 0)
    assert.equal(baseline.myInitialHand.length, 0)
    assert.equal(baseline.cardGame.revealedCrib, null)
    assert.deepEqual(baseline.cardGame.revealedHands, {})

    const displayView = sanitizeStateForPeer(
      roomState,
      dealt.secrets,
      `${DISPLAY_PEER_PREFIX}tv1`,
    )
    assert.equal(displayView.myHand.length, 0)
    assert.equal(displayView.myInitialHand.length, 0)

    const guestView = sanitizeStateForPeer(roomState, dealt.secrets, 'cribbage-g-guest1')
    assert.equal(guestView.myHand.length, 6)
    assert.deepEqual(guestView.myHand, dealt.secrets.hands[seats[1].id])

    const hostView = sanitizeStateForPeer(roomState, dealt.secrets, 'cribbage-host-1')
    assert.deepEqual(hostView.myHand, dealt.secrets.hands[seats[0].id])
    assert.notDeepEqual(hostView.myHand, guestView.myHand)
  })
})
