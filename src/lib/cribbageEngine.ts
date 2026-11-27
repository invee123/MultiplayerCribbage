import {
  createDeck,
  pipValue,
  scoreHand,
  scorePeggingPlay,
  shuffleDeck,
  type Card,
  type ScoreBreakdownItem,
} from './cribbageScoring'

export type AppMode = 'board' | 'cards'

export type GamePhase =
  | 'lobby'
  | 'cut-for-deal'
  | 'discard'
  | 'cut-starter'
  | 'pegging'
  | 'counting'
  | 'gameover'

export type Team = {
  id: string
  name: string
  colorIndex: 0 | 1 | 2
  score: number
  prevScore: number
  memberNames: string[]
}

export type Seat = {
  id: string
  name: string
  teamId: string
  peerId: string | null
  seatIndex: number
}

export type PegLogEntry = {
  id: string
  teamId: string
  teamName: string
  delta: number
  fromScore: number
  toScore: number
  reason: string
  ts: number
}

export type PeggedPlay = {
  card: Card
  seatId: string
  teamId: string
}

export type CountingEntry = {
  seatId: string | null
  label: string
  teamId: string
  cards: Card[]
  isCrib: boolean
  total: number
  items: ScoreBreakdownItem[]
}

export type CardGameSecrets = {
  deck: Card[]
  /** Remaining cards in each seat's hand during discard or pegging. */
  hands: Record<string, Card[]>
  /** The 4-card hand kept by each seat after discarding, used during counting. */
  initialHands: Record<string, Card[]>
  crib: Card[]
}

export type CardGameState = {
  phase: GamePhase
  roundNumber: number
  dealerIndex: number
  seats: Seat[]
  activeSeatId: string | null
  /** Seat IDs that still need to cut in cut-for-deal (supports tie-breaker re-cuts). */
  cutPendingSeatIds: string[]
  cutResults: Record<string, Card>
  discardRequired: number
  discardedSeatIds: string[]
  starterCard: Card | null
  runningCount: number
  /** Full sequence of cards played in the current round's pegging phase. */
  peggingHistory: PeggedPlay[]
  /** Cards played since the last 31/Go reset, used for pegging scoring. */
  currentPegRun: PeggedPlay[]
  passedSeatIds: string[]
  lastPlayedBy: string | null
  lastPegCallout: {
    seatId: string
    teamId: string
    points: number
    label: string
  } | null
  /** Order of seatIds (ending with 'crib') to score in counting phase. */
  countingOrder: string[]
  countingStepIndex: number
  revealedHands: Record<string, Card[]>
  revealedCrib: Card[] | null
  countingEntries: CountingEntry[]
  winnerTeamId: string | null
  statusMessage: string
}

export const TEAM_DEFAULTS: ReadonlyArray<{ name: string; colorIndex: 0 | 1 | 2 }> = [
  { name: 'Crimson', colorIndex: 0 },
  { name: 'Cobalt', colorIndex: 1 },
  { name: 'Emerald', colorIndex: 2 },
]

export function createDefaultTeams(count: 2 | 3 = 2): Team[] {
  const safeCount = count === 3 ? 3 : 2
  return TEAM_DEFAULTS.slice(0, safeCount).map((def, idx) => ({
    id: `team-${idx + 1}`,
    name: def.name,
    colorIndex: def.colorIndex,
    score: 0,
    prevScore: 0,
    memberNames: [`Player ${idx + 1}`],
  }))
}

export function createEmptySecrets(): CardGameSecrets {
  return {
    deck: [],
    hands: {},
    initialHands: {},
    crib: [],
  }
}

export function createIdleCardState(): CardGameState {
  return {
    phase: 'lobby',
    roundNumber: 0,
    dealerIndex: 0,
    seats: [],
    activeSeatId: null,
    cutPendingSeatIds: [],
    cutResults: {},
    discardRequired: 0,
    discardedSeatIds: [],
    starterCard: null,
    runningCount: 0,
    peggingHistory: [],
    currentPegRun: [],
    passedSeatIds: [],
    lastPlayedBy: null,
    lastPegCallout: null,
    countingOrder: [],
    countingStepIndex: 0,
    revealedHands: {},
    revealedCrib: null,
    countingEntries: [],
    winnerTeamId: null,
    statusMessage: 'Assign players to teams to begin.',
  }
}

export function skunkStatus(
  score: number,
  targetScore: number,
): 'none' | 'skunk' | 'double-skunk' {
  if (targetScore === 121) {
    if (score < 61) return 'double-skunk'
    if (score < 91) return 'skunk'
    return 'none'
  }
  if (targetScore === 61) {
    if (score < 31) return 'skunk'
    return 'none'
  }
  if (score < Math.floor(targetScore / 2)) return 'double-skunk'
  if (score < Math.floor((targetScore * 3) / 4)) return 'skunk'
  return 'none'
}

