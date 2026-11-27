export type Suit = 'S' | 'H' | 'D' | 'C'
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13

export type Card = {
  id: string
  rank: Rank
  suit: Suit
}

export type ScoreBreakdownItem = {
  label: string
  points: number
  cards: Card[]
}

export type HandScoreResult = {
  total: number
  items: ScoreBreakdownItem[]
}

export type PeggingScoreResult = {
  total: number
  items: ScoreBreakdownItem[]
}

const SUITS: readonly Suit[] = ['S', 'H', 'D', 'C']
const RANKS: readonly Rank[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]

export function createDeck(): Card[] {
  const deck: Card[] = []
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ id: `${rankLabel(rank)}${suit}`, rank, suit })
    }
  }
  return deck
}

export function shuffleDeck(deck: readonly Card[], rng: () => number = Math.random): Card[] {
  const copy = [...deck]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export function pipValue(card: Pick<Card, 'rank'>): number {
  return card.rank >= 10 ? 10 : card.rank
}

export function rankLabel(rank: Rank): string {
  switch (rank) {
    case 1:
      return 'A'
    case 11:
      return 'J'
    case 12:
      return 'Q'
    case 13:
      return 'K'
    default:
      return String(rank)
  }
}

export function suitSymbol(suit: Suit): string {
  switch (suit) {
    case 'S':
      return '♠'
    case 'H':
      return '♥'
    case 'D':
      return '♦'
    case 'C':
      return '♣'
  }
}

export function isRedSuit(suit: Suit): boolean {
  return suit === 'H' || suit === 'D'
}

export function cardLabel(card: Pick<Card, 'rank' | 'suit'>): string {
  return `${rankLabel(card.rank)}${suitSymbol(card.suit)}`
}

/**
 * Scores a 4-card Cribbage hand (or crib) combined with the starter cut card.
 * Enforces standard Cribbage rules:
 * - Fifteens: 2 pts per subset summing to 15
 * - Pairs: 2 pts per pair of matching rank (trips=6, quads=12)
 * - Runs: maximal consecutive rank runs of length >= 3, multiplied by rank multiplicities
 * - Flush: 4 pts if 4 hand cards share suit (non-crib only), 5 pts if starter also matches;
 *          for crib, 5 pts ONLY if all 5 cards share suit
 * - His Nobs: 1 pt if hand contains a Jack matching the starter's suit
 */
export function scoreHand(
  hand: readonly Card[],
  starter: Card,
  isCrib = false,
): HandScoreResult {
  const all = [...hand, starter]
  const items: ScoreBreakdownItem[] = []

  // 1. Fifteens (check all 2^5 - 1 non-empty subsets of the 5 cards)
  const n = all.length
  for (let mask = 1; mask < 1 << n; mask += 1) {
    let sum = 0
    const subset: Card[] = []
    for (let i = 0; i < n; i += 1) {
      if ((mask & (1 << i)) !== 0) {
        sum += pipValue(all[i])
        subset.push(all[i])
      }
    }
    if (sum === 15) {
      items.push({
        label: `15 (${subset.map(cardLabel).join(' + ')})`,
        points: 2,
        cards: subset,
      })
    }
  }

  // 2. Pairs
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (all[i].rank === all[j].rank) {
        items.push({
          label: `Pair (${cardLabel(all[i])}, ${cardLabel(all[j])})`,
          points: 2,
          cards: [all[i], all[j]],
        })
      }
    }
  }

  // 3. Runs (group by rank, find maximal consecutive rank sequences of length >= 3)
  const byRank = new Map<number, Card[]>()
  for (const card of all) {
    const group = byRank.get(card.rank)
    if (group) group.push(card)
    else byRank.set(card.rank, [card])
  }
  const uniqueRanks = Array.from(byRank.keys()).sort((a, b) => a - b)
  let seqStart = 0
  while (seqStart < uniqueRanks.length) {
    let seqEnd = seqStart
    while (
      seqEnd + 1 < uniqueRanks.length &&
      uniqueRanks[seqEnd + 1] === uniqueRanks[seqEnd] + 1
    ) {
      seqEnd += 1
    }
    const runLen = seqEnd - seqStart + 1
    if (runLen >= 3) {
      let multiplicity = 1
      const involved: Card[] = []
      for (let k = seqStart; k <= seqEnd; k += 1) {
        const cardsAtRank = byRank.get(uniqueRanks[k]) ?? []
        multiplicity *= cardsAtRank.length
        involved.push(...cardsAtRank)
      }
      const points = runLen * multiplicity
      const multPrefix =
        multiplicity === 1
          ? ''
          : multiplicity === 2
            ? 'Double '
            : multiplicity === 3
              ? 'Triple '
              : `${multiplicity}x `
      items.push({
        label: `${multPrefix}Run of ${runLen}`,
        points,
        cards: involved,
      })
    }
    seqStart = seqEnd + 1
  }

  // 4. Flush
  if (hand.length >= 4) {
    const firstSuit = hand[0].suit
    const handFlush = hand.every((c) => c.suit === firstSuit)
    if (handFlush) {
      if (starter.suit === firstSuit) {
        items.push({
          label: '5-Card Flush',
          points: 5,
          cards: all,
        })
      } else if (!isCrib) {
        items.push({
          label: '4-Card Flush',
          points: 4,
          cards: [...hand],
        })
      }
    }
  }

  // 5. His Nobs (Jack in hand matching starter suit)
  const nobs = hand.find((c) => c.rank === 11 && c.suit === starter.suit)
  if (nobs) {
    items.push({
      label: `His Nobs (${cardLabel(nobs)})`,
      points: 1,
      cards: [nobs, starter],
    })
  }

  const total = items.reduce((acc, item) => acc + item.points, 0)
  return { total, items }
}

