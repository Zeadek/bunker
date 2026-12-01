import { useCallback, useEffect, useRef, useState } from 'react';
import { ComboGameScreen } from './components/ComboGameScreen';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { GameScreen } from './components/GameScreen';
import { SpyGameScreen } from './components/SpyGameScreen';
import {
  addSpyPlayer,
  castSpyVote,
  createSpyInitialState,
  getSpyPlayerView,
  runSpyBotTurn,
  startSpyGame,
  startSpyVoting,
  submitSpyClue,
  submitSpyGuess,
  toggleSpyReadyToVote,
} from './game/spy/spyEngine';
import type { SpyGameState, SpyPlayerView } from './game/spy/spyTypes';
import {
  addComboPlayer,
  castComboVote,
  createComboInitialState,
  finalizeDraftBuild,
  markComboPlayerReady,
  placeComboCard,
  playTacticCard,
  proceedToNextComboRound,
  runComboBotTurn,
  startComboGame,
  swapHandCardWithDeck,
  tradeCardsBetweenPlayers,
} from './game/combo/comboEngine';
import { ComboGameState } from './game/combo/comboTypes';
import {
  addBotPlayer,
  addChatMessage,
  addOrReconnectPlayer,
  castVote,
  chooseDungeonCombat,
  createInitialState,
  distributeDungeonLoot,
  forceResolveDungeonCombat,
  forceResolveDungeonDistributor,
  voteDungeonDistributor,
  disconnectPlayer,
  getPlayerView,
  hostRerollBonusTrait,
  hostRerollPlayerTrait,
  hostUpdateBonusTrait,
  hostUpdatePlayerTrait,
  pickNextHostCandidate,
  proceedAfterRoundResult,
  promoteNextHost,
  removeBotPlayer,
  resolveVotes,
  respondTransferBonus,
  revealBonusTrait,
  revealTrait,
  runBotTurn,
  startDiscussionPhase,
  startGame,
  startRevealPhase,
  startVotingPhase,
  transferBonusTrait,
  useBonusTraitAbility,
  useSpecialCard,
  useTraitAbility,
} from './game/engine';
import {
  ClientAction,
  GameSettings,
  GameState,
  PlayerView,
  TRAIT_ORDER,
  TraitCategory,
} from './game/types';
import {
  ClientPeerSession,
  HostPeerSession,
  SignalingConfig,
  generateRoomCode,
  getOrCreatePlayerId,
  loadSignalingConfig,
  saveSignalingConfig,
} from './p2p/peerManager';
import {
  IClientPeerSession,
  IHostPeerSession,
  ManualClientSession,
  ManualHostSession,
} from './p2p/manualPeer';

