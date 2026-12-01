import type {
  SpyGameState,
  SpyPlayer,
  SpyPlayerView,
  SpyRole,
  SpySettings,
  SpyWordEntry,
} from './spyTypes';
import { getSpyPack, getSpyVariantInfo, SPY_WORD_PACKS } from './spyWords';

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function normalizeSpyText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/['’`"]/g, '')
    .replace(/\s+/g, ' ');
}

export function extractEntryAliases(entry: SpyWordEntry): string[] {
  const set = new Set<string>();
  const normMain = normalizeSpyText(entry.word);
  set.add(normMain);

  // "Pudge (Пудж)" -> также добавляем "pudge" и "пудж"
  const parenMatch = entry.word.match(/^(.+?)\s*\((.+?)\)\s*$/);
  if (parenMatch) {
    set.add(normalizeSpyText(parenMatch[1]));
    set.add(normalizeSpyText(parenMatch[2]));
  }
  for (const alias of entry.aliases ?? []) {
    set.add(normalizeSpyText(alias));
  }
  return Array.from(set).filter(Boolean);
}

export function isSpyWordMatch(
  guess: string,
  secretWord: string,
  secretAliases: string[] = []
): boolean {
  const normGuess = normalizeSpyText(guess);
  if (!normGuess) return false;

  const candidates = new Set<string>([
    normalizeSpyText(secretWord),
    ...secretAliases.map(normalizeSpyText),
  ]);
  const parenMatch = secretWord.match(/^(.+?)\s*\((.+?)\)\s*$/);
  if (parenMatch) {
    candidates.add(normalizeSpyText(parenMatch[1]));
    candidates.add(normalizeSpyText(parenMatch[2]));
  }

  return candidates.has(normGuess);
}

export function isSpyRole(role: SpyRole): boolean {
  return role === 'spy' || role === 'undercover' || role === 'mr_white';
}

export const DEFAULT_SPY_SETTINGS: SpySettings = {
  variant: 'classic',
  packs: ['dota2', 'locations'],
  spyCount: 1,
  spyCanGuessEarly: true,
  spyLastChance: true,
};

export function createSpyInitialState(
  roomCode: string,
  hostId: string,
  hostName: string,
  settings?: Partial<SpySettings>
): SpyGameState {
  const mergedSettings: SpySettings = {
    ...DEFAULT_SPY_SETTINGS,
    ...settings,
    packs: settings?.packs && settings.packs.length > 0 ? settings.packs : DEFAULT_SPY_SETTINGS.packs,
  };
  return {
    roomCode,
    hostId,
    settings: mergedSettings,
    phase: 'lobby',
    round: 1,
    packId: mergedSettings.packs[0],
    packName: getSpyPack(mergedSettings.packs[0]).name,
    secretWord: '',
    secretAliases: [],
    players: [
      {
        id: hostId,
        name: hostName.trim() || 'Хост',
        connected: true,
        alive: true,
        role: 'civilian',
        word: null,
      },
    ],
    turnOrder: [],
    currentTurnIndex: 0,
    readyToVoteIds: [],
    clues: [],
    votes: {},
    log: [],
  };
}

export function addSpyPlayer(
  state: SpyGameState,
  playerId: string,
  name: string,
  isBot = false
): { state: SpyGameState; error?: string } {
  if (state.players.some((p) => p.id === playerId)) {
    return { state };
  }
  const next: SpyGameState = {
    ...state,
    players: [
      ...state.players,
      {
        id: playerId,
        name: name.trim() || 'Игрок',
        isBot,
        connected: true,
        alive: true,
        role: 'civilian',
        word: null,
      },
    ],
  };
  return { state: next };
}