export function pegTeam(
  teams: readonly Team[],
  teamId: string,
  delta: number,
  targetScore: number,
  reason = 'Manual peg',
): { teams: Team[]; entry: PegLogEntry | null; won: boolean } {
  const target = teams.find((t) => t.id === teamId)
  if (!target || !Number.isFinite(delta) || delta === 0) {
    return { teams: [...teams], entry: null, won: false }
  }
  const intDelta = Math.trunc(delta)
  const nextScore = Math.max(0, Math.min(targetScore, target.score + intDelta))
  const actualDelta = nextScore - target.score
  if (actualDelta === 0) {
    return { teams: [...teams], entry: null, won: false }
  }
  const nextTeams = teams.map((t) => {
    if (t.id !== teamId) return t
    return {
      ...t,
      prevScore: actualDelta > 0 ? t.score : Math.min(t.prevScore, nextScore),
      score: nextScore,
    }
  })
  const entry: PegLogEntry = {
    id: `peg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    teamId: target.id,
    teamName: target.name,
    delta: actualDelta,
    fromScore: target.score,
    toScore: nextScore,
    reason,
    ts: Date.now(),
  }
  return {
    teams: nextTeams,
    entry,
    won: nextScore >= targetScore,
  }
}

export function setTeamScore(
  teams: readonly Team[],
  teamId: string,
  newScore: number,
  targetScore: number,
  reason = 'Board hole tap',
): { teams: Team[]; entry: PegLogEntry | null; won: boolean } {
  const target = teams.find((t) => t.id === teamId)
  if (!target || !Number.isFinite(newScore)) {
    return { teams: [...teams], entry: null, won: false }
  }
  const clamped = Math.max(0, Math.min(targetScore, Math.trunc(newScore)))
  return pegTeam(teams, teamId, clamped - target.score, targetScore, reason)
}

export function addTeam(teams: readonly Team[]): Team[] {
  if (teams.length >= 3) return [...teams]
  const usedColors = new Set(teams.map((t) => t.colorIndex))
  const nextDef =
    TEAM_DEFAULTS.find((d) => !usedColors.has(d.colorIndex)) ?? TEAM_DEFAULTS[teams.length]
  const nextNum = teams.length + 1
  return [
    ...teams,
    {
      id: `team-${Date.now().toString(36).slice(-4)}-${nextNum}`,
      name: nextDef.name,
      colorIndex: nextDef.colorIndex,
      score: 0,
      prevScore: 0,
      memberNames: [`Player ${nextNum}`],
    },
  ]
}

export function removeTeam(teams: readonly Team[], teamId: string): Team[] {
  if (teams.length <= 2) return [...teams]
  return teams.filter((t) => t.id !== teamId)
}

export function renameTeam(teams: readonly Team[], teamId: string, name: string): Team[] {
  const clean = name.slice(0, 20)
  return teams.map((t) => (t.id === teamId ? { ...t, name: clean } : t))
}

export function setTeamMembers(
  teams: readonly Team[],
  teamId: string,
  memberNames: readonly string[],
): Team[] {
  const clean = memberNames
    .slice(0, 2)
    .map((m, idx) => m.slice(0, 18) || `Player ${idx + 1}`)
  if (clean.length === 0) clean.push('Player 1')
  return teams.map((t) => (t.id === teamId ? { ...t, memberNames: clean } : t))
}

export function resetBoardScores(teams: readonly Team[]): Team[] {
  return teams.map((t) => ({ ...t, score: 0, prevScore: 0 }))
}

export type LobbyPlayer = {
  id: string
  name: string
  teamId: string | null
  peerId: string | null
}

/**
 * Interleaves players across teams (T0P0, T1P0, [T2P0], T0P1, T1P1, [T2P1])
 * so teammates sit opposite and turns alternate fairly across teams.
 */
export function arrangeSeats(
  players: readonly LobbyPlayer[],
  teams: readonly Team[],
): Seat[] {
  const byTeam = teams.map((t) =>
    players.filter((p) => p.teamId === t.id).slice(0, 2),
  )
  const seats: Seat[] = []
  for (let slot = 0; slot < 2; slot += 1) {
    for (let tIdx = 0; tIdx < byTeam.length; tIdx += 1) {
      const p = byTeam[tIdx][slot]
      if (!p) continue
      seats.push({
        id: p.id,
        name: p.name.trim() || `Seat ${seats.length + 1}`,
        teamId: teams[tIdx].id,
        peerId: p.peerId,
        seatIndex: seats.length,
      })
    }
  }
  return seats
}

/**
 * Builds local seats directly from each team's `memberNames` for pass-and-play Card Engine mode.
 */
export function seatsFromTeams(teams: readonly Team[]): Seat[] {
  const lobbyPlayers: LobbyPlayer[] = []
  teams.forEach((team) => {
    const members = team.memberNames.slice(0, 2)
    members.forEach((name, idx) => {
      lobbyPlayers.push({
        id: `${team.id}-p${idx + 1}`,
        name: name.trim() || `${team.name} P${idx + 1}`,
        teamId: team.id,
        peerId: null,
      })
    })
  })
  return arrangeSeats(lobbyPlayers, teams)
}

export function startCardGame(
  seats: readonly Seat[],
  teams: readonly Team[],
): { teams: Team[]; cardGame: CardGameState; secrets: CardGameSecrets } {
  const cleanTeams = resetBoardScores(teams)
  const orderedSeats = seats.map((s, idx) => ({ ...s, seatIndex: idx }))
  const freshDeck = shuffleDeck(createDeck())
  return {
    teams: cleanTeams,
    cardGame: {
      ...createIdleCardState(),
      phase: 'cut-for-deal',
      roundNumber: 0,
      seats: orderedSeats,
      cutPendingSeatIds: orderedSeats.map((s) => s.id),
      activeSeatId: orderedSeats[0]?.id ?? null,
      statusMessage: 'Each player cuts the deck. Lowest card deals first.',
    },
    secrets: {
      deck: freshDeck,
      hands: {},
      initialHands: {},
      crib: [],
    },
  }
}

export function performCutForDeal(
  state: CardGameState,
  secrets: CardGameSecrets,
  seatId: string,
  rng: () => number = Math.random,
): { cardGame: CardGameState; secrets: CardGameSecrets } {
  if (state.phase !== 'cut-for-deal') return { cardGame: state, secrets }
  if (!state.cutPendingSeatIds.includes(seatId)) return { cardGame: state, secrets }

  let deck = secrets.deck.length > 0 ? [...secrets.deck] : shuffleDeck(createDeck(), rng)
  const cutCard = deck.shift()
  if (!cutCard) return { cardGame: state, secrets }

  const nextCutResults = { ...state.cutResults, [seatId]: cutCard }
  const nextPending = state.cutPendingSeatIds.filter((id) => id !== seatId)

  if (nextPending.length > 0) {
    return {
      cardGame: {
        ...state,
        cutPendingSeatIds: nextPending,
        cutResults: nextCutResults,
        activeSeatId: nextPending[0],
        statusMessage: `Waiting for ${nextPending.length} more cut${nextPending.length === 1 ? '' : 's'}…`,
      },
      secrets: { ...secrets, deck },
    }
  }

  // Everyone in this cut round has cut — evaluate lowest rank (Ace = 1 is lowest)
  const allCutEntries = Object.entries(nextCutResults)
  let lowestRank = Infinity
  for (const [, card] of allCutEntries) {
    if (card.rank < lowestRank) lowestRank = card.rank
  }
  const tiedSeatIds = allCutEntries
    .filter(([, card]) => card.rank === lowestRank)
    .map(([id]) => id)

  if (tiedSeatIds.length === 1) {
    const winnerId = tiedSeatIds[0]
    const dealerIndex = Math.max(
      0,
      state.seats.findIndex((s) => s.id === winnerId),
    )
    const dealt = dealRound(
      {
        ...state,
        dealerIndex,
        cutPendingSeatIds: [],
        cutResults: nextCutResults,
      },
      rng,
    )
    const winnerName = state.seats[dealerIndex]?.name ?? 'Dealer'
    return {
      cardGame: {
        ...dealt.cardGame,
        statusMessage: `${winnerName} cut low and deals Round 1.`,
      },
      secrets: dealt.secrets,
    }
  }

  // Tie — clear only the tied seats from cutResults and re-cut among them
  const clearedResults = { ...nextCutResults }
  for (const id of tiedSeatIds) {
    delete clearedResults[id]
  }
  const reDeck = shuffleDeck(createDeck(), rng)
  const tiedNames = tiedSeatIds
    .map((id) => state.seats.find((s) => s.id === id)?.name ?? id)
    .join(' & ')
  return {
    cardGame: {
      ...state,
      cutPendingSeatIds: tiedSeatIds,
      cutResults: clearedResults,
      activeSeatId: tiedSeatIds[0],
      statusMessage: `Tie for low card (${tiedNames})! Re-cut to break tie.`,
    },
    secrets: { ...secrets, deck: reDeck },
  }
}

export function dealRound(
  state: CardGameState,
  rng: () => number = Math.random,
): { cardGame: CardGameState; secrets: CardGameSecrets } {
  const n = state.seats.length
  if (n < 2 || n > 6) return { cardGame: state, secrets: createEmptySecrets() }

  const deck = shuffleDeck(createDeck(), rng)
  let cardsPerPlayer = 5
  let discardRequired = 1
  let blindCribCount = 0

  if (n === 2) {
    cardsPerPlayer = 6
    discardRequired = 2
    blindCribCount = 0
  } else if (n === 3) {
    cardsPerPlayer = 5
    discardRequired = 1
    blindCribCount = 1
  } else if (n === 4) {
    cardsPerPlayer = 5
    discardRequired = 1
    blindCribCount = 0
  } else {
    // 5 or 6 players: 4 cards each + 4 blind cards to crib
    cardsPerPlayer = 4
    discardRequired = 0
    blindCribCount = 4
  }

  const hands: Record<string, Card[]> = {}
  const initialHands: Record<string, Card[]> = {}
  for (const s of state.seats) {
    hands[s.id] = []
  }

  let cursor = 0
  for (let c = 0; c < cardsPerPlayer; c += 1) {
    for (let offset = 1; offset <= n; offset += 1) {
      const seat = state.seats[(state.dealerIndex + offset) % n]
      hands[seat.id].push(deck[cursor++])
    }
  }

  // Sort each hand by rank then suit for comfortable reading
  for (const s of state.seats) {
    hands[s.id].sort((a, b) => a.rank - b.rank || a.suit.localeCompare(b.suit))
  }

  const crib: Card[] = []
  for (let b = 0; b < blindCribCount; b += 1) {
    crib.push(deck[cursor++])
  }

  const remainingDeck = deck.slice(cursor)
  const roundNumber = state.roundNumber + 1
  const cutterSeat = state.seats[(state.dealerIndex + 1) % n]

  if (discardRequired === 0) {
    for (const s of state.seats) {
      initialHands[s.id] = [...hands[s.id]]
    }
    return {
      cardGame: {
        ...state,
        phase: 'cut-starter',
        roundNumber,
        activeSeatId: cutterSeat.id,
        discardRequired: 0,
        discardedSeatIds: state.seats.map((s) => s.id),
        starterCard: null,
        runningCount: 0,
        peggingHistory: [],
        currentPegRun: [],
        passedSeatIds: [],
        lastPlayedBy: null,
        lastPegCallout: null,
        countingOrder: [],
        countingStepIndex: 0,
        revealedHands: {},
        revealedCrib: null,
        countingEntries: [],
        statusMessage: `Round ${roundNumber}: ${cutterSeat.name} cuts the starter card.`,
      },
      secrets: {
        deck: remainingDeck,
        hands,
        initialHands,
        crib,
      },
    }
  }

  return {
    cardGame: {
      ...state,
      phase: 'discard',
      roundNumber,
      activeSeatId: state.seats[0].id,
      discardRequired,
      discardedSeatIds: [],
      starterCard: null,
      runningCount: 0,
      peggingHistory: [],
      currentPegRun: [],
      passedSeatIds: [],
      lastPlayedBy: null,
      lastPegCallout: null,
      countingOrder: [],
      countingStepIndex: 0,
      revealedHands: {},
      revealedCrib: null,
      countingEntries: [],
      statusMessage: `Round ${roundNumber}: Discard ${discardRequired} card${discardRequired === 1 ? '' : 's'} to the crib.`,
    },
    secrets: {
      deck: remainingDeck,
      hands,
      initialHands,
      crib,
    },
  }
}

export function submitDiscard(
  state: CardGameState,
  secrets: CardGameSecrets,
  seatId: string,
  cardIds: readonly string[],
): { cardGame: CardGameState; secrets: CardGameSecrets } {
  if (state.phase !== 'discard') return { cardGame: state, secrets }
  if (state.discardedSeatIds.includes(seatId)) return { cardGame: state, secrets }
  if (cardIds.length !== state.discardRequired) return { cardGame: state, secrets }

  const uniqueIds = Array.from(new Set(cardIds))
  if (uniqueIds.length !== state.discardRequired) return { cardGame: state, secrets }

  const seatHand = secrets.hands[seatId] ?? []
  const discarded: Card[] = []
  const kept: Card[] = []
  for (const card of seatHand) {
    if (uniqueIds.includes(card.id)) discarded.push(card)
    else kept.push(card)
  }
  if (discarded.length !== state.discardRequired) {
    return { cardGame: state, secrets }
  }

  const nextHands = { ...secrets.hands, [seatId]: kept }
  const nextInitialHands = { ...secrets.initialHands, [seatId]: [...kept] }
  const nextCrib = [...secrets.crib, ...discarded]
  const nextDiscardedSeatIds = [...state.discardedSeatIds, seatId]
  const nextSecrets: CardGameSecrets = {
    ...secrets,
    hands: nextHands,
    initialHands: nextInitialHands,
    crib: nextCrib,
  }

  const allDone = state.seats.every((s) => nextDiscardedSeatIds.includes(s.id))
  if (!allDone) {
    const nextPending = state.seats.find((s) => !nextDiscardedSeatIds.includes(s.id))
    return {
      cardGame: {
        ...state,
        discardedSeatIds: nextDiscardedSeatIds,
        activeSeatId: nextPending?.id ?? null,
        statusMessage: `${nextDiscardedSeatIds.length}/${state.seats.length} players discarded to the crib.`,
      },
      secrets: nextSecrets,
    }
  }

  const cutterSeat = state.seats[(state.dealerIndex + 1) % state.seats.length]
  return {
    cardGame: {
      ...state,
      phase: 'cut-starter',
      discardedSeatIds: nextDiscardedSeatIds,
      activeSeatId: cutterSeat.id,
      statusMessage: `Crib is set. ${cutterSeat.name} cuts the starter card.`,
    },
    secrets: nextSecrets,
  }
}

export function cutStarterCard(
  state: CardGameState,
  secrets: CardGameSecrets,
  teams: readonly Team[],
  targetScore: number,
  seatId: string,
): {
  cardGame: CardGameState
  secrets: CardGameSecrets
  teams: Team[]
  pegEntry: PegLogEntry | null
} {
  if (state.phase !== 'cut-starter') {
    return { cardGame: state, secrets, teams: [...teams], pegEntry: null }
  }
  const n = state.seats.length
  const cutterSeat = state.seats[(state.dealerIndex + 1) % n]
  if (seatId !== cutterSeat.id) {
    return { cardGame: state, secrets, teams: [...teams], pegEntry: null }
  }
  const starterCard = secrets.deck[0]
  if (!starterCard) {
    return { cardGame: state, secrets, teams: [...teams], pegEntry: null }
  }
  const nextSecrets: CardGameSecrets = {
    ...secrets,
    deck: secrets.deck.slice(1),
  }

  const dealerSeat = state.seats[state.dealerIndex]
  let nextTeams = [...teams]
  let pegEntry: PegLogEntry | null = null
  let won = false

  if (starterCard.rank === 11 && dealerSeat) {
    const res = pegTeam(
      nextTeams,
      dealerSeat.teamId,
      2,
      targetScore,
      `His Heels (${dealerSeat.name})`,
    )
    nextTeams = res.teams
    pegEntry = res.entry
    won = res.won
  }

  if (won && dealerSeat) {
    return {
      cardGame: {
        ...state,
        phase: 'gameover',
        starterCard,
        activeSeatId: null,
        winnerTeamId: dealerSeat.teamId,
        statusMessage: `His Heels! ${dealerSeat.name} pegs 2 and wins the game!`,
      },
      secrets: nextSecrets,
      teams: nextTeams,
      pegEntry,
    }
  }

  const leadSeat = state.seats[(state.dealerIndex + 1) % n]
  return {
    cardGame: {
      ...state,
      phase: 'pegging',
      starterCard,
      activeSeatId: leadSeat.id,
      runningCount: 0,
      peggingHistory: [],
      currentPegRun: [],
      passedSeatIds: [],
      lastPlayedBy: null,
      lastPegCallout:
        starterCard.rank === 11 && dealerSeat
          ? {
              seatId: dealerSeat.id,
              teamId: dealerSeat.teamId,
              points: 2,
              label: 'His Heels (+2)',
            }
          : null,
      statusMessage:
        starterCard.rank === 11
          ? `His Heels! ${dealerSeat?.name ?? 'Dealer'} +2. ${leadSeat.name} leads pegging.`
          : `Starter is cut. ${leadSeat.name} leads pegging.`,
    },
    secrets: nextSecrets,
    teams: nextTeams,
    pegEntry,
  }
}

export function canSeatPlayAnyCard(
  hand: readonly Card[],
  runningCount: number,
): boolean {
  const remaining = 31 - runningCount
  return hand.some((card) => pipValue(card) <= remaining)
}

function findNextSeatClockwise(
  seats: readonly Seat[],
  fromSeatId: string,
  predicate: (seat: Seat) => boolean,
): Seat | null {
  const startIdx = seats.findIndex((s) => s.id === fromSeatId)
  if (startIdx < 0) return null
  for (let offset = 1; offset <= seats.length; offset += 1) {
    const candidate = seats[(startIdx + offset) % seats.length]
    if (predicate(candidate)) return candidate
  }
  return null
}

function totalRemainingPegCards(
  seats: readonly Seat[],
  hands: Readonly<Record<string, Card[]>>,
): number {
  let count = 0
  for (const seat of seats) {
    count += hands[seat.id]?.length ?? 0
  }
  return count
}

function enterCountingPhase(
  state: CardGameState,
  secrets: CardGameSecrets,
  teams: readonly Team[],
  targetScore: number,
): {
  cardGame: CardGameState
  secrets: CardGameSecrets
  teams: Team[]
  pegEntries: PegLogEntry[]
} {
  const n = state.seats.length
  const countingOrder: string[] = []
  for (let offset = 1; offset <= n; offset += 1) {
    countingOrder.push(state.seats[(state.dealerIndex + offset) % n].id)
  }
  countingOrder.push('crib')

  const baseState: CardGameState = {
    ...state,
    phase: 'counting',
    activeSeatId: null,
    countingOrder,
    countingStepIndex: 0,
    revealedHands: {},
    revealedCrib: null,
    countingEntries: [],
  }

  return scoreCountingAtIndex(baseState, secrets, teams, targetScore, 0)
}

function scoreCountingAtIndex(
  state: CardGameState,
  secrets: CardGameSecrets,
  teams: readonly Team[],
  targetScore: number,
  stepIndex: number,
): {
  cardGame: CardGameState
  secrets: CardGameSecrets
  teams: Team[]
  pegEntries: PegLogEntry[]
} {
  const targetKey = state.countingOrder[stepIndex]
  const starter = state.starterCard
  if (!targetKey || !starter) {
    return { cardGame: state, secrets, teams: [...teams], pegEntries: [] }
  }

  const dealerSeat = state.seats[state.dealerIndex]
  const isCrib = targetKey === 'crib'
  const seat = isCrib ? dealerSeat : state.seats.find((s) => s.id === targetKey)
  if (!seat) {
    return { cardGame: state, secrets, teams: [...teams], pegEntries: [] }
  }

  const cards = isCrib
    ? [...secrets.crib]
    : [...(secrets.initialHands[seat.id] ?? [])]
  const scored = scoreHand(cards, starter, isCrib)

  const label = isCrib ? `${seat.name}'s Crib` : `${seat.name}'s Hand`
  const nextEntry: CountingEntry = {
    seatId: isCrib ? null : seat.id,
    label,
    teamId: seat.teamId,
    cards,
    isCrib,
    total: scored.total,
    items: scored.items,
  }

  const nextRevealedHands = isCrib
    ? state.revealedHands
    : { ...state.revealedHands, [seat.id]: cards }
  const nextRevealedCrib = isCrib ? cards : state.revealedCrib
  const nextEntries = [...state.countingEntries, nextEntry]

  let nextTeams = [...teams]
  const pegEntries: PegLogEntry[] = []
  let won = false

  if (scored.total > 0) {
    const res = pegTeam(nextTeams, seat.teamId, scored.total, targetScore, label)
    nextTeams = res.teams
    if (res.entry) pegEntries.push(res.entry)
    won = res.won
  }

  if (won) {
    const winnerName = nextTeams.find((t) => t.id === seat.teamId)?.name ?? seat.name
    return {
      cardGame: {
        ...state,
        phase: 'gameover',
        countingStepIndex: stepIndex,
        revealedHands: nextRevealedHands,
        revealedCrib: nextRevealedCrib,
        countingEntries: nextEntries,
        winnerTeamId: seat.teamId,
        statusMessage: `${label} scores ${scored.total} — ${winnerName} wins!`,
      },
      secrets,
      teams: nextTeams,
      pegEntries,
    }
  }

  return {
    cardGame: {
      ...state,
      phase: 'counting',
      countingStepIndex: stepIndex,
      revealedHands: nextRevealedHands,
      revealedCrib: nextRevealedCrib,
      countingEntries: nextEntries,
      statusMessage: `${label}: ${scored.total} point${scored.total === 1 ? '' : 's'}.`,
    },
    secrets,
    teams: nextTeams,
    pegEntries,
  }
}

export function playPeggingCard(
  state: CardGameState,
  secrets: CardGameSecrets,
  teams: readonly Team[],
  targetScore: number,
  seatId: string,
  cardId: string,
): {
  cardGame: CardGameState
  secrets: CardGameSecrets
  teams: Team[]
  pegEntries: PegLogEntry[]
} {
  if (state.phase !== 'pegging' || state.activeSeatId !== seatId) {
    return { cardGame: state, secrets, teams: [...teams], pegEntries: [] }
  }
  const seat = state.seats.find((s) => s.id === seatId)
  const hand = secrets.hands[seatId] ?? []
  const card = hand.find((c) => c.id === cardId)
  if (!seat || !card) {
    return { cardGame: state, secrets, teams: [...teams], pegEntries: [] }
  }
  const nextCount = state.runningCount + pipValue(card)
  if (nextCount > 31) {
    return { cardGame: state, secrets, teams: [...teams], pegEntries: [] }
  }

  const nextHand = hand.filter((c) => c.id !== cardId)
  const nextHands = { ...secrets.hands, [seatId]: nextHand }
  const nextSecrets: CardGameSecrets = { ...secrets, hands: nextHands }

  const playEntry: PeggedPlay = { card, seatId, teamId: seat.teamId }
  const nextHistory = [...state.peggingHistory, playEntry]
  const nextRun = [...state.currentPegRun, playEntry]
  const pegScore = scorePeggingPlay(
    nextRun.map((p) => p.card),
    nextCount,
  )

  let nextTeams = [...teams]
  const pegEntries: PegLogEntry[] = []
  let callout: CardGameState['lastPegCallout'] = null

  if (pegScore.total > 0) {
    const label = pegScore.items.map((i) => i.label).join(' + ')
    const res = pegTeam(
      nextTeams,
      seat.teamId,
      pegScore.total,
      targetScore,
      `${seat.name}: ${label}`,
    )
    nextTeams = res.teams
    if (res.entry) pegEntries.push(res.entry)
    callout = {
      seatId,
      teamId: seat.teamId,
      points: pegScore.total,
      label: `${label} (+${pegScore.total})`,
    }
    if (res.won) {
      const winnerName = nextTeams.find((t) => t.id === seat.teamId)?.name ?? seat.name
      return {
        cardGame: {
          ...state,
          phase: 'gameover',
          runningCount: nextCount,
          peggingHistory: nextHistory,
          currentPegRun: nextRun,
          lastPlayedBy: seatId,
          lastPegCallout: callout,
          activeSeatId: null,
          winnerTeamId: seat.teamId,
          statusMessage: `${seat.name} pegs ${pegScore.total} (${label}) and wins for ${winnerName}!`,
        },
        secrets: nextSecrets,
        teams: nextTeams,
        pegEntries,
      }
    }
  }

  const remaining = totalRemainingPegCards(state.seats, nextHands)
  if (remaining === 0) {
    // End of pegging: award +1 Last Card if count < 31 (since 31 already awarded +2)
    if (nextCount < 31) {
      const lastRes = pegTeam(
        nextTeams,
        seat.teamId,
        1,
        targetScore,
        `${seat.name}: Last Card`,
      )
      nextTeams = lastRes.teams
      if (lastRes.entry) pegEntries.push(lastRes.entry)
      callout = callout
        ? {
            ...callout,
            points: callout.points + 1,
            label: `${callout.label} + Last Card (+1)`,
          }
        : {
            seatId,
            teamId: seat.teamId,
            points: 1,
            label: 'Last Card (+1)',
          }
      if (lastRes.won) {
        const winnerName = nextTeams.find((t) => t.id === seat.teamId)?.name ?? seat.name
        return {
          cardGame: {
            ...state,
            phase: 'gameover',
            runningCount: nextCount,
            peggingHistory: nextHistory,
            currentPegRun: nextRun,
            lastPlayedBy: seatId,
            lastPegCallout: callout,
            activeSeatId: null,
            winnerTeamId: seat.teamId,
            statusMessage: `${seat.name} scores Last Card and wins for ${winnerName}!`,
          },
          secrets: nextSecrets,
          teams: nextTeams,
          pegEntries,
        }
      }
    }

    const counted = enterCountingPhase(
      {
        ...state,
        runningCount: nextCount,
        peggingHistory: nextHistory,
        currentPegRun: nextRun,
        lastPlayedBy: seatId,
        lastPegCallout: callout,
      },
      nextSecrets,
      nextTeams,
      targetScore,
    )
    return {
      cardGame: counted.cardGame,
      secrets: counted.secrets,
      teams: counted.teams,
      pegEntries: [...pegEntries, ...counted.pegEntries],
    }
  }

  // Cards still remain in pegging
  if (nextCount === 31) {
    const nextLead = findNextSeatClockwise(
      state.seats,
      seatId,
      (s) => (nextHands[s.id]?.length ?? 0) > 0,
    )
    return {
      cardGame: {
        ...state,
        runningCount: 0,
        peggingHistory: nextHistory,
        currentPegRun: [],
        passedSeatIds: [],
        lastPlayedBy: null,
        lastPegCallout: callout,
        activeSeatId: nextLead?.id ?? null,
        statusMessage: `31 for 2! Count resets. ${nextLead?.name ?? 'Next player'} leads.`,
      },
      secrets: nextSecrets,
      teams: nextTeams,
      pegEntries,
    }
  }

  // Find next clockwise seat with cards that hasn't already said Go in this sub-round
  const nextActive = findNextSeatClockwise(
    state.seats,
    seatId,
    (s) =>
      (nextHands[s.id]?.length ?? 0) > 0 && !state.passedSeatIds.includes(s.id),
  )

  if (!nextActive) {
    // This player just played their last card and every other seat with cards has already passed:
    // award +1 Go, reset count to 0, and give lead to next clockwise seat with cards.
    const goRes = pegTeam(
      nextTeams,
      seat.teamId,
      1,
      targetScore,
      `${seat.name}: Go`,
    )
    nextTeams = goRes.teams
    if (goRes.entry) pegEntries.push(goRes.entry)
    const goCallout = callout
      ? {
          ...callout,
          points: callout.points + 1,
          label: `${callout.label} + Go (+1)`,
        }
      : {
          seatId: seat.id,
          teamId: seat.teamId,
          points: 1,
          label: 'Go (+1)',
        }
    if (goRes.won) {
      const winnerName = nextTeams.find((t) => t.id === seat.teamId)?.name ?? seat.name
      return {
        cardGame: {
          ...state,
          phase: 'gameover',
          runningCount: nextCount,
          peggingHistory: nextHistory,
          currentPegRun: nextRun,
          passedSeatIds: [],
          lastPlayedBy: null,
          lastPegCallout: goCallout,
          activeSeatId: null,
          winnerTeamId: seat.teamId,
          statusMessage: `${seat.name} scores 1 for Go and wins for ${winnerName}!`,
        },
        secrets: nextSecrets,
        teams: nextTeams,
        pegEntries,
      }
    }
    const nextLead = findNextSeatClockwise(
      state.seats,
      seatId,
      (s) => (nextHands[s.id]?.length ?? 0) > 0,
    )
    return {
      cardGame: {
        ...state,
        runningCount: 0,
        peggingHistory: nextHistory,
        currentPegRun: [],
        passedSeatIds: [],
        lastPlayedBy: null,
        lastPegCallout: goCallout,
        activeSeatId: nextLead?.id ?? null,
        statusMessage: `Go! ${seat.name} +1. Count resets; ${nextLead?.name ?? 'next player'} leads.`,
      },
      secrets: nextSecrets,
      teams: nextTeams,
      pegEntries,
    }
  }

  return {
    cardGame: {
      ...state,
      runningCount: nextCount,
      peggingHistory: nextHistory,
      currentPegRun: nextRun,
      lastPlayedBy: seatId,
      lastPegCallout: callout,
      activeSeatId: nextActive.id,
      statusMessage: callout
        ? `${seat.name}: ${callout.label}. ${nextActive.name} up (Count: ${nextCount}).`
        : `${seat.name} played. ${nextActive.name} up (Count: ${nextCount}).`,
    },
    secrets: nextSecrets,
    teams: nextTeams,
    pegEntries,
  }
}

export function declareGo(
  state: CardGameState,
  secrets: CardGameSecrets,
  teams: readonly Team[],
  targetScore: number,
  seatId: string,
): {
  cardGame: CardGameState
  secrets: CardGameSecrets
  teams: Team[]
  pegEntry: PegLogEntry | null
} {
  if (state.phase !== 'pegging' || state.activeSeatId !== seatId) {
    return { cardGame: state, secrets, teams: [...teams], pegEntry: null }
  }
  const hand = secrets.hands[seatId] ?? []
  if (canSeatPlayAnyCard(hand, state.runningCount)) {
    return { cardGame: state, secrets, teams: [...teams], pegEntry: null }
  }

  const seat = state.seats.find((s) => s.id === seatId)
  const nextPassed = state.passedSeatIds.includes(seatId)
    ? state.passedSeatIds
    : [...state.passedSeatIds, seatId]

  // Check if any seat with remaining cards hasn't passed yet
  const nextUnpassed = findNextSeatClockwise(
    state.seats,
    seatId,
    (s) =>
      (secrets.hands[s.id]?.length ?? 0) > 0 && !nextPassed.includes(s.id),
  )

  if (nextUnpassed) {
    return {
      cardGame: {
        ...state,
        passedSeatIds: nextPassed,
        activeSeatId: nextUnpassed.id,
        statusMessage: `${seat?.name ?? 'Player'} says Go. ${nextUnpassed.name}'s turn (Count: ${state.runningCount}).`,
      },
      secrets,
      teams: [...teams],
      pegEntry: null,
    }
  }

  // Everyone with remaining cards has passed: award +1 Go to lastPlayedBy's team
  const lastId = state.lastPlayedBy
  const lastSeat = state.seats.find((s) => s.id === lastId)
  let nextTeams = [...teams]
  let pegEntry: PegLogEntry | null = null

  if (lastSeat) {
    const res = pegTeam(
      nextTeams,
      lastSeat.teamId,
      1,
      targetScore,
      `${lastSeat.name}: Go`,
    )
    nextTeams = res.teams
    pegEntry = res.entry
    if (res.won) {
      const winnerName = nextTeams.find((t) => t.id === lastSeat.teamId)?.name ?? lastSeat.name
      return {
        cardGame: {
          ...state,
          phase: 'gameover',
          passedSeatIds: [],
          activeSeatId: null,
          lastPegCallout: {
            seatId: lastSeat.id,
            teamId: lastSeat.teamId,
            points: 1,
            label: 'Go (+1)',
          },
          winnerTeamId: lastSeat.teamId,
          statusMessage: `${lastSeat.name} scores 1 for Go and wins for ${winnerName}!`,
        },
        secrets,
        teams: nextTeams,
        pegEntry,
      }
    }
  }

  const nextLead =
    (lastId &&
      findNextSeatClockwise(
        state.seats,
        lastId,
        (s) => (secrets.hands[s.id]?.length ?? 0) > 0,
      )) ||
    state.seats.find((s) => (secrets.hands[s.id]?.length ?? 0) > 0) ||
    null

  return {
    cardGame: {
      ...state,
      runningCount: 0,
      currentPegRun: [],
      passedSeatIds: [],
      lastPlayedBy: null,
      lastPegCallout: lastSeat
        ? {
            seatId: lastSeat.id,
            teamId: lastSeat.teamId,
            points: 1,
            label: 'Go (+1)',
          }
        : null,
      activeSeatId: nextLead?.id ?? null,
      statusMessage: `Go! ${lastSeat?.name ?? 'Last player'} +1. Count resets; ${nextLead?.name ?? 'next player'} leads.`,
    },
    secrets,
    teams: nextTeams,
    pegEntry,
  }
}

export function advanceCounting(
  state: CardGameState,
  secrets: CardGameSecrets,
  teams: readonly Team[],
  targetScore: number,
  rng: () => number = Math.random,
): {
  cardGame: CardGameState
  secrets: CardGameSecrets
  teams: Team[]
  pegEntries: PegLogEntry[]
} {
  if (state.phase !== 'counting') {
    return { cardGame: state, secrets, teams: [...teams], pegEntries: [] }
  }
  const nextStep = state.countingStepIndex + 1
  if (nextStep < state.countingOrder.length) {
    return scoreCountingAtIndex(state, secrets, teams, targetScore, nextStep)
  }

  // All hands and crib counted — rotate dealer clockwise and deal next round
  const nextDealerIndex = (state.dealerIndex + 1) % state.seats.length
  const dealt = dealRound(
    {
      ...state,
      dealerIndex: nextDealerIndex,
    },
    rng,
  )
  return {
    cardGame: dealt.cardGame,
    secrets: dealt.secrets,
    teams: [...teams],
    pegEntries: [],
  }
}
