<script lang="ts">
  import PlayingCard from './PlayingCard.svelte'
  import {
    canSeatPlayAnyCard,
    skunkStatus,
    type CardGameState,
    type Team,
  } from './cribbageEngine'
  import { pipValue, type Card } from './cribbageScoring'
  import type { CribbagePlayer } from './room'

  type Props = {
    isMultiplayer: boolean
    isHost: boolean
    isDisplay: boolean
    myPeerId: string
    teams: readonly Team[]
    players: readonly CribbagePlayer[]
    targetScore: number
    cardGame: CardGameState
    myHand: readonly Card[]
    myInitialHand: readonly Card[]
    handCounts: Readonly<Record<string, number>>
    cribCount: number
    localHandsBySeat?: Readonly<Record<string, readonly Card[]>>
    localInitialHandsBySeat?: Readonly<Record<string, readonly Card[]>>
    onpickteam: (teamId: string | null) => void
    onaddteam: () => void
    onremoveteam: (teamId: string) => void
    onrenameteam: (teamId: string, name: string) => void
    onsetmembers: (teamId: string, memberNames: string[]) => void
    onsettarget: (targetScore: number) => void
    onstartgame: () => void
    oncutdeal: (seatId: string) => void
    ondiscard: (seatId: string, cardIds: string[]) => void
    oncutstarter: (seatId: string) => void
    onplaycard: (seatId: string, cardId: string) => void
    onsaygo: (seatId: string) => void
    onnextcount: () => void
    onrematch: () => void
    onreturnlobby: () => void
  }

  let {
    isMultiplayer,
    isHost,
    isDisplay,
    myPeerId,
    teams,
    players,
    targetScore,
    cardGame,
    myHand,
    myInitialHand,
    handCounts,
    cribCount,
    localHandsBySeat = {},
    localInitialHandsBySeat = {},
    onpickteam,
    onaddteam,
    onremoveteam,
    onrenameteam,
    onsetmembers,
    onsettarget,
    onstartgame,
    oncutdeal,
    ondiscard,
    oncutstarter,
    onplaycard,
    onsaygo,
    onnextcount,
    onrematch,
    onreturnlobby,
  }: Props = $props()

  let selectedDiscardIds = $state<string[]>([])
  let revealedLocalSeatId = $state<string | null>(null)

  const phase = $derived(cardGame.phase)
  const dealerSeat = $derived(cardGame.seats[cardGame.dealerIndex] ?? null)

  const viewingSeat = $derived.by(() => {
    if (isDisplay) return null
    if (isMultiplayer) {
      return cardGame.seats.find((s) => s.peerId === myPeerId) ?? null
    }
    return cardGame.seats.find((s) => s.id === cardGame.activeSeatId) ?? cardGame.seats[0] ?? null
  })

  const visibleHand = $derived.by(() => {
    if (!viewingSeat) return []
    if (isMultiplayer) return myHand
    return localHandsBySeat[viewingSeat.id] ?? []
  })

  const visibleInitialHand = $derived.by(() => {
    if (!viewingSeat) return []
    if (isMultiplayer) return myInitialHand
    return localInitialHandsBySeat[viewingSeat.id] ?? []
  })

  const canStart = $derived.by(() => {
    if (isMultiplayer) {
      const assigned = players.filter((p) => p.teamId && teams.some((t) => t.id === p.teamId))
      const everyTeamHasPlayer = teams.every((t) => assigned.some((p) => p.teamId === t.id))
      return isHost && everyTeamHasPlayer && assigned.length >= 2 && assigned.length <= 6
    }
    const totalSeats = teams.reduce((sum, t) => sum + t.memberNames.length, 0)
    return totalSeats >= 2 && totalSeats <= 6
  })

  const needsPassCurtain = $derived(
    !isMultiplayer &&
      !isDisplay &&
      (phase === 'discard' || phase === 'pegging') &&
      Boolean(viewingSeat) &&
      revealedLocalSeatId !== viewingSeat?.id,
  )

  // Clear local pass curtain & selections when active seat or phase changes
  $effect(() => {
    const _key = `${phase}:${cardGame.roundNumber}:${cardGame.activeSeatId ?? ''}`
    void _key
    selectedDiscardIds = []
    if (!isMultiplayer && revealedLocalSeatId !== cardGame.activeSeatId) {
      revealedLocalSeatId = null
    }
  })

  function toggleDiscardCard(cardId: string) {
    if (selectedDiscardIds.includes(cardId)) {
      selectedDiscardIds = selectedDiscardIds.filter((id) => id !== cardId)
      return
    }
    if (selectedDiscardIds.length >= cardGame.discardRequired) {
      selectedDiscardIds = [...selectedDiscardIds.slice(1), cardId]
      return
    }
    selectedDiscardIds = [...selectedDiscardIds, cardId]
  }

  function submitSelectedDiscard() {
    if (!viewingSeat) return
    if (selectedDiscardIds.length !== cardGame.discardRequired) return
    ondiscard(viewingSeat.id, selectedDiscardIds)
    selectedDiscardIds = []
    revealedLocalSeatId = null
  }

  function toggleLocalMemberCount(team: Team) {
    if (team.memberNames.length >= 2) {
      onsetmembers(team.id, [team.memberNames[0] || 'Player 1'])
    } else {
      onsetmembers(team.id, [team.memberNames[0] || 'Player 1', 'Player 2'])
    }
  }

  function updateLocalMemberName(team: Team, idx: number, value: string) {
    const next = [...team.memberNames]
    next[idx] = value
    onsetmembers(team.id, next)
  }

  function teamForSeat(teamId: string): Team | undefined {
    return teams.find((t) => t.id === teamId)
  }

  const canActCutDeal = $derived(
    Boolean(viewingSeat) &&
      phase === 'cut-for-deal' &&
      cardGame.cutPendingSeatIds.includes(viewingSeat?.id ?? ''),
  )

  const canActDiscard = $derived(
    Boolean(viewingSeat) &&
      phase === 'discard' &&
      !cardGame.discardedSeatIds.includes(viewingSeat?.id ?? ''),
  )

  const canActCutStarter = $derived(
    Boolean(viewingSeat) &&
      phase === 'cut-starter' &&
      cardGame.activeSeatId === viewingSeat?.id,
  )

  const isMyPegTurn = $derived(
    Boolean(viewingSeat) &&
      phase === 'pegging' &&
      cardGame.activeSeatId === viewingSeat?.id,
  )

  const canPlayAny = $derived(canSeatPlayAnyCard(visibleHand, cardGame.runningCount))
  const currentCountEntry = $derived(
    cardGame.countingEntries[cardGame.countingEntries.length - 1] ?? null,
  )
  const isFinalCountStep = $derived(
    cardGame.countingStepIndex >= cardGame.countingOrder.length - 1,
  )
  const winnerTeam = $derived(
    teams.find((t) => t.id === cardGame.winnerTeamId) ?? null,
  )
