<script lang="ts">
  import type { Team } from './cribbageEngine'

  type Props = {
    teams: readonly Team[]
    targetScore: number
    interactive?: boolean
    dealerTeamIndex?: number
    onholeclick?: (teamId: string, holeScore: number) => void
  }

  let {
    teams,
    targetScore,
    interactive = false,
    dealerTeamIndex = 0,
    onholeclick,
  }: Props = $props()

  let hoverTip = $state<{ teamName: string; hole: number } | null>(null)

  const STREET_Y = [64, 158, 252] as const
  const TEAM_COLORS = [
    { fill: '#df4d43', rim: '#ff968f', dark: '#8d241d' },
    { fill: '#4b94eb', rim: '#9cc8ff', dark: '#1f5090' },
    { fill: '#3cc681', rim: '#99f0c4', dark: '#1a6b43' },
  ] as const

  const laneOffsets = $derived(teams.length >= 3 ? [-13, 0, 13] : [-10, 10])

  function streetYForTeam(street: 0 | 1 | 2, teamIdx: number): number {
    const offset = laneOffsets[teamIdx] ?? 0
    return street === 1 ? STREET_Y[1] - offset : STREET_Y[street] + offset
  }

  function holeCoords(hole: number, teamIdx: number): { x: number; y: number } {
    if (hole <= 0) {
      return { x: 106, y: streetYForTeam(0, teamIdx) }
    }
    if (hole >= 121) {
      return { x: 922, y: STREET_Y[2] }
    }
    if (hole <= 40) {
      const pos = hole - 1
      const g = Math.floor(pos / 5)
      const k = pos % 5
      return { x: 140 + g * 92 + k * 16, y: streetYForTeam(0, teamIdx) }
    }
    if (hole <= 80) {
      const pos = hole - 41
      const g = Math.floor(pos / 5)
      const k = pos % 5
      return { x: 848 - (g * 92 + k * 16), y: streetYForTeam(1, teamIdx) }
    }
    const pos = hole - 81
    const g = Math.floor(pos / 5)
    const k = pos % 5
    return { x: 140 + g * 92 + k * 16, y: streetYForTeam(2, teamIdx) }
  }

  function backPegCoords(team: Team, teamIdx: number): { x: number; y: number } {
    if (team.prevScore <= 0 && team.score === 0) {
      return { x: 82, y: streetYForTeam(0, teamIdx) }
    }
    if (team.prevScore <= 0) {
      return { x: 106, y: streetYForTeam(0, teamIdx) }
    }
    return holeCoords(team.prevScore, teamIdx)
  }

  function frontPegCoords(team: Team, teamIdx: number): { x: number; y: number } {
    if (team.score <= 0) {
      return { x: 106, y: streetYForTeam(0, teamIdx) }
    }
    return holeCoords(team.score, teamIdx)
  }

  const ALL_HOLES = Array.from({ length: 120 }, (_, i) => i + 1)

  const MILESTONES_S1 = [5, 10, 15, 20, 25, 30, 35, 40]
  const MILESTONES_S2 = [45, 50, 55, 60, 65, 70, 75, 80]
  const MILESTONES_S3 = [85, 90, 95, 100, 105, 110, 115, 120]

  function milestoneX(hole: number): number {
    return holeCoords(hole, 0).x
  }

  function clickHole(teamId: string, hole: number) {
    if (!interactive || !onholeclick) return
    onholeclick(teamId, hole)
  }
</script>

