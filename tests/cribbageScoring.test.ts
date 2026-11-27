import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  createDeck,
  scoreHand,
  scorePeggingPlay,
  type Card,
  type Rank,
  type Suit,
} from '../src/lib/cribbageScoring.ts'

const c = (rank: Rank, suit: Suit): Card => ({
  id: `${rank}${suit}`,
  rank,
  suit,
})

describe('createDeck', () => {
  it('creates 52 unique cards', () => {
    const deck = createDeck()
    assert.equal(deck.length, 52)
    assert.equal(new Set(deck.map((card) => card.id)).size, 52)
  })
})

describe('scoreHand', () => {
  it('scores the perfect 29-point hand', () => {
    const hand = [c(5, 'S'), c(5, 'H'), c(5, 'D'), c(11, 'C')]
    const starter = c(5, 'C')
    const res = scoreHand(hand, starter, false)
    assert.equal(res.total, 29)
  })

  it('scores a 0-point (19) hand', () => {
    const hand = [c(2, 'S'), c(4, 'H'), c(6, 'D'), c(8, 'C')]
    const starter = c(10, 'S')
    const res = scoreHand(hand, starter, false)
    assert.equal(res.total, 0)
  })

  it('scores single, double, triple, quadruple, and double-double runs', () => {
    // Double run of 3: A, 2, 3, 3, 5 (total sum 14 < 15, mixed suits) -> pair (2) + double run (6) = 8
    assert.equal(
      scoreHand([c(1, 'S'), c(2, 'H'), c(3, 'D'), c(3, 'C')], c(5, 'S'), false).total,
      8,
    )
    // Triple run of 3: 7, 7, 7, 8, 9 -> 15s (7+8 x3 = 6) + trips (6) + triple run (9) = 21
    assert.equal(
      scoreHand([c(7, 'S'), c(7, 'H'), c(7, 'D'), c(8, 'C')], c(9, 'S'), false).total,
      21,
    )
    // Double-double run of 3: A, A, 2, 2, 3 -> pairs(4) + 4*3(12) = 16
    assert.equal(
      scoreHand([c(1, 'S'), c(1, 'H'), c(2, 'D'), c(2, 'C')], c(3, 'S'), false).total,
      16,
    )
  })

  it('enforces 4-card vs 5-card flush rules for hand vs crib', () => {
    const fourSpades = [c(2, 'S'), c(4, 'S'), c(6, 'S'), c(8, 'S')]
    const offSuitStarter = c(10, 'H')
    const matchingStarter = c(10, 'S')

    assert.equal(scoreHand(fourSpades, offSuitStarter, false).total, 4)
    assert.equal(scoreHand(fourSpades, offSuitStarter, true).total, 0)
    assert.equal(scoreHand(fourSpades, matchingStarter, true).total, 5)
  })

  it('scores His Nobs only when Jack in hand matches starter suit', () => {
    const hand = [c(11, 'H'), c(3, 'C'), c(7, 'D'), c(9, 'S')]
    assert.equal(scoreHand(hand, c(4, 'H'), false).total, 1)
    assert.equal(scoreHand(hand, c(4, 'S'), false).total, 0)
    // Jack as starter does not give His Nobs
    assert.equal(
      scoreHand([c(3, 'H'), c(4, 'C'), c(7, 'D'), c(9, 'S')], c(11, 'H'), false).total,
      0,
    )
  })
})

describe('scorePeggingPlay', () => {
  it('scores 15, 31, pairs, trips, quads, and out-of-order runs', () => {
    // 5 + 10 = 15 (+2)
    assert.equal(scorePeggingPlay([c(5, 'S'), c(10, 'H')], 15).total, 2)

    // Pair -> Pair Royal -> Double Pair Royal
    assert.equal(scorePeggingPlay([c(3, 'S'), c(3, 'H')], 6).total, 2)
    assert.equal(scorePeggingPlay([c(3, 'S'), c(3, 'H'), c(3, 'D')], 9).total, 6)
    assert.equal(
      scorePeggingPlay([c(3, 'S'), c(3, 'H'), c(3, 'D'), c(3, 'C')], 12).total,
      12,
    )

    // Out-of-order run of 4: 4, 2, 5, 3
    assert.equal(
      scorePeggingPlay([c(4, 'S'), c(2, 'H'), c(5, 'D'), c(3, 'C')], 14).total,
      4,
    )

    // Broken run when duplicate rank precedes: 3, 4, 3, 5 -> suffix 4,3,5 is run of 3
    const broken = scorePeggingPlay([c(3, 'S'), c(4, 'H'), c(3, 'D'), c(5, 'C')], 15)
    // 15 (+2) + Run of 3 (+3) = 5
    assert.equal(broken.total, 5)

    // 31 (+2)
    assert.equal(
      scorePeggingPlay([c(10, 'S'), c(10, 'H'), c(10, 'D'), c(1, 'C')], 31).total,
      2,
    )
  })
})
