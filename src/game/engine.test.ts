import { describe, expect, it } from 'vitest';
import {
  ALL_PACKS,
  EXPERTISE_LEVELS,
  createSpecialCard,
  getSpecialCardPool,
  mergePacks,
} from './data';
import { GameState } from './types';
import {
  SKIP_VOTE_ID,
  addBotPlayer,
  addOrReconnectPlayer,
  castVote,
  chooseDungeonCombat,
  computeAutoBunkerSeats,
  computeKicksSchedule,
  createInitialState,
  distributeDungeonLoot,
  evaluateBunkerSurvival,
  formatRolledTrait,
  getPlayerView,
  hostRerollPlayerTrait,
  hostUpdatePlayerTrait,
  pickNextHostCandidate,
  proceedAfterRoundResult,
  promoteNextHost,
  removeBotPlayer,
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
  voteDungeonDistributor,
} from './engine';
import { scorePlayer, scoreTraitCard } from './scoring';

describe('Bunker game engine', () => {
  it('computes kicks schedule matching playerCount - capacity', () => {
    expect(computeKicksSchedule(6, 3).reduce((a, b) => a + b, 0)).toBe(3);
    expect(computeKicksSchedule(10, 5).reduce((a, b) => a + b, 0)).toBe(5);
    expect(computeKicksSchedule(4, 2).reduce((a, b) => a + b, 0)).toBe(2);
  });

  it('sanitizes hidden traits in getPlayerView', () => {
    let state = createInitialState('TEST1', 'p1', 'Алиса');
    state = addOrReconnectPlayer(state, 'p2', 'Боб').state;
    state = addOrReconnectPlayer(state, 'p3', 'Вика').state;
    state = addOrReconnectPlayer(state, 'p4', 'Глеб').state;

    const started = startGame(state);
    expect(started.error).toBeUndefined();
    state = started.state;

    const viewForP1 = getPlayerView(state, 'p1');
    expect(viewForP1.me?.traits.profession.value).not.toBe('—');
    const bobPublic = viewForP1.players.find((p) => p.id === 'p2');
    expect(bobPublic?.revealedTraits.profession).toBeUndefined();
  });

  it('runs a full round with reveal, discussion, voting, and exile', () => {
    let state = createInitialState('TEST2', 'p1', 'Хост');
    state = addOrReconnectPlayer(state, 'p2', 'Игрок 2').state;
    state = addOrReconnectPlayer(state, 'p3', 'Игрок 3').state;
    state = addOrReconnectPlayer(state, 'p4', 'Игрок 4').state;
    state = startGame(state).state;
    state = startRevealPhase(state);

    for (let i = 0; i < 4; i++) {
      const currentId = state.turnOrder[state.currentTurnIndex];
      const res = revealTrait(state, currentId, 'profession');
      expect(res.error).toBeUndefined();
      state = res.state;
    }

    expect(state.phase).toBe('discussion');
    state = startVotingPhase(state);
    expect(state.phase).toBe('round_result');

    state = proceedAfterRoundResult(state, true);
    expect(state.round).toBe(2);
    expect(state.phase).toBe('reveal');

    for (let i = 0; i < 4; i++) {
      const currentId = state.turnOrder[state.currentTurnIndex];
      state = revealTrait(state, currentId, 'health').state;
    }
    expect(state.phase).toBe('discussion');

    state = startVotingPhase(state);
    expect(state.phase).toBe('voting');

    state = castVote(state, 'p1', 'p4').state;
    state = castVote(state, 'p2', 'p4').state;
    state = castVote(state, 'p3', 'p4').state;
    state = castVote(state, 'p4', 'p1').state;

    expect(state.phase).toBe('round_result');
    expect(state.lastRoundResult?.exiledIds).toEqual(['p4']);
    expect(state.players.find((p) => p.id === 'p4')?.alive).toBe(false);
  });

  it('supports solo start, fantasy pack, expertise, and biology rolls', () => {
    const merged = mergePacks(['classic', 'fantasy']);
    expect(merged.catastrophes.length).toBe(
      ALL_PACKS.classic.catastrophes.length + ALL_PACKS.fantasy.catastrophes.length
    );

    let state = createInitialState('SOLO1', 'p1', 'Маг');
    state = { ...state, settings: { ...state.settings, packs: ['fantasy'] } };
    const started = startGame(state);
    expect(started.error).toBeUndefined();

    const p1 = started.state.players[0];
    expect(EXPERTISE_LEVELS.some((lvl) => p1.traits.profession.value.includes(lvl))).toBe(true);
    expect(p1.traits.biology.value).toMatch(/\d+ лет/);
    expect(p1.traits.biology.value).toMatch(/(плодовит|бесплод|беременна)/i);
  });

  it('supports staged heal/harm, prevents healing healthy, and supports skip vote', () => {
    let state = createInitialState('ABIL1', 'p1', 'Хост');
    state = addOrReconnectPlayer(state, 'p2', 'Ассасин').state;
    state = addOrReconnectPlayer(state, 'p3', 'Медик').state;
    state = startGame(state).state;

    state = hostUpdatePlayerTrait(state, 'p1', 'health', 'Полностью здоров', false);
    state = hostUpdatePlayerTrait(state, 'p2', 'pocket', 'Отравленный кинжал ассасина', false);
    state = hostUpdatePlayerTrait(state, 'p3', 'profession', 'Хирург-травматолог (Опытный)', false);

    // Cannot heal healthy player
    const failHeal = useTraitAbility(state, 'p3', 'profession', 'p1');
    expect(failHeal.error).toBeDefined();

    // p2 harms healthy p1 -> Лёгкая стадия
    const harmed = useTraitAbility(state, 'p2', 'pocket', 'p1');
    expect(harmed.error).toBeUndefined();
    expect(harmed.state.players[0].traits.health.value).toContain('Лёгкая стадия');

    // p3 heals p1 from Лёгкая стадия -> Полностью здоров
    const healed = useTraitAbility(harmed.state, 'p3', 'profession', 'p1');
    expect(healed.error).toBeUndefined();
    expect(healed.state.players[0].traits.health.value).toBe('Полностью здоров');

    // Host blind reroll changes value
    const beforeExtra = healed.state.players[1].traits.extra.value;
    const rerolled = hostRerollPlayerTrait(healed.state, 'p2', 'extra');
    expect(rerolled.players[1].traits.extra.value).not.toBe(beforeExtra);

    // Skip vote
    let voteState: GameState = { ...rerolled, round: 2, phase: 'voting', kicksPerRound: [0, 1] };
    voteState = castVote(voteState, 'p1', SKIP_VOTE_ID).state;
    voteState = castVote(voteState, 'p2', SKIP_VOTE_ID).state;
    voteState = castVote(voteState, 'p3', 'p2').state;
    expect(voteState.phase).toBe('round_result');
    expect(voteState.lastRoundResult?.exiledIds).toEqual([]);
  });

  it('filters 18+ content by enableAdultContent in packs and special cards', () => {
    const safeMerged = mergePacks(['classic'], false);
    const adultMerged = mergePacks(['classic'], true);

    expect(safeMerged.catastrophes.some((c) => c.isAdult)).toBe(false);
    expect(adultMerged.catastrophes.some((c) => c.isAdult)).toBe(true);
    expect(adultMerged.traits.profession.length).toBeGreaterThan(safeMerged.traits.profession.length);

    const safeSpecials = getSpecialCardPool(false);
    const adultSpecials = getSpecialCardPool(true);
    expect(safeSpecials.some((s) => s.isAdult)).toBe(false);
    expect(adultSpecials.some((s) => s.isAdult)).toBe(true);
    expect(adultSpecials.length).toBe(28);

    const onlyAdultMerged = mergePacks(['classic'], true, 'only');
    expect(onlyAdultMerged.catastrophes.every((c) => c.isAdult)).toBe(true);
    const onlyAdultSpecials = getSpecialCardPool(true, 'only');
    expect(onlyAdultSpecials.every((s) => s.isAdult)).toBe(true);
    expect(onlyAdultSpecials.length).toBe(6);

    const highAdultSpecials = getSpecialCardPool(true, 'high');
    expect(highAdultSpecials.length).toBeGreaterThan(adultSpecials.length);
  });

  it('supports enabledTraits, customFields, bonusTraits, revealBonusTrait, and specialCardsPerPlayer', () => {
    let state = createInitialState('CUST1', 'p1', 'Хост');
    state = addOrReconnectPlayer(state, 'p2', 'Игрок 2').state;
    state = {
      ...state,
      settings: {
        ...state.settings,
        specialCardsPerPlayer: 3,
        enabledTraits: ['profession', 'health', 'gear', 'pocket'],
        customFields: [{ id: 'cf-1', label: 'Тату', pool: ['Дракон на плече'] }],
      },
    };

    const started = startGame(state);
    expect(started.error).toBeUndefined();
    state = started.state;

    const p1 = state.players.find((p) => p.id === 'p1')!;
    expect(p1.specialCards.length).toBe(3);
    expect(p1.traits.phobia.removed).toBe(true);
    expect(p1.bonusTraits.length).toBe(1);
    expect(p1.bonusTraits[0].label).toBe('Тату');
    expect(p1.bonusTraits[0].value).toBe('Дракон на плече');
    expect(p1.bonusTraits[0].revealed).toBe(false);

    // Disabled field cannot be revealed
    state = startRevealPhase(state);
    const currentId = state.turnOrder[state.currentTurnIndex];
    const failDisabled = revealTrait(state, currentId, 'phobia');
    expect(failDisabled.error).toBeDefined();

    // Bonus trait is hidden from others until revealed
    const beforeView = getPlayerView(state, 'p2');
    expect(beforeView.players.find((p) => p.id === 'p1')?.revealedBonusTraits).toEqual([]);
    expect(beforeView.players.find((p) => p.id === 'p1')?.removedCategories).toContain('phobia');

    const revealedBonus = revealBonusTrait(state, 'p1', p1.bonusTraits[0].id);
    expect(revealedBonus.error).toBeUndefined();
    const afterView = getPlayerView(revealedBonus.state, 'p2');
    expect(afterView.players.find((p) => p.id === 'p1')?.revealedBonusTraits).toHaveLength(1);
  });

  it('supports erase_field, steal_pocket, calm_phobia, and remove_trait', () => {
    let state = createInitialState('ABIL2', 'p1', 'Юрист');
    state = addOrReconnectPlayer(state, 'p2', 'Вор').state;
    state = addOrReconnectPlayer(state, 'p3', 'Бард').state;
    state = startGame(state).state;

    state = hostUpdatePlayerTrait(state, 'p1', 'profession', 'Юрист по корпоративному праву (Мастер)', false);
    state = hostUpdatePlayerTrait(state, 'p2', 'profession', 'Вор-тень (Опытный)', false);
    state = hostUpdatePlayerTrait(state, 'p2', 'pocket', 'Набор отмычек', false);
    state = hostUpdatePlayerTrait(state, 'p3', 'profession', 'Бард-сказитель (Эксперт)', false);
    state = hostUpdatePlayerTrait(state, 'p3', 'phobia', 'Клаустрофобия', false);

    // steal_pocket: p2 steals p1's pocket
    const p1Pocket = state.players[0].traits.pocket.value;
    const stolen = useTraitAbility(state, 'p2', 'profession', 'p1');
    expect(stolen.error).toBeUndefined();
    expect(stolen.state.players[0].traits.pocket.removed).toBe(true);
    expect(stolen.state.players[1].bonusTraits.some((b) => b.value === p1Pocket)).toBe(true);

    // erase_field: p1 erases p2's gear
    const erased = useTraitAbility(stolen.state, 'p1', 'profession', 'p2', 'gear');
    expect(erased.error).toBeUndefined();
    expect(erased.state.players[1].traits.gear.removed).toBe(true);
    const p1View = getPlayerView(erased.state, 'p1');
    expect(p1View.players.find((p) => p.id === 'p2')?.removedCategories).toContain('gear');

    // calm_phobia: p3 calms own phobia
    const calmed = useTraitAbility(erased.state, 'p3', 'profession', 'p3');
    expect(calmed.error).toBeUndefined();
    expect(calmed.state.players[2].traits.phobia.value).toContain('Успокоена');

    // remove_trait special card
    const card = createSpecialCard('remove_trait', 'sc-rem');
    let cardState: GameState = {
      ...calmed.state,
      players: calmed.state.players.map((p) =>
        p.id === 'p1' ? { ...p, specialCards: [card] } : p
      ),
    };
    const blockedBio = useSpecialCard(cardState, 'p1', 'sc-rem', 'p3', 'biology');
    expect(blockedBio.error).toBeTruthy();

    const removedRes = useSpecialCard(cardState, 'p1', 'sc-rem', 'p3', 'hobby');
    expect(removedRes.error).toBeUndefined();
    expect(removedRes.state.players[2].traits.hobby.removed).toBe(true);
    expect(removedRes.state.players[0].traits.hobby.removed).toBeFalsy();
  });

  it('supports silence_vote / bribe_bunker, sabotage_bunker, and clone_trait', () => {
    let state = createInitialState('SPEC1', 'p1', 'Алиса');
    state = addOrReconnectPlayer(state, 'p2', 'Боб').state;
    state = addOrReconnectPlayer(state, 'p3', 'Вика').state;
    state = startGame(state).state;

    const bribe = createSpecialCard('bribe_bunker', 'sc-bribe');
    const sabotage = createSpecialCard('sabotage_bunker', 'sc-sab');
    const clone = createSpecialCard('clone_trait', 'sc-clone');

    state = {
      ...state,
      round: 2,
      kicksPerRound: [0, 1],
      players: state.players.map((p) =>
        p.id === 'p1' ? { ...p, specialCards: [bribe, sabotage, clone] } : p
      ),
    };

    // sabotage_bunker adds a revealed threat
    const beforeCards = state.bunker!.cards.length;
    const sabRes = useSpecialCard(state, 'p1', 'sc-sab');
    expect(sabRes.error).toBeUndefined();
    expect(sabRes.state.bunker!.cards.length).toBe(beforeCards + 1);
    expect(sabRes.state.bunker!.cards[beforeCards].isThreat).toBe(true);
    expect(sabRes.state.bunker!.cards[beforeCards].revealed).toBe(true);

    // clone_trait copies revealed trait from p2
    const withRevealedP2 = hostUpdatePlayerTrait(sabRes.state, 'p2', 'fact', 'Тайный агент', true);
    const cloneRes = useSpecialCard(withRevealedP2, 'p1', 'sc-clone', 'p2', 'fact');
    expect(cloneRes.error).toBeUndefined();
    expect(cloneRes.state.players[0].traits.fact.value).toBe('Тайный агент');

    // bribe_bunker silences p2 and boosts p1 voteWeight
    const bribeRes = useSpecialCard(cloneRes.state, 'p1', 'sc-bribe', 'p2');
    expect(bribeRes.error).toBeUndefined();
    expect(bribeRes.state.players[1].voteWeight).toBe(0);
    expect(bribeRes.state.players[0].voteWeight).toBe(2);

    const view = getPlayerView(bribeRes.state, 'p1');
    expect(view.players.find((p) => p.id === 'p2')?.silenced).toBe(true);

    // Voting rejects silenced player and auto-resolves with remaining voters
    let voteState = startVotingPhase(bribeRes.state);
    const silencedVote = castVote(voteState, 'p2', 'p1');
    expect(silencedVote.error).toBeDefined();

    voteState = castVote(voteState, 'p1', 'p3').state;
    voteState = castVote(voteState, 'p3', 'p2').state;
    expect(voteState.phase).toBe('round_result');
    expect(voteState.lastRoundResult?.exiledIds).toEqual(['p3']);
  });

  it('keeps votes secret during voting and reveals voteDetails in round_result', () => {
    let state = createInitialState('VOTE1', 'p1', 'Алиса');
    state = addOrReconnectPlayer(state, 'p2', 'Боб').state;
    state = addOrReconnectPlayer(state, 'p3', 'Вика').state;
    state = startGame(state).state;
    state = { ...state, round: 2, kicksPerRound: [0, 1] };
    state = startVotingPhase(state);

    // p1 votes for p3; p2 hasn't voted yet
    state = castVote(state, 'p1', 'p3').state;
    const viewForP2 = getPlayerView(state, 'p2');
    expect(viewForP2.phase).toBe('voting');
    expect(viewForP2.votedPlayerIds).toEqual(['p1']);
    expect(viewForP2.myVote).toBeNull();
    expect(viewForP2.lastRoundResult).toBeNull();

    // Remaining votes complete voting -> round_result has full voteDetails
    state = castVote(state, 'p2', 'p3').state;
    state = castVote(state, 'p3', SKIP_VOTE_ID).state;
    expect(state.phase).toBe('round_result');

    const resultView = getPlayerView(state, 'p2');
    expect(resultView.lastRoundResult?.voteDetails).toEqual([
      { voterId: 'p1', voterName: 'Алиса', targetId: 'p3', targetName: 'Вика', weight: 1 },
      { voterId: 'p2', voterName: 'Боб', targetId: 'p3', targetName: 'Вика', weight: 1 },
      { voterId: 'p3', voterName: 'Вика', targetId: SKIP_VOTE_ID, targetName: 'Пропустить раунд', weight: 1 },
    ]);
  });

  it('evaluates bunker survival verdict based on threats, catastrophe, and survivor skills', () => {
    const strongView = {
      catastrophe: {
        id: 'nuclear',
        title: 'Ядерная зима',
        description: 'Радиация и мороз на поверхности.',
        duration: '3 года',
      },
      bunker: {
        title: 'Советский объект ГО-42',
        location: 'В толще гранитной скалы',
        layoutNote: 'Толстые гермодвери и длинный коридор.',
        areaSqm: 140,
        capacity: 2,
        supplies: 'Консервы на 100% срока',
        rooms: [
          { id: 'r1', name: 'Генераторная', status: 'ok' as const, effect: 'Даёт энергию.' },
          { id: 'r2', name: 'Медблок', status: 'ok' as const, effect: 'Лечит раненых.' },
        ],
        stats: { energy: 75, supplies: 80, defense: 70, morale: 75 },
        cards: [
          {
            id: 'b1',
            title: 'Гидропонная ферма',
            description: 'Выращивание зелени.',
            isThreat: false,
            revealed: true,
          },
          {
            id: 'b2',
            title: 'Утечка в системе вентиляции',
            description: 'Нужен инженер.',
            isThreat: true,
            revealed: true,
          },
        ],
      },
      players: [
        {
          id: 'p1',
          name: 'Алиса',
          isHost: true,
          connected: true,
          alive: true,
          revealedTraits: {
            profession: 'Инженер-энергетик (Мастер)',
            biology: 'Женщина, 28 лет (плодовитая)',
            health: 'Полностью здоров',
          },
          revealedBonusTraits: [],
          removedCategories: [],
          revealedCount: 3,
          revealedThisRound: true,
          hasImmunity: false,
          silenced: false,
        },
        {
          id: 'p2',
          name: 'Боб',
          isHost: false,
          connected: true,
          alive: true,
          revealedTraits: {
            profession: 'Хирург-травматолог (Эксперт)',
            biology: 'Мужчина, 32 года (плодовитый)',
            health: 'Полностью здоров',
          },
          revealedBonusTraits: [],
          removedCategories: [],
          revealedCount: 3,
          revealedThisRound: true,
          hasImmunity: false,
          silenced: false,
        },
      ],
    };

    const strongEval = evaluateBunkerSurvival(strongView);
    expect(strongEval.status).toBe('survived');
    expect(strongEval.title).toBe('Бункер выстоял');
    expect(strongEval.unresolvedIssues).toEqual([]);
    expect(strongEval.score).toBeGreaterThanOrEqual(75);

    const weakView = {
      ...strongView,
      bunker: {
        ...strongView.bunker,
        supplies: 'Острый дефицит воды и еды',
        rooms: [
          { id: 'r1', name: 'Генераторная', status: 'damaged' as const, effect: 'Даёт энергию.' },
          { id: 'r2', name: 'Шлюз', status: 'locked' as const, effect: 'Оборона.' },
        ],
        stats: { energy: 25, supplies: 20, defense: 30, morale: 30 },
        cards: [
          {
            id: 'b2',
            title: 'Утечка в системе вентиляции',
            description: 'Нужен инженер.',
            isThreat: true,
            revealed: true,
          },
          {
            id: 'b3',
            title: 'Нашествие мутировавших крыс',
            description: 'Нужна борьба с вредителями.',
            isThreat: true,
            revealed: true,
          },
        ],
      },
      players: [
        {
          ...strongView.players[0],
          revealedTraits: {
            profession: 'Менеджер по продажам (Новичок)',
            biology: 'Женщина, 50 лет (бесплодна)',
            health: 'Пневмония [Тяжёлая стадия]',
          },
        },
        {
          ...strongView.players[1],
          revealedTraits: {
            profession: 'Стендап-комик (Любитель)',
            biology: 'Мужчина, 52 года (бесплоден)',
            health: 'Язва желудка [Тяжёлая стадия]',
          },
        },
      ],
    };

    const weakEval = evaluateBunkerSurvival(weakView);
    expect(weakEval.status).toBe('fallen');
    expect(weakEval.title).toBe('Бункер пал');
    expect(weakEval.unresolvedIssues.length).toBeGreaterThanOrEqual(4);
    expect(weakEval.score).toBeLessThan(40);
  });

  it('generates rich BunkerInfo with rooms and stats, and updates them on sabotage and repair', () => {
    let state = createInitialState('BNK1', 'p1', 'Инженер');
    state = addOrReconnectPlayer(state, 'p2', 'Диверсант').state;
    state = startGame(state).state;

    const b = state.bunker!;
    expect(b.title.length).toBeGreaterThan(0);
    expect(b.location.length).toBeGreaterThan(0);
    expect(b.layoutNote.length).toBeGreaterThan(0);
    expect(b.areaSqm).toBeGreaterThanOrEqual(35);
    expect(b.areaSqm).toBeLessThanOrEqual(340);
    expect(b.rooms.length).toBeGreaterThanOrEqual(3);
    expect(b.rooms.length).toBeLessThanOrEqual(5);
    expect(b.stats.energy).toBeGreaterThanOrEqual(0);
    expect(b.stats.energy).toBeLessThanOrEqual(100);

    // Sabotage damages an ok room and reduces defense/morale
    const sabotage = createSpecialCard('sabotage_bunker', 'sc-sab2');
    state = {
      ...state,
      players: state.players.map((p) =>
        p.id === 'p2' ? { ...p, specialCards: [sabotage] } : p
      ),
    };
    const defenseBeforeSab = state.bunker!.stats.defense;
    const sabRes = useSpecialCard(state, 'p2', 'sc-sab2');
    expect(sabRes.error).toBeUndefined();
    expect(sabRes.state.bunker!.stats.defense).toBeLessThan(defenseBeforeSab);

    // Repair ability fixes a threat and/or broken room and raises stats
    state = hostUpdatePlayerTrait(sabRes.state, 'p1', 'profession', 'Инженер-энергетик (Мастер)', true);
    const brokenBefore = state.bunker!.rooms.filter((r) => r.status !== 'ok').length;
    const energyBefore = state.bunker!.stats.energy;
    const repRes = useTraitAbility(state, 'p1', 'profession');
    expect(repRes.error).toBeUndefined();
    const brokenAfter = repRes.state.bunker!.rooms.filter((r) => r.status !== 'ok').length;
    expect(brokenAfter).toBeLessThan(brokenBefore);
    expect(repRes.state.bunker!.stats.energy).toBeGreaterThan(energyBefore);
  });

  it('scores trait cards with tags and evaluates players in scoring.ts', () => {
    const surgeon = scoreTraitCard('profession', 'Хирург-травматолог (Эксперт)');
    expect(surgeon.tags).toContain('med');
    expect(surgeon.score).toBeGreaterThanOrEqual(10);

    const sick = scoreTraitCard('health', 'Пневмония [Тяжёлая стадия]');
    expect(sick.tags).toContain('liability');
    expect(sick.score).toBeLessThan(0);

    const healthy = scoreTraitCard('health', 'Полностью здоров');
    expect(healthy.tags).toContain('survival');
    expect(healthy.score).toBeGreaterThan(0);

    let state = createInitialState('SCR1', 'p1', 'Алиса');
    state = startGame(state).state;
    const fullScore = scorePlayer(state.players[0], false);
    const revealedOnlyScore = scorePlayer(state.players[0], true);
    expect(typeof fullScore).toBe('number');
    expect(revealedOnlyScore).toBe(0);
  });

  it('supports adding/removing AI bots and running bot reveal and voting turns', () => {
    let state = createInitialState('BOT1', 'p1', 'Хост');
    const b1Res = addBotPlayer(state);
    expect(b1Res.error).toBeUndefined();
    state = b1Res.state;
    state = addBotPlayer(state).state;
    state = addBotPlayer(state).state;
    expect(state.players.filter((p) => p.isBot)).toHaveLength(3);

    const removedId = state.players.find((p) => p.isBot)!.id;
    state = removeBotPlayer(state, removedId);
    expect(state.players.filter((p) => p.isBot)).toHaveLength(2);

    state = startGame(state).state;
    state = startRevealPhase(state);

    // Run turns until human p1 or discussion
    let guard = 0;
    while (state.phase === 'reveal' && guard < 10) {
      const turnId = state.turnOrder[state.currentTurnIndex];
      const turnPlayer = state.players.find((p) => p.id === turnId)!;
      if (turnPlayer.isBot) {
        const res = runBotTurn(state);
        expect(res.acted).toBe(true);
        state = res.state;
      } else {
        state = revealTrait(state, turnPlayer.id, 'profession').state;
      }
      guard++;
    }
    expect(state.phase).toBe('discussion');

    // Make p1 have terrible revealed health so bots vote against p1
    state = { ...state, round: 2, kicksPerRound: [0, 1] };
    state = hostUpdatePlayerTrait(state, 'p1', 'health', 'Пневмония [Тяжёлая стадия]', true);
    const bots = state.players.filter((p) => p.isBot);
    state = hostUpdatePlayerTrait(state, bots[0].id, 'health', 'Полностью здоров', true);
    state = hostUpdatePlayerTrait(state, bots[1].id, 'health', 'Полностью здоров', true);

    state = startVotingPhase(state);
    state = runBotTurn(state).state;
    state = runBotTurn(state).state;
    // Bots voted, p1 still needs to vote
    expect(Object.keys(state.votes)).toHaveLength(2);
  });

  it('skips round on a tie without exiling any random player, and continues until alive <= capacity', () => {
    let state = createInitialState('TIE1', 'p1', 'Алиса');
    state = addOrReconnectPlayer(state, 'p2', 'Боб').state;
    state = addOrReconnectPlayer(state, 'p3', 'Вика').state;
    state = addOrReconnectPlayer(state, 'p4', 'Глеб').state;
    state = startGame(state).state;

    // 4 players, capacity 2 -> kicksPerRound = [0, 1, 1] (never 2+ per round)
    expect(state.kicksPerRound).toEqual([0, 1, 1]);

    // Round 2 tie: p1->p2, p2->p1, p3->p4, p4->p3 (2 votes? No, 1 vote each for 4 players)
    state = { ...state, round: 2 };
    state = startVotingPhase(state);
    state = castVote(state, 'p1', 'p2').state;
    state = castVote(state, 'p2', 'p1').state;
    state = castVote(state, 'p3', 'p4').state;
    state = castVote(state, 'p4', 'p3').state;

    expect(state.phase).toBe('round_result');
    expect(state.lastRoundResult?.wasTie).toBe(true);
    expect(state.lastRoundResult?.exiledIds).toEqual([]);
    expect(state.players.filter((p) => p.alive)).toHaveLength(4);

    // Proceeding after skipped round continues game (does not end prematurely)
    state = proceedAfterRoundResult(state, true);
    expect(state.phase).toBe('reveal');
    expect(state.round).toBe(3);
  });

  it('supports Easter-egg bots and 3 new special cards (expand_bunker, shrink_bunker, revive_exiled)', () => {
    let state = createInitialState('EGG1', 'p1', 'Хост');
    state = addBotPlayer(state, true).state;
    state = addOrReconnectPlayer(state, 'p2', 'Боб').state;
    const eggBot = state.players.find((p) => p.isEasterEgg);
    expect(eggBot).toBeDefined();
    expect(eggBot?.isBot).toBe(true);

    state = startGame(state).state;
    const view = getPlayerView(state, 'p1');
    expect(view.players.find((p) => p.id === eggBot!.id)?.isEasterEgg).toBe(true);

    const initialCap = state.bunker!.capacity;
    const expand = createSpecialCard('expand_bunker', 'sc-exp');
    const shrink = createSpecialCard('shrink_bunker', 'sc-shr');
    const revive = createSpecialCard('revive_exiled', 'sc-rev');

    state = {
      ...state,
      players: state.players.map((p) => {
        if (p.id === 'p1') return { ...p, specialCards: [expand, shrink, revive] };
        if (p.id === 'p2') return { ...p, alive: false };
        return p;
      }),
    };

    const expRes = useSpecialCard(state, 'p1', 'sc-exp');
    expect(expRes.error).toBeUndefined();
    expect(expRes.state.bunker!.capacity).toBe(initialCap + 1);

    const shrRes = useSpecialCard(expRes.state, 'p1', 'sc-shr');
    expect(shrRes.error).toBeUndefined();
    expect(shrRes.state.bunker!.capacity).toBe(initialCap);

    const revRes = useSpecialCard(shrRes.state, 'p1', 'sc-rev', 'p2');
    expect(revRes.error).toBeUndefined();
    expect(revRes.state.players.find((p) => p.id === 'p2')?.alive).toBe(true);
  });

  it('includes separate physiology category and rolls natural biology fertility', () => {
    const strongPhys = scoreTraitCard('physiology', '185 см, атлет, высокий болевой порог');
    expect(strongPhys.tags).toContain('survival');
    expect(strongPhys.score).toBeGreaterThan(1);

    let state = createInitialState('FERT1', 'p1', 'Игрок 1');
    state = addOrReconnectPlayer(state, 'p2', 'Игрок 2').state;
    state = addOrReconnectPlayer(state, 'p3', 'Игрок 3').state;
    state = addOrReconnectPlayer(state, 'p4', 'Игрок 4').state;

    const started = startGame(state);
    expect(started.error).toBeUndefined();
    const players = started.state.players;

    for (const p of players) {
      expect(p.traits.physiology.value).toBeTruthy();
      expect(p.traits.physiology.value).not.toBe('—');
      expect(p.traits.biology.value.toLowerCase()).toMatch(/(плодовит|бесплод|беременна)/);
    }
  });

  it('supports pokemon and fear_hunger packs, bonusFields, and pack-exclusive special filtering', () => {
    expect(ALL_PACKS.pokemon).toBeDefined();
    expect(ALL_PACKS.fear_hunger).toBeDefined();

    const pokeMerged = mergePacks(['pokemon'], false);
    expect(pokeMerged.bonusFields?.some((bf) => bf.id === 'pokemon_partner')).toBe(true);
    expect(pokeMerged.catastrophes.length).toBeGreaterThanOrEqual(6);

    expect(
      formatRolledTrait('biology', 'Женщина, 24 года, выжила в Прехевиле (плодовитая)')
    ).toBe('Женщина, 24 года, выжила в Прехевиле (плодовитая)');
    expect(
      formatRolledTrait('biology', 'Мужчина, 31 год, бывший чемпион двора (плодовитый)')
    ).toBe('Мужчина, 31 год, бывший чемпион двора (плодовитый)');
    expect(
      formatRolledTrait('health', 'Истощение и голодный обморок [Лёгкая стадия]')
    ).toBe('Истощение и голодный обморок [Лёгкая стадия]');

    const fhMerged = mergePacks(['fear_hunger'], true, 'only');
    expect(fhMerged.bonusFields?.some((bf) => bf.id === 'fh_god_mark')).toBe(true);

    const pokeSpecials = getSpecialCardPool(false, 'mixed', ['pokemon']).map((s) => s.type);
    expect(pokeSpecials).toContain('masterball');
    expect(pokeSpecials).toContain('rare_candy');
    expect(pokeSpecials).not.toContain('fate_coin');

    const fhSpecials = getSpecialCardPool(false, 'mixed', ['fear_hunger']).map((s) => s.type);
    expect(fhSpecials).toContain('fate_coin');
    expect(fhSpecials).toContain('bone_saw');
    expect(fhSpecials).not.toContain('masterball');
  });

  it('reduces auto bunker seats to floor(N / 3) for fear_hunger while respecting manual override', () => {
    expect(computeAutoBunkerSeats(6, ['classic'])).toBe(3);
    expect(computeAutoBunkerSeats(6, ['fear_hunger'])).toBe(2);
    expect(computeAutoBunkerSeats(5, ['fear_hunger'])).toBe(1);
    expect(computeAutoBunkerSeats(9, ['fear_hunger'])).toBe(3);

    let state = createInitialState('FHCAP', 'p1', 'Хост');
    for (let i = 2; i <= 6; i++) {
      state = addOrReconnectPlayer(state, `p${i}`, `Игрок ${i}`).state;
    }
    state = {
      ...state,
      settings: {
        ...state.settings,
        packs: ['fear_hunger'],
        bunkerSeats: 0,
      },
    };
    const autoStarted = startGame(state);
    expect(autoStarted.error).toBeUndefined();
    expect(autoStarted.state.bunker?.capacity).toBe(2);
    expect(autoStarted.state.players[0].bonusTraits.some((b) => b.label === 'Метка Древнего бога')).toBe(true);

    const manualStarted = startGame({
      ...state,
      settings: { ...state.settings, bunkerSeats: 4 },
    });
    expect(manualStarted.state.bunker?.capacity).toBe(4);
  });

  it('activates bonus trait abilities and evolves Magikarp into Gyarados via rare_candy or ability', () => {
    let state = createInitialState('POKE1', 'p1', 'Эш');
    state = addOrReconnectPlayer(state, 'p2', 'Мисти').state;
    state = addOrReconnectPlayer(state, 'p3', 'Брок').state;
    state = {
      ...state,
      settings: { ...state.settings, packs: ['pokemon'] },
    };
    state = startGame(state).state;

    const karpBonusId = 'bonus-karp';
    const chanseyBonusId = 'bonus-chansey';
    state = {
      ...state,
      phase: 'discussion',
      players: state.players.map((p) => {
        if (p.id === 'p1') {
          return {
            ...p,
            bonusTraits: [
              {
                id: karpBonusId,
                label: 'Покемон-напарник',
                value: 'Мэджикарп (Бесполезный всплеск — шанс эволюции в Гярадоса!)',
                revealed: false,
              },
            ],
            specialCards: [createSpecialCard('rare_candy', 'sc-candy')],
          };
        }
        if (p.id === 'p2') {
          return {
            ...p,
            traits: {
              ...p.traits,
              health: { ...p.traits.health, value: 'Перелом руки [Средняя стадия]' },
            },
            bonusTraits: [
              {
                id: chanseyBonusId,
                label: 'Покемон-напарник',
                value: 'Чанси (Яйцо лечения: снижает стадию болезни)',
                revealed: true,
              },
            ],
          };
        }
        return p;
      }),
    };

    const evoRes = useBonusTraitAbility(state, 'p1', karpBonusId);
    expect(evoRes.error).toBeUndefined();
    const p1AfterEvo = evoRes.state.players.find((p) => p.id === 'p1')!;
    expect(p1AfterEvo.bonusTraits[0].value).toContain('Гярадос');
    expect(p1AfterEvo.bonusTraits[0].revealed).toBe(true);
    expect(p1AfterEvo.usedBonusAbilities).toContain(karpBonusId);

    const healRes = useBonusTraitAbility(evoRes.state, 'p2', chanseyBonusId, 'p2');
    expect(healRes.error).toBeUndefined();
    expect(healRes.state.players.find((p) => p.id === 'p2')!.traits.health.value).toContain('Лёгкая стадия');
  });

  it('handles bone_saw amputation, fate_coin, and softened survival verdict for 1-2 F&H survivors', () => {
    let state = createInitialState('FHSP1', 'p1', 'Кахара');
    state = addOrReconnectPlayer(state, 'p2', 'Энки').state;
    state = {
      ...state,
      settings: { ...state.settings, packs: ['fear_hunger'] },
    };
    state = startGame(state).state;

    state = {
      ...state,
      phase: 'discussion',
      players: state.players.map((p) => {
        if (p.id === 'p1') {
          return {
            ...p,
            traits: {
              ...p.traits,
              health: { ...p.traits.health, value: 'Гангрена ноги [Тяжёлая стадия]' },
              physiology: { ...p.traits.physiology, value: 'Жилистый наёмник' },
            },
            specialCards: [
              createSpecialCard('bone_saw', 'sc-saw'),
              createSpecialCard('fate_coin', 'sc-coin'),
            ],
          };
        }
        return { ...p, alive: true };
      }),
    };

    const sawRes = useSpecialCard(state, 'p1', 'sc-saw', 'p1');
    expect(sawRes.error).toBeUndefined();
    const p1Saw = sawRes.state.players.find((p) => p.id === 'p1')!;
    expect(p1Saw.traits.health.value).toContain('Лёгкая стадия');
    expect(p1Saw.traits.physiology.value).toContain('Ампутирована конечность');

    const coinRes = useSpecialCard(sawRes.state, 'p1', 'sc-coin', 'p2');
    expect(coinRes.error).toBeUndefined();

    const evalRes = evaluateBunkerSurvival({
      catastrophe: coinRes.state.catastrophe,
      bunker: coinRes.state.bunker,
      players: [
        {
          id: 'p1',
          name: 'Кахара',
          isHost: true,
          connected: true,
          alive: true,
          revealedTraits: {
            profession: 'Наёмник (Эксперт)',
            health: 'Полностью здоров',
          },
          revealedBonusTraits: [
            {
              id: 'b1',
              label: 'Метка Древнего бога',
              value: 'Аффинити с Сильвиан (Дары плоти: исцеление ран)',
            },
          ],
          removedCategories: [],
          revealedCount: 2,
          revealedThisRound: true,
          hasImmunity: false,
          silenced: false,
        },
      ],
    });
    expect(['survived', 'losses']).toContain(evalRes.status);
  });

  it('ages player (+20) and grants +1 vote via ritual_circle, and hides unrevealed health in chat logs', () => {
    let state = createInitialState('RIT01', 'p1', 'Маг');
    state = addOrReconnectPlayer(state, 'p2', 'Жертва').state;
    state = startGame(state).state;

    state = {
      ...state,
      phase: 'discussion',
      players: state.players.map((p) => {
        if (p.id === 'p1') {
          return {
            ...p,
            traits: {
              ...p.traits,
              biology: { ...p.traits.biology, value: 'Мужчина, 25 лет (плодовитый)', revealed: false },
              profession: { ...p.traits.profession, value: 'Хирург (Мастер)', revealed: true },
            },
            specialCards: [createSpecialCard('ritual_circle', 'sc-rit')],
          };
        }
        return {
          ...p,
          traits: {
            ...p.traits,
            health: { ...p.traits.health, value: 'Перелом ребра [Лёгкая стадия]', revealed: false },
          },
          specialCards: [createSpecialCard('harm_virus', 'sc-hv')],
        };
      }),
    };

    const ritRes = useSpecialCard(state, 'p1', 'sc-rit', 'p1');
    expect(ritRes.error).toBeUndefined();
    const p1After = ritRes.state.players.find((p) => p.id === 'p1')!;
    expect(p1After.voteWeight).toBe(2);
    expect(p1After.traits.biology.value).toBe('Мужчина, 45 лет (плодовитый)');
    expect(p1After.traits.biology.removed).toBeFalsy();

    const p1HiddenHealth = {
      ...ritRes.state,
      players: ritRes.state.players.map((p) =>
        p.id === 'p1'
          ? {
              ...p,
              traits: {
                ...p.traits,
                health: { ...p.traits.health, value: 'Гангрена [Средняя стадия]', revealed: false },
              },
            }
          : p
      ),
    };
    const hvTargetRes = useSpecialCard(p1HiddenHealth, 'p2', 'sc-hv', 'p1');
    expect(hvTargetRes.error).toBeUndefined();
    const lastMsg = hvTargetRes.state.chat[hvTargetRes.state.chat.length - 1]?.text ?? '';
    expect(lastMsg).not.toContain('Гангрена');
    expect(lastMsg).not.toContain('Тяжёлая стадия');
    expect(lastMsg).toContain('состояние здоровья скрыто');
  });

  it('supports space pack, 4 content layers (absurd/absurdAdult/testCards), and custom trait ranges', () => {
    expect(ALL_PACKS.space).toBeDefined();

    const baseOnly = mergePacks(['classic'], false, 'mixed', false, false);
    const withAbsurd = mergePacks(['classic'], false, 'mixed', true, false);
    const withAbsurdAdult = mergePacks(['classic'], true, 'mixed', true, false);
    const withTests = mergePacks(['classic'], false, 'mixed', false, true);

    expect(withAbsurd.catastrophes.length).toBeGreaterThan(baseOnly.catastrophes.length);
    expect(withAbsurdAdult.catastrophes.length).toBeGreaterThan(withAbsurd.catastrophes.length);
    expect(withTests.traits.profession.some((p) => p.includes('10 000 часов в КС'))).toBe(true);

    const noTestSpecials = getSpecialCardPool(false, 'mixed', ['classic'], false, false).map((s) => s.type);
    const withTestSpecials = getSpecialCardPool(false, 'mixed', ['classic'], false, true).map((s) => s.type);
    expect(noTestSpecials).not.toContain('uno_reverse');
    expect(withTestSpecials).toContain('uno_reverse');
    expect(withTestSpecials).toContain('drag_on_exile');

    const rolledProf = formatRolledTrait('profession', 'Кибер-котлета [стаж: 10 000 часов в КС]');
    expect(rolledProf).toBe('Кибер-котлета (10 000 часов в КС)');

    const rolledBio = formatRolledTrait('biology', 'Эльфийка [190-650 лет]');
    const ageNum = Number(rolledBio.match(/(\d+)/)?.[1]);
    expect(ageNum).toBeGreaterThanOrEqual(190);
    expect(ageNum).toBeLessThanOrEqual(650);
    expect(rolledBio.toLowerCase()).toMatch(/(плодовит|бесплод|беременна)/);

    const rolledPhys = formatRolledTrait('physiology', 'Пузан-дворф [145-152 см]');
    const hNum = Number(rolledPhys.match(/(\d+)\s*см/)?.[1]);
    expect(hNum).toBeGreaterThanOrEqual(145);
    expect(hNum).toBeLessThanOrEqual(152);
  });

  it('handles experimental special cards: drag_on_exile, triple_flip, uno_reverse, and dump_ballast', () => {
    let state = createInitialState('TEST1', 'p1', 'Игрок 1');
    state = addOrReconnectPlayer(state, 'p2', 'Игрок 2').state;
    state = addOrReconnectPlayer(state, 'p3', 'Игрок 3').state;
    state = {
      ...state,
      settings: {
        ...state.settings,
        packs: ['space'],
        enableTestCards: true,
      },
    };
    state = startGame(state).state;

    state = {
      ...state,
      phase: 'voting',
      round: 2,
      kicksPerRound: [0, 1, 1],
      players: state.players.map((p) => {
        if (p.id === 'p1') {
          return {
            ...p,
            specialCards: [createSpecialCard('drag_on_exile', 'sc-drag')],
          };
        }
        if (p.id === 'p2') {
          return {
            ...p,
            specialCards: [
              createSpecialCard('uno_reverse', 'sc-uno'),
              createSpecialCard('dump_ballast', 'sc-bal'),
            ],
          };
        }
        return {
          ...p,
          specialCards: [createSpecialCard('triple_flip', 'sc-flip')],
        };
      }),
    };

    // p1 grabs p3 on exile, then p3 escapes with triple_flip
    const dragRes = useSpecialCard(state, 'p1', 'sc-drag', 'p3');
    expect(dragRes.error).toBeUndefined();
    const flipRes = useSpecialCard(dragRes.state, 'p3', 'sc-flip');
    expect(flipRes.state.players.find((p) => p.id === 'p3')?.hasImmunity).toBe(true);
    expect(flipRes.state.players.find((p) => p.id === 'p1')?.dragTargetId).toBeUndefined();

    // p2 dumps ballast on p3 and UNO-reverses p1
    const balRes = useSpecialCard(flipRes.state, 'p2', 'sc-bal', 'p3');
    expect(balRes.state.players.find((p) => p.id === 'p3')?.bonusTraits.some((b) => b.label === 'Подброшенный балласт')).toBe(true);
    const unoRes = useSpecialCard(balRes.state, 'p2', 'sc-uno', 'p1');
    expect(unoRes.state.players.find((p) => p.id === 'p2')?.hasImmunity).toBe(true);
    expect(unoRes.state.players.find((p) => p.id === 'p1')?.voteWeight).toBe(0);
  });

  it('handles Light/Kira bot: hides pocket, transforms on steal_pocket, targets thief, and allows thief to use death_note', () => {
    let state = createInitialState('KIRA1', 'p1', 'Вор');
    state = addOrReconnectPlayer(state, 'p2', 'Свидетель').state;
    state = {
      ...state,
      settings: { ...state.settings, easterEggBotChance: 1 },
    };
    state = addBotPlayer(state).state;
    const spawnedBot = state.players.find((p) => p.isBot)!;
    expect(spawnedBot.isEasterEgg).toBe(true);

    // Ensure the bot is Бот Лайт for deterministic test
    state = {
      ...state,
      players: state.players.map((p) =>
        p.id === spawnedBot.id
          ? {
              ...p,
              name: 'Бот Лайт',
              traits: {
                ...p.traits,
                pocket: { category: 'pocket', value: 'Тетрадь смерти (чёрная обложка и ручка)', revealed: false },
              },
            }
          : p
      ),
    };
    state = startGame(state).state;

    // On reveal turn, Light must not reveal pocket while other traits are hidden
    state = {
      ...state,
      phase: 'reveal',
      turnOrder: [spawnedBot.id, 'p1', 'p2'],
      currentTurnIndex: 0,
    };
    const botTurnRes = runBotTurn(state);
    expect(botTurnRes.acted).toBe(true);
    const lightAfterReveal = botTurnRes.state.players.find((p) => p.id === spawnedBot.id)!;
    expect(lightAfterReveal.traits.pocket.revealed).toBe(false);
    expect(lightAfterReveal.name).toBe('Бот Лайт');

    // p1 steals Light's pocket via steal_pocket ability
    state = {
      ...botTurnRes.state,
      phase: 'discussion',
      players: botTurnRes.state.players.map((p) =>
        p.id === 'p1'
          ? {
              ...p,
              traits: {
                ...p.traits,
                pocket: { category: 'pocket', value: 'Отмычка и набор карманника', revealed: true },
              },
            }
          : p
      ),
    };
    const stealRes = useTraitAbility(state, 'p1', 'pocket', spawnedBot.id);
    expect(stealRes.error).toBeUndefined();
    const kira = stealRes.state.players.find((p) => p.id === spawnedBot.id)!;
    expect(kira.name).toBe('Бот Кира ★');
    expect(kira.kiraTransformed).toBe(true);
    expect(kira.grudgeTargetId).toBe('p1');
    expect(stealRes.state.chat.some((m) => m.senderId === spawnedBot.id && m.text === 'Просто я — Кира.')).toBe(true);

    // Kira cannot use death_note directly, while thief p1 can eliminate p2 with stolen Тетрадь смерти
    const p1Thief = stealRes.state.players.find((p) => p.id === 'p1')!;
    const stolenNote = p1Thief.bonusTraits.find((b) => b.value.includes('Тетрадь смерти'));
    expect(stolenNote).toBeDefined();
    const noteRes = useBonusTraitAbility(stealRes.state, 'p1', stolenNote!.id, 'p2');
    expect(noteRes.error).toBeUndefined();
    expect(noteRes.state.players.find((p) => p.id === 'p2')?.alive).toBe(false);

    // On voting, Kira votes for grudge target p1
    const voteState: GameState = {
      ...stealRes.state,
      phase: 'voting',
      round: 2,
      kicksPerRound: [0, 1],
      votes: {},
    };
    const kiraVote = runBotTurn(voteState);
    expect(kiraVote.acted).toBe(true);
    expect(kiraVote.state.votes[spawnedBot.id]).toBe('p1');
  });

  it('handles portal_escape victory without ending the game for remaining players', () => {
    let state = createInitialState('RICK1', 'p1', 'Хост');
    state = addOrReconnectPlayer(state, 'p2', 'Игрок 2').state;
    state = addOrReconnectPlayer(state, 'p3', 'Игрок 3').state;
    state = startGame(state).state;

    state = {
      ...state,
      phase: 'discussion',
      players: state.players.map((p) =>
        p.id === 'p2'
          ? {
              ...p,
              traits: {
                ...p.traits,
                pocket: { category: 'pocket', value: 'Портальная пушка (осталось 2 заряда)', revealed: true },
              },
            }
          : p
      ),
    };

    const escapeRes = useTraitAbility(state, 'p2', 'pocket', 'p2');
    expect(escapeRes.error).toBeUndefined();
    const p2 = escapeRes.state.players.find((p) => p.id === 'p2')!;
    expect(p2.alive).toBe(false);
    expect(p2.escapedVictory).toBe(true);
    expect(escapeRes.state.phase).toBe('discussion');
  });

  it('combines medallion halves on transferBonusTrait and protects health from harm', () => {
    let state = createInitialState('MEDAL1', 'p1', 'Игрок 1');
    state = addOrReconnectPlayer(state, 'p2', 'Игрок 2').state;
    state = startGame(state).state;

    state = {
      ...state,
      phase: 'discussion',
      players: state.players.map((p) => {
        if (p.id === 'p1') {
          return {
            ...p,
            bonusTraits: [
              { id: 'b-sun', label: 'Талисман', value: 'Половинка медальона: Солнце', revealed: true },
            ],
          };
        }
        if (p.id === 'p2') {
          return {
            ...p,
            traits: {
              ...p.traits,
              gear: { category: 'gear', value: 'Боевой топор (атака)', revealed: true },
            },
            bonusTraits: [
              { id: 'b-moon', label: 'Талисман', value: 'Половинка медальона: Луна', revealed: true },
            ],
          };
        }
        return p;
      }),
    };

    // Propose transfer -> requires recipient confirmation
    const trOfferRes = transferBonusTrait(state, 'p2', 'b-moon', 'p1');
    expect(trOfferRes.error).toBeUndefined();
    expect(trOfferRes.state.pendingTransfers).toHaveLength(1);
    const offerId = trOfferRes.state.pendingTransfers![0].id;
    // Item hasn't moved yet before confirmation
    expect(trOfferRes.state.players.find((p) => p.id === 'p1')?.medallionImmunity).toBeFalsy();

    // Decline clears offer without moving item
    const declineRes = respondTransferBonus(trOfferRes.state, 'p1', offerId, false);
    expect(declineRes.state.pendingTransfers).toHaveLength(0);
    expect(declineRes.state.players.find((p) => p.id === 'p2')?.bonusTraits.some((b) => b.id === 'b-moon')).toBe(true);

    // Propose again and accept -> combines medallion
    const trRes2 = transferBonusTrait(declineRes.state, 'p2', 'b-moon', 'p1');
    const acceptRes = respondTransferBonus(trRes2.state, 'p1', trRes2.state.pendingTransfers![0].id, true);
    expect(acceptRes.error).toBeUndefined();
    const p1 = acceptRes.state.players.find((p) => p.id === 'p1')!;
    expect(p1.medallionImmunity).toBe(true);
    expect(p1.traits.health.value).toContain('Абсолютно здоров');
    expect(p1.bonusTraits.some((b) => b.value.includes('Целый медальон'))).toBe(true);

    const harmRes = useTraitAbility(acceptRes.state, 'p2', 'gear', 'p1');
    expect(harmRes.error).toBeUndefined();
    expect(harmRes.state.players.find((p) => p.id === 'p1')?.traits.health.value).toContain('Абсолютно здоров');
  });

  it('masks blood_communion rot stages for others and forces monster transformation on game_over', () => {
    let state = createInitialState('BLOOD1', 'p1', 'Игрок 1');
    state = addOrReconnectPlayer(state, 'p2', 'Игрок 2').state;
    state = addOrReconnectPlayer(state, 'p3', 'Игрок 3').state;
    state = {
      ...state,
      settings: { ...state.settings, bunkerSeats: 2 },
    };
    state = startGame(state).state;

    state = {
      ...state,
      phase: 'discussion',
      round: 1,
      kicksPerRound: [0, 1, 1],
      players: state.players.map((p) =>
        p.id === 'p1'
          ? {
              ...p,
              traits: {
                ...p.traits,
                health: { category: 'health', value: 'Проказа [Средняя стадия]', revealed: true },
              },
              bonusTraits: [
                { id: 'b-blood', label: 'Ритуал', value: 'Причастие крови (тайное исцеление)', revealed: true },
              ],
            }
          : p
      ),
    };

    const useRes = useBonusTraitAbility(state, 'p1', 'b-blood', 'p1');
    expect(useRes.error).toBeUndefined();
    expect(useRes.state.players.find((p) => p.id === 'p1')?.bloodCommunionStage).toBe(0);

    // Advance to round 2 -> stage 1 ('Бледная кожа'), still masked as 'Полностью здоров' to p2
    const r2State = proceedAfterRoundResult(useRes.state, true);
    expect(r2State.players.find((p) => p.id === 'p1')?.traits.health.value).toBe('Бледная кожа');
    const p2View = getPlayerView(r2State, 'p2');
    expect(p2View.players.find((p) => p.id === 'p1')?.revealedTraits.health).toBe('Полностью здоров');

    // Trigger game_over -> blood_communion must proc into Amorphous Monster
    const almostOver: GameState = {
      ...r2State,
      players: r2State.players.map((p) => (p.id === 'p3' ? { ...p, alive: false } : p)),
    };
    const overState = proceedAfterRoundResult(almostOver, true);
    expect(overState.phase).toBe('game_over');
    const monster = overState.players.find((p) => p.id === 'p1')!;
    expect(monster.isAmorphousMonster).toBe(true);
    expect(monster.traits.biology.value).toContain('Бесплоден');
    const survival = evaluateBunkerSurvival(getPlayerView(overState, 'p2'));
    expect(survival.unresolvedIssues.some((i) => i.includes('Аморфный монстр'))).toBe(true);
  });

  it('activates F&H dungeon quest only on pure fear_hunger pack and completes combat + closed loot distribution', () => {
    let mixed = createInitialState('MIX1', 'p1', 'Хост');
    mixed = addOrReconnectPlayer(mixed, 'p2', 'Игрок 2').state;
    mixed = { ...mixed, settings: { ...mixed.settings, packs: ['classic', 'fear_hunger'] } };
    mixed = startGame(mixed).state;
    mixed = startDiscussionPhase(mixed);
    expect(mixed.dungeon ?? null).toBeNull();

    let pure = createInitialState('FHQ1', 'p1', 'Кахара');
    pure = addOrReconnectPlayer(pure, 'p2', 'Дарсе').state;
    pure = { ...pure, settings: { ...pure.settings, packs: ['fear_hunger'] } };
    pure = startGame(pure).state;
    pure = startDiscussionPhase(pure);
    expect(pure.dungeon).toBeDefined();
    expect(pure.dungeon?.step).toBe('combat');

    const c1 = chooseDungeonCombat(pure, 'p1', 'vanguard');
    expect(c1.error).toBeUndefined();
    const c2 = chooseDungeonCombat(c1.state, 'p2', 'trick');
    expect(c2.error).toBeUndefined();
    expect(c2.state.dungeon?.step).toBe('elect_distributor');

    const dv1 = voteDungeonDistributor(c2.state, 'p1', 'p1');
    expect(dv1.error).toBeUndefined();
    const dv2 = voteDungeonDistributor(dv1.state, 'p2', 'p1');
    expect(dv2.error).toBeUndefined();
    expect(dv2.state.dungeon?.step).toBe('loot');

    const distId = dv2.state.dungeon?.distributorId!;
    const otherId = distId === 'p1' ? 'p2' : 'p1';

    // Non-distributor cannot see lootPool in PlayerView
    expect(getPlayerView(dv2.state, otherId).dungeon?.lootPool.length).toBe(0);
    const distLootPool = getPlayerView(dv2.state, distId).dungeon?.lootPool ?? [];
    expect(distLootPool.length).toBeGreaterThanOrEqual(1);
    expect(distLootPool.length).toBeLessThanOrEqual(2);

    const distRes = distributeDungeonLoot(dv2.state, distId, {
      p1: distLootPool[0].id,
    });
    expect(distRes.error).toBeUndefined();
    expect(distRes.state.dungeon?.step).toBe('done');
    expect(distRes.state.players.find((p) => p.id === 'p1')?.bonusTraits.some((b) => b.id === distLootPool[0].id && !b.revealed)).toBe(true);
  });

  it('triggers anonymous banish_add_kick no-skip second vote and excludes alien pack bots in pure F&H', () => {
    let state = createInitialState('WITCH1', 'p1', 'Хост');
    state = {
      ...state,
      settings: { ...state.settings, packs: ['fear_hunger'], easterEggBotChance: 1 },
    };
    for (let i = 0; i < 11; i++) {
      state = addBotPlayer(state).state;
    }
    expect(state.players.length).toBe(12);
    // Бот Джесси (pokemon pack) must NOT spawn in pure fear_hunger
    expect(state.players.some((p) => p.name === 'Бот Джесси')).toBe(false);

    state = startGame(state).state;
    state = {
      ...state,
      phase: 'voting',
      round: 2,
      kicksPerRound: [0, 1],
      players: state.players.map((p) =>
        p.id === 'p1'
          ? { ...p, specialCards: [createSpecialCard('banish_add_kick', 'sc-witch')] }
          : p
      ),
    };

    const witchRes = useSpecialCard(state, 'p1', 'sc-witch');
    expect(witchRes.error).toBeUndefined();
    expect(witchRes.state.witchHuntActive).toBe(true);
    // Anonymous log must not expose p1's name
    expect(witchRes.state.chat.some((m) => m.text.includes('Кто-то тайно запустил'))).toBe(true);

    // If all alive players vote SKIP_VOTE_ID, it must trigger noSkipVoting instead of round_result
    let voteState = witchRes.state;
    for (const p of voteState.players.filter((pl) => pl.alive)) {
      voteState = castVote(voteState, p.id, SKIP_VOTE_ID).state;
    }
    expect(voteState.phase).toBe('voting');
    expect(voteState.noSkipVoting).toBe(true);
    const skipAttempt = castVote(voteState, 'p1', SKIP_VOTE_ID);
    expect(skipAttempt.error).toBeDefined();
  });

  it('simulates a full 12-player F&H bot game and finishes in reasonable rounds', () => {
    let state = createInitialState('SIM12', 'b0', 'Хост-Бот');
    state = {
      ...state,
      players: state.players.map((p) => ({ ...p, isBot: true })),
      settings: { ...state.settings, packs: ['fear_hunger'], easterEggBotChance: 0.5 },
    };
    for (let i = 0; i < 11; i++) {
      state = addBotPlayer(state).state;
    }
    state = startGame(state).state;

    let guard = 0;
    while (state.phase !== 'game_over' && guard < 400) {
      guard++;
      if (state.phase === 'briefing') {
        state = startRevealPhase(state);
      } else if (state.phase === 'reveal') {
        const res = runBotTurn(state);
        state = res.acted ? res.state : startDiscussionPhase(state);
      } else if (state.phase === 'discussion') {
        if (state.dungeon && state.dungeon.step !== 'done') {
          const res = runBotTurn(state);
          state = res.state;
        } else {
          state = startVotingPhase(state);
        }
      } else if (state.phase === 'voting') {
        const res = runBotTurn(state);
        state = res.state;
      } else if (state.phase === 'round_result') {
        state = proceedAfterRoundResult(state, true);
      }
    }

    expect(state.phase).toBe('game_over');
    expect(state.round).toBeLessThanOrEqual(13);
  });

  it('picks next connected human candidate and promotes them to host', () => {
    let state = createInitialState('HOST1', 'p1', 'Первый');
    state = addBotPlayer(state).state;
    state = addOrReconnectPlayer(state, 'p2', 'Второй').state;
    state = addOrReconnectPlayer(state, 'p3', 'Третий').state;
    state = startGame(state).state;

    // Skips bot and picks first connected non-host human
    const nextId = pickNextHostCandidate(state.players, 'p1');
    expect(nextId).toBe('p2');

    const promoted = promoteNextHost(state, nextId!);
    const oldHost = promoted.players.find((p) => p.id === 'p1')!;
    const newHost = promoted.players.find((p) => p.id === 'p2')!;
    expect(oldHost.isHost).toBe(false);
    expect(oldHost.connected).toBe(false);
    expect(newHost.isHost).toBe(true);
    expect(newHost.connected).toBe(true);
    expect(promoted.chat.some((m) => m.isSystem && m.text.includes('права хоста перешли'))).toBe(true);
  });

  it('consumes rare_candy on use so it cannot be spammed infinitely', () => {
    let state = createInitialState('CANDY1', 'p1', 'Тренер');
    state = addOrReconnectPlayer(state, 'p2', 'Соперник').state;
    state = startGame(state).state;

    const candy = createSpecialCard('rare_candy', 'sc-candy');
    state = {
      ...state,
      phase: 'discussion',
      players: state.players.map((p) =>
        p.id === 'p1' ? { ...p, specialCards: [candy] } : p
      ),
    };

    const first = useSpecialCard(state, 'p1', 'sc-candy');
    expect(first.error).toBeUndefined();
    const usedCard = first.state.players.find((p) => p.id === 'p1')?.specialCards.find((c) => c.id === 'sc-candy');
    expect(usedCard?.used).toBe(true);

    const second = useSpecialCard(first.state, 'p1', 'sc-candy');
    expect(second.error).toBeTruthy();
  });

  it('prevents 2-player 1-seat softlock by disabling skip, resolving 1:1 ties, and honoring immunity', () => {
    let state = createInitialState('DUEL1', 'p1', 'Игрок 1');
    state = addOrReconnectPlayer(state, 'p2', 'Игрок 2').state;
    state = addOrReconnectPlayer(state, 'p3', 'Игрок 3').state;
    state = { ...state, settings: { ...state.settings, bunkerSeats: 1 } };
    state = startGame(state).state;

    // Leave 2 alive players for 1 seat
    state = {
      ...state,
      round: 2,
      phase: 'discussion',
      players: state.players.map((p) => (p.id === 'p3' ? { ...p, alive: false } : p)),
    };

    // Case A: 2 alive players, no immunity -> skip is forbidden, 1:1 tie resolves to 1 survivor
    const duelVoting = startVotingPhase(state);
    expect(duelVoting.phase).toBe('voting');
    expect(duelVoting.noSkipVoting).toBe(true);
    expect(castVote(duelVoting, 'p1', SKIP_VOTE_ID).error).toBeTruthy();

    const v1 = castVote(duelVoting, 'p1', 'p2').state;
    const v2 = castVote(v1, 'p2', 'p1').state;
    expect(v2.phase).toBe('round_result');
    expect(v2.players.filter((p) => p.alive)).toHaveLength(1);

    // Case B: 2 alive players, p1 has immunity -> resolves immediately without softlock
    const immuneState: GameState = {
      ...state,
      players: state.players.map((p) => (p.id === 'p1' ? { ...p, hasImmunity: true } : p)),
    };
    const immuneDuel = startVotingPhase(immuneState);
    expect(immuneDuel.phase).toBe('round_result');
    expect(immuneDuel.players.find((p) => p.id === 'p1')?.alive).toBe(true);
    expect(immuneDuel.players.find((p) => p.id === 'p2')?.alive).toBe(false);
  });

  it('prevents reusing or transferring an already-used bonus trophy such as Death Note', () => {
    let state = createInitialState('TROPHY1', 'p1', 'Игрок 1');
    state = addOrReconnectPlayer(state, 'p2', 'Игрок 2').state;
    state = addOrReconnectPlayer(state, 'p3', 'Игрок 3').state;
    state = startGame(state).state;

    state = {
      ...state,
      phase: 'discussion',
      players: state.players.map((p) =>
        p.id === 'p1'
          ? {
              ...p,
              bonusTraits: [
                {
                  id: 'b-dn',
                  label: 'Трофей',
                  value: 'Тетрадь смерти',
                  revealed: true,
                },
              ],
            }
          : p
      ),
    };

    const usedRes = useBonusTraitAbility(state, 'p1', 'b-dn', 'p3');
    expect(usedRes.error).toBeUndefined();
    const dn = usedRes.state.players.find((p) => p.id === 'p1')?.bonusTraits.find((b) => b.id === 'b-dn');
    expect(dn?.used).toBe(true);

    // Cannot transfer an already-used trophy
    const trBlocked = transferBonusTrait(usedRes.state, 'p1', 'b-dn', 'p2');
    expect(trBlocked.error).toBeTruthy();

    // Even if copied via Masterball, copied trophy stays marked used
    const mbCard = createSpecialCard('masterball', 'sc-mb');
    const mbState: GameState = {
      ...usedRes.state,
      players: usedRes.state.players.map((p) =>
        p.id === 'p2' ? { ...p, specialCards: [mbCard] } : p
      ),
    };
    const mbRes = useSpecialCard(mbState, 'p2', 'sc-mb', 'p1', 'profession');
    expect(mbRes.error).toBeUndefined();
  });

  it('advances reveal turn and ends game cleanly without softlock when death_note eliminates current player', () => {
    let state = createInitialState('DNSOFT', 'p1', 'Жертва');
    state = addOrReconnectPlayer(state, 'p2', 'Убийца').state;
    state = addOrReconnectPlayer(state, 'p3', 'Третий').state;
    state = addOrReconnectPlayer(state, 'p4', 'Четвёртый').state;
    state = { ...state, settings: { ...state.settings, bunkerSeats: 2 } };
    state = startGame(state).state;
    state = startRevealPhase(state);

    // Put victim p1 at the current turn index and give p2 a Death Note
    state = {
      ...state,
      turnOrder: ['p1', 'p2', 'p3', 'p4'],
      currentTurnIndex: 0,
      players: state.players.map((p) =>
        p.id === 'p2'
          ? {
              ...p,
              bonusTraits: [{ id: 'b-dn-soft', label: 'Трофей', value: 'Тетрадь смерти', revealed: true }],
            }
          : p
      ),
    };

    const kill1 = useBonusTraitAbility(state, 'p2', 'b-dn-soft', 'p1');
    expect(kill1.error).toBeUndefined();
    expect(kill1.state.players.find((p) => p.id === 'p1')?.alive).toBe(false);
    // Turn must advance to next alive player ('p2'), not stay stuck on dead 'p1'
    expect(kill1.state.turnOrder[kill1.state.currentTurnIndex]).toBe('p2');
    expect(kill1.state.turnOrder).not.toContain('p1');

    // Give p3 another Death Note and reduce alive count to capacity (2) -> game_over immediately
    const state2: GameState = {
      ...kill1.state,
      players: kill1.state.players.map((p) =>
        p.id === 'p3'
          ? {
              ...p,
              bonusTraits: [{ id: 'b-dn-2', label: 'Трофей', value: 'Тетрадь смерти', revealed: true }],
            }
          : p
      ),
    };
    const kill2 = useBonusTraitAbility(state2, 'p3', 'b-dn-2', 'p4');
    expect(kill2.error).toBeUndefined();
    expect(kill2.state.phase).toBe('game_over');
  });
});