/**
 * Scores the card just played onto `pileAfterPlay` (whose last element is the card just played)
 * at the resulting `runningCount` (<= 31).
 */
export function scorePeggingPlay(
  pileAfterPlay: readonly Card[],
  runningCount: number,
): PeggingScoreResult {
  if (pileAfterPlay.length === 0) {
    return { total: 0, items: [] }
  }
  const items: ScoreBreakdownItem[] = []
  const last = pileAfterPlay[pileAfterPlay.length - 1]

  // Fifteen & Thirty-One
  if (runningCount === 15) {
    items.push({ label: 'Fifteen', points: 2, cards: [last] })
  } else if (runningCount === 31) {
    items.push({ label: 'Thirty-One', points: 2, cards: [last] })
  }

  // Trailing matching ranks (Pair = 2, Pair Royal = 6, Double Pair Royal = 12)
  let sameRankCount = 1
  for (let i = pileAfterPlay.length - 2; i >= 0; i -= 1) {
    if (pileAfterPlay[i].rank === last.rank) {
      sameRankCount += 1
    } else {
      break
    }
  }
  if (sameRankCount === 2) {
    items.push({
      label: 'Pair',
      points: 2,
      cards: pileAfterPlay.slice(-2),
    })
  } else if (sameRankCount === 3) {
    items.push({
      label: 'Pair Royal (3 of a kind)',
      points: 6,
      cards: pileAfterPlay.slice(-3),
    })
  } else if (sameRankCount === 4) {
    items.push({
      label: 'Double Pair Royal (4 of a kind)',
      points: 12,
      cards: pileAfterPlay.slice(-4),
    })
  }

  // Longest suffix run of length >= 3 (order-independent consecutive ranks, no duplicate ranks)
  let bestRunLen = 0
  const maxCheck = pileAfterPlay.length
  for (let len = 3; len <= maxCheck; len += 1) {
    const slice = pileAfterPlay.slice(maxCheck - len)
    const ranks = new Set<number>()
    let minRank = Infinity
    let maxRank = -Infinity
    let hasDuplicate = false
    for (const c of slice) {
      if (ranks.has(c.rank)) {
        hasDuplicate = true
        break
      }
      ranks.add(c.rank)
      if (c.rank < minRank) minRank = c.rank
      if (c.rank > maxRank) maxRank = c.rank
    }
    if (!hasDuplicate && maxRank - minRank === len - 1) {
      bestRunLen = len
    }
  }
  if (bestRunLen >= 3) {
    items.push({
      label: `Run of ${bestRunLen}`,
      points: bestRunLen,
      cards: pileAfterPlay.slice(-bestRunLen),
    })
  }

  const total = items.reduce((acc, item) => acc + item.points, 0)
  return { total, items }
}