export function startSpyGame(state: SpyGameState): { state: SpyGameState; error?: string } {
  if (state.players.length < 3) {
    return { state, error: 'Для игры в Шпиона нужно минимум 3 игрока (добавьте ботов или друзей).' };
  }

  const chosenPackIds = state.settings.packs.length > 0 ? state.settings.packs : ['dota2' as const];
  const packId = pickRandom(chosenPackIds);
  const pack = getSpyPack(packId);
  const variant = state.settings.variant;
  const variantInfo = getSpyVariantInfo(variant);

  const rawSpyCount =
    state.settings.spyCount === 0
      ? state.players.length >= 6
        ? 2
        : 1
      : state.settings.spyCount;
  const spyCount = Math.min(rawSpyCount, Math.max(1, Math.floor((state.players.length - 1) / 2)));

  const shuffledIds = shuffle(state.players.map((p) => p.id));
  const spyIds = new Set(shuffledIds.slice(0, spyCount));

  let secretWord = '';
  let secretAliases: string[] = [];
  let decoyWord: string | undefined;
  let chameleonGrid: string[] | undefined;
  let spyfallLocations: string[] | undefined;
  let locationRolesPool: string[] = [];

  if (variant === 'spyfall') {
    const locPool = pack.locations.length > 0 ? pack.locations : getSpyPack('locations').locations;
    const pickedLoc = pickRandom(locPool);
    secretWord = pickedLoc.name;
    secretAliases = extractEntryAliases({ word: pickedLoc.name, aliases: pickedLoc.aliases });
    locationRolesPool = shuffle(pickedLoc.roles);
    spyfallLocations = locPool.map((l) => l.name);
  } else if (variant === 'chameleon') {
    const allWords = pack.words.length >= 16
      ? pack.words
      : [...pack.words, ...SPY_WORD_PACKS.flatMap((p) => p.words)];
    const uniqueWords = Array.from(new Map(allWords.map((w) => [w.word, w])).values());
    const gridEntries = shuffle(uniqueWords).slice(0, 16);
    chameleonGrid = gridEntries.map((e) => e.word);
    const picked = pickRandom(gridEntries);
    secretWord = picked.word;
    secretAliases = extractEntryAliases(picked);
  } else if (variant === 'undercover') {
    const pairPool = pack.pairs.length > 0 ? pack.pairs : getSpyPack('dota2').pairs;
    const pickedPair = pickRandom(pairPool);
    const flip = Math.random() < 0.5;
    const civEntry = flip ? pickedPair.undercover : pickedPair.civilian;
    const undEntry = flip ? pickedPair.civilian : pickedPair.undercover;
    secretWord = civEntry.word;
    secretAliases = extractEntryAliases(civEntry);
    decoyWord = undEntry.word;
  } else {
    // classic | mr_white
    const picked = pickRandom(pack.words);
    secretWord = picked.word;
    secretAliases = extractEntryAliases(picked);
  }

  let roleCursor = 0;
  const players: SpyPlayer[] = state.players.map((p) => {
    const isThisSpy = spyIds.has(p.id);
    if (!isThisSpy) {
      const locRole =
        variant === 'spyfall' && locationRolesPool.length > 0
          ? locationRolesPool[roleCursor++ % locationRolesPool.length]
          : null;
      return {
        ...p,
        alive: true,
        role: 'civilian',
        word: secretWord,
        locationRole: locRole,
      };
    }

    const assignedRole: SpyRole =
      variant === 'undercover'
        ? 'undercover'
        : variant === 'mr_white'
          ? 'mr_white'
          : 'spy';
    return {
      ...p,
      alive: true,
      role: assignedRole,
      word: assignedRole === 'undercover' ? decoyWord ?? null : null,
      locationRole: null,
    };
  });

  const turnOrder = shuffle(players.map((p) => p.id));

  return {
    state: {
      ...state,
      phase: 'clues',
      round: 1,
      packId: pack.id,
      packName: `${pack.emoji} ${pack.name}`,
      secretWord,
      secretAliases,
      decoyWord,
      chameleonGrid,
      spyfallLocations,
      players,
      turnOrder,
      currentTurnIndex: 0,
      readyToVoteIds: [],
      clues: [],
      votes: {},
      caughtSpyId: undefined,
      lastSpyGuess: undefined,
      winner: undefined,
      winReason: undefined,
      log: [
        `🕵️ Началась партия в режиме «${variantInfo.name}»! Набор слов: ${pack.emoji} ${pack.name}.`,
        `🔄 Игроки ходят по кругу. Найдите шпиона!`,
      ],
    },
  };
}

