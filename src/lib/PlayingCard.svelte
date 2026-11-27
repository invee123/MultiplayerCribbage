<script lang="ts">
  import { isRedSuit, rankLabel, suitSymbol, type Card } from './cribbageScoring'

  type Props = {
    card?: Card | null
    faceDown?: boolean
    selected?: boolean
    playable?: boolean
    disabled?: boolean
    compact?: boolean
    interactive?: boolean
    onclick?: () => void
    ariaLabel?: string
  }

  let {
    card = null,
    faceDown = false,
    selected = false,
    playable = false,
    disabled = false,
    compact = false,
    interactive = false,
    onclick,
    ariaLabel,
  }: Props = $props()

  const red = $derived(card ? isRedSuit(card.suit) : false)
  const rank = $derived(card ? rankLabel(card.rank) : '')
  const suit = $derived(card ? suitSymbol(card.suit) : '')
  const label = $derived(
    ariaLabel ?? (faceDown || !card ? 'Face-down card' : `${rank}${suit}`),
  )
</script>

{#if interactive}
  <button
    type="button"
    class="playing-card"
    class:face-down={faceDown || !card}
    class:red
    class:selected
    class:playable
    class:compact
    {disabled}
    aria-label={label}
    aria-pressed={selected}
    {onclick}
  >
    {#if faceDown || !card}
      <span class="card-back-pattern" aria-hidden="true"></span>
    {:else}
      <span class="card-corner top-left" aria-hidden="true">
        <span class="card-rank">{rank}</span>
        <span class="card-suit">{suit}</span>
      </span>
      <span class="card-center-suit" aria-hidden="true">{suit}</span>
      <span class="card-corner bottom-right" aria-hidden="true">
        <span class="card-rank">{rank}</span>
        <span class="card-suit">{suit}</span>
      </span>
    {/if}
  </button>
{:else}
  <div
    class="playing-card static"
    class:face-down={faceDown || !card}
    class:red
    class:selected
    class:compact
    aria-label={label}
  >
    {#if faceDown || !card}
      <span class="card-back-pattern" aria-hidden="true"></span>
    {:else}
      <span class="card-corner top-left" aria-hidden="true">
        <span class="card-rank">{rank}</span>
        <span class="card-suit">{suit}</span>
      </span>
      <span class="card-center-suit" aria-hidden="true">{suit}</span>
      <span class="card-corner bottom-right" aria-hidden="true">
        <span class="card-rank">{rank}</span>
        <span class="card-suit">{suit}</span>
      </span>
    {/if}
  </div>
{/if}