<section class="board-card" aria-label="Cribbage Board">
  <div class="board-header">
    <div class="board-title-row">
      <span class="board-label">Heirloom {targetScore}-Point Board</span>
      {#if hoverTip && interactive}
        <span class="board-hint">Tap to peg {hoverTip.teamName} → {hoverTip.hole}</span>
      {:else if interactive}
        <span class="board-hint">Tap any hole on a team's lane to set its peg</span>
      {/if}
    </div>
    <div class="board-scores-strip">
      {#each teams as team, idx (team.id)}
        {@const swatch = TEAM_COLORS[team.colorIndex] ?? TEAM_COLORS[0]}
        <span class="board-score-chip">
          <span class="peg-swatch" style:background={swatch.fill}></span>
          <span>{team.name}</span>
          <strong>{team.score}/{targetScore}</strong>
          {#if idx === dealerTeamIndex}
            <span class="dealer-badge">D</span>
          {/if}
        </span>
      {/each}
    </div>
  </div>

  <div class="board-svg-wrap">
    <svg
      class="board-svg"
      viewBox="0 0 980 314"
      role="img"
      aria-label="3-street cribbage board with {teams.length} team tracks"
    >
      <defs>
        <linearGradient id="wood-face" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#e5cca0" />
          <stop offset="50%" stop-color="#d5b682" />
          <stop offset="100%" stop-color="#c39f68" />
        </linearGradient>
        <filter id="peg-shadow" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="2" stdDeviation="1.6" flood-color="#000000" flood-opacity="0.55" />
        </filter>
      </defs>

      <!-- Rounded maple inlay face -->
      <rect
        x="14"
        y="14"
        width="952"
        height="286"
        rx="24"
        fill="url(#wood-face)"
        stroke="#8d6535"
        stroke-width="2.5"
      />
      <rect
        x="22"
        y="22"
        width="936"
        height="270"
        rx="18"
        fill="none"
        stroke="rgba(68, 41, 18, 0.25)"
        stroke-width="1"
      />

      <!-- Concentric lane guide tracks & U-turns -->
      {#each teams as team, tIdx (team.id)}
        {@const y1 = streetYForTeam(0, tIdx)}
        {@const y2 = streetYForTeam(1, tIdx)}
        {@const y3 = streetYForTeam(2, tIdx)}
        {@const rRight = (y2 - y1) / 2}
        {@const rLeft = (y3 - y2) / 2}
        {@const laneCol = TEAM_COLORS[team.colorIndex]?.fill ?? '#444'}
        <path
          d={`M 74 ${y1} H 854 A ${rRight} ${rRight} 0 0 1 854 ${y2} H 134 A ${rLeft} ${rLeft} 0 0 0 134 ${y3} H 854 L 922 ${STREET_Y[2]}`}
          fill="none"
          stroke={laneCol}
          stroke-opacity="0.22"
          stroke-width="10"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      {/each}

      <!-- 5-hole group separator ticks -->
      {#each [1, 2, 3, 4, 5, 6, 7] as g}
        {@const tickX = 140 + g * 92 - 14}
        <line
          x1={tickX}
          y1={STREET_Y[0] - 20}
          x2={tickX}
          y2={STREET_Y[0] + 20}
          stroke="rgba(68,41,18,0.28)"
          stroke-width="1.2"
        />
        <line
          x1={tickX}
          y1={STREET_Y[1] - 20}
          x2={tickX}
          y2={STREET_Y[1] + 20}
          stroke="rgba(68,41,18,0.28)"
          stroke-width="1.2"
        />
        <line
          x1={tickX}
          y1={STREET_Y[2] - 20}
          x2={tickX}
          y2={STREET_Y[2] + 20}
          stroke="rgba(68,41,18,0.28)"
          stroke-width="1.2"
        />
      {/each}

      <!-- Skunk & Double Skunk markers (labels placed below street to avoid milestone numbers above) -->
      {#if targetScore === 121}
        <!-- Double Skunk (61) on Street 2 between hole 60 (x=508) and 61 (x=480) -->
        <line
          x1="494"
          y1={STREET_Y[1] - 20}
          x2="494"
          y2={STREET_Y[1] + 22}
          stroke="#8d241d"
          stroke-width="2.2"
        />
        <text x="494" y={STREET_Y[1] + 32} text-anchor="middle" font-size="10" font-weight="800" fill="#7a1c15">
          SS · 61
        </text>
        <!-- Skunk (91) on Street 3 between hole 90 (x=296) and 91 (x=324) -->
        <line
          x1="310"
          y1={STREET_Y[2] - 20}
          x2="310"
          y2={STREET_Y[2] + 22}
          stroke="#8d241d"
          stroke-width="2.2"
        />
        <text x="310" y={STREET_Y[2] + 32} text-anchor="middle" font-size="10" font-weight="800" fill="#7a1c15">
          S · 91
        </text>
      {:else}
        <!-- 61-pt Skunk (31) on Street 1 between hole 30 (x=664) and 31 (x=692) -->
        <line
          x1="678"
          y1={STREET_Y[0] - 20}
          x2="678"
          y2={STREET_Y[0] + 22}
          stroke="#8d241d"
          stroke-width="2.2"
        />
        <text x="678" y={STREET_Y[0] + 32} text-anchor="middle" font-size="10" font-weight="800" fill="#7a1c15">
          S · 31
        </text>
      {/if}

      <!-- Milestone numbers -->
      <text x="94" y="34" text-anchor="middle" font-size="10.5" font-weight="800" fill="#4a2e16">
        START
      </text>
      {#each MILESTONES_S1 as m}
        <text x={milestoneX(m)} y="34" text-anchor="middle" font-size="11" font-weight="700" fill="#4a2e16">
          {m}
        </text>
      {/each}
      {#each MILESTONES_S2 as m}
        <text x={milestoneX(m)} y={STREET_Y[1] - 25} text-anchor="middle" font-size="11" font-weight="700" fill="#4a2e16">
          {m}
        </text>
      {/each}
      {#each MILESTONES_S3 as m}
        <text x={milestoneX(m)} y={STREET_Y[2] - 25} text-anchor="middle" font-size="11" font-weight="700" fill="#4a2e16">
          {m}
        </text>
      {/each}
      <text x="922" y={STREET_Y[2] - 24} text-anchor="middle" font-size="11" font-weight="800" fill="#7a1c15">
        {targetScore === 121 ? '121' : 'FINISH'}
      </text>

      <!-- Start & 1..120 Holes per team -->
      {#each teams as team, tIdx (team.id)}
        {@const startY = streetYForTeam(0, tIdx)}
        <!-- Back & Start holes -->
        <circle cx="82" cy={startY} r="3.6" fill="#2b170b" />
        {#if interactive}
          <g
            class="hole-btn"
            role="button"
            tabindex="0"
            aria-label={`Set ${team.name} to 0`}
            onclick={() => clickHole(team.id, 0)}
            onkeydown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                clickHole(team.id, 0)
              }
            }}
            onmouseenter={() => (hoverTip = { teamName: team.name, hole: 0 })}
            onmouseleave={() => (hoverTip = null)}
          >
            <circle class="hole-ring" cx="106" cy={startY} r="5.5" fill="transparent" />
            <circle cx="106" cy={startY} r="3.6" fill="#2b170b" />
          </g>
        {:else}
          <circle cx="106" cy={startY} r="3.6" fill="#2b170b" />
        {/if}

        {#each ALL_HOLES as hole (hole)}
          {@const pt = holeCoords(hole, tIdx)}
          {@const isShortFinish = targetScore === 61 && hole === 61}
          {@const dimmed = targetScore === 61 && hole > 61}
          {#if interactive && hole <= targetScore}
            <g
              class="hole-btn"
              role="button"
              tabindex="0"
              aria-label={`Peg ${team.name} to ${hole}`}
              onclick={() => clickHole(team.id, hole)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  clickHole(team.id, hole)
                }
              }}
              onmouseenter={() => (hoverTip = { teamName: team.name, hole })}
              onmouseleave={() => (hoverTip = null)}
            >
              <circle class="hole-ring" cx={pt.x} cy={pt.y} r="6.2" fill="transparent" />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isShortFinish ? 4.8 : 3.5}
                fill={isShortFinish ? '#7a1c15' : '#2b170b'}
                stroke={isShortFinish ? '#f5d27a' : 'none'}
                stroke-width={isShortFinish ? 1.8 : 0}
              />
            </g>
          {:else}
            <circle
              cx={pt.x}
              cy={pt.y}
              r={isShortFinish ? 4.8 : 3.5}
              fill={isShortFinish ? '#7a1c15' : '#2b170b'}
              fill-opacity={dimmed ? 0.25 : 1}
              stroke={isShortFinish ? '#f5d27a' : 'none'}
              stroke-width={isShortFinish ? 1.8 : 0}
            />
          {/if}
        {/each}
      {/each}

      <!-- 121st Shared Crowned Finish Hole -->
      {#if interactive && targetScore === 121}
        <g
          class="hole-btn"
          role="button"
          tabindex="0"
          aria-label="Finish hole 121"
          onclick={() => clickHole(teams[0].id, 121)}
          onkeydown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              clickHole(teams[0].id, 121)
            }
          }}
        >
          <circle class="hole-ring" cx="922" cy={STREET_Y[2]} r="11" fill="transparent" />
          <circle
            cx="922"
            cy={STREET_Y[2]}
            r="7.5"
            fill="#2b170b"
            stroke="#e2be76"
            stroke-width="2.6"
          />
        </g>
      {:else}
        <circle
          cx="922"
          cy={STREET_Y[2]}
          r="7.5"
          fill="#2b170b"
          fill-opacity={targetScore === 61 ? 0.3 : 1}
          stroke="#e2be76"
          stroke-width="2.6"
        />
      {/if}

      <!-- Team Pegs (Back peg + Front peg) -->
      {#each teams as team, tIdx (team.id)}
        {@const col = TEAM_COLORS[team.colorIndex] ?? TEAM_COLORS[0]}
        {@const back = backPegCoords(team, tIdx)}
        {@const front = frontPegCoords(team, tIdx)}
        <!-- Back peg -->
        <g filter="url(#peg-shadow)" style="transition: transform 0.28s ease">
          <circle cx={back.x} cy={back.y} r="5.8" fill={col.dark} stroke={col.rim} stroke-width="1.4" />
          <circle cx={back.x - 1.3} cy={back.y - 1.3} r="1.9" fill={col.rim} fill-opacity="0.7" />
        </g>
        <!-- Front peg -->
        <g filter="url(#peg-shadow)" style="transition: transform 0.28s ease">
          <circle cx={front.x} cy={front.y} r="7.2" fill={col.fill} stroke="#fff7e6" stroke-width="1.7" />
          <circle cx={front.x - 1.6} cy={front.y - 1.6} r="2.2" fill="#ffffff" fill-opacity="0.65" />
        </g>
      {/each}
    </svg>
  </div>
</section>
