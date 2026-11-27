<script lang="ts">
  import type { AppMode } from './cribbageEngine'
  import { makeQrSvg } from './qrcode'
  import {
    ROOM_CODE_LENGTH,
    displayUrlFor,
    parseJoinCode,
    roomUrlFor,
    type CribbagePlayer,
    type RoomInfo,
  } from './room'

  type Props = {
    open: boolean
    info: RoomInfo
    appMode: AppMode
    playerName: string
    players: readonly CribbagePlayer[]
    onopenchange: (open: boolean) => void
    onappmodechange: (mode: AppMode) => void
    onplayername: (name: string) => void
    onhostroom: () => void
    onjoinroom: (code: string) => void
    onleaveroom: () => void
    onkick: (peerId: string) => void
    onviewdisplay: () => void
    onsendtotv: (tvCode: string) => Promise<boolean>
  }

  let {
    open,
    info,
    appMode,
    playerName,
    players,
    onopenchange,
    onappmodechange,
    onplayername,
    onhostroom,
    onjoinroom,
    onleaveroom,
    onkick,
    onviewdisplay,
    onsendtotv,
  }: Props = $props()

  let joinCode = $state('')
  let joinError = $state('')
  let copied = $state(false)
  let tvCodeInput = $state('')
  let tvStatus = $state<'idle' | 'sending' | 'ok' | 'error'>('idle')

  const shareUrl = $derived(info.code ? roomUrlFor(info.code) : '')
  const tvShareUrl = $derived(info.code ? displayUrlFor(info.code) : '')
  const qr = $derived(shareUrl ? makeQrSvg(shareUrl, 3) : null)

  function submitJoin() {
    const parsed = parseJoinCode(joinCode, ROOM_CODE_LENGTH)
    if (parsed.length !== ROOM_CODE_LENGTH) {
      joinError = `Enter a ${ROOM_CODE_LENGTH}-character room code.`
      return
    }
    joinError = ''
    onjoinroom(parsed)
    onopenchange(false)
  }

  async function copyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      copied = true
      window.setTimeout(() => (copied = false), 1800)
    } catch {
      // Clipboard may be restricted in non-HTTPS contexts
    }
  }

  async function sendToTv() {
    const clean = parseJoinCode(tvCodeInput, 4)
    if (clean.length !== 4) {
      tvStatus = 'error'
      return
    }
    tvStatus = 'sending'
    const ok = await onsendtotv(clean)
    tvStatus = ok ? 'ok' : 'error'
  }
</script>

