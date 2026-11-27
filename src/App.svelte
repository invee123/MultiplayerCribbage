<script lang="ts">
  import { onMount } from 'svelte'
  import BoardControls from './lib/BoardControls.svelte'
  import CardTable from './lib/CardTable.svelte'
  import CribbageBoard from './lib/CribbageBoard.svelte'
  import RoomSheet from './lib/RoomSheet.svelte'
  import {
    addTeam,
    advanceCounting,
    arrangeSeats,
    createDefaultTeams,
    createEmptySecrets,
    createIdleCardState,
    cutStarterCard,
    pegTeam,
    performCutForDeal,
    playPeggingCard,
    removeTeam,
    renameTeam,
    resetBoardScores,
    seatsFromTeams,
    setTeamMembers,
    setTeamScore,
    startCardGame,
    submitDiscard,
    declareGo,
    type AppMode,
    type CardGameSecrets,
    type CardGameState,
    type PegLogEntry,
    type Team,
  } from './lib/cribbageEngine'
  import type { Card } from './lib/cribbageScoring'
  import {
    assignRoomToTvDisplay,
    createMqttDisplayRoom,
    createMqttGuestRoom,
    createMqttHostRoom,
    createMqttTvListener,
  } from './lib/mqttRoom'
  import {
    ROOM_CODE_LENGTH,
    generateRoomCode,
    normalizeRoomCode,
    randomToken,
    readDisplayModeFromUrl,
    readRoomFromUrl,
    readTvPairFromUrl,
    writeRoomToUrl,
    type CribbageIntent,
    type CribbagePlayer,
    type CribbageRoomState,
    type RoomInfo,
    type RoomTransport,
  } from './lib/room'

  type BoardSnapshot = {
    teams: Team[]
    dealerTeamIndex: number
    pegLog: PegLogEntry[]
  }

  const STORAGE_KEY = 'multiplayer-cribbage-v1'
  const HOST_ROOM_KEY = 'cribbage-host-room'
  const TV_CODE_KEY = 'cribbage-tv-code'
  const GUEST_PEER_PREFIX = 'cribbage-guest-peer:'
  const GUEST_TOKEN_PREFIX = 'cribbage-guest-token:'

  const SOLO_INFO: RoomInfo = {
    role: 'solo',
    code: '',
    status: 'disconnected',
    clientId: 'local',
    peers: 1,
    error: '',
  }

  function loadSavedLocal(): {
    appMode?: AppMode
    targetScore?: number
    playerName?: string
    teams?: Team[]
    dealerTeamIndex?: number
    pegLog?: PegLogEntry[]
  } | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  }

  function hydrateTeams(raw: unknown): Team[] {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 3) {
      return createDefaultTeams(2)
    }
    return raw.map((t, idx) => {
      const rec = (t ?? {}) as Record<string, unknown>
      const color = rec.colorIndex === 0 || rec.colorIndex === 1 || rec.colorIndex === 2 ? rec.colorIndex : ((idx % 3) as 0 | 1 | 2)
      const members = Array.isArray(rec.memberNames)
        ? rec.memberNames.filter((m): m is string => typeof m === 'string').slice(0, 2)
        : ['Player 1']
      return {
        id: typeof rec.id === 'string' && rec.id ? rec.id : `team-${idx + 1}`,
        name: typeof rec.name === 'string' && rec.name ? rec.name.slice(0, 20) : `Team ${idx + 1}`,
        colorIndex: color,
        score: typeof rec.score === 'number' && Number.isFinite(rec.score) ? Math.max(0, Math.trunc(rec.score)) : 0,
        prevScore:
          typeof rec.prevScore === 'number' && Number.isFinite(rec.prevScore)
            ? Math.max(0, Math.trunc(rec.prevScore))
            : 0,
        memberNames: members.length > 0 ? members : ['Player 1'],
      }
    })
  }

  function loadOrCreateGuestPeerId(code: string): string {
    const clean = normalizeRoomCode(code)
    try {
      const existing = sessionStorage.getItem(`${GUEST_PEER_PREFIX}${clean}`)
      if (existing && existing.startsWith('cribbage-g-')) return existing
      const created = `cribbage-g-${randomToken(7)}`
      sessionStorage.setItem(`${GUEST_PEER_PREFIX}${clean}`, created)
      return created
    } catch {
      return `cribbage-g-${randomToken(7)}`
    }
  }

  function saveGuestPeerId(code: string, peerId: string) {
    try {
      sessionStorage.setItem(`${GUEST_PEER_PREFIX}${normalizeRoomCode(code)}`, peerId)
    } catch {}
  }

  function loadGuestToken(code: string): string | null {
    try {
      return localStorage.getItem(`${GUEST_TOKEN_PREFIX}${normalizeRoomCode(code)}`)
    } catch {
      return null
    }
  }

  function saveGuestToken(code: string, token: string) {
    try {
      localStorage.setItem(`${GUEST_TOKEN_PREFIX}${normalizeRoomCode(code)}`, token)
    } catch {}
  }

  function clearGuestSession(code: string) {
    const clean = normalizeRoomCode(code)
    try {
      sessionStorage.removeItem(`${GUEST_PEER_PREFIX}${clean}`)
      localStorage.removeItem(`${GUEST_TOKEN_PREFIX}${clean}`)
    } catch {}
  }

  function loadHostedRoom(): { code: string; appMode: AppMode } | null {
    try {
      const raw = sessionStorage.getItem(HOST_ROOM_KEY)
      if (!raw) return null
      const parsed = JSON.parse(raw) as { code?: unknown; appMode?: unknown }
      if (
        typeof parsed?.code === 'string' &&
        /^[A-Z0-9]{4}$/.test(parsed.code) &&
        (parsed.appMode === 'board' || parsed.appMode === 'cards')
      ) {
        return { code: parsed.code, appMode: parsed.appMode }
      }
      return null
    } catch {
      return null
    }
  }

  function saveHostedRoom(code: string, mode: AppMode) {
    try {
      sessionStorage.setItem(HOST_ROOM_KEY, JSON.stringify({ code, appMode: mode }))
    } catch {}
  }

  function clearHostedRoom() {
    try {
      sessionStorage.removeItem(HOST_ROOM_KEY)
    } catch {}
  }

  function loadOrCreateTvCode(): string {
    try {
      const existing = sessionStorage.getItem(TV_CODE_KEY)
      if (existing && /^[A-Z0-9]{4}$/.test(existing)) return existing
      const created = generateRoomCode(4)
      sessionStorage.setItem(TV_CODE_KEY, created)
      return created
    } catch {
      return generateRoomCode(4)
    }
  }

  const saved = typeof localStorage === 'undefined' ? null : loadSavedLocal()

  let appMode = $state<AppMode>(saved?.appMode === 'cards' ? 'cards' : 'board')
  let targetScore = $state<number>(saved?.targetScore === 61 ? 61 : 121)
  let playerName = $state<string>(
    typeof saved?.playerName === 'string' ? saved.playerName.slice(0, 18) : 'Player 1',
  )
  let teams = $state<Team[]>(hydrateTeams(saved?.teams))
  let dealerTeamIndex = $state<number>(
    typeof saved?.dealerTeamIndex === 'number' ? Math.max(0, Math.trunc(saved.dealerTeamIndex)) : 0,
  )
  let pegLog = $state<PegLogEntry[]>(Array.isArray(saved?.pegLog) ? saved.pegLog : [])
  let undoStack = $state<BoardSnapshot[]>([])
  let redoStack = $state<BoardSnapshot[]>([])

  let players = $state<CribbagePlayer[]>([])
  let cardGame = $state<CardGameState>(createIdleCardState())
  let secrets = $state<CardGameSecrets>(createEmptySecrets())
  let myHand = $state<Card[]>([])
  let myInitialHand = $state<Card[]>([])
  let handCounts = $state<Record<string, number>>({})
  let cribCount = $state<number>(0)
  let remoteCanUndo = $state(false)
  let remoteCanRedo = $state(false)

  let roomInfo = $state<RoomInfo>(SOLO_INFO)
  let roomSheetOpen = $state(false)
  let displayMode = $state(false)
  let tvCode = $state(typeof sessionStorage === 'undefined' ? 'TV00' : loadOrCreateTvCode())
  let stateSeq = $state(0)

  let transport: RoomTransport | null = null
  let hostSessionTokens = new Map<string, string>()
  let peerIdToSessionToken = new Map<string, string>()

  const isMultiplayer = $derived(roomInfo.role === 'host' || roomInfo.role === 'guest')
  const isHost = $derived(roomInfo.role === 'host')
  const isDisplay = $derived(roomInfo.role === 'display' || displayMode)
  const canUndo = $derived(roomInfo.role === 'guest' ? remoteCanUndo : undoStack.length > 0)
  const canRedo = $derived(roomInfo.role === 'guest' ? remoteCanRedo : redoStack.length > 0)

  // Save solo local state automatically
  $effect(() => {
    if (roomInfo.role !== 'solo' || typeof localStorage === 'undefined') return
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          appMode,
          targetScore,
          playerName,
          teams,
          dealerTeamIndex,
          pegLog: pegLog.slice(0, 40),
        }),
      )
    } catch {}
  })

  function pushUndoSnapshot() {
    undoStack = [
      ...undoStack.slice(-29),
      {
        teams: structuredClone($state.snapshot(teams)),
        dealerTeamIndex,
        pegLog: structuredClone($state.snapshot(pegLog)),
      },
    ]
    redoStack = []
  }

  function buildRoomState(): CribbageRoomState {
    const counts: Record<string, number> = {}
    for (const s of cardGame.seats) {
      counts[s.id] = secrets.hands[s.id]?.length ?? 0
    }
    return {
      stateSeq,
      appMode,
      targetScore,
      peerCount: roomInfo.peers,
      teams,
      dealerTeamIndex,
      pegLog: pegLog.slice(0, 40),
      players,
      cardGame,
      myHand: [],
      myInitialHand: [],
      handCounts: counts,
      cribCount: secrets.crib.length,
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0,
    }
  }

  function broadcastIfHost() {
    if (roomInfo.role !== 'host' || !transport) return
    stateSeq += 1
    transport.broadcast(buildRoomState(), $state.snapshot(secrets))
  }

  function applyGuestSnapshot(snap: CribbageRoomState) {
    appMode = snap.appMode
    targetScore = snap.targetScore
    teams = snap.teams
    dealerTeamIndex = snap.dealerTeamIndex
    pegLog = snap.pegLog
    players = snap.players
    cardGame = snap.cardGame
    myHand = snap.myHand
    myInitialHand = snap.myInitialHand
    handCounts = snap.handCounts
    cribCount = snap.cribCount
    remoteCanUndo = snap.canUndo
    remoteCanRedo = snap.canRedo
  }

  function syncLocalCardCounts() {
    const counts: Record<string, number> = {}
    for (const s of cardGame.seats) {
      counts[s.id] = secrets.hands[s.id]?.length ?? 0
    }
    handCounts = counts
    cribCount = secrets.crib.length
  }

  // Authoritative mutation runner (executes on solo or host; guests send intents)
  function applyIntent(intent: CribbageIntent, actorPeerId: string) {
    switch (intent.type) {
      case 'join': {
        const clean = intent.name.trim().slice(0, 18) || 'Player'
        const existing = players.find((p) => p.id === actorPeerId)
        if (existing) {
          players = players.map((p) => (p.id === actorPeerId ? { ...p, name: clean } : p))
        } else {
          players = [
            ...players,
            {
              id: actorPeerId,
              name: clean,
              teamId: null,
              isHost: actorPeerId === roomInfo.clientId,
            },
          ]
        }
        break
      }
      case 'player-name': {
        const clean = intent.name.trim().slice(0, 18) || 'Player'
        players = players.map((p) => (p.id === actorPeerId ? { ...p, name: clean } : p))
        cardGame = {
          ...cardGame,
          seats: cardGame.seats.map((s) => (s.peerId === actorPeerId ? { ...s, name: clean } : s)),
        }
        break
      }
      case 'pick-team': {
        if (cardGame.phase !== 'lobby') return
        if (intent.teamId !== null) {
          const team = teams.find((t) => t.id === intent.teamId)
          if (!team) return
          const count = players.filter((p) => p.teamId === intent.teamId && p.id !== actorPeerId).length
          if (count >= 2) return
        }
        players = players.map((p) =>
          p.id === actorPeerId ? { ...p, teamId: intent.teamId } : p,
        )
        break
      }
      case 'set-app-mode': {
        if (roomInfo.role === 'host' && actorPeerId !== roomInfo.clientId) return
        appMode = intent.appMode
        if (roomInfo.role === 'host' && roomInfo.code) {
          saveHostedRoom(roomInfo.code, intent.appMode)
        }
        if (intent.appMode === 'cards' && cardGame.phase === 'lobby') {
          teams = resetBoardScores(teams)
        }
        break
      }
      case 'peg': {
        pushUndoSnapshot()
        const res = pegTeam(teams, intent.teamId, intent.delta, targetScore, intent.reason)
        teams = res.teams
        if (res.entry) pegLog = [res.entry, ...pegLog].slice(0, 40)
        break
      }
      case 'set-score': {
        pushUndoSnapshot()
        const res = setTeamScore(teams, intent.teamId, intent.score, targetScore)
        teams = res.teams
        if (res.entry) pegLog = [res.entry, ...pegLog].slice(0, 40)
        break
      }
      case 'undo': {
        const prev = undoStack[undoStack.length - 1]
        if (!prev) return
        redoStack = [
          ...redoStack.slice(-29),
          {
            teams: structuredClone($state.snapshot(teams)),
            dealerTeamIndex,
            pegLog: structuredClone($state.snapshot(pegLog)),
          },
        ]
        undoStack = undoStack.slice(0, -1)
        teams = prev.teams
        dealerTeamIndex = prev.dealerTeamIndex
        pegLog = prev.pegLog
        break
      }
      case 'redo': {
        const next = redoStack[redoStack.length - 1]
        if (!next) return
        undoStack = [
          ...undoStack.slice(-29),
          {
            teams: structuredClone($state.snapshot(teams)),
            dealerTeamIndex,
            pegLog: structuredClone($state.snapshot(pegLog)),
          },
        ]
        redoStack = redoStack.slice(0, -1)
        teams = next.teams
        dealerTeamIndex = next.dealerTeamIndex
        pegLog = next.pegLog
        break
      }
      case 'add-team': {
        if (teams.length >= 3) return
        teams = addTeam(teams)
        break
      }
      case 'remove-team': {
        if (teams.length <= 2) return
        teams = removeTeam(teams, intent.teamId)
        players = players.map((p) => (p.teamId === intent.teamId ? { ...p, teamId: null } : p))
        if (dealerTeamIndex >= teams.length) dealerTeamIndex = 0
        break
      }
      case 'rename-team': {
        teams = renameTeam(teams, intent.teamId, intent.name)
        break
      }
      case 'set-team-members': {
        teams = setTeamMembers(teams, intent.teamId, intent.memberNames)
        break
      }
      case 'rotate-dealer': {
        dealerTeamIndex = (dealerTeamIndex + 1) % teams.length
        break
      }
      case 'set-target': {
        const nextTarget = intent.targetScore === 61 ? 61 : 121
        targetScore = nextTarget
        teams = teams.map((t) => ({
          ...t,
          score: Math.min(t.score, nextTarget),
          prevScore: Math.min(t.prevScore, nextTarget),
        }))
        break
      }
      case 'reset-board': {
        pushUndoSnapshot()
        teams = resetBoardScores(teams)
        pegLog = []
        dealerTeamIndex = 0
        break
      }
      case 'start-game': {
        const seats = isMultiplayer
          ? arrangeSeats(
              players.map((p) => ({
                id: p.id,
                name: p.name,
                teamId: p.teamId,
                peerId: p.id,
              })),
              teams,
            )
          : seatsFromTeams(teams)
        if (seats.length < 2 || seats.length > 6) return
        const started = startCardGame(seats, teams)
        teams = started.teams
        cardGame = started.cardGame
        secrets = started.secrets
        pegLog = []
        syncLocalCardCounts()
        break
      }
      case 'cut-deal': {
        const seatId = isMultiplayer
          ? cardGame.seats.find((s) => s.peerId === actorPeerId)?.id
          : cardGame.cutPendingSeatIds.includes(cardGame.activeSeatId ?? '')
            ? cardGame.activeSeatId
            : cardGame.cutPendingSeatIds[0]
        if (!seatId) return
        const res = performCutForDeal(cardGame, secrets, seatId)
        cardGame = res.cardGame
        secrets = res.secrets
        syncLocalCardCounts()
        break
      }
      case 'discard': {
        const seatId = isMultiplayer
          ? cardGame.seats.find((s) => s.peerId === actorPeerId)?.id
          : cardGame.activeSeatId
        if (!seatId) return
        const res = submitDiscard(cardGame, secrets, seatId, intent.cardIds)
        cardGame = res.cardGame
        secrets = res.secrets
        syncLocalCardCounts()
        break
      }
      case 'cut-starter': {
        const seatId = isMultiplayer
          ? cardGame.seats.find((s) => s.peerId === actorPeerId)?.id
          : cardGame.activeSeatId
        if (!seatId) return
        const res = cutStarterCard(cardGame, secrets, teams, targetScore, seatId)
        cardGame = res.cardGame
        secrets = res.secrets
        teams = res.teams
        if (res.pegEntry) pegLog = [res.pegEntry, ...pegLog].slice(0, 40)
        syncLocalCardCounts()
        break
      }
      case 'play-card': {
        const seatId = isMultiplayer
          ? cardGame.seats.find((s) => s.peerId === actorPeerId)?.id
          : cardGame.activeSeatId
        if (!seatId) return
        const res = playPeggingCard(cardGame, secrets, teams, targetScore, seatId, intent.cardId)
        cardGame = res.cardGame
        secrets = res.secrets
        teams = res.teams
        if (res.pegEntries.length > 0) {
          pegLog = [...res.pegEntries.reverse(), ...pegLog].slice(0, 40)
        }
        syncLocalCardCounts()
        break
      }
      case 'say-go': {
        const seatId = isMultiplayer
          ? cardGame.seats.find((s) => s.peerId === actorPeerId)?.id
          : cardGame.activeSeatId
        if (!seatId) return
        const res = declareGo(cardGame, secrets, teams, targetScore, seatId)
        cardGame = res.cardGame
        secrets = res.secrets
        teams = res.teams
        if (res.pegEntry) pegLog = [res.pegEntry, ...pegLog].slice(0, 40)
        syncLocalCardCounts()
        break
      }
      case 'next-count': {
        if (roomInfo.role === 'host' && actorPeerId !== roomInfo.clientId) return
        const res = advanceCounting(cardGame, secrets, teams, targetScore)
        cardGame = res.cardGame
        secrets = res.secrets
        teams = res.teams
        if (res.pegEntries.length > 0) {
          pegLog = [...res.pegEntries.reverse(), ...pegLog].slice(0, 40)
        }
        syncLocalCardCounts()
        break
      }
      case 'rematch': {
        if (roomInfo.role === 'host' && actorPeerId !== roomInfo.clientId) return
        if (cardGame.seats.length < 2) return
        const started = startCardGame(cardGame.seats, teams)
        teams = started.teams
        cardGame = started.cardGame
        secrets = started.secrets
        pegLog = []
        syncLocalCardCounts()
        break
      }
      case 'return-lobby': {
        if (roomInfo.role === 'host' && actorPeerId !== roomInfo.clientId) return
        cardGame = createIdleCardState()
        secrets = createEmptySecrets()
        teams = resetBoardScores(teams)
        pegLog = []
        syncLocalCardCounts()
        break
      }
    }
    broadcastIfHost()
  }

  function dispatchIntent(intent: CribbageIntent) {
    if (isDisplay) return
    if (roomInfo.role === 'guest') {
      transport?.sendIntent(intent)
      return
    }
    applyIntent(intent, roomInfo.clientId)
  }

  function hostRoom(initialCode?: string) {
    transport?.close()
    hostSessionTokens.clear()
    peerIdToSessionToken.clear()
    displayMode = false
    cardGame = createIdleCardState()
    secrets = createEmptySecrets()
    undoStack = []
    redoStack = []

    transport = createMqttHostRoom(
      {
        onStatus(info) {
          roomInfo = info
          if (info.code) {
            writeRoomToUrl(info.code)
            saveHostedRoom(info.code, appMode)
          }
          if (!players.some((p) => p.id === info.clientId)) {
            players = [
              {
                id: info.clientId,
                name: playerName.trim() || 'Host',
                teamId: teams[0]?.id ?? null,
                isHost: true,
              },
              ...players.filter((p) => !p.isHost),
            ]
          }
          if (info.status === 'connected') {
            broadcastIfHost()
          }
        },
        onPeerChange(peerIds, leftId, peerNames) {
          if (leftId && cardGame.phase === 'lobby') {
            players = players.filter((p) => p.id !== leftId)
          }
          for (const pid of peerIds) {
            const name = peerNames?.[pid]?.trim() || 'Player'
            if (!players.some((p) => p.id === pid)) {
              players = [...players, { id: pid, name, teamId: null, isHost: false }]
            }
          }
          broadcastIfHost()
        },
        onIntent(intent, senderId) {
          applyIntent(intent, senderId)
        },
      },
      initialCode,
      {
        onJoin(peerId, info) {
          if (info.role !== 'player') return
          const token = info.playerToken?.trim()
          if (token) {
            const oldPeerId = hostSessionTokens.get(token)
            if (oldPeerId && oldPeerId !== peerId) {
              players = players.map((p) => (p.id === oldPeerId ? { ...p, id: peerId } : p))
              cardGame = {
                ...cardGame,
                seats: cardGame.seats.map((s) =>
                  s.peerId === oldPeerId ? { ...s, peerId } : s,
                ),
              }
              peerIdToSessionToken.delete(oldPeerId)
            }
            hostSessionTokens.set(token, peerId)
            peerIdToSessionToken.set(peerId, token)
            transport?.sendSession?.(peerId, peerId, token)
            broadcastIfHost()
            return
          }
          const newToken = peerIdToSessionToken.get(peerId) ?? randomToken(12)
          hostSessionTokens.set(newToken, peerId)
          peerIdToSessionToken.set(peerId, newToken)
          transport?.sendSession?.(peerId, peerId, newToken)
        },
      },
    )
  }

  function joinRoom(rawCode: string) {
    const cleanCode = normalizeRoomCode(rawCode)
    if (cleanCode.length !== ROOM_CODE_LENGTH) return
    transport?.close()
    clearHostedRoom()
    displayMode = false
    const guestPeerId = loadOrCreateGuestPeerId(cleanCode)
    writeRoomToUrl(cleanCode)
    let sentJoin = false

    transport = createMqttGuestRoom(
      cleanCode,
      {
        getPlayerName: () => playerName,
        onStatus(info) {
          roomInfo = info
          if (info.status === 'connected' && !sentJoin) {
            sentJoin = true
            transport?.sendIntent({ type: 'join', name: playerName })
          }
          if (info.status === 'error') {
            roomSheetOpen = true
          }
        },
        onSnapshot(state) {
          applyGuestSnapshot(state)
        },
        onSessionToken(pid, token) {
          saveGuestPeerId(cleanCode, pid)
          saveGuestToken(cleanCode, token)
        },
        onError(err) {
          if (err.code === 'KICKED') {
            clearGuestSession(cleanCode)
          }
        },
      },
      {
        peerId: guestPeerId,
        getPlayerToken: () => loadGuestToken(cleanCode),
      },
    )
  }

  function enterDisplayMode(code?: string | null) {
    transport?.close()
    clearHostedRoom()
    displayMode = true
    roomSheetOpen = false
    const clean = code ? normalizeRoomCode(code) : ''
    if (clean.length === ROOM_CODE_LENGTH) {
      writeRoomToUrl(clean, { display: true })
      transport = createMqttDisplayRoom(clean, {
        onStatus(info) {
          roomInfo = info
        },
        onSnapshot(state) {
          applyGuestSnapshot(state)
        },
      })
    } else {
      writeRoomToUrl(null, { display: true })
      roomInfo = { ...SOLO_INFO, role: 'display' }
    }
  }

  function leaveRoomToLocal() {
    transport?.close()
    transport = null
    clearHostedRoom()
    displayMode = false
    writeRoomToUrl(null)
    roomInfo = SOLO_INFO
    players = []
    cardGame = createIdleCardState()
    secrets = createEmptySecrets()
    myHand = []
    myInitialHand = []
    handCounts = {}
    cribCount = 0
  }

  function kickPeer(peerId: string) {
    if (roomInfo.role !== 'host' || peerId === roomInfo.clientId) return
    transport?.kickPeer(peerId)
    players = players.filter((p) => p.id !== peerId)
    const token = peerIdToSessionToken.get(peerId)
    if (token) {
      peerIdToSessionToken.delete(peerId)
      hostSessionTokens.delete(token)
    }
    broadcastIfHost()
  }

  function updatePlayerName(name: string) {
    const clean = name.slice(0, 18)
    playerName = clean
    if (isMultiplayer) {
      dispatchIntent({ type: 'player-name', name: clean })
    }
  }

  $effect(() => {
    if (!displayMode) return
    const listener = createMqttTvListener(tvCode, {
      onAssignRoom(nextRoomCode) {
        enterDisplayMode(nextRoomCode)
      },
    })
    return () => listener.close()
  })

  onMount(() => {
    const tvPair = readTvPairFromUrl()
    const urlDisplay = readDisplayModeFromUrl()
    const urlRoom = readRoomFromUrl()
    if (urlDisplay) {
      enterDisplayMode(urlRoom)
    } else if (urlRoom) {
      const hosted = loadHostedRoom()
      if (hosted && hosted.code === urlRoom) {
        appMode = hosted.appMode
        hostRoom(hosted.code)
      } else {
        joinRoom(urlRoom)
      }
    } else if (tvPair) {
      hostRoom()
      void assignRoomToTvDisplay(tvPair, roomInfo.code)
    }
    return () => {
      transport?.close()
    }
  })
