<script lang="ts">
  import { skunkStatus, type PegLogEntry, type Team } from './cribbageEngine'

  type Props = {
    teams: readonly Team[]
    targetScore: number
    dealerTeamIndex: number
    pegLog: readonly PegLogEntry[]
    canUndo: boolean
    canRedo: boolean
    canEditStructure?: boolean
    onpeg: (teamId: string, delta: number, reason?: string) => void
    onundo: () => void
    onredo: () => void
    onaddteam: () => void
    onremoveteam: (teamId: string) => void
    onrenameteam: (teamId: string, name: string) => void
    onsetmembers: (teamId: string, memberNames: string[]) => void
    onrotatedealer: () => void
    onsettarget: (targetScore: number) => void
    onreset: () => void
  }

  let {
    teams,
    targetScore,
    dealerTeamIndex,
    pegLog,
    canUndo,
    canRedo,
    canEditStructure = true,
    onpeg,
    onundo,
    onredo,
    onaddteam,
    onremoveteam,
    onrenameteam,
    onsetmembers,
    onrotatedealer,
    onsettarget,
    onreset,
  }: Props = $props()

  const QUICK_PEGS = [1, 2, 3, 4, 6, 8, 10, 12] as const

  let customInputs = $state<Record<string, string>>({})
  let showLog = $state(false)
  let resetArmed = $state(false)

  const winner = $derived(teams.find((t) => t.score >= targetScore) ?? null)

  function toggleMemberCount(team: Team) {
    if (team.memberNames.length >= 2) {
      onsetmembers(team.id, [team.memberNames[0] || 'Player 1'])
    } else {
      onsetmembers(team.id, [team.memberNames[0] || 'Player 1', 'Player 2'])
    }
  }

  function updateMemberName(team: Team, index: number, value: string) {
    const next = [...team.memberNames]
    next[index] = value
    onsetmembers(team.id, next)
  }

  function applyCustomDelta(teamId: string, sign: 1 | -1) {
    const raw = (customInputs[teamId] ?? '').trim()
    const num = Number(raw)
    if (!Number.isFinite(num) || num <= 0) return
    onpeg(teamId, sign * Math.trunc(num), sign > 0 ? 'Custom peg' : 'Adjustment')
    customInputs[teamId] = ''
  }

  function handleResetClick() {
    if (!resetArmed) {
      resetArmed = true
      window.setTimeout(() => {
        resetArmed = false
      }, 2800)
      return
    }
    resetArmed = false
    onreset()
  }
</script>

