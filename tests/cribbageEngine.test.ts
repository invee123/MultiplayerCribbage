import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  addTeam,
  advanceCounting,
  arrangeSeats,
  createDefaultTeams,
  cutStarterCard,
  dealRound,
  declareGo,
  pegTeam,
  performCutForDeal,
  playPeggingCard,
  removeTeam,
  seatsFromTeams,
  skunkStatus,
  startCardGame,
  submitDiscard,
  type CardGameSecrets,
  type CardGameState,
  type Team,
} from '../src/lib/cribbageEngine.ts'
import type { Card, Rank, Suit } from '../src/lib/cribbageScoring.ts'

const card = (rank: Rank, suit: Suit): Card => ({
  id: `${rank}${suit}`,
  rank,
  suit,
})

describe('Board-only team operations', () => {
  it('supports up to 3 teams and clamps pegging to targetScore', () => {
    let teams = createDefaultTeams(2)
    assert.equal(teams.length, 2)
    teams = addTeam(teams)
    assert.equal(teams.length, 3)
    // Cannot exceed 3 teams
    assert.equal(addTeam(teams).length, 3)
    // Remove down to 2, cannot go below 2
    teams = removeTeam(teams, teams[2].id)
    assert.equal(teams.length, 2)
    assert.equal(removeTeam(teams, teams[0].id).length, 2)

    const res = pegTeam(teams, teams[0].id, 130, 121)
    assert.equal(res.teams[0].score, 121)
    assert.equal(res.won, true)
    assert.equal(skunkStatus(60, 121), 'double-skunk')
    assert.equal(skunkStatus(90, 121), 'skunk')
    assert.equal(skunkStatus(91, 121), 'none')
  })
})

describe('Card engine deal & seating across 2, 3, 4, and 6 players', () => {
  it('interleaves seats across 3 teams of 2 players (6 players total)', () => {
    const teams: Team[] = createDefaultTeams(3).map((t) => ({
      ...t,
      memberNames: ['P1', 'P2'],
    }))
    const seats = seatsFromTeams(teams)
    assert.equal(seats.length, 6)
    assert.deepEqual(
      seats.map((s) => s.teamId),
      ['team-1', 'team-2', 'team-3', 'team-1', 'team-2', 'team-3'],
    )

    const started = startCardGame(seats, teams)
    const dealt = dealRound(started.cardGame)
    assert.equal(dealt.cardGame.phase, 'cut-starter')
    assert.equal(dealt.cardGame.discardRequired, 0)
    assert.equal(dealt.secrets.crib.length, 4)
    for (const s of seats) {
      assert.equal(dealt.secrets.hands[s.id].length, 4)
    }
  })

  it('deals 6 cards in 2-player, 5+1 blind crib in 3-player, and 5 cards in 4-player', () => {
    const twoTeams = createDefaultTeams(2)
    const seats2 = arrangeSeats(
      [
        { id: 'p1', name: 'A', teamId: twoTeams[0].id, peerId: 'p1' },
        { id: 'p2', name: 'B', teamId: twoTeams[1].id, peerId: 'p2' },
      ],
      twoTeams,
    )
    const d2 = dealRound(startCardGame(seats2, twoTeams).cardGame)
    assert.equal(d2.cardGame.discardRequired, 2)
    assert.equal(d2.secrets.hands['p1'].length, 6)
    assert.equal(d2.secrets.crib.length, 0)

    const threeTeams = createDefaultTeams(3)
    const seats3 = seatsFromTeams(threeTeams)
    const d3 = dealRound(startCardGame(seats3, threeTeams).cardGame)
    assert.equal(d3.cardGame.discardRequired, 1)
    assert.equal(d3.secrets.hands[seats3[0].id].length, 5)
    assert.equal(d3.secrets.crib.length, 1)

    const fourTeams = createDefaultTeams(2).map((t) => ({
      ...t,
      memberNames: ['P1', 'P2'],
    }))
    const seats4 = seatsFromTeams(fourTeams)
    const d4 = dealRound(startCardGame(seats4, fourTeams).cardGame)
    assert.equal(d4.cardGame.discardRequired, 1)
    assert.equal(d4.secrets.hands[seats4[0].id].length, 5)
    assert.equal(d4.secrets.crib.length, 0)
  })
})