</script>

<main class="app-shell">
  <header class="top-bar">
    <div class="brand">
      <h1 class="brand-title">Multiplayer Cribbage</h1>
      <span class="brand-sub">
        {appMode === 'board' ? 'Board Mode' : 'Full Card Engine'}
      </span>
    </div>

    <div class="top-actions">
      {#if !isDisplay}
        <div class="segmented" role="group" aria-label="Game Mode">
          <button
            type="button"
            class:active={appMode === 'board'}
            disabled={roomInfo.role === 'guest'}
            onclick={() => dispatchIntent({ type: 'set-app-mode', appMode: 'board' })}
          >
            Board Only
          </button>
          <button
            type="button"
            class:active={appMode === 'cards'}
            disabled={roomInfo.role === 'guest'}
            onclick={() => dispatchIntent({ type: 'set-app-mode', appMode: 'cards' })}
          >
            Card Engine
          </button>
        </div>
      {/if}

      <button
        type="button"
        class="room-pill"
        onclick={() => (roomSheetOpen = true)}
      >
        <span class={`status-dot ${roomInfo.status}`}></span>
        {#if isDisplay}
          <span>TV {roomInfo.code || tvCode}</span>
        {:else if roomInfo.role === 'solo'}
          <span>Local · Host / Join</span>
        {:else}
          <span>Room {roomInfo.code} · {roomInfo.peers}</span>
        {/if}
      </button>
    </div>
  </header>

  {#if roomInfo.hostDown}
    <div class="banner-alert">
      <span>Host signal paused — waiting for host to reconnect…</span>
    </div>
  {/if}

  {#if isDisplay && !roomInfo.code}
    <div class="banner-alert">
      <span>
        TV Display ready. Pair this screen from another device using TV code <strong>{tvCode}</strong>.
      </span>
      <button type="button" class="btn btn-sm" onclick={leaveRoomToLocal}>
        Exit TV Mode
      </button>
    </div>
  {/if}

  <CribbageBoard
    {teams}
    {targetScore}
    interactive={appMode === 'board' && !isDisplay}
    dealerTeamIndex={appMode === 'cards' && cardGame.phase !== 'lobby'
      ? Math.max(
          0,
          teams.findIndex((t) => t.id === cardGame.seats[cardGame.dealerIndex]?.teamId),
        )
      : dealerTeamIndex}
    onholeclick={(teamId, holeScore) =>
      dispatchIntent({ type: 'set-score', teamId, score: holeScore })
    }
  />

  {#if appMode === 'board'}
    <BoardControls
      {teams}
      {targetScore}
      {dealerTeamIndex}
      {pegLog}
      {canUndo}
      {canRedo}
      canEditStructure={!isDisplay && (roomInfo.role === 'solo' || roomInfo.role === 'host')}
      onpeg={(teamId, delta, reason) =>
        dispatchIntent({ type: 'peg', teamId, delta, reason })
      }
      onundo={() => dispatchIntent({ type: 'undo' })}
      onredo={() => dispatchIntent({ type: 'redo' })}
      onaddteam={() => dispatchIntent({ type: 'add-team' })}
      onremoveteam={(teamId) => dispatchIntent({ type: 'remove-team', teamId })}
      onrenameteam={(teamId, name) =>
        dispatchIntent({ type: 'rename-team', teamId, name })
      }
      onsetmembers={(teamId, memberNames) =>
        dispatchIntent({ type: 'set-team-members', teamId, memberNames })
      }
      onrotatedealer={() => dispatchIntent({ type: 'rotate-dealer' })}
      onsettarget={(nextTarget) =>
        dispatchIntent({ type: 'set-target', targetScore: nextTarget })
      }
      onreset={() => dispatchIntent({ type: 'reset-board' })}
    />
  {:else}
    <CardTable
      {isMultiplayer}
      {isHost}
      {isDisplay}
      myPeerId={roomInfo.clientId}
      {teams}
      {players}
      {targetScore}
      {cardGame}
      {myHand}
      {myInitialHand}
      {handCounts}
      {cribCount}
      localHandsBySeat={secrets.hands}
      localInitialHandsBySeat={secrets.initialHands}
      onpickteam={(teamId) => dispatchIntent({ type: 'pick-team', teamId })}
      onaddteam={() => dispatchIntent({ type: 'add-team' })}
      onremoveteam={(teamId) => dispatchIntent({ type: 'remove-team', teamId })}
      onrenameteam={(teamId, name) =>
        dispatchIntent({ type: 'rename-team', teamId, name })
      }
      onsetmembers={(teamId, memberNames) =>
        dispatchIntent({ type: 'set-team-members', teamId, memberNames })
      }
      onsettarget={(nextTarget) =>
        dispatchIntent({ type: 'set-target', targetScore: nextTarget })
      }
      onstartgame={() => dispatchIntent({ type: 'start-game' })}
      oncutdeal={() => dispatchIntent({ type: 'cut-deal' })}
      ondiscard={(_seatId, cardIds) => dispatchIntent({ type: 'discard', cardIds })}
      oncutstarter={() => dispatchIntent({ type: 'cut-starter' })}
      onplaycard={(_seatId, cardId) => dispatchIntent({ type: 'play-card', cardId })}
      onsaygo={() => dispatchIntent({ type: 'say-go' })}
      onnextcount={() => dispatchIntent({ type: 'next-count' })}
      onrematch={() => dispatchIntent({ type: 'rematch' })}
      onreturnlobby={() => dispatchIntent({ type: 'return-lobby' })}
    />
  {/if}

  <RoomSheet
    open={roomSheetOpen}
    info={roomInfo}
    {appMode}
    {playerName}
    {players}
    onopenchange={(open) => (roomSheetOpen = open)}
    onappmodechange={(mode) => dispatchIntent({ type: 'set-app-mode', appMode: mode })}
    onplayername={updatePlayerName}
    onhostroom={() => hostRoom()}
    onjoinroom={joinRoom}
    onleaveroom={leaveRoomToLocal}
    onkick={kickPeer}
    onviewdisplay={() => enterDisplayMode(roomInfo.code || null)}
    onsendtotv={(targetTv) =>
      roomInfo.code ? assignRoomToTvDisplay(targetTv, roomInfo.code) : Promise.resolve(false)
    }
  />
</main>