{#if open}
  <div
    class="sheet-backdrop"
    role="dialog"
    aria-modal="true"
    aria-label="Room and Mode Settings"
    onclick={(e) => {
      if (e.target === e.currentTarget) onopenchange(false)
    }}
    onkeydown={(e) => {
      if (e.key === 'Escape') onopenchange(false)
    }}
    tabindex="-1"
  >
    <div class="sheet-panel">
      <div class="sheet-header">
        <h2 class="sheet-title">Table & Room</h2>
        <button type="button" class="btn btn-sm" onclick={() => onopenchange(false)}>
          Close
        </button>
      </div>

      <div class="sheet-section">
        <h3>Play Style</h3>
        <div class="segmented" style="width: 100%">
          <button
            type="button"
            style="flex: 1"
            class:active={appMode === 'board'}
            disabled={info.role === 'guest' || info.role === 'display'}
            onclick={() => onappmodechange('board')}
          >
            Board Only (Physical Deck)
          </button>
          <button
            type="button"
            style="flex: 1"
            class:active={appMode === 'cards'}
            disabled={info.role === 'guest' || info.role === 'display'}
            onclick={() => onappmodechange('cards')}
          >
            Full Game (Card Engine)
          </button>
        </div>
        <span class="muted">
          {#if appMode === 'board'}
            Bring your own physical cards — peg scores locally or synced across devices.
          {:else}
            Full digital deck, crib, pegging, and automated hand counting.
          {/if}
        </span>
      </div>

      <div class="sheet-section">
        <h3>Your Name</h3>
        <input
          type="text"
          class="field-input"
          maxlength="18"
          placeholder="Player name"
          value={playerName}
          oninput={(e) => onplayername(e.currentTarget.value)}
        />
      </div>

      <div class="sheet-section">
        <h3>Multiplayer Room (MQTT)</h3>
        {#if info.role === 'solo'}
          <div class="row-between">
            <button type="button" class="btn btn-primary" onclick={onhostroom}>
              Host Online Room
            </button>
            <button type="button" class="btn" onclick={onviewdisplay}>
              TV Display Mode
            </button>
          </div>
          <div style="display: flex; gap: 8px; margin-top: 4px">
            <input
              type="text"
              class="field-input"
              maxlength="12"
              placeholder="Room code (e.g. ABCD)"
              value={joinCode}
              oninput={(e) => (joinCode = e.currentTarget.value)}
              onkeydown={(e) => {
                if (e.key === 'Enter') submitJoin()
              }}
            />
            <button type="button" class="btn btn-primary" onclick={submitJoin}>
              Join
            </button>
          </div>
          {#if joinError}
            <span style="color: #ff9e96; font-size: 0.82rem">{joinError}</span>
          {/if}
        {:else}
          <div class="qr-box">
            {#if qr}
              <svg
                class="qr-svg"
                viewBox={`0 0 ${qr.viewSize} ${qr.viewSize}`}
                aria-label="Room QR Code"
              >
                <path d={qr.path} fill="#111" />
              </svg>
            {/if}
            <div style="flex: 1; min-width: 180px">
              <div class="muted">
                {info.role === 'host' ? 'Hosting Room' : info.role === 'display' ? 'TV Display' : 'Connected to Room'}
              </div>
              <div class="room-code-big">{info.code}</div>
              <div class="muted">
                Status: {info.status} · {info.peers} device{info.peers === 1 ? '' : 's'}
              </div>
              {#if info.error}
                <div style="color: #ff9e96; font-size: 0.82rem; margin-top: 4px">{info.error}</div>
              {/if}
            </div>
          </div>

          <div class="toolbar-group">
            <button type="button" class="btn btn-sm" onclick={() => copyUrl(shareUrl)}>
              {copied ? 'Copied Link!' : 'Copy Invite Link'}
            </button>
            <button type="button" class="btn btn-sm" onclick={() => copyUrl(tvShareUrl)}>
              Copy TV Link
            </button>
            <button type="button" class="btn btn-danger btn-sm" onclick={onleaveroom}>
              Return to Local Board
            </button>
          </div>

          {#if info.role === 'host'}
            <div style="display: flex; gap: 8px; align-items: center; margin-top: 4px">
              <input
                type="text"
                class="field-input"
                maxlength="4"
                placeholder="TV code"
                value={tvCodeInput}
                oninput={(e) => (tvCodeInput = e.currentTarget.value.toUpperCase())}
              />
              <button type="button" class="btn btn-sm" onclick={sendToTv}>
                {tvStatus === 'sending' ? 'Sending…' : 'Send to TV'}
              </button>
            </div>
            {#if tvStatus === 'ok'}
              <span class="muted">Sent room {info.code} to TV.</span>
            {:else if tvStatus === 'error'}
              <span style="color: #ff9e96; font-size: 0.8rem">Could not reach TV code.</span>
            {/if}
          {/if}

          {#if players.length > 0}
            <div style="margin-top: 4px">
              <div class="muted" style="margin-bottom: 6px">Connected Players</div>
              <div style="display: flex; flex-direction: column; gap: 6px">
                {#each players as p (p.id)}
                  <div class="row-between">
                    <span>
                      {p.name}{p.isHost ? ' (Host)' : ''}{p.id === info.clientId ? ' · You' : ''}
                    </span>
                    {#if info.role === 'host' && p.id !== info.clientId}
                      <button
                        type="button"
                        class="btn btn-danger btn-sm"
                        onclick={() => onkick(p.id)}
                      >
                        Kick
                      </button>
                    {/if}
                  </div>
                {/each}
              </div>
            </div>
          {/if}
        {/if}
      </div>
    </div>
  </div>
{/if}