export function App() {
  const [playerId] = useState(() => getOrCreatePlayerId());
  const [savedName, setSavedName] = useState(() => localStorage.getItem('bunker_p2p_name') || '');
  const [signaling, setSignaling] = useState<SignalingConfig>(() => loadSignalingConfig());

  const [isHost, setIsHost] = useState(false);
  const [isOfflineHost, setIsOfflineHost] = useState(false);
  const [view, setView] = useState<PlayerView | null>(null);
  const [comboState, setComboState] = useState<ComboGameState | null>(null);
  const [spyView, setSpyView] = useState<SpyPlayerView | null>(null);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const hostStateRef = useRef<GameState | null>(null);
  const comboStateRef = useRef<ComboGameState | null>(null);
  const spyStateRef = useRef<SpyGameState | null>(null);
  const backupStateRef = useRef<GameState | null>(null);
  const backupComboRef = useRef<ComboGameState | null>(null);
  const backupSpyRef = useRef<SpyGameState | null>(null);
  const viewRef = useRef<PlayerView | null>(null);
  const playerNameRef = useRef<string>(savedName);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleHostActionRef = useRef<(senderId: string, action: ClientAction) => void>(() => {});
  const hostPeerRef = useRef<IHostPeerSession | null>(null);
  const clientPeerRef = useRef<IClientPeerSession | null>(null);
  const prevClassicPhaseRef = useRef<string | null>(null);
  const prevComboPhaseRef = useRef<string | null>(null);
  const prevSpyPhaseRef = useRef<string | null>(null);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    playerNameRef.current = savedName;
  }, [savedName]);

  useEffect(() => {
    const curPhase = view?.phase ?? null;
    if (prevClassicPhaseRef.current === 'lobby' && curPhase && curPhase !== 'lobby') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    prevClassicPhaseRef.current = curPhase;
  }, [view?.phase]);

  useEffect(() => {
    const curPhase = comboState?.phase ?? null;
    if (prevComboPhaseRef.current !== curPhase && curPhase && curPhase !== 'lobby') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    prevComboPhaseRef.current = curPhase;
  }, [comboState?.phase]);

  useEffect(() => {
    const curPhase = spyView?.phase ?? null;
    if (prevSpyPhaseRef.current !== curPhase && curPhase && curPhase !== 'lobby') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    prevSpyPhaseRef.current = curPhase;
  }, [spyView?.phase]);

  const initialRoomCode =
    new URLSearchParams(window.location.search).get('room')?.toUpperCase() || '';

  const syncAllViews = useCallback(
    (nextState: GameState) => {
      hostStateRef.current = nextState;
      setView(getPlayerView(nextState, playerId));
      const hostPeer = hostPeerRef.current;
      if (hostPeer) {
        const backupId = pickNextHostCandidate(nextState.players, playerId);
        for (const p of nextState.players) {
          if (p.id !== playerId && p.connected) {
            hostPeer.sendToPlayer(p.id, {
              type: 'STATE_SYNC',
              view: getPlayerView(nextState, p.id),
            });
            if (p.id === backupId) {
              hostPeer.sendToPlayer(p.id, {
                type: 'HOST_BACKUP',
                state: nextState,
                comboState: comboStateRef.current,
                spyState: spyStateRef.current,
              });
            }
          }
        }
      }
    },
    [playerId]
  );

  const syncAllComboViews = useCallback((nextCombo: ComboGameState) => {
    comboStateRef.current = nextCombo;
    setComboState(nextCombo);
    const hostPeer = hostPeerRef.current;
    const lobbyPlayers = hostStateRef.current?.players ?? [];
    if (hostPeer) {
      const backupId = pickNextHostCandidate(lobbyPlayers, playerId);
      for (const p of lobbyPlayers) {
        if (p.id !== playerId && p.connected) {
          hostPeer.sendToPlayer(p.id, {
            type: 'COMBO_STATE_SYNC',
            comboState: nextCombo,
          });
          if (p.id === backupId && hostStateRef.current) {
            hostPeer.sendToPlayer(p.id, {
              type: 'HOST_BACKUP',
              state: hostStateRef.current,
              comboState: nextCombo,
              spyState: spyStateRef.current,
            });
          }
        }
      }
    }
  }, [playerId]);

  const syncAllSpyViews = useCallback(
    (nextSpy: SpyGameState | null) => {
      spyStateRef.current = nextSpy;
      setSpyView(nextSpy ? getSpyPlayerView(nextSpy, playerId) : null);
      const hostPeer = hostPeerRef.current;
      const lobbyPlayers = hostStateRef.current?.players ?? [];
      if (hostPeer && nextSpy) {
        const backupId = pickNextHostCandidate(lobbyPlayers, playerId);
        for (const p of lobbyPlayers) {
          if (p.id !== playerId && p.connected) {
            hostPeer.sendToPlayer(p.id, {
              type: 'SPY_STATE_SYNC',
              spyView: getSpyPlayerView(nextSpy, p.id),
            });
            if (p.id === backupId && hostStateRef.current) {
              hostPeer.sendToPlayer(p.id, {
                type: 'HOST_BACKUP',
                state: hostStateRef.current,
                comboState: comboStateRef.current,
                spyState: nextSpy,
              });
            }
          }
        }
      }
    },
    [playerId]
  );

  const handleHostAction = useCallback(
    (senderId: string, action: ClientAction) => {
      const current = hostStateRef.current;
      if (!current) return;

      switch (action.type) {
        case 'HELLO': {
          const res = addOrReconnectPlayer(current, action.playerId, action.name);
          if (res.error) {
            hostPeerRef.current?.sendToPlayer(action.playerId, {
              type: 'ERROR',
              message: res.error,
            });
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'REVEAL_TRAIT': {
          const res = revealTrait(current, senderId, action.category);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'REVEAL_BONUS_TRAIT': {
          const res = revealBonusTrait(current, senderId, action.bonusId);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'USE_SPECIAL': {
          const res = useSpecialCard(
            current,
            senderId,
            action.cardId,
            action.targetPlayerId,
            action.category
          );
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'USE_TRAIT_ABILITY': {
          const res = useTraitAbility(
            current,
            senderId,
            action.category,
            action.targetPlayerId,
            action.targetCategory
          );
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'USE_BONUS_ABILITY': {
          const res = useBonusTraitAbility(
            current,
            senderId,
            action.bonusId,
            action.targetPlayerId,
            action.targetCategory
          );
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'TRANSFER_BONUS_TRAIT': {
          const res = transferBonusTrait(current, senderId, action.bonusId, action.targetPlayerId);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'RESPOND_TRANSFER_BONUS': {
          const res = respondTransferBonus(current, senderId, action.offerId, action.accept);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'DUNGEON_COMBAT_CHOICE': {
          const res = chooseDungeonCombat(current, senderId, action.choice);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'DUNGEON_RESOLVE_COMBAT': {
          if (senderId !== playerId) return;
          const res = forceResolveDungeonCombat(current);
          if (res.error) {
            setErrorText(res.error);
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'DUNGEON_VOTE_DISTRIBUTOR': {
          const res = voteDungeonDistributor(current, senderId, action.targetPlayerId);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'DUNGEON_RESOLVE_DISTRIBUTOR': {
          if (senderId !== playerId) return;
          const res = forceResolveDungeonDistributor(current);
          if (res.error) {
            setErrorText(res.error);
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'DUNGEON_DISTRIBUTE_LOOT': {
          const res = distributeDungeonLoot(current, senderId, action.assignments);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'CAST_VOTE': {
          const res = castVote(current, senderId, action.targetPlayerId);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllViews(res.state);
          break;
        }
        case 'CHAT': {
          syncAllViews(addChatMessage(current, senderId, action.text));
          break;
        }
        case 'COMBO_PLACE_CARD': {
          const curCombo = comboStateRef.current;
          if (!curCombo) return;
          const res = placeComboCard(curCombo, senderId, action.cardId, action.slotIndex);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllComboViews(res.state);
          break;
        }
        case 'COMBO_SWAP_DECK': {
          const curCombo = comboStateRef.current;
          if (!curCombo) return;
          const res = swapHandCardWithDeck(curCombo, senderId, action.cardId);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllComboViews(res.state);
          break;
        }
        case 'COMBO_BLIND_TRADE': {
          const curCombo = comboStateRef.current;
          if (!curCombo) return;
          const res = tradeCardsBetweenPlayers(
            curCombo,
            senderId,
            action.myCardId,
            action.targetPlayerId
          );
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllComboViews(res.state);
          break;
        }
        case 'COMBO_PLAY_TACTIC': {
          const curCombo = comboStateRef.current;
          if (!curCombo) return;
          const res = playTacticCard(curCombo, senderId, action.cardId, {
            targetPlayerId: action.targetPlayerId,
            slotIndex: action.slotIndex,
            newCategory: action.newCategory,
          });
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllComboViews(res.state);
          break;
        }
        case 'COMBO_READY': {
          const curCombo = comboStateRef.current;
          if (!curCombo) return;
          const res = markComboPlayerReady(curCombo, senderId);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllComboViews(res.state);
          break;
        }
        case 'COMBO_VOTE': {
          const curCombo = comboStateRef.current;
          if (!curCombo) return;
          const res = castComboVote(curCombo, senderId, action.likeTargetId, action.hateTargetId);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllComboViews(res.state);
          break;
        }
        case 'SPY_CLUE': {
          const curSpy = spyStateRef.current;
          if (!curSpy) return;
          const res = submitSpyClue(curSpy, senderId, action.text);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllSpyViews(res.state);
          break;
        }
        case 'SPY_READY_VOTE': {
          const curSpy = spyStateRef.current;
          if (!curSpy) return;
          const res = toggleSpyReadyToVote(curSpy, senderId);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllSpyViews(res.state);
          break;
        }
        case 'SPY_START_VOTING': {
          const curSpy = spyStateRef.current;
          if (!curSpy) return;
          const res = startSpyVoting(curSpy, senderId);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllSpyViews(res.state);
          break;
        }
        case 'SPY_VOTE': {
          const curSpy = spyStateRef.current;
          if (!curSpy) return;
          const res = castSpyVote(curSpy, senderId, action.targetPlayerId);
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllSpyViews(res.state);
          break;
        }
        case 'SPY_GUESS': {
          const curSpy = spyStateRef.current;
          if (!curSpy) return;
          const res = submitSpyGuess(curSpy, senderId, action.guess, Boolean(action.isEarly));
          if (res.error) {
            if (senderId === playerId) setErrorText(res.error);
            else hostPeerRef.current?.sendToPlayer(senderId, { type: 'ERROR', message: res.error });
            return;
          }
          syncAllSpyViews(res.state);
          break;
        }
      }
    },
    [playerId, syncAllComboViews, syncAllSpyViews, syncAllViews]
  );

  const handleLeave = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    hostPeerRef.current?.destroy();
    hostPeerRef.current = null;
    clientPeerRef.current?.destroy();
    clientPeerRef.current = null;
    hostStateRef.current = null;
    comboStateRef.current = null;
    spyStateRef.current = null;
    backupStateRef.current = null;
    backupComboRef.current = null;
    backupSpyRef.current = null;
    viewRef.current = null;
    setIsHost(false);
    setIsOfflineHost(false);
    setView(null);
    setComboState(null);
    setSpyView(null);
    setStatusText(null);
    setErrorText(null);
  }, []);

  useEffect(() => {
    return () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      hostPeerRef.current?.destroy();
      clientPeerRef.current?.destroy();
    };
  }, []);

  useEffect(() => {
    if (!isHost || !hostStateRef.current) return;
    if (view?.phase !== 'reveal' && view?.phase !== 'voting' && view?.phase !== 'discussion') return;
    const cur = hostStateRef.current;
    const hasPendingBot =
      cur.phase === 'reveal'
        ? Boolean(cur.players.find((p) => p.id === cur.turnOrder[cur.currentTurnIndex] && p.isBot && p.alive))
        : cur.phase === 'discussion'
          ? Boolean(
              cur.dungeon &&
                ((cur.dungeon.step === 'combat' &&
                  cur.players.some((p) => p.isBot && p.alive && !cur.dungeon!.combatChoices[p.id])) ||
                  (cur.dungeon.step === 'elect_distributor' &&
                    cur.players.some((p) => p.isBot && p.alive && !cur.dungeon!.distributorVotes[p.id])) ||
                  (cur.dungeon.step === 'loot' &&
                    cur.players.some((p) => p.isBot && p.alive && p.id === cur.dungeon!.distributorId)))
            )
          : Boolean(cur.players.find((p) => p.isBot && p.alive && p.voteWeight > 0 && cur.votes[p.id] === undefined));
    if (!hasPendingBot) return;

    const timer = setTimeout(() => {
      if (!hostStateRef.current) return;
      const res = runBotTurn(hostStateRef.current);
      if (res.acted) {
        syncAllViews(res.state);
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [isHost, view?.phase, view?.currentTurnPlayerId, view?.votedPlayerIds.length, view?.dungeon, syncAllViews]);

  useEffect(() => {
    if (!isHost || !comboStateRef.current || !comboState) return;
    if (comboState.phase !== 'draft_build' && comboState.phase !== 'combo_vote') return;
    const hasPendingBot =
      comboState.phase === 'draft_build'
        ? comboState.players.some((p) => p.isBot && !p.ready)
        : comboState.players.some((p) => p.isBot && comboState.votes[p.id] === undefined);
    if (!hasPendingBot) return;

    const timer = setTimeout(() => {
      if (!comboStateRef.current) return;
      const res = runComboBotTurn(comboStateRef.current);
      if (res.acted) {
        syncAllComboViews(res.state);
      }
    }, 650);
    return () => clearTimeout(timer);
  }, [isHost, comboState, syncAllComboViews]);

  useEffect(() => {
    if (!isHost || !spyStateRef.current || !spyView) return;
    if (spyView.phase !== 'clues' && spyView.phase !== 'voting' && spyView.phase !== 'spy_guess') return;
    const curSpy = spyStateRef.current;
    const hasPendingBot =
      curSpy.phase === 'clues'
        ? Boolean(curSpy.players.find((p) => p.id === curSpy.turnOrder[curSpy.currentTurnIndex] && p.isBot && p.alive))
        : curSpy.phase === 'voting'
          ? curSpy.players.some((p) => p.isBot && p.alive && curSpy.votes[p.id] === undefined)
          : Boolean(curSpy.caughtSpyId && curSpy.players.find((p) => p.id === curSpy.caughtSpyId && p.isBot));
    if (!hasPendingBot) return;

    const timer = setTimeout(() => {
      if (!spyStateRef.current) return;
      const res = runSpyBotTurn(spyStateRef.current);
      if (res.acted) {
        syncAllSpyViews(res.state);
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [isHost, spyView, syncAllSpyViews]);

  handleHostActionRef.current = handleHostAction;

  const startHostingSession = (
    code: string,
    initialState: GameState,
    initialCombo: ComboGameState | null,
    initialSpy: SpyGameState | null,
    clearStatusOnReady: boolean
  ) => {
    hostPeerRef.current?.destroy();
    hostStateRef.current = initialState;
    comboStateRef.current = initialCombo;
    spyStateRef.current = initialSpy;
    setIsHost(true);
    setView(getPlayerView(initialState, playerId));
    if (initialCombo) {
      setComboState(initialCombo);
    }
    if (initialSpy) {
      setSpyView(getSpyPlayerView(initialSpy, playerId));
    }

    hostPeerRef.current = new HostPeerSession(code, signaling, {
      onReady: () => {
        if (clearStatusOnReady) setStatusText(null);
        if (hostStateRef.current) {
          syncAllViews(hostStateRef.current);
        }
        if (spyStateRef.current) {
          syncAllSpyViews(spyStateRef.current);
        }
      },
      onClientAction: (senderId, action) => handleHostActionRef.current(senderId, action),
      onClientDisconnect: (disconnectedId) => {
        if (hostStateRef.current) {
          syncAllViews(disconnectPlayer(hostStateRef.current, disconnectedId));
        }
      },
      onError: (msg) => {
        setStatusText(null);
        setErrorText(msg);
      },
    });
  };

  const createRoom = (name: string) => {
    localStorage.setItem('bunker_p2p_name', name);
    setSavedName(name);
    setErrorText(null);
    setStatusText('Создание комнаты…');

    const code = generateRoomCode();
    const initial = createInitialState(code, playerId, name);
    startHostingSession(code, initial, null, null, true);
  };

  const joinRoom = (name: string, roomCode: string) => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    localStorage.setItem('bunker_p2p_name', name);
    setSavedName(name);
    setErrorText(null);
    setStatusText(`Подключение к комнате ${roomCode}…`);
    setIsHost(false);

    clientPeerRef.current?.destroy();
    clientPeerRef.current = new ClientPeerSession(roomCode, playerId, name, signaling, {
      onConnected: () => {
        setStatusText('Соединение установлено, ждём данные…');
      },
      onStatus: (msg) => {
        setStatusText(msg);
      },
      onPacket: (packet) => {
        setStatusText(null);
        if (packet.type === 'ERROR') {
          setErrorText(packet.message);
        } else if (packet.type === 'STATE_SYNC') {
          setErrorText(null);
          setView(packet.view);
        } else if (packet.type === 'COMBO_STATE_SYNC') {
          setErrorText(null);
          setComboState(packet.comboState);
        } else if (packet.type === 'SPY_STATE_SYNC') {
          setErrorText(null);
          setSpyView(packet.spyView);
        } else if (packet.type === 'HOST_BACKUP') {
          backupStateRef.current = packet.state;
          backupComboRef.current = packet.comboState ?? null;
          backupSpyRef.current = packet.spyState ?? null;
        }
      },
      onDisconnected: () => {
        const curView = viewRef.current;
        if (!curView) {
          setErrorText('Соединение с хостом потеряно.');
          return;
        }
        const oldHost = curView.players.find((p) => p.isHost);
        const nextHostId = pickNextHostCandidate(curView.players, oldHost?.id);
        if (!nextHostId) {
          setErrorText('Соединение с хостом потеряно.');
          return;
        }

        if (nextHostId === playerId && backupStateRef.current) {
          clientPeerRef.current?.destroy();
          clientPeerRef.current = null;
          const promoted = promoteNextHost(backupStateRef.current, playerId);
          const restoredCombo = backupComboRef.current;
          const restoredSpy = backupSpyRef.current
            ? { ...backupSpyRef.current, hostId: playerId }
            : null;
          backupStateRef.current = null;
          backupComboRef.current = null;
          backupSpyRef.current = null;
          setErrorText(null);
          setStatusText(null);
          startHostingSession(curView.roomCode, promoted, restoredCombo, restoredSpy, false);
          return;
        }

        const nextHost = curView.players.find((p) => p.id === nextHostId);
        setErrorText(null);
        setStatusText(`Хост отключился. Переподключение к ${nextHost?.name ?? 'новому хосту'}…`);
        reconnectTimerRef.current = setTimeout(() => {
          reconnectTimerRef.current = null;
          joinRoom(playerNameRef.current || name, curView.roomCode);
        }, 1600);
      },
      onError: (msg) => {
        setStatusText(null);
        setErrorText(msg);
      },
    });
  };

  const createOfflineRoom = (name: string) => {
    localStorage.setItem('bunker_p2p_name', name);
    setSavedName(name);
    setErrorText(null);
    setStatusText(null);

    const code = generateRoomCode();
    const initial = createInitialState(code, playerId, name);
    hostStateRef.current = initial;
    setIsHost(true);
    setIsOfflineHost(true);

    hostPeerRef.current = new ManualHostSession(code, {
      onClientAction: (senderId, action) => handleHostAction(senderId, action),
      onClientDisconnect: (disconnectedId) => {
        if (hostStateRef.current) {
          syncAllViews(disconnectPlayer(hostStateRef.current, disconnectedId));
        }
      },
      onError: (msg) => setErrorText(msg),
    });
    setView(getPlayerView(initial, playerId));
  };

  const joinOfflineRoom = async (name: string, offerCode: string): Promise<string> => {
    localStorage.setItem('bunker_p2p_name', name);
    setSavedName(name);
    setErrorText(null);
    setIsHost(false);
    setIsOfflineHost(false);

    clientPeerRef.current?.destroy();
    const session = new ManualClientSession(playerId, name, {
      onConnected: () => {
        setStatusText('Локальное соединение установлено, ждём данные…');
      },
      onPacket: (packet) => {
        setStatusText(null);
        if (packet.type === 'ERROR') {
          setErrorText(packet.message);
        } else if (packet.type === 'STATE_SYNC') {
          setErrorText(null);
          setView(packet.view);
        } else if (packet.type === 'COMBO_STATE_SYNC') {
          setErrorText(null);
          setComboState(packet.comboState);
        } else if (packet.type === 'SPY_STATE_SYNC') {
          setErrorText(null);
          setSpyView(packet.spyView);
        }
      },
      onDisconnected: () => {
        setErrorText('Локальное соединение с хостом потеряно.');
      },
      onError: (msg) => {
        setStatusText(null);
        setErrorText(msg);
      },
    });
    clientPeerRef.current = session;
    return session.acceptOfferAndCreateAnswer(offerCode);
  };

  const createOfflineInvite = async (): Promise<{ inviteId: string; offerCode: string }> => {
    if (!(hostPeerRef.current instanceof ManualHostSession)) {
      throw new Error('Офлайн-сессия хоста не активна.');
    }
    return hostPeerRef.current.createInvite();
  };

  const acceptOfflineAnswer = async (inviteId: string, answerCode: string): Promise<void> => {
    if (!(hostPeerRef.current instanceof ManualHostSession)) {
      throw new Error('Офлайн-сессия хоста не активна.');
    }
    await hostPeerRef.current.acceptAnswer(inviteId, answerCode);
  };

  const dispatchAction = (action: ClientAction) => {
    setErrorText(null);
    if (isHost) {
      handleHostAction(playerId, action);
    } else {
      clientPeerRef.current?.sendAction(action);
    }
  };

  const hostNextPhase = () => {
    const cur = hostStateRef.current;
    if (!cur) return;
    if (cur.phase === 'briefing') syncAllViews(startRevealPhase(cur));
    else if (cur.phase === 'discussion') syncAllViews(startVotingPhase(cur));
    else if (cur.phase === 'voting') syncAllViews(resolveVotes(cur));
    else if (cur.phase === 'round_result') syncAllViews(proceedAfterRoundResult(cur, true));
  };

  const hostAutoReveal = () => {
    const cur = hostStateRef.current;
    if (!cur || cur.phase !== 'reveal') return;
    const turnId = cur.turnOrder[cur.currentTurnIndex];
    const pl = cur.players.find((p) => p.id === turnId);
    if (!pl) return;
    const unrevealed = TRAIT_ORDER.find((cat) => !pl.traits[cat].revealed && !pl.traits[cat].removed);
    if (unrevealed) {
      const res = revealTrait(cur, pl.id, unrevealed);
      syncAllViews(res.state);
    } else {
      syncAllViews(startDiscussionPhase(cur));
    }
  };

  const hostPlayAgain = () => {
    const cur = hostStateRef.current;
    if (!cur) return;
    const res = startGame(cur);
    if (!res.error) syncAllViews(res.state);
  };

  if (!view) {
    return (
      <HomeScreen
        initialRoomCode={initialRoomCode}
        initialName={savedName}
        signaling={signaling}
        statusText={statusText}
        errorText={errorText}
        onCreateRoom={createRoom}
        onJoinRoom={joinRoom}
        onCreateOfflineRoom={createOfflineRoom}
        onJoinOfflineRoom={joinOfflineRoom}
        onSaveSignaling={(cfg) => {
          saveSignalingConfig(cfg);
          setSignaling(cfg);
        }}
      />
    );
  }

  if (spyView && spyView.phase !== 'lobby') {
    return (
      <SpyGameScreen
        view={spyView}
        isHost={isHost}
        errorText={errorText}
        onSubmitClue={(text) => dispatchAction({ type: 'SPY_CLUE', text })}
        onToggleReadyToVote={() => dispatchAction({ type: 'SPY_READY_VOTE' })}
        onHostStartVoting={() => dispatchAction({ type: 'SPY_START_VOTING' })}
        onCastVote={(targetPlayerId) => dispatchAction({ type: 'SPY_VOTE', targetPlayerId })}
        onSubmitGuess={(guess, isEarly) =>
          dispatchAction({ type: 'SPY_GUESS', guess, isEarly })
        }
        onHostPlayAgain={() => {
          if (spyStateRef.current) {
            const res = startSpyGame(spyStateRef.current);
            if (res.error) setErrorText(res.error);
            else syncAllSpyViews(res.state);
          }
        }}
        onHostBackToLobby={() => {
          if (spyStateRef.current) {
            syncAllSpyViews({ ...spyStateRef.current, phase: 'lobby' });
          }
        }}
        onLeave={handleLeave}
      />
    );
  }

  if (comboState && comboState.phase !== 'lobby') {
    return (
      <ComboGameScreen
        state={comboState}
        myPlayerId={playerId}
        isHost={isHost}
        errorText={errorText}
        onPlaceCard={(cardId, slotIndex) =>
          dispatchAction({ type: 'COMBO_PLACE_CARD', cardId, slotIndex })
        }
        onSwapWithDeck={(cardId) =>
          dispatchAction({ type: 'COMBO_SWAP_DECK', cardId })
        }
        onBlindTrade={(myCardId, targetPlayerId) =>
          dispatchAction({ type: 'COMBO_BLIND_TRADE', myCardId, targetPlayerId })
        }
        onPlayTactic={(cardId, options) =>
          dispatchAction({
            type: 'COMBO_PLAY_TACTIC',
            cardId,
            targetPlayerId: options?.targetPlayerId,
            slotIndex: options?.slotIndex,
            newCategory: options?.newCategory,
          })
        }
        onMarkReady={() => dispatchAction({ type: 'COMBO_READY' })}
        onCastVote={(likeTargetId, hateTargetId) =>
          dispatchAction({ type: 'COMBO_VOTE', likeTargetId, hateTargetId })
        }
        onHostFinalizeDraft={() => {
          if (comboStateRef.current) {
            syncAllComboViews(finalizeDraftBuild(comboStateRef.current));
          }
        }}
        onHostNextRound={() => {
          if (comboStateRef.current) {
            const res = proceedToNextComboRound(comboStateRef.current);
            if (res.error) setErrorText(res.error);
            else syncAllComboViews(res.state);
          }
        }}
        onHostPlayAgain={() => {
          if (comboStateRef.current) {
            const res = startComboGame(comboStateRef.current);
            if (res.error) setErrorText(res.error);
            else syncAllComboViews(res.state);
          }
        }}
        onLeave={handleLeave}
      />
    );
  }

  if (view.phase === 'lobby') {
    return (
      <LobbyScreen
        view={view}
        isHost={isHost}
        isOfflineHost={isOfflineHost}
        onCreateOfflineInvite={createOfflineInvite}
        onAcceptOfflineAnswer={acceptOfflineAnswer}
        errorText={errorText}
        onUpdateSettings={(settings: GameSettings) => {
          if (hostStateRef.current) {
            syncAllViews({ ...hostStateRef.current, settings });
          }
        }}
        onAddBot={() => {
          if (!hostStateRef.current) return;
          const res = addBotPlayer(hostStateRef.current);
          if (res.error) setErrorText(res.error);
          else syncAllViews(res.state);
        }}
        onRemoveBot={(botId) => {
          if (!hostStateRef.current) return;
          syncAllViews(removeBotPlayer(hostStateRef.current, botId));
        }}
        onStartGame={() => {
          const cur = hostStateRef.current;
          if (!cur) return;
          if ((cur.settings.gameMode ?? 'classic') === 'spy') {
            let nextSpy = createSpyInitialState(
              cur.roomCode,
              cur.players[0]?.id ?? playerId,
              cur.players[0]?.name ?? 'Хост',
              cur.settings.spySettings
            );
            for (const p of cur.players.slice(1)) {
              nextSpy = addSpyPlayer(nextSpy, p.id, p.name, Boolean(p.isBot)).state;
            }
            const started = startSpyGame(nextSpy);
            if (started.error) setErrorText(started.error);
            else syncAllSpyViews(started.state);
            return;
          }
          if ((cur.settings.gameMode ?? 'classic') === 'combo') {
            let nextCombo = createComboInitialState(
              cur.roomCode,
              cur.players[0]?.id ?? playerId,
              cur.players[0]?.name ?? 'Хост',
              {
                packs: cur.settings.packs,
                enableAdultContent: cur.settings.enableAdultContent,
                adultIntensity: cur.settings.adultIntensity ?? 'mixed',
                totalRounds: cur.settings.comboRounds ?? 5,
              }
            );
            for (const p of cur.players.slice(1)) {
              nextCombo = addComboPlayer(nextCombo, p.id, p.name, Boolean(p.isBot)).state;
            }
            const started = startComboGame(nextCombo);
            if (started.error) setErrorText(started.error);
            else syncAllComboViews(started.state);
            return;
          }
          const res = startGame(cur);
          if (res.error) setErrorText(res.error);
          else syncAllViews(res.state);
        }}
        onLeave={handleLeave}
      />
    );
  }

  return (
    <GameScreen
      view={view}
      isHost={isHost}
      errorText={errorText}
      onRevealTrait={(category: TraitCategory) =>
        dispatchAction({ type: 'REVEAL_TRAIT', category })
      }
      onRevealBonusTrait={(bonusId: string) =>
        dispatchAction({ type: 'REVEAL_BONUS_TRAIT', bonusId })
      }
      onUseSpecial={(cardId, targetPlayerId, category) =>
        dispatchAction({ type: 'USE_SPECIAL', cardId, targetPlayerId, category })
      }
      onUseTraitAbility={(category, targetPlayerId, targetCategory) =>
        dispatchAction({ type: 'USE_TRAIT_ABILITY', category, targetPlayerId, targetCategory })
      }
      onUseBonusAbility={(bonusId, targetPlayerId, targetCategory) =>
        dispatchAction({ type: 'USE_BONUS_ABILITY', bonusId, targetPlayerId, targetCategory })
      }
      onTransferBonusTrait={(bonusId, targetPlayerId) =>
        dispatchAction({ type: 'TRANSFER_BONUS_TRAIT', bonusId, targetPlayerId })
      }
      onRespondTransferBonus={(offerId, accept) =>
        dispatchAction({ type: 'RESPOND_TRANSFER_BONUS', offerId, accept })
      }
      onDungeonCombatChoice={(choice) =>
        dispatchAction({ type: 'DUNGEON_COMBAT_CHOICE', choice })
      }
      onDungeonResolveCombat={() => dispatchAction({ type: 'DUNGEON_RESOLVE_COMBAT' })}
      onDungeonVoteDistributor={(targetPlayerId) =>
        dispatchAction({ type: 'DUNGEON_VOTE_DISTRIBUTOR', targetPlayerId })
      }
      onDungeonResolveDistributor={() => dispatchAction({ type: 'DUNGEON_RESOLVE_DISTRIBUTOR' })}
      onDungeonDistributeLoot={(assignments) =>
        dispatchAction({ type: 'DUNGEON_DISTRIBUTE_LOOT', assignments })
      }
      onCastVote={(targetPlayerId) =>
        dispatchAction({ type: 'CAST_VOTE', targetPlayerId })
      }
      onSendChat={(text) => dispatchAction({ type: 'CHAT', text })}
      onHostNextPhase={hostNextPhase}
      onHostAutoReveal={hostAutoReveal}
      onHostPlayAgain={hostPlayAgain}
      onHostGetPlayer={(targetId) =>
        hostStateRef.current?.players.find((p) => p.id === targetId) ?? null
      }
      onHostRerollTrait={(targetId, category) => {
        if (hostStateRef.current) {
          syncAllViews(hostRerollPlayerTrait(hostStateRef.current, targetId, category));
        }
      }}
      onHostUpdateTrait={(targetId, category, value, revealed) => {
        if (hostStateRef.current) {
          syncAllViews(
            hostUpdatePlayerTrait(hostStateRef.current, targetId, category, value, revealed)
          );
        }
      }}
      onHostRerollBonusTrait={(targetId, bonusId) => {
        if (hostStateRef.current) {
          syncAllViews(hostRerollBonusTrait(hostStateRef.current, targetId, bonusId));
        }
      }}
      onHostUpdateBonusTrait={(targetId, bonusId, value, revealed) => {
        if (hostStateRef.current) {
          syncAllViews(
            hostUpdateBonusTrait(hostStateRef.current, targetId, bonusId, value, revealed)
          );
        }
      }}
      onLeave={handleLeave}
    />
  );
}

export default App;
