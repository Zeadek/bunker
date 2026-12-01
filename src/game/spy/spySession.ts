import type { ClientAction, GameState } from '../types';
import {
  addSpyPlayer,
  castSpyVote,
  createSpyInitialState,
  startSpyGame,
  startSpyVoting,
  submitSpyClue,
  submitSpyGuess,
  toggleSpyReadyToVote,
} from './spyEngine';
import type { SpyGameState } from './spyTypes';

export function createAndStartSpyFromLobby(
  lobbyState: GameState,
  fallbackHostId: string
): { state: SpyGameState; error?: string } {
  let nextSpy = createSpyInitialState(
    lobbyState.roomCode,
    lobbyState.players[0]?.id ?? fallbackHostId,
    lobbyState.players[0]?.name ?? 'Хост',
    lobbyState.settings.spySettings
  );
  for (const p of lobbyState.players.slice(1)) {
    nextSpy = addSpyPlayer(nextSpy, p.id, p.name, Boolean(p.isBot)).state;
  }
  return startSpyGame(nextSpy);
}

export function hasSpyPendingBot(curSpy: SpyGameState): boolean {
  if (curSpy.phase === 'clues') {
    return Boolean(
      curSpy.players.find(
        (p) => p.id === curSpy.turnOrder[curSpy.currentTurnIndex] && p.isBot && p.alive
      )
    );
  }
  if (curSpy.phase === 'voting') {
    return curSpy.players.some((p) => p.isBot && p.alive && curSpy.votes[p.id] === undefined);
  }
  if (curSpy.phase === 'spy_guess') {
    return Boolean(
      curSpy.caughtSpyId && curSpy.players.find((p) => p.id === curSpy.caughtSpyId && p.isBot)
    );
  }
  return false;
}

export function handleSpyHostAction(
  curSpy: SpyGameState,
  senderId: string,
  action: ClientAction
): { handled: boolean; state: SpyGameState; error?: string } {
  switch (action.type) {
    case 'SPY_CLUE':
      return { handled: true, ...submitSpyClue(curSpy, senderId, action.text) };
    case 'SPY_READY_VOTE':
      return { handled: true, ...toggleSpyReadyToVote(curSpy, senderId) };
    case 'SPY_START_VOTING':
      return { handled: true, ...startSpyVoting(curSpy, senderId) };
    case 'SPY_VOTE':
      return { handled: true, ...castSpyVote(curSpy, senderId, action.targetPlayerId) };
    case 'SPY_GUESS':
      return {
        handled: true,
        ...submitSpyGuess(curSpy, senderId, action.guess, Boolean(action.isEarly)),
      };
    default:
      return { handled: false, state: curSpy };
  }
}
