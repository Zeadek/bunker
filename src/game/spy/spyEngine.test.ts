import { describe, expect, it } from 'vitest';
import {
  addSpyPlayer,
  castSpyVote,
  createSpyInitialState,
  getSpyPlayerView,
  isSpyWordMatch,
  startSpyGame,
  startSpyVoting,
  submitSpyClue,
  submitSpyGuess,
} from './spyEngine';

function makeStartedSpyGame(variant: 'classic' | 'spyfall' | 'chameleon' | 'undercover' | 'mr_white' = 'classic') {
  let state = createSpyInitialState('ROOM1', 'p1', 'Игрок 1', {
    variant,
    packs: ['dota2'],
    spyCount: 1,
    spyCanGuessEarly: true,
    spyLastChance: true,
  });
  state = addSpyPlayer(state, 'p2', 'Игрок 2').state;
  state = addSpyPlayer(state, 'p3', 'Игрок 3').state;
  state = addSpyPlayer(state, 'p4', 'Игрок 4').state;
  return startSpyGame(state).state;
}

describe('spyEngine', () => {
  it('assigns word to all players except 1 spy and hides word from spy view', () => {
    const state = makeStartedSpyGame('classic');
    const spies = state.players.filter((p) => p.role === 'spy');
    const civilians = state.players.filter((p) => p.role === 'civilian');

    expect(spies).toHaveLength(1);
    expect(civilians).toHaveLength(3);
    expect(spies[0].word).toBeNull();
    for (const c of civilians) {
      expect(c.word).toBe(state.secretWord);
    }

    const spyView = getSpyPlayerView(state, spies[0].id);
    expect(spyView.myWord).toBeNull();
    expect(spyView.myDisplayedRole).toBe('spy');
    expect(spyView.revealedSecretWord).toBeUndefined();

    const civView = getSpyPlayerView(state, civilians[0].id);
    expect(civView.myWord).toBe(state.secretWord);
  });

  it('passes turns in a circle and increments round after full circle', () => {
    let state = makeStartedSpyGame('classic');
    expect(state.round).toBe(1);
    for (let i = 0; i < 4; i += 1) {
      const curId = state.turnOrder[state.currentTurnIndex];
      state = submitSpyClue(state, curId, `Подсказка ${i + 1}`).state;
    }
    expect(state.round).toBe(2);
    expect(state.currentTurnIndex).toBe(0);
    expect(state.clues).toHaveLength(4);
  });

  it('gives caught spy last chance to guess the word: right -> spy wins, wrong -> civilians win', () => {
    const base = makeStartedSpyGame('classic');
    const spy = base.players.find((p) => p.role === 'spy')!;

    // Голосуем все за шпиона
    let voting = startSpyVoting(base, 'p1').state;
    for (const p of voting.players) {
      voting = castSpyVote(voting, p.id, spy.id).state;
    }
    expect(voting.phase).toBe('spy_guess');
    expect(voting.caughtSpyId).toBe(spy.id);

    // Если угадал -> побеждает шпион
    const spyWins = submitSpyGuess(voting, spy.id, voting.secretWord, false).state;
    expect(spyWins.phase).toBe('game_over');
    expect(spyWins.winner).toBe('spy');

    // Если ошибся -> побеждают мирные
    const civWins = submitSpyGuess(voting, spy.id, 'Совсем не то слово', false).state;
    expect(civWins.phase).toBe('game_over');
    expect(civWins.winner).toBe('civilians');
  });

  it('spy wins immediately if civilians vote out an innocent player', () => {
    const base = makeStartedSpyGame('classic');
    const innocent = base.players.find((p) => p.role === 'civilian')!;

    let voting = startSpyVoting(base, 'p1').state;
    for (const p of voting.players) {
      voting = castSpyVote(voting, p.id, innocent.id).state;
    }
    expect(voting.phase).toBe('game_over');
    expect(voting.winner).toBe('spy');
  });

  it('supports spyfall, chameleon 4x4 grid, undercover decoy word, and dota2 aliases', () => {
    const spyfall = makeStartedSpyGame('spyfall');
    expect(spyfall.spyfallLocations?.length).toBeGreaterThan(0);
    const sfCiv = spyfall.players.find((p) => p.role === 'civilian')!;
    expect(sfCiv.locationRole).toBeTruthy();

    const chameleon = makeStartedSpyGame('chameleon');
    expect(chameleon.chameleonGrid).toHaveLength(16);
    expect(chameleon.chameleonGrid).toContain(chameleon.secretWord);

    const undercover = makeStartedSpyGame('undercover');
    const uc = undercover.players.find((p) => p.role === 'undercover')!;
    expect(uc.word).toBeTruthy();
    expect(uc.word).not.toBe(undercover.secretWord);
    // Под прикрытием не знает, что он шпион до конца игры
    expect(getSpyPlayerView(undercover, uc.id).myDisplayedRole).toBe('civilian');

    expect(isSpyWordMatch('пудж', 'Pudge (Пудж)', ['pudge', 'пудж'])).toBe(true);
    expect(isSpyWordMatch('Pudge', 'Pudge (Пудж)', ['pudge', 'пудж'])).toBe(true);
  });
});