</script>

<section class="panel" aria-label="Full Cribbage Card Table">
  <div class="table-header-row">
    <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap">
      <strong>
        {#if phase === 'lobby'}
          Table Lobby
        {:else if phase === 'gameover'}
          Game Over
        {:else}
          Round {cardGame.roundNumber}
        {/if}
      </strong>
      {#if dealerSeat && phase !== 'lobby'}
        <span class="dealer-badge">Dealer: {dealerSeat.name}</span>
      {/if}
      {#if phase !== 'lobby'}
        <span class="muted">Crib: {cribCount} cards</span>
      {/if}
    </div>

    {#if phase !== 'lobby' && (!isMultiplayer || isHost) && !isDisplay}
      <button type="button" class="btn btn-sm" onclick={onreturnlobby}>
        Back to Lobby
      </button>
    {/if}
  </div>

  {#if phase === 'lobby'}
    <div class="status-banner" style="margin-bottom: 12px">
      <span>
        {#if isMultiplayer}
          Join a team below (up to 3 teams, 1–2 players per team).
        {:else}
          Configure 2 or 3 teams (1 or 2 players each) for pass-and-play on this device.
        {/if}
      </span>
      <div class="segmented" role="group" aria-label="Target score">
        <button
          type="button"
          class:active={targetScore === 121}
          disabled={isMultiplayer && !isHost}
          onclick={() => onsettarget(121)}
        >
          121 pts
        </button>
        <button
          type="button"
          class:active={targetScore === 61}
          disabled={isMultiplayer && !isHost}
          onclick={() => onsettarget(61)}
        >
          61 pts
        </button>
      </div>
    </div>

    <div class="teams-grid">
      {#each teams as team, idx (team.id)}
        {@const teamPlayers = players.filter((p) => p.teamId === team.id)}
        {@const amInTeam = teamPlayers.some((p) => p.id === myPeerId)}
        <article class={`team-card color-${team.colorIndex}`}>
          <div class="team-card-top">
            <input
              type="text"
              class="team-name-input"
              maxlength="20"
              value={team.name}
              disabled={isMultiplayer && !isHost}
              aria-label={`Team ${idx + 1} name`}
              oninput={(e) => onrenameteam(team.id, e.currentTarget.value)}
            />
            {#if (!isMultiplayer || isHost) && teams.length > 2}
              <button
                type="button"
                class="btn btn-danger btn-sm"
                onclick={() => onremoveteam(team.id)}
              >
                Remove
              </button>
            {/if}
          </div>

          {#if isMultiplayer}
            <div class="team-members-row">
              {#if teamPlayers.length === 0}
                <span class="muted">No players seated yet</span>
              {:else}
                {#each teamPlayers as p (p.id)}
                  <span class="board-score-chip">
                    {p.name}{p.id === myPeerId ? ' (You)' : ''}
                  </span>
                {/each}
              {/if}
            </div>
            {#if !isDisplay}
              <div class="row-between">
                <span class="muted">{teamPlayers.length}/2 seats</span>
                {#if amInTeam}
                  <button type="button" class="btn btn-sm" onclick={() => onpickteam(null)}>
                    Leave Team
                  </button>
                {:else}
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    disabled={teamPlayers.length >= 2}
                    onclick={() => onpickteam(team.id)}
                  >
                    Join {team.name}
                  </button>
                {/if}
              </div>
            {/if}
          {:else}
            <div class="team-members-row">
              {#each team.memberNames as m, mIdx (mIdx)}
                <input
                  type="text"
                  class="member-input"
                  maxlength="18"
                  value={m}
                  placeholder={`Player ${mIdx + 1}`}
                  oninput={(e) => updateLocalMemberName(team, mIdx, e.currentTarget.value)}
                />
              {/each}
              <button
                type="button"
                class="btn btn-sm"
                onclick={() => toggleLocalMemberCount(team)}
              >
                {team.memberNames.length >= 2 ? '1P' : '+2P'}
              </button>
            </div>
          {/if}
        </article>
      {/each}
    </div>

    {#if isMultiplayer}
      {@const unassigned = players.filter((p) => !p.teamId)}
      {#if unassigned.length > 0}
        <p class="muted" style="margin: 10px 0 0">
          Waiting to pick a team: {unassigned.map((p) => p.name).join(', ')}
        </p>
      {/if}
    {/if}

    <div class="toolbar-row">
      <div class="toolbar-group">
        {#if (!isMultiplayer || isHost) && teams.length < 3}
          <button type="button" class="btn" onclick={onaddteam}>
            + Add 3rd Team
          </button>
        {/if}
      </div>
      {#if !isDisplay && (!isMultiplayer || isHost)}
        <button
          type="button"
          class="btn btn-primary"
          disabled={!canStart}
          onclick={onstartgame}
        >
          Deal Cribbage Game
        </button>
      {:else if isMultiplayer && !isHost}
        <span class="muted">Waiting for host to start the game…</span>
      {/if}
    </div>
  {:else}
    <div class="status-banner">
      <span>{cardGame.statusMessage}</span>
      {#if cardGame.lastPegCallout}
        <span class="breakdown-pill">{cardGame.lastPegCallout.label}</span>
      {/if}
    </div>

    <!-- Seat Roster Strip -->
    <div class="seats-strip">
      {#each cardGame.seats as seat (seat.id)}
        {@const team = teamForSeat(seat.teamId)}
        {@const isActive = cardGame.activeSeatId === seat.id}
        {@const count = handCounts[seat.id] ?? 0}
        <div class="seat-pill" class:active={isActive}>
          <span>
            <strong>{seat.name}</strong>
            <span class="muted"> ({team?.name ?? ''})</span>
            {#if seat.id === dealerSeat?.id}
              <span class="dealer-badge" style="margin-left: 4px">D</span>
            {/if}
          </span>
          <span class="muted">
            {#if phase === 'cut-for-deal'}
              {cardGame.cutResults[seat.id] ? 'Cut' : '…'}
            {:else if phase === 'discard'}
              {cardGame.discardedSeatIds.includes(seat.id) ? 'Ready' : `${count} cards`}
            {:else}
              {count} left
            {/if}
          </span>
        </div>
      {/each}
    </div>

    {#if phase === 'cut-for-deal'}
      <div class="pegging-arena">
        <div>
          {#if canActCutDeal && viewingSeat}
            <button
              type="button"
              class="btn btn-primary"
              onclick={() => oncutdeal(viewingSeat.id)}
            >
              Cut Deck ({viewingSeat.name})
            </button>
          {:else}
            <span class="muted">Waiting for cuts…</span>
          {/if}
        </div>
        <div class="card-row">
          {#each cardGame.seats as seat (seat.id)}
            {@const cutCard = cardGame.cutResults[seat.id]}
            <div style="display: flex; flex-direction: column; align-items: center; gap: 4px">
              <PlayingCard card={cutCard ?? null} faceDown={!cutCard} compact />
              <span class="muted" style="font-size: 0.74rem">{seat.name}</span>
            </div>
          {/each}
        </div>
      </div>
    {/if}

    {#if phase === 'cut-starter'}
      <div class="pegging-arena">
        <PlayingCard faceDown />
        <div>
          {#if canActCutStarter && viewingSeat}
            <p style="margin: 0 0 10px">
              <strong>{viewingSeat.name}</strong>, tap to cut the starter card.
            </p>
            <button
              type="button"
              class="btn btn-primary"
              onclick={() => oncutstarter(viewingSeat.id)}
            >
              Cut Starter Card
            </button>
          {:else}
            <p class="muted" style="margin: 0">
              Waiting for {cardGame.seats.find((s) => s.id === cardGame.activeSeatId)?.name ?? 'cutter'} to cut the starter…
            </p>
          {/if}
        </div>
      </div>
    {/if}

    {#if phase === 'pegging'}
      <div class="pegging-arena">
        <div style="display: flex; align-items: center; gap: 12px">
          <div style="text-align: center">
            <PlayingCard card={cardGame.starterCard} compact />
            <div class="muted" style="font-size: 0.72rem; margin-top: 4px">Starter</div>
          </div>
          <div class="count-dial">
            <div class="count-dial-num">{cardGame.runningCount}</div>
            <div class="count-dial-sub">of 31</div>
          </div>
        </div>

        <div class="card-row">
          {#if cardGame.currentPegRun.length === 0}
            <span class="muted">Play a card to begin the count.</span>
          {:else}
            {#each cardGame.currentPegRun as play, i (`${play.card.id}-${i}`)}
              <PlayingCard card={play.card} compact />
            {/each}
          {/if}
        </div>
      </div>
    {/if}

    {#if phase === 'counting' && currentCountEntry}
      <div class="pegging-arena">
        <div style="text-align: center">
          <PlayingCard card={cardGame.starterCard} compact />
          <div class="muted" style="font-size: 0.72rem; margin-top: 4px">Starter</div>
        </div>
        <div>
          <div class="row-between" style="margin-bottom: 8px">
            <strong>{currentCountEntry.label}: {currentCountEntry.total} pts</strong>
            {#if !isDisplay && (!isMultiplayer || isHost)}
              <button type="button" class="btn btn-primary btn-sm" onclick={onnextcount}>
                {isFinalCountStep ? 'Deal Next Round' : 'Next Hand'}
              </button>
            {/if}
          </div>
          <div class="card-row">
            {#each currentCountEntry.cards as c (c.id)}
              <PlayingCard card={c} compact />
            {/each}
          </div>
          <div class="breakdown-pills">
            {#if currentCountEntry.items.length === 0}
              <span class="breakdown-pill">Zero (19-hand!)</span>
            {:else}
              {#each currentCountEntry.items as item, idx (`${item.label}-${idx}`)}
                <span class="breakdown-pill">{item.label} (+{item.points})</span>
              {/each}
            {/if}
          </div>
        </div>
      </div>
    {/if}

    {#if phase === 'gameover' && winnerTeam}
      <div class="pegging-arena">
        <div>
          <strong style="font-size: 1.2rem; color: var(--brass)">
            {winnerTeam.name} Wins!
          </strong>
        </div>
        <div class="row-between">
          <div>
            {#each teams as team (team.id)}
              {@const skunk = team.id === winnerTeam.id ? 'none' : skunkStatus(team.score, targetScore)}
              <div class="muted">
                {team.name}: {team.score}/{targetScore}
                {#if skunk === 'double-skunk'}
                  — Double Skunked!
                {:else if skunk === 'skunk'}
                  — Skunked!
                {/if}
              </div>
            {/each}
          </div>
          {#if !isDisplay && (!isMultiplayer || isHost)}
            <div class="toolbar-group">
              <button type="button" class="btn btn-primary" onclick={onrematch}>
                Rematch
              </button>
              <button type="button" class="btn" onclick={onreturnlobby}>
                Lobby
              </button>
            </div>
          {/if}
        </div>
      </div>
    {/if}

    <!-- Player's Private Hand Dock -->
    {#if viewingSeat && (phase === 'discard' || phase === 'pegging' || phase === 'cut-starter')}
      {#if needsPassCurtain}
        <div class="privacy-curtain">
          <strong>Pass device to {viewingSeat.name}</strong>
          <span class="muted">Other players look away before revealing this hand.</span>
          <button
            type="button"
            class="btn btn-primary"
            onclick={() => (revealedLocalSeatId = viewingSeat.id)}
          >
            Tap to Reveal {viewingSeat.name}'s Hand
          </button>
        </div>
      {:else}
        <div class="hand-dock">
          <div class="row-between">
            <strong>
              {viewingSeat.name}'s Hand
              {#if phase === 'discard' && canActDiscard}
                <span class="muted">
                  — Select {cardGame.discardRequired} for crib ({selectedDiscardIds.length}/{cardGame.discardRequired})
                </span>
              {:else if phase === 'pegging' && isMyPegTurn}
                <span class="muted">— Your turn to play</span>
              {/if}
            </strong>

            {#if phase === 'discard' && canActDiscard}
              <button
                type="button"
                class="btn btn-primary btn-sm"
                disabled={selectedDiscardIds.length !== cardGame.discardRequired}
                onclick={submitSelectedDiscard}
              >
                Send to Crib
              </button>
            {:else if phase === 'pegging' && isMyPegTurn && !canPlayAny}
              <button
                type="button"
                class="btn btn-primary btn-sm"
                onclick={() => onsaygo(viewingSeat.id)}
              >
                Say Go
              </button>
            {/if}
          </div>

          <div class="card-row">
            {#if phase === 'discard' && canActDiscard}
              {#each visibleHand as card (card.id)}
                <PlayingCard
                  {card}
                  interactive
                  playable
                  selected={selectedDiscardIds.includes(card.id)}
                  onclick={() => toggleDiscardCard(card.id)}
                />
              {/each}
            {:else if phase === 'pegging'}
              {#each visibleHand as card (card.id)}
                {@const canPlayCard = isMyPegTurn && cardGame.runningCount + pipValue(card) <= 31}
                <PlayingCard
                  {card}
                  interactive
                  playable={canPlayCard}
                  disabled={!canPlayCard}
                  onclick={() => canPlayCard && onplaycard(viewingSeat.id, card.id)}
                />
              {/each}
              {#if visibleHand.length === 0}
                <span class="muted">All cards pegged — awaiting counting.</span>
              {/if}
            {:else}
              {#each visibleInitialHand.length > 0 ? visibleInitialHand : visibleHand as card (card.id)}
                <PlayingCard {card} />
              {/each}
            {/if}
          </div>
        </div>
      {/if}
    {/if}
  {/if}
</section>