describe('Full round flow: cut, discard, pegging Go, and sudden-death counting', () => {
  it('resolves Go when opponent passes and allows leader to continue before Go point', () => {
    const teams = createDefaultTeams(2)
    const seats = seatsFromTeams(teams)
    // Manually construct pegging state: seat0 (non-dealer) vs seat1 (dealer)
    let state: CardGameState = {
      ...startCardGame(seats, teams).cardGame,
      phase: 'pegging',
      roundNumber: 1,
      dealerIndex: 1,
      activeSeatId: seats[0].id,
      starterCard: card(2, 'C'),
      runningCount: 22,
      peggingHistory: [
        { card: card(10, 'S'), seatId: seats[0].id, teamId: teams[0].id },
        { card: card(10, 'H'), seatId: seats[1].id, teamId: teams[1].id },
        { card: card(2, 'H'), seatId: seats[1].id, teamId: teams[1].id },
      ],
      currentPegRun: [
        { card: card(10, 'S'), seatId: seats[0].id, teamId: teams[0].id },
        { card: card(10, 'H'), seatId: seats[1].id, teamId: teams[1].id },
        { card: card(2, 'H'), seatId: seats[1].id, teamId: teams[1].id },
      ],
      lastPlayedBy: seats[1].id,
    }
    let secrets: CardGameSecrets = {
      deck: [],
      hands: {
        [seats[0].id]: [card(12, 'D')], // Q (10) -> 32 > 31, cannot play on 22
        [seats[1].id]: [card(5, 'D'), card(3, 'S')], // 22+5=27, 27+3=30 <= 31
      },
      initialHands: {
        [seats[0].id]: [card(10, 'S'), card(12, 'D'), card(2, 'S'), card(3, 'S')],
        [seats[1].id]: [card(10, 'H'), card(5, 'D'), card(3, 'S'), card(6, 'H')],
      },
      crib: [card(1, 'S'), card(1, 'H'), card(1, 'D'), card(1, 'C')],
    }

    // seat0 says Go -> turn goes back to seat1 (who can still play 5 and 3)
    const go1 = declareGo(state, secrets, teams, 121, seats[0].id)
    state = go1.cardGame
    secrets = go1.secrets
    assert.equal(state.activeSeatId, seats[1].id)
    assert.equal(state.runningCount, 22)

    // seat1 plays 5 (count=27), then turn wraps to seat1 again (since seat0 passed)
    const play5 = playPeggingCard(state, secrets, go1.teams, 121, seats[1].id, '5D')
    state = play5.cardGame
    secrets = play5.secrets
    assert.equal(state.runningCount, 27)
    assert.equal(state.activeSeatId, seats[1].id)

    // seat1 plays 3 (count=30), seat1 is out of cards & seat0 already passed -> auto +1 Go, count resets, seat0 leads
    const play3 = playPeggingCard(state, secrets, play5.teams, 121, seats[1].id, '3S')
    state = play3.cardGame
    secrets = play3.secrets
    assert.equal(state.runningCount, 0)
    assert.equal(state.activeSeatId, seats[0].id)
    assert.equal(play3.teams[1].score, 1)
    assert.equal(secrets.hands[seats[1].id].length, 0)
  })

  it('plays a complete 2-player round through cut-for-deal, discard, starter, pegging, and counting', () => {
    const teams = createDefaultTeams(2)
    const seats = seatsFromTeams(teams)
    let { cardGame, secrets } = startCardGame(seats, teams)
    // Complete cuts for deal (resolve ties if any)
    while (cardGame.phase === 'cut-for-deal') {
      const nextId = cardGame.cutPendingSeatIds[0]
      const cutRes = performCutForDeal(cardGame, secrets, nextId)
      cardGame = cutRes.cardGame
      secrets = cutRes.secrets
    }
    assert.equal(cardGame.phase, 'discard')

    let curTeams = teams
    for (const s of cardGame.seats) {
      const discardIds = secrets.hands[s.id].slice(0, 2).map((c) => c.id)
      const discRes = submitDiscard(cardGame, secrets, s.id, discardIds)
      cardGame = discRes.cardGame
      secrets = discRes.secrets
    }
    assert.equal(cardGame.phase, 'cut-starter')

    const starterRes = cutStarterCard(
      cardGame,
      secrets,
      curTeams,
      121,
      cardGame.activeSeatId!,
    )
    cardGame = starterRes.cardGame
    secrets = starterRes.secrets
    curTeams = starterRes.teams
    assert.equal(cardGame.phase, 'pegging')

    // Drive pegging cleanly to completion
    let guard = 0
    while (cardGame.phase === 'pegging' && guard < 40) {
      guard += 1
      const activeId = cardGame.activeSeatId!
      const hand = secrets.hands[activeId]
      const playable = hand.find(
        (c) => cardGame.runningCount + (c.rank >= 10 ? 10 : c.rank) <= 31,
      )
      if (playable) {
        const res = playPeggingCard(cardGame, secrets, curTeams, 121, activeId, playable.id)
        cardGame = res.cardGame
        secrets = res.secrets
        curTeams = res.teams
      } else {
        const res = declareGo(cardGame, secrets, curTeams, 121, activeId)
        cardGame = res.cardGame
        secrets = res.secrets
        curTeams = res.teams
      }
    }

    assert.ok(cardGame.phase === 'counting' || cardGame.phase === 'gameover')

    // Step through counting to next round
    if (cardGame.phase === 'counting') {
      const c1 = advanceCounting(cardGame, secrets, curTeams, 121)
      cardGame = c1.cardGame
      curTeams = c1.teams
      if (cardGame.phase === 'counting') {
        const c2 = advanceCounting(cardGame, secrets, curTeams, 121)
        cardGame = c2.cardGame
        curTeams = c2.teams
        if (cardGame.phase === 'counting') {
          const c3 = advanceCounting(cardGame, secrets, curTeams, 121)
          cardGame = c3.cardGame
          assert.equal(cardGame.phase, 'discard')
          assert.equal(cardGame.roundNumber, 2)
        }
      }
    }
  })

  it('triggers sudden-death win for non-dealer before dealer counts', () => {
    const teams = createDefaultTeams(2).map((t, i) =>
      i === 0 ? { ...t, score: 118 } : { ...t, score: 118 },
    )
    const seats = seatsFromTeams(teams)
    // Dealer is seats[1] (team-2), non-dealer is seats[0] (team-1)
    const state: CardGameState = {
      ...startCardGame(seats, teams).cardGame,
      phase: 'pegging',
      roundNumber: 3,
      dealerIndex: 1,
      activeSeatId: seats[0].id,
      starterCard: card(5, 'H'),
      runningCount: 25,
      lastPlayedBy: seats[1].id,
    }
    const secrets: CardGameSecrets = {
      deck: [],
      hands: {
        [seats[0].id]: [card(2, 'S')],
        [seats[1].id]: [],
      },
      initialHands: {
        [seats[0].id]: [card(5, 'S'), card(5, 'D'), card(10, 'C'), card(2, 'S')],
        [seats[1].id]: [card(5, 'C'), card(10, 'H'), card(10, 'D'), card(10, 'S')],
      },
      crib: [card(1, 'S'), card(2, 'H'), card(3, 'D'), card(4, 'C')],
    }

    // Last pegging card triggers counting; non-dealer (seats[0]) counts 10+ points and wins immediately!
    const res = playPeggingCard(state, secrets, teams, 121, seats[0].id, '2S')
    assert.equal(res.cardGame.phase, 'gameover')
    assert.equal(res.cardGame.winnerTeamId, 'team-1')
    assert.equal(res.teams[0].score, 121)
    assert.equal(res.teams[1].score, 118) // Dealer never got to count!
  })
})