<section class="panel" aria-label="Physical Deck Board Controls">
  {#if winner}
    <div class="banner-alert" style="margin-bottom: 12px">
      <div>
        <strong>{winner.name} wins!</strong>
        <span class="muted" style="margin-left: 8px">
          {#each teams.filter((t) => t.id !== winner.id) as loser (loser.id)}
            {@const skunk = skunkStatus(loser.score, targetScore)}
            {loser.name}: {loser.score}
            {#if skunk === 'double-skunk'}
              (Double Skunked!)
            {:else if skunk === 'skunk'}
              (Skunked!)
            {/if}
            {' '}
          {/each}
        </span>
      </div>
      <button type="button" class="btn btn-primary btn-sm" onclick={onreset}>
        New Game
      </button>
    </div>
  {/if}

  <div class="teams-grid">
    {#each teams as team, idx (team.id)}
      <article class={`team-card color-${team.colorIndex}`}>
        <div class="team-card-top">
          <div class="team-identity">
            <input
              type="text"
              class="team-name-input"
              maxlength="20"
              value={team.name}
              aria-label={`Team ${idx + 1} name`}
              oninput={(e) => onrenameteam(team.id, e.currentTarget.value)}
            />
            {#if idx === dealerTeamIndex}
              <span class="dealer-badge">Dealer</span>
            {/if}
          </div>
          <div class="team-score-readout">
            <span class="team-score-big">{team.score}</span>
            <span class="team-score-prev">
              Prev {team.prevScore}
              {#if team.score > team.prevScore}
                (+{team.score - team.prevScore})
              {/if}
            </span>
          </div>
        </div>

        <div class="team-members-row">
          {#each team.memberNames as member, mIdx (mIdx)}
            <input
              type="text"
              class="member-input"
              maxlength="18"
              value={member}
              placeholder={`Player ${mIdx + 1}`}
              aria-label={`${team.name} player ${mIdx + 1}`}
              oninput={(e) => updateMemberName(team, mIdx, e.currentTarget.value)}
            />
          {/each}
          {#if canEditStructure}
            <button
              type="button"
              class="btn btn-sm"
              onclick={() => toggleMemberCount(team)}
              title={team.memberNames.length >= 2 ? 'Switch to 1 player' : 'Add 2nd partner'}
            >
              {team.memberNames.length >= 2 ? '1P' : '+2P'}
            </button>
            {#if teams.length > 2}
              <button
                type="button"
                class="btn btn-danger btn-sm"
                onclick={() => onremoveteam(team.id)}
                title="Remove team"
              >
                ×
              </button>
            {/if}
          {/if}
        </div>

        <div class="peg-btn-grid">
          {#each QUICK_PEGS as pts (pts)}
            <button
              type="button"
              class="btn"
              disabled={Boolean(winner)}
              onclick={() => onpeg(team.id, pts, `+${pts} peg`)}
            >
              +{pts}
            </button>
          {/each}
        </div>

        <div class="custom-peg-row">
          <input
            type="number"
            min="1"
            max="50"
            class="custom-peg-input"
            placeholder="Pts"
            value={customInputs[team.id] ?? ''}
            aria-label={`Custom points for ${team.name}`}
            oninput={(e) => (customInputs[team.id] = e.currentTarget.value)}
            onkeydown={(e) => {
              if (e.key === 'Enter') applyCustomDelta(team.id, 1)
            }}
          />
          <button
            type="button"
            class="btn btn-sm"
            disabled={Boolean(winner)}
            onclick={() => applyCustomDelta(team.id, 1)}
          >
            Add
          </button>
          <button
            type="button"
            class="btn btn-sm"
            onclick={() => applyCustomDelta(team.id, -1)}
          >
            Sub
          </button>
          <button
            type="button"
            class="btn btn-sm"
            style="margin-left: auto"
            disabled={team.score <= 0}
            onclick={() => onpeg(team.id, -1, 'Back 1')}
          >
            -1
          </button>
        </div>
      </article>
    {/each}
  </div>

  <div class="toolbar-row">
    <div class="toolbar-group">
      <button type="button" class="btn" disabled={!canUndo} onclick={onundo}>
        Undo
      </button>
      <button type="button" class="btn" disabled={!canRedo} onclick={onredo}>
        Redo
      </button>
      <button type="button" class="btn" onclick={onrotatedealer}>
        Next Dealer
      </button>
      {#if canEditStructure && teams.length < 3}
        <button type="button" class="btn" onclick={onaddteam}>
          + Add 3rd Team
        </button>
      {/if}
    </div>

    <div class="toolbar-group">
      <div class="segmented" role="group" aria-label="Target score">
        <button
          type="button"
          class:active={targetScore === 121}
          onclick={() => onsettarget(121)}
        >
          121 pts
        </button>
        <button
          type="button"
          class:active={targetScore === 61}
          onclick={() => onsettarget(61)}
        >
          61 pts
        </button>
      </div>
      <button type="button" class="btn" onclick={() => (showLog = !showLog)}>
        {showLog ? 'Hide Log' : `Peg Log (${pegLog.length})`}
      </button>
      <button
        type="button"
        class="btn btn-danger"
        onclick={handleResetClick}
      >
        {resetArmed ? 'Confirm Reset' : 'Reset Board'}
      </button>
    </div>
  </div>

  {#if showLog}
    {#if pegLog.length === 0}
      <p class="muted" style="margin: 10px 0 0">No pegs recorded yet.</p>
    {:else}
      <ul class="peg-log-list">
        {#each pegLog.slice(0, 20) as entry (entry.id)}
          <li class="peg-log-item">
            <span>
              <strong>{entry.teamName}</strong>
              <span class="muted"> — {entry.reason}</span>
            </span>
            <span>
              {entry.delta > 0 ? `+${entry.delta}` : entry.delta} ({entry.fromScore} → {entry.toScore})
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</section>