export function submitSpyClue(
  state: SpyGameState,
  playerId: string,
  rawText?: string
): { state: SpyGameState; error?: string } {
  if (state.phase !== 'clues') {
    return { state, error: 'Сейчас не фаза круга подсказок.' };
  }
  const currentId = state.turnOrder[state.currentTurnIndex];
  if (currentId !== playerId) {
    return { state, error: 'Сейчас ход другого игрока.' };
  }
  const actor = state.players.find((p) => p.id === playerId && p.alive);
  if (!actor) {
    return { state, error: 'Игрок не найден.' };
  }

  const trimmed = rawText?.trim() ?? '';
  const clues = trimmed
    ? [
        ...state.clues,
        {
          id: `clue_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          playerId: actor.id,
          playerName: actor.name,
          round: state.round,
          text: trimmed,
          timestamp: Date.now(),
        },
      ]
    : state.clues;

  const nextIndex = (state.currentTurnIndex + 1) % state.turnOrder.length;
  const wrapped = nextIndex === 0;
  const nextRound = wrapped ? state.round + 1 : state.round;
  const nextPlayer = state.players.find((p) => p.id === state.turnOrder[nextIndex]);

  const logEntry = trimmed
    ? `💬 ${actor.name}: «${trimmed}»`
    : `➡️ ${actor.name} передал(а) ход (${nextPlayer?.name ?? 'далее'}).`;

  return {
    state: {
      ...state,
      clues,
      currentTurnIndex: nextIndex,
      round: nextRound,
      log: [
        ...state.log,
        logEntry,
        ...(wrapped ? [`🔄 Круг ${state.round} завершён! Можно начать голосование или продолжить.`] : []),
      ],
    },
  };
}

export function toggleSpyReadyToVote(
  state: SpyGameState,
  playerId: string
): { state: SpyGameState; error?: string } {
  if (state.phase !== 'clues') return { state };
  const player = state.players.find((p) => p.id === playerId && p.alive);
  if (!player) return { state };

  const exists = state.readyToVoteIds.includes(playerId);
  const nextReady = exists
    ? state.readyToVoteIds.filter((id) => id !== playerId)
    : [...state.readyToVoteIds, playerId];

  const aliveHumans = state.players.filter((p) => p.alive && !p.isBot && p.connected);
  const allHumansReady =
    aliveHumans.length > 0 && aliveHumans.every((p) => nextReady.includes(p.id));

  const updated: SpyGameState = {
    ...state,
    readyToVoteIds: nextReady,
  };

  if (allHumansReady) {
    return startSpyVoting(updated, state.hostId);
  }
  return { state: updated };
}

export function startSpyVoting(
  state: SpyGameState,
  requesterId: string
): { state: SpyGameState; error?: string } {
  if (state.phase !== 'clues') {
    return { state, error: 'Голосование можно начать только из фазы обсуждения.' };
  }
  if (requesterId !== state.hostId) {
    return { state, error: 'Начать голосование может только хост (или все живые игроки нажали «Готов»).' };
  }

  return {
    state: {
      ...state,
      phase: 'voting',
      votes: {},
      readyToVoteIds: [],
      log: [...state.log, '🗳️ Начинается голосование! Выберите подозреваемого шпиона.'],
    },
  };
}

export function castSpyVote(
  state: SpyGameState,
  voterId: string,
  targetPlayerId: string
): { state: SpyGameState; error?: string } {
  if (state.phase !== 'voting') {
    return { state, error: 'Сейчас не фаза голосования.' };
  }
  const voter = state.players.find((p) => p.id === voterId && p.alive);
  const target = state.players.find((p) => p.id === targetPlayerId && p.alive);
  if (!voter || !target) {
    return { state, error: 'Недопустимый голос.' };
  }

  const nextVotes = { ...state.votes, [voterId]: targetPlayerId };
  const updated: SpyGameState = { ...state, votes: nextVotes };

  const alivePlayers = updated.players.filter((p) => p.alive);
  if (alivePlayers.every((p) => nextVotes[p.id] !== undefined)) {
    return resolveSpyVoting(updated);
  }
  return { state: updated };
}

export function resolveSpyVoting(state: SpyGameState): { state: SpyGameState } {
  const counts: Record<string, number> = {};
  for (const targetId of Object.values(state.votes)) {
    counts[targetId] = (counts[targetId] ?? 0) + 1;
  }

  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    return {
      state: {
        ...state,
        phase: 'game_over',
        winner: 'spy',
        winReason: 'Никто не проголосовал — шпион остался нераскрытым и победил!',
        log: [...state.log, '🕵️ Голосов нет — победа шпиона!'],
      },
    };
  }

  const topCount = entries[0][1];
  const topCandidates = entries.filter(([, c]) => c === topCount).map(([id]) => id);

  if (topCandidates.length > 1) {
    return {
      state: {
        ...state,
        phase: 'game_over',
        winner: 'spy',
        winReason: 'Голоса разделились поровну — шпиона не смогли вычислить! Победа шпиона.',
        log: [...state.log, '⚖️ Ничья на голосовании — шпион побеждает!'],
      },
    };
  }

  const accusedId = topCandidates[0];
  const accused = state.players.find((p) => p.id === accusedId);
  if (!accused) {
    return { state };
  }

  if (!isSpyRole(accused.role)) {
    return {
      state: {
        ...state,
        phase: 'game_over',
        winner: 'spy',
        winReason: `Игроки обвинили мирного (${accused.name})! Шпион не раскрыт и побеждает.`,
        log: [...state.log, `❌ Выбран мирный игрок ${accused.name}. Шпион победил!`],
      },
    };
  }

  // Шпион пойман!
  const updatedPlayers = state.players.map((p) =>
    p.id === accused.id ? { ...p, alive: false } : p
  );
  const remainingSpies = updatedPlayers.filter((p) => p.alive && isSpyRole(p.role));

  if (remainingSpies.length > 0) {
    const nextTurnOrder = state.turnOrder.filter((id) => id !== accused.id);
    return {
      state: {
        ...state,
        players: updatedPlayers,
        turnOrder: nextTurnOrder,
        currentTurnIndex: 0,
        phase: 'clues',
        votes: {},
        readyToVoteIds: [],
        log: [
          ...state.log,
          `🎯 ${accused.name} оказался шпионом и выбывает! Но в игре ещё остался второй шпион — продолжаем!`,
        ],
      },
    };
  }

  if (state.settings.spyLastChance) {
    return {
      state: {
        ...state,
        players: updatedPlayers,
        phase: 'spy_guess',
        caughtSpyId: accused.id,
        log: [
          ...state.log,
          `🎯 Все вычислили шпиона: это ${accused.name}! У него есть 1 попытка угадать загаданное слово!`,
        ],
      },
    };
  }

  return {
    state: {
      ...state,
      players: updatedPlayers,
      phase: 'game_over',
      winner: 'civilians',
      winReason: `Шпион (${accused.name}) полностью разоблачён! Победа мирных.`,
      log: [...state.log, `🏆 Шпион ${accused.name} пойман! Победа мирных!`],
    },
  };
}

export function submitSpyGuess(
  state: SpyGameState,
  playerId: string,
  guess: string,
  isEarly = false
): { state: SpyGameState; error?: string } {
  const trimmed = guess.trim();
  if (!trimmed) {
    return { state, error: 'Введите вариант ответа.' };
  }

  const actor = state.players.find((p) => p.id === playerId);
  if (!actor || !isSpyRole(actor.role)) {
    return { state, error: 'Угадывать слово может только шпион.' };
  }

  if (isEarly) {
    if (state.phase !== 'clues') {
      return { state, error: 'Досрочная попытка доступна только во время обсуждения.' };
    }
    if (!state.settings.spyCanGuessEarly) {
      return { state, error: 'Досрочное угадывание отключено настройками.' };
    }
  } else {
    if (state.phase !== 'spy_guess' || state.caughtSpyId !== playerId) {
      return { state, error: 'Сейчас не ваша попытка угадать слово.' };
    }
  }

  const matched = isSpyWordMatch(trimmed, state.secretWord, state.secretAliases);
  if (matched) {
    return {
      state: {
        ...state,
        phase: 'game_over',
        lastSpyGuess: trimmed,
        winner: 'spy',
        winReason: `${actor.name} назвал(а) «${trimmed}» и угадал(а) загаданное слово «${state.secretWord}»! Победа шпиона!`,
        log: [...state.log, `🧠 ${actor.name} угадал(а) слово «${state.secretWord}» и победил(а)!`],
      },
    };
  }

  return {
    state: {
      ...state,
      phase: 'game_over',
      lastSpyGuess: trimmed,
      winner: 'civilians',
      winReason: `${actor.name} назвал(а) «${trimmed}», но загадано было «${state.secretWord}». Победа мирных!`,
      log: [...state.log, `💥 ${actor.name} ошибся («${trimmed}» ≠ «${state.secretWord}»). Победа мирных!`],
    },
  };
}

export function getSpyPlayerView(state: SpyGameState, viewerId: string): SpyPlayerView {
  const me = state.players.find((p) => p.id === viewerId);
  const isOver = state.phase === 'game_over';

  const myDisplayedRole: SpyRole = !me
    ? 'civilian'
    : !isOver && me.role === 'undercover'
      ? 'civilian'
      : me.role;

  return {
    roomCode: state.roomCode,
    hostId: state.hostId,
    myPlayerId: viewerId,
    settings: state.settings,
    phase: state.phase,
    round: state.round,
    packId: state.packId,
    packName: state.packName,
    myWord: me?.word ?? null,
    myDisplayedRole,
    myLocationRole: me?.locationRole ?? null,
    chameleonGrid: state.chameleonGrid,
    spyfallLocations: state.spyfallLocations,
    revealedSecretWord: isOver ? state.secretWord : undefined,
    revealedDecoyWord: isOver ? state.decoyWord : undefined,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      connected: p.connected,
      alive: p.alive,
      role: isOver || !p.alive ? p.role : undefined,
      word: isOver ? p.word : undefined,
      locationRole: isOver ? p.locationRole : undefined,
    })),
    turnOrder: state.turnOrder,
    currentTurnPlayerId: state.turnOrder[state.currentTurnIndex] ?? null,
    readyToVoteIds: state.readyToVoteIds,
    clues: state.clues,
    votedPlayerIds: Object.keys(state.votes),
    myVote: state.votes[viewerId] ?? null,
    caughtSpyId: state.caughtSpyId,
    lastSpyGuess: state.lastSpyGuess,
    winner: state.winner,
    winReason: state.winReason,
    log: state.log,
  };
}

const BOT_CIVILIAN_CLUES = [
  'Видел это вчера в деле',
  'Хорошо работает в команде',
  'Знакомая классика для всех',
  'Без этого иногда никуда',
  'Вспоминается с первого взгляда',
  'Часто обсуждают в компании',
  'Очень заметная штука',
];

const BOT_SPY_CLUES = [
  'Ну, зависит от ситуации',
  'Иногда полезно, иногда нет',
  'Бывает в самый неожиданный момент',
  'Не каждый день такое встретишь',
  'Тут нужен правильный тайминг',
  'Все по-разному к этому относятся',
];

export function runSpyBotTurn(state: SpyGameState): { state: SpyGameState; acted: boolean } {
  if (state.phase === 'clues') {
    const curId = state.turnOrder[state.currentTurnIndex];
    const bot = state.players.find((p) => p.id === curId && p.isBot && p.alive);
    if (!bot) return { state, acted: false };

    const clue = isSpyRole(bot.role)
      ? pickRandom(BOT_SPY_CLUES)
      : pickRandom(BOT_CIVILIAN_CLUES);
    const res = submitSpyClue(state, bot.id, clue);
    return { state: res.state, acted: true };
  }

  if (state.phase === 'voting') {
    const bot = state.players.find(
      (p) => p.isBot && p.alive && state.votes[p.id] === undefined
    );
    if (!bot) return { state, acted: false };

    const candidates = state.players.filter((p) => p.alive && p.id !== bot.id);
    if (candidates.length === 0) return { state, acted: false };
    const preferred = isSpyRole(bot.role)
      ? candidates.filter((p) => !isSpyRole(p.role))
      : candidates;
    const pool = preferred.length > 0 ? preferred : candidates;
    const target = pickRandom(pool);
    const res = castSpyVote(state, bot.id, target.id);
    return { state: res.state, acted: true };
  }

  if (state.phase === 'spy_guess' && state.caughtSpyId) {
    const bot = state.players.find((p) => p.id === state.caughtSpyId && p.isBot);
    if (!bot) return { state, acted: false };

    let guess = 'Не знаю';
    if (state.chameleonGrid && state.chameleonGrid.length > 0) {
      guess = pickRandom(state.chameleonGrid);
    } else if (state.spyfallLocations && state.spyfallLocations.length > 0) {
      guess = pickRandom(state.spyfallLocations);
    } else {
      const pack = getSpyPack(state.packId);
      guess = pickRandom(pack.words).word;
    }
    const res = submitSpyGuess(state, bot.id, guess, false);
    return { state: res.state, acted: true };
  }

  return { state, acted: false };
}
