import {
  applyHarmToHealth,
  applyHealToHealth,
  getBonusTraitAbility,
  getTraitAbility,
  isHealthyStatus,
} from './abilities';
import { scorePlayer, scoreTraitCard } from './scoring';
import { maybeAddBotChat, postDirectBotMessage } from './botChat';
import {
  DungeonEngineHelpers,
  createDungeonFloor,
  isFearHungerQuestActive,
  resolveDungeonCombat,
  resolveDungeonDistributor,
  runDungeonBotTurn,
  submitDistributorVote,
  submitDungeonCombatChoice,
  submitDungeonDistribution,
} from './dungeonQuest';
import {
  BUNKER_ARCHETYPES,
  BUNKER_LOCATIONS,
  BUNKER_ROOM_TEMPLATES,
} from './bunkerData';
import {
  ALL_PACKS,
  DISEASE_STAGES,
  EXPERTISE_LEVELS,
  createSpecialCard,
  getSpecialCardPool,
  mergePacks,
} from './data';
import {
  BonusTrait,
  BunkerCard,
  BunkerInfo,
  BunkerRoom,
  BunkerRoomStatus,
  BunkerStats,
  ChatMessage,
  DungeonCombatChoice,
  GameState,
  PackId,
  PendingTransferOffer,
  Player,
  PlayerView,
  PublicPlayer,
  SurvivalEvaluation,
  TRAIT_LABELS,
  TRAIT_ORDER,
  TraitAbilityInfo,
  TraitCard,
  TraitCategory,
  VoteDetail,
} from './types';

function shuffle<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function addSystemChat(state: GameState, text: string): GameState {
  const msg: ChatMessage = {
    id: uid('sys'),
    senderId: 'system',
    senderName: 'СИСТЕМА БУНКЕРА',
    text,
    timestamp: Date.now(),
    isSystem: true,
  };
  return {
    ...state,
    chat: [...state.chat.slice(-99), msg],
  };
}

function checkLightKiraExposure(state: GameState, offenderId?: string): GameState {
  const light = state.players.find(
    (p) => p.name === 'Бот Лайт' && !p.kiraTransformed
  );
  if (!light) return state;

  const pocket = light.traits.pocket;
  const exposedOrStolen =
    pocket.revealed ||
    pocket.removed ||
    !pocket.value.toLowerCase().includes('тетрадь смерти');
  if (!exposedOrStolen) return state;

  const grudgeId =
    offenderId && offenderId !== light.id ? offenderId : light.grudgeTargetId;

  const updatedPlayers = state.players.map((p) =>
    p.id === light.id
      ? {
          ...p,
          name: 'Бот Кира ★',
          kiraTransformed: true,
          grudgeTargetId: grudgeId,
        }
      : p
  );

  let next: GameState = { ...state, players: updatedPlayers };
  next = postDirectBotMessage(next, light.id, 'Просто я — Кира.', false);
  next = addSystemChat(next, '⚡ Бот Лайт сбрасывает маску — теперь это Бот Кира ★!');
  return next;
}

function safeHarmHealth(player: Player): string {
  if (player.medallionImmunity || player.isAmorphousMonster) {
    return player.traits.health.value;
  }
  return applyHarmToHealth(player.traits.health.value);
}

function combineMedallionIfReady(player: Player): { player: Player; combined: boolean } {
  if (player.medallionImmunity) return { player, combined: false };
  const sunIdx = player.bonusTraits.findIndex((b) => {
    const low = b.value.toLowerCase();
    return low.includes('половинка медальона') && low.includes('солнц');
  });
  const moonIdx = player.bonusTraits.findIndex((b) => {
    const low = b.value.toLowerCase();
    return low.includes('половинка медальона') && low.includes('лун');
  });
  if (sunIdx === -1 || moonIdx === -1 || sunIdx === moonIdx) {
    return { player, combined: false };
  }
  const remaining = player.bonusTraits.filter((_, idx) => idx !== sunIdx && idx !== moonIdx);
  const wholeMedallion: BonusTrait = {
    id: uid('medallion'),
    label: 'Артефакт',
    value: 'Целый медальон Древнего бога (абсолютное здоровье)',
    revealed: true,
  };
  return {
    combined: true,
    player: {
      ...player,
      medallionImmunity: true,
      bonusTraits: [...remaining, wholeMedallion],
      traits: {
        ...player.traits,
        health: {
          ...player.traits.health,
          value: 'Абсолютно здоров (Неуязвим)',
        },
      },
    },
  };
}

const BLOOD_COMMUNION_LABELS: Record<number, string> = {
  1: 'Бледная кожа',
  2: 'Трупные пятна',
  3: 'Разложение плоти',
  4: 'Аморфный монстр (неуязвим к болезням)',
};

function advanceBloodCommunion(state: GameState, forceFinalReveal = false): GameState {
  const logs: string[] = [];
  const updatedPlayers = state.players.map((p) => {
    if (!p.alive || p.bloodCommunionStage === undefined || p.isAmorphousMonster) {
      return p;
    }
    const nextStage = forceFinalReveal ? 4 : Math.min(4, p.bloodCommunionStage + 1);
    if (nextStage >= 4) {
      logs.push(
        `🩸 Проклятие «Причастия крови» срабатывает! Плоть ${p.name} расплывается — теперь это Аморфный монстр (бесплоден)!`
      );
      return {
        ...p,
        bloodCommunionStage: 4,
        isAmorphousMonster: true,
        traits: {
          ...p.traits,
          health: {
            ...p.traits.health,
            value: BLOOD_COMMUNION_LABELS[4],
            revealed: true,
          },
          biology: {
            ...p.traits.biology,
            value: 'Бесплоден (Аморфная мутация)',
            revealed: true,
          },
        },
      };
    }
    const nextHealthVal = BLOOD_COMMUNION_LABELS[nextStage] ?? p.traits.health.value;
    if (nextStage === 3) {
      logs.push(`⚠️ Запах разложения больше не скрыть: здоровье ${p.name} — «${nextHealthVal}»!`);
    }
    return {
      ...p,
      bloodCommunionStage: nextStage,
      traits: {
        ...p.traits,
        health: {
          ...p.traits.health,
          value: nextHealthVal,
          revealed: nextStage === 3 ? true : p.traits.health.revealed,
        },
      },
    };
  });

  let next: GameState = { ...state, players: updatedPlayers };
  for (const log of logs) {
    next = addSystemChat(next, log);
  }
  return next;
}

export function createInitialState(
  roomCode: string,
  hostId: string,
  hostName: string
): GameState {
  const host: Player = createEmptyPlayer(hostId, hostName, true);
  return addSystemChat(
    {
      roomCode,
      phase: 'lobby',
      round: 0,
      totalRounds: 0,
      kicksPerRound: [],
      settings: {
        gameMode: 'classic',
        comboRounds: 5,
        packs: ['classic'],
        enableAdultContent: false,
        adultIntensity: 'mixed',
        enableAbsurdContent: false,
        enableTestCards: false,
        enabledTraits: [...TRAIT_ORDER],
        customFields: [],
        specialCardsPerPlayer: 2,
        easterEggBotChance: 0.05,
        maxPlayers: 12,
        bunkerSeats: 0,
        turnSeconds: 45,
        discussionSeconds: 90,
        votingSeconds: 45,
      },
      players: [host],
      turnOrder: [],
      currentTurnIndex: 0,
      phaseEndsAt: null,
      catastrophe: null,
      bunker: null,
      votes: {},
      tiedCandidates: [],
      lastRoundResult: null,
      chat: [],
    },
    `Комната ${roomCode} создана. Хост: ${hostName}.`
  );
}

function createEmptyPlayer(
  id: string,
  name: string,
  isHost: boolean,
  isBot = false,
  isEasterEgg = false
): Player {
  const traits = {} as Record<TraitCategory, TraitCard>;
  for (const cat of TRAIT_ORDER) {
    traits[cat] = { category: cat, value: '—', revealed: false };
  }
  return {
    id,
    name: name.trim() || 'Выживший',
    isHost,
    isBot,
    isEasterEgg,
    connected: true,
    alive: true,
    traits,
    bonusTraits: [],
    specialCards: [],
    usedTraitAbilities: [],
    usedBonusAbilities: [],
    revealedThisRound: false,
    hasImmunity: false,
    voteWeight: 1,
  };
}

const BOT_NAMES = [
  'Бот Макс',
  'Бот Ева',
  'Бот Олежа',
  'Бот Кира',
  'Бот Глеб',
  'Бот Зоя',
  'Бот Витя',
  'Бот Лиза',
  'Бот Артур',
  'Бот Ника',
  'Бот Тимур',
  'Бот Дина',
];

const EASTER_EGG_BOTS: Array<{
  name: string;
  packs?: PackId[];
  traits: Partial<Record<TraitCategory, string>>;
}> = [
  {
    name: 'Бот Лайт',
    traits: {
      profession: 'Юрист по корпоративному праву (Мастер)',
      pocket: 'Тетрадь смерти (чёрная обложка и ручка)',
      fact: 'Верит, что способен построить идеальный новый мир',
      phobia: 'Боязнь потерять контроль',
    },
  },
  {
    name: 'Бот Уайт',
    traits: {
      profession: 'Учитель биологии и химии (Эксперт)',
      health: 'Онкология [Тяжёлая стадия]',
      gear: 'Чемодан с синим кристаллом высокой чистоты',
      fact: 'Сварил нечто легендарное в старом фургоне',
    },
  },
  {
    name: 'Бот Рик',
    traits: {
      profession: 'Физик-ядерщик (Эксперт)',
      pocket: 'Портальная пушка (осталось 2 заряда)',
      hobby: 'Пивоварение и дистилляция',
      fact: 'Считает вселенную бесконечной шуткой',
    },
  },
  {
    name: 'Бот Геральт',
    packs: ['fantasy'],
    traits: {
      profession: 'Ведьмак (школа Волка) (Мастер)',
      gear: 'Два клинка — стальной и серебряный',
      phobia: 'Ненавидит порталы и телепорты',
      fact: 'Ворчит, но всегда спасает отряд от тварей',
    },
  },
  {
    name: 'Бот Тони',
    traits: {
      profession: 'Инженер-энергетик (Эксперт)',
      health: 'Реактор в груди (требует подзарядки) [Лёгкая стадия]',
      gear: 'Кейс с нано-бронёй и сваркой',
      fact: 'Гений, миллиардер, плейбой, филантроп',
    },
  },
  {
    name: 'Бот Эш',
    packs: ['pokemon'],
    traits: {
      profession: 'Тренер покемонов Лиги Индиго (знает тактику боёв) (Практик)',
      pocket: 'Покефлейта и потрёпанная кепка Лиги',
      fact: 'Вечно остаётся 10-летним чемпионом в душе',
    },
  },
  {
    name: 'Бот Джесси',
    packs: ['pokemon'],
    traits: {
      profession: 'Ветеран Команды R (карманные кражи и диверсии) (Мастер)',
      pocket: 'Универсальная отмычка Команды R (кража и взлом)',
      fact: 'Готовится к неприятностям и делает их вдвойне',
    },
  },
  {
    name: 'Бот Проф. Оук',
    packs: ['pokemon'],
    traits: {
      profession: 'Исследователь лаборатории профессора Оука (Эксперт)',
      pocket: 'Покедекс с базой данных по всем угрозам',
      fact: 'Постоянно спрашивает, мальчик ты или девочка',
    },
  },
  {
    name: 'Бот Кахара',
    packs: ['fear_hunger'],
    traits: {
      profession: 'Наёмник Кахара (подкован в бою и бросках монетки) (Опытный)',
      pocket: 'Счастливая монетка Кахары (бросок судьбы 50/50)',
      fact: 'Выиграл пять бросков монетки подряд против Смерти',
    },
  },
  {
    name: 'Бот Эн\'ки',
    packs: ['fear_hunger'],
    traits: {
      profession: 'Тёмный жрец Энки (чтение томов и разведка тайн) (Эксперт)',
      gear: 'Старинная книга заклинаний (разведка тайн)',
      phobia: 'Никтофобия — панический ужас перед полной темнотой',
    },
  },
  {
    name: 'Бот Д\'Арсе',
    packs: ['fear_hunger'],
    traits: {
      profession: 'Рыцарь Д’арс (тяжёлая броня, защита и честь) (Мастер)',
      gear: 'Тяжёлый щит Рыцаря и латный нагрудник (защита)',
      fact: 'Готова на всё ради своего капитана',
    },
  },
  {
    name: 'Бот Рагнвальд',
    packs: ['fear_hunger'],
    traits: {
      profession: 'Варвар Рагнвальдр (охотник на чудовищ, атака) (Эксперт)',
      gear: 'Двуручный топор северного варвара (атака)',
      fact: 'Неутомимый бог ультра-насилия в подземельях',
    },
  },
  {
    name: 'Бот Шепард',
    packs: ['space'],
    traits: {
      profession: 'Десантник тяжёлой орбитальной пехоты (атака) (Эксперт)',
      gear: 'Силовой щит имперской охраны (защита)',
      fact: 'Считает, что это его любимый челнок на Цитадели',
    },
  },
  {
    name: 'Бот Рипли',
    packs: ['space'],
    traits: {
      profession: 'Бортовой инженер систем жизнеобеспечения (ремонт отсеков) (Мастер)',
      gear: 'Плазменный резак с запасной батареей (ремонт и атака)',
      fact: 'Один раз уже выкинула ксеноморфа в шлюз и повторит с вами',
    },
  },
  {
    name: 'Бот Солид Снейк',
    packs: ['classic', 'space'],
    traits: {
      profession: 'Спецагент скрытного проникновения (Мастер)',
      gear: 'Картонная коробка тактического назначения',
      pocket: 'Бандана с бесконечными патронами',
      fact: 'Прячется в картонной коробке даже внутри бункера',
    },
  },
  {
    name: 'Бот Гордон',
    packs: ['classic', 'space'],
    traits: {
      profession: 'Физик-теоретик из Чёрной Мезы (Эксперт)',
      gear: 'Красная монтировка и костюм HEV (атака и защита)',
      fact: 'Не произнёс ни слова с момента катастрофы, но все его боятся',
    },
  },
  {
    name: 'Бот Доктор Кто',
    packs: ['classic', 'fantasy', 'space'],
    traits: {
      profession: 'Повелитель времени (ремонт и наука) (Мастер)',
      pocket: 'Звуковая отвёртка (ремонт отсеков, кроме дерева)',
      fact: 'Утверждает, что снаружи бункер меньше, чем внутри',
    },
  },
  {
    name: 'Бот Джокер',
    packs: ['classic'],
    traits: {
      profession: 'Агент хаоса и стендап-комик (Опытный)',
      pocket: 'Краплёная колода с одной картой Джокера',
      fact: 'Хочет просто посмотреть, как горит этот бункер',
    },
  },
];

export function addBotPlayer(
  state: GameState,
  forceEasterEgg?: boolean
): { state: GameState; error?: string } {
  if (state.phase !== 'lobby') {
    return { state, error: 'Добавлять ботов можно только в лобби.' };
  }
  if (state.players.length >= state.settings.maxPlayers) {
    return { state, error: 'Комната заполнена.' };
  }
  const usedNames = new Set(state.players.map((p) => p.name));

  const eggChance = state.settings.easterEggBotChance ?? 0.05;
  const shouldSpawnEgg =
    forceEasterEgg === true || (forceEasterEgg !== false && Math.random() < eggChance);
  const allAvailableEggs = EASTER_EGG_BOTS.filter((e) => !usedNames.has(e.name));
  const packMatchingEggs = allAvailableEggs.filter(
    (e) => !e.packs || e.packs.some((p) => state.settings.packs.includes(p))
  );
  const neutralEggs = allAvailableEggs.filter((e) => !e.packs);
  const availableEggs = packMatchingEggs.length > 0 ? packMatchingEggs : neutralEggs;

  if (shouldSpawnEgg && availableEggs.length > 0) {
    const egg = availableEggs[Math.floor(Math.random() * availableEggs.length)];
    const bot = createEmptyPlayer(uid('bot'), egg.name, false, true, true);
    for (const [cat, val] of Object.entries(egg.traits) as Array<[TraitCategory, string]>) {
      bot.traits[cat] = { category: cat, value: val, revealed: false };
    }
    return {
      state: addSystemChat(
        { ...state, players: [...state.players, bot] },
        `★ Редкий гость ${egg.name} добавлен в лобби!`
      ),
    };
  }

  const botName =
    BOT_NAMES.find((n) => !usedNames.has(n)) ?? `Бот #${state.players.length + 1}`;
  const bot = createEmptyPlayer(uid('bot'), botName, false, true, false);
  return {
    state: addSystemChat(
      { ...state, players: [...state.players, bot] },
      `${botName} добавлен в лобби.`
    ),
  };
}

export function removeBotPlayer(state: GameState, botId: string): GameState {
  if (state.phase !== 'lobby') return state;
  const target = state.players.find((p) => p.id === botId && p.isBot);
  if (!target) return state;
  return addSystemChat(
    { ...state, players: state.players.filter((p) => p.id !== botId) },
    `${target.name} удалён из лобби.`
  );
}

export function addOrReconnectPlayer(
  state: GameState,
  playerId: string,
  rawName: string
): { state: GameState; error?: string } {
  const name = rawName.trim().slice(0, 24) || 'Выживший';
  const existing = state.players.find((p) => p.id === playerId);
  if (existing) {
    const updated = state.players.map((p) =>
      p.id === playerId
        ? { ...p, connected: true, name: state.phase === 'lobby' ? name : p.name }
        : p
    );
    return {
      state: addSystemChat(
        { ...state, players: updated },
        `${existing.name} переподключился.`
      ),
    };
  }

  if (state.phase !== 'lobby') {
    return { state, error: 'Игра уже началась. Новые игроки не могут войти.' };
  }

  if (state.players.length >= state.settings.maxPlayers) {
    return { state, error: 'Комната заполнена.' };
  }

  const newPlayer = createEmptyPlayer(playerId, name, false);
  return {
    state: addSystemChat(
      { ...state, players: [...state.players, newPlayer] },
      `${name} присоединился к лобби.`
    ),
  };
}

export function disconnectPlayer(state: GameState, playerId: string): GameState {
  const target = state.players.find((p) => p.id === playerId);
  if (!target) return state;

  if (state.phase === 'lobby' && !target.isHost) {
    return addSystemChat(
      { ...state, players: state.players.filter((p) => p.id !== playerId) },
      `${target.name} покинул лобби.`
    );
  }

  return addSystemChat(
    {
      ...state,
      players: state.players.map((p) =>
        p.id === playerId ? { ...p, connected: false } : p
      ),
    },
    `${target.name} потерял соединение.`
  );
}

export function pickNextHostCandidate(
  players: Array<{ id: string; isBot?: boolean; isHost?: boolean; connected?: boolean }>,
  excludeId?: string
): string | null {
  const candidate = players.find(
    (p) => !p.isBot && !p.isHost && p.connected !== false && p.id !== excludeId
  );
  return candidate?.id ?? null;
}

export function promoteNextHost(state: GameState, newHostId: string): GameState {
  const newHost = state.players.find((p) => p.id === newHostId && !p.isBot);
  if (!newHost) return state;
  const oldHost = state.players.find((p) => p.isHost && p.id !== newHostId);

  let nextPlayers = state.players.map((p) => {
    if (p.id === newHostId) return { ...p, isHost: true, connected: true };
    if (oldHost && p.id === oldHost.id) return { ...p, isHost: false, connected: false };
    return p;
  });

  if (state.phase === 'lobby' && oldHost) {
    nextPlayers = nextPlayers.filter((p) => p.id !== oldHost.id);
  }

  return addSystemChat(
    {
      ...state,
      players: nextPlayers,
    },
    oldHost
      ? `👑 ${oldHost.name} отключился — права хоста перешли к ${newHost.name}.`
      : `👑 ${newHost.name} стал новым хостом комнаты.`
  );
}

export function computeKicksSchedule(playerCount: number, capacity: number): number[] {
  const totalKicks = Math.max(0, playerCount - capacity);
  if (totalKicks === 0) return [0];

  // Round 1 is orientation (0 kicks), then at most 1 kick per round
  return [0, ...Array(totalKicks).fill(1)];
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function clampStat(val: number): number {
  return Math.max(0, Math.min(100, Math.round(val)));
}

function adjustBunkerStats(bunker: BunkerInfo, delta: Partial<BunkerStats>): BunkerInfo {
  return {
    ...bunker,
    stats: {
      energy: clampStat(bunker.stats.energy + (delta.energy ?? 0)),
      supplies: clampStat(bunker.stats.supplies + (delta.supplies ?? 0)),
      defense: clampStat(bunker.stats.defense + (delta.defense ?? 0)),
      morale: clampStat(bunker.stats.morale + (delta.morale ?? 0)),
    },
  };
}

function applyBunkerCardEffect(bunker: BunkerInfo, card: BunkerCard): BunkerInfo {
  const lower = `${card.title} ${card.description}`.toLowerCase();
  if (card.isThreat) {
    const delta: Partial<BunkerStats> = {};
    if (['генератор', 'вентиляц', 'провод', 'маг', 'руна', 'портал'].some((k) => lower.includes(k))) {
      delta.energy = -12;
    }
    if (['крыс', 'вод', 'резервуар', 'ед', 'припас', 'спирт', 'метанол'].some((k) => lower.includes(k))) {
      delta.supplies = -12;
    }
    if (['двер', 'затвор', 'маяк', 'паук', 'голем', 'пёс', 'инкуб', 'камер'].some((k) => lower.includes(k))) {
      delta.defense = -12;
    }
    if (['плесень', 'призрак', 'труп', 'зеркал', 'формалин', 'шум'].some((k) => lower.includes(k))) {
      delta.morale = -12;
    }
    if (Object.keys(delta).length === 0) {
      delta.defense = -10;
      delta.morale = -8;
    }
    return adjustBunkerStats(bunker, delta);
  }

  const delta: Partial<BunkerStats> = {};
  if (['генератор', 'энерг', 'солнеч', 'мастерск', 'кузниц', 'ман', '3d'].some((k) => lower.includes(k))) {
    delta.energy = 10;
  }
  if (['ферм', 'гидропон', 'семян', 'гриб', 'вод', 'ед', 'спирт', 'алхимич'].some((k) => lower.includes(k))) {
    delta.supplies = 10;
  }
  if (['оруж', 'щит', 'сейф', 'алтарь', 'клиник', 'медотсек'].some((k) => lower.includes(k))) {
    delta.defense = 10;
  }
  if (['отдых', 'тренаж', 'библиотек', 'кассет', 'будуар', 'свитк'].some((k) => lower.includes(k))) {
    delta.morale = 10;
  }
  if (Object.keys(delta).length === 0) {
    delta.morale = 8;
  }
  return adjustBunkerStats(bunker, delta);
}

function pluralYears(age: number): string {
  const mod100 = age % 100;
  const mod10 = age % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'лет';
  if (mod10 === 1) return 'год';
  if (mod10 >= 2 && mod10 <= 4) return 'года';
  return 'лет';
}

function ageBiologyValue(bio: string, deltaYears = 20): { nextBio: string; ageLabel: string } {
  const match = bio.match(/(\d+)\s*(лет|года|год)(?=$|[\s,.;:!?)])/i);
  if (match) {
    const oldAge = Number(match[1]);
    const newAge = oldAge + deltaYears;
    const nextBio = bio.replace(match[0], `${newAge} ${pluralYears(newAge)}`);
    return { nextBio, ageLabel: `${oldAge} → ${newAge}` };
  }
  return {
    nextBio: `${bio} (постарел на ${deltaYears} лет)`,
    ageLabel: `+${deltaYears} лет`,
  };
}

function healthChangeSuffix(target: Player, nextHealth: string): string {
  return target.traits.health.revealed ? ` -> ${nextHealth}` : ' (состояние здоровья скрыто)';
}

function mergeStatePool(state: GameState) {
  return mergePacks(
    state.settings.packs,
    state.settings.enableAdultContent,
    state.settings.adultIntensity ?? 'mixed',
    Boolean(state.settings.enableAbsurdContent),
    Boolean(state.settings.enableTestCards)
  );
}

export function formatRolledTrait(category: TraitCategory, rawValue: string): string {
  if (category === 'profession') {
    const customExpMatch = rawValue.match(/\[стаж:\s*([^\]]+)\]/i);
    if (customExpMatch) {
      const cleanBase = rawValue.replace(customExpMatch[0], '').replace(/\s{2,}/g, ' ').trim();
      return `${cleanBase} (${customExpMatch[1].trim()})`;
    }
    if (/\((Новичок|Любитель|Практик|Опытный|Мастер|Эксперт)\)/i.test(rawValue)) {
      return rawValue;
    }
    const level = EXPERTISE_LEVELS[randInt(0, EXPERTISE_LEVELS.length - 1)];
    return `${rawValue} (${level})`;
  }

  if (category === 'physiology') {
    const hRange = rawValue.match(/\[(\d+)\s*-\s*(\d+)\s*см\]/i);
    if (hRange) {
      const minH = Number(hRange[1]);
      const maxH = Number(hRange[2]);
      const rolledH = randInt(Math.min(minH, maxH), Math.max(minH, maxH));
      return rawValue.replace(hRange[0], `${rolledH} см`);
    }
    const fixedH = rawValue.match(/\b(\d{3})\s*см\b/i);
    if (fixedH) {
      const n = Number(fixedH[1]);
      const rolledH = randInt(Math.max(120, n - 6), Math.min(220, n + 6));
      return rawValue.replace(fixedH[0], `${rolledH} см`);
    }
    return `${rawValue}, ${randInt(158, 192)} см`;
  }

  if (category === 'biology') {
    let working = rawValue;
    const ageRange = working.match(/\[(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*(?:лет|года|год)?\]/i);
    if (ageRange) {
      const minA = Number(ageRange[1]);
      const maxA = Number(ageRange[2]);
      const lo = Math.min(minA, maxA);
      const hi = Math.max(minA, maxA);
      if (ageRange[1].includes('.') || ageRange[2].includes('.')) {
        const rolledFloat = (lo + Math.random() * (hi - lo)).toFixed(2);
        working = working.replace(ageRange[0], `${rolledFloat} лет`);
      } else {
        const rolledInt = randInt(lo, hi);
        working = working.replace(ageRange[0], `${rolledInt} ${pluralYears(rolledInt)}`);
      }
    }

    const lower = working.toLowerCase();
    const hasAge = /\d+\s*(лет|года|год)(?=$|[\s,.;:!?)])/i.test(working);
    const hasFertility = /(плодовит|бесплод|беременна)/i.test(lower);
    if (hasAge && hasFertility) {
      return working;
    }

    const isFemale = lower.includes('женщина') || lower.includes('эльфийка') || lower.includes('девочка');
    const isLongLived =
      lower.includes('эльф') ||
      lower.includes('гном') ||
      lower.includes('дворф') ||
      lower.includes('вампир') ||
      lower.includes('фея');
    const age = isLongLived ? randInt(45, 220) : randInt(19, 62);
    const roll = Math.random();
    let fertility: string;
    if (isFemale && roll < 0.06) {
      fertility = 'Беременна';
    } else if (roll < 0.72) {
      fertility = isFemale ? 'Плодовитая' : 'Плодовитый';
    } else {
      fertility = isFemale ? 'Бесплодна' : 'Бесплоден';
    }

    if (hasAge) {
      return `${working} (${fertility})`;
    }
    return hasFertility ? `${working}, ${age} лет` : `${working}, ${age} лет (${fertility})`;
  }

  if (category === 'health' && !isHealthyStatus(rawValue)) {
    if (/\[(Лёгкая|Средняя|Тяжёлая)\s+стадия\]/i.test(rawValue)) {
      return rawValue;
    }
    const stage = DISEASE_STAGES[randInt(0, DISEASE_STAGES.length - 1)];
    return `${rawValue} [${stage}]`;
  }

  return rawValue;
}

export function computeAutoBunkerSeats(playerCount: number, packs: PackId[]): number {
  if (playerCount <= 1) return 1;
  if (packs.includes('fear_hunger')) {
    return Math.max(1, Math.floor(playerCount / 3));
  }
  return Math.max(1, Math.floor(playerCount / 2));
}

export function startGame(state: GameState): { state: GameState; error?: string } {
  if (state.players.length < 1) {
    return { state, error: 'В комнате должен быть хотя бы 1 игрок.' };
  }
  if (!state.settings.packs || state.settings.packs.length === 0) {
    return { state, error: 'Выберите хотя бы один набор карточек.' };
  }

  const capacity =
    state.players.length === 1
      ? 1
      : state.settings.bunkerSeats > 0
        ? Math.min(state.settings.bunkerSeats, state.players.length - 1)
        : computeAutoBunkerSeats(state.players.length, state.settings.packs);

  const adultIntensity = state.settings.adultIntensity ?? 'mixed';
  const pool = mergeStatePool(state);
  const specialPool = getSpecialCardPool(
    state.settings.enableAdultContent,
    adultIntensity,
    state.settings.packs,
    Boolean(state.settings.enableAbsurdContent),
    Boolean(state.settings.enableTestCards)
  );
  const specialCount = Math.max(0, Math.min(5, state.settings.specialCardsPerPlayer ?? 2));
  const enabledSet = new Set<TraitCategory>(
    state.settings.enabledTraits && state.settings.enabledTraits.length > 0
      ? state.settings.enabledTraits
      : TRAIT_ORDER
  );
  const kicksPerRound = computeKicksSchedule(state.players.length, capacity);
  const catastrophe = shuffle(pool.catastrophes)[0];
  const supplies = shuffle(pool.supplies)[0];
  const rawFeatures = shuffle(pool.bunkerFeatures).slice(0, 5);
  const bunkerCards: BunkerCard[] = rawFeatures.map((f, idx) => ({
    id: uid('bcard'),
    title: f.title,
    description: f.description,
    isThreat: f.isThreat,
    revealed: idx === 0,
  }));

  const shuffledPools = {} as Record<TraitCategory, string[]>;
  for (const cat of TRAIT_ORDER) {
    shuffledPools[cat] = shuffle(pool.traits[cat]);
  }

  const packSpecialTemplates = specialPool.filter((tpl) =>
    tpl.packs?.some((pk) => state.settings.packs.includes(pk))
  );

  const players: Player[] = state.players.map((p, idx) => {
    const traits = {} as Record<TraitCategory, TraitCard>;
    for (const cat of TRAIT_ORDER) {
      if (!enabledSet.has(cat)) {
        traits[cat] = {
          category: cat,
          value: 'Отключено',
          revealed: true,
          removed: true,
        };
      } else if (p.isEasterEgg && p.traits[cat]?.value && p.traits[cat].value !== '—') {
        traits[cat] = {
          category: cat,
          value: p.traits[cat].value,
          revealed: false,
        };
      } else {
        const poolVals = shuffledPools[cat];
        traits[cat] = {
          category: cat,
          value: formatRolledTrait(cat, poolVals[idx % poolVals.length]),
          revealed: false,
        };
      }
    }

    const packBonusTraits: BonusTrait[] = (pool.bonusFields ?? []).map((bf, bfIdx) => ({
      id: `${p.id}-pbf-${bf.id}-${bfIdx}-${Date.now()}`,
      label: bf.label,
      value: bf.pool.length > 0 ? shuffle(bf.pool)[0] : 'Не указано',
      revealed: false,
    }));

    const customBonusTraits: BonusTrait[] = (state.settings.customFields ?? []).map((cf, cfIdx) => ({
      id: `${p.id}-cf-${cfIdx}-${Date.now()}`,
      label: cf.label,
      value: cf.pool.length > 0 ? shuffle(cf.pool)[0] : 'Не указано',
      revealed: false,
    }));

    const bonusTraits: BonusTrait[] = [...packBonusTraits, ...customBonusTraits];

    const seenTypes = new Set<string>();
    const cardTypes: typeof specialPool = [];
    if (packSpecialTemplates.length > 0 && specialCount >= 1) {
      const guaranteed = shuffle(packSpecialTemplates)[0];
      seenTypes.add(guaranteed.type);
      cardTypes.push(guaranteed);
    }
    for (const tpl of shuffle(specialPool)) {
      if (cardTypes.length >= specialCount) break;
      if (seenTypes.has(tpl.type)) continue;
      seenTypes.add(tpl.type);
      cardTypes.push(tpl);
    }
    const specialCards = cardTypes.map((t, cIdx) =>
      createSpecialCard(t.type, `${p.id}-sc-${cIdx}-${Date.now()}`)
    );

    return {
      ...p,
      alive: true,
      traits,
      bonusTraits,
      specialCards,
      usedTraitAbilities: [],
      usedBonusAbilities: [],
      revealedThisRound: false,
      hasImmunity: false,
      voteWeight: 1,
    };
  });

  const turnOrder = shuffle(players.map((p) => p.id));

  const matchingArchetypes = BUNKER_ARCHETYPES.filter(
    (a) => !a.packs || a.packs.some((p) => state.settings.packs.includes(p))
  );
  const archetype = shuffle(
    matchingArchetypes.length > 0 ? matchingArchetypes : BUNKER_ARCHETYPES
  )[0];

  const matchingLocations = BUNKER_LOCATIONS.filter(
    (l) => !l.packs || l.packs.some((p) => state.settings.packs.includes(p))
  );
  const location = shuffle(
    matchingLocations.length > 0 ? matchingLocations : BUNKER_LOCATIONS
  )[0].text;

  const roomCount = randInt(3, 5);
  const roomStatuses: BunkerRoomStatus[] = shuffle<BunkerRoomStatus>([
    'ok',
    'damaged',
    'locked',
    ...(roomCount >= 4 ? (['ok'] as BunkerRoomStatus[]) : []),
    ...(roomCount >= 5 ? (['ok'] as BunkerRoomStatus[]) : []),
  ]).slice(0, roomCount);

  const rooms: BunkerRoom[] = shuffle(BUNKER_ROOM_TEMPLATES)
    .slice(0, roomCount)
    .map((tpl, idx) => ({
      id: uid('room'),
      name: tpl.name,
      status: roomStatuses[idx] ?? 'ok',
      effect: tpl.effect,
    }));

  const damagedCount = rooms.filter((r) => r.status === 'damaged').length;
  const lockedCount = rooms.filter((r) => r.status === 'locked').length;
  let initialBunker: BunkerInfo = {
    title: archetype.title,
    location,
    layoutNote: archetype.layoutNote,
    areaSqm: randInt(archetype.minArea, archetype.maxArea),
    capacity,
    supplies,
    rooms,
    stats: {
      energy: clampStat(randInt(60, 78) - damagedCount * 8),
      supplies: clampStat(randInt(58, 76) - lockedCount * 6),
      defense: clampStat(randInt(56, 74) - (damagedCount + lockedCount) * 5),
      morale: clampStat(randInt(58, 76)),
    },
    cards: bunkerCards,
  };
  if (bunkerCards[0]) {
    initialBunker = applyBunkerCardEffect(initialBunker, bunkerCards[0]);
  }

  let next: GameState = {
    ...state,
    phase: 'briefing',
    round: 1,
    totalRounds: kicksPerRound.length,
    kicksPerRound,
    players,
    turnOrder,
    currentTurnIndex: 0,
    phaseEndsAt: null,
    catastrophe,
    bunker: initialBunker,
    votes: {},
    tiedCandidates: [],
    lastRoundResult: null,
  };

  const activePackNames = state.settings.packs
    .map((id) => ALL_PACKS[id]?.name)
    .filter(Boolean)
    .join(' + ');

  const fhSeatNote =
    state.settings.packs.includes('fear_hunger') && state.settings.bunkerSeats === 0
      ? ' (жёсткий лимит F&H: ~1/3 группы)'
      : '';

  next = addSystemChat(
    next,
    `Наборы: ${activePackNames || 'Классический'}. Катастрофа: ${catastrophe.title}. Мест в бункере: ${capacity} из ${players.length}${fhSeatNote}.`
  );
  next = maybeAddBotChat(next, 'game_start');
  return { state: next };
}

export function revealTrait(
  state: GameState,
  playerId: string,
  category: TraitCategory
): { state: GameState; error?: string } {
  if (state.phase !== 'reveal') {
    return { state, error: 'Сейчас не фаза вскрытия характеристик.' };
  }

  const player = state.players.find((p) => p.id === playerId);
  if (!player || !player.alive) {
    return { state, error: 'Игрок не может вскрывать карты.' };
  }

  const currentTurnId = state.turnOrder[state.currentTurnIndex];
  if (currentTurnId && currentTurnId !== playerId) {
    return { state, error: 'Сейчас ход другого игрока.' };
  }

  if (player.traits[category].removed) {
    return { state, error: 'Эта характеристика удалена или отключена.' };
  }

  if (player.traits[category].revealed) {
    return { state, error: 'Эта характеристика уже вскрыта.' };
  }

  const updatedPlayers = state.players.map((p) =>
    p.id === playerId
      ? {
          ...p,
          revealedThisRound: true,
          traits: {
            ...p.traits,
            [category]: { ...p.traits[category], revealed: true },
          },
        }
      : p
  );

  let next = addSystemChat(
    { ...state, players: updatedPlayers },
    `${player.name} вскрывает «${TRAIT_LABELS[category]}»: ${player.traits[category].value}`
  );
  next = checkLightKiraExposure(next, playerId);
  next = maybeAddBotChat(next, 'reveal', {
    actorId: playerId,
    category,
    value: player.traits[category].value,
  });

  // Advance turn to next alive player who hasn't revealed this round
  next = advanceRevealTurn(next);
  return { state: next };
}

export function revealBonusTrait(
  state: GameState,
  playerId: string,
  bonusId: string
): { state: GameState; error?: string } {
  if (state.phase === 'lobby' || state.phase === 'game_over') {
    return { state, error: 'Дополнительные поля можно вскрывать только во время игры.' };
  }

  const player = state.players.find((p) => p.id === playerId);
  if (!player || !player.alive) {
    return { state, error: 'Игрок не может вскрывать карты.' };
  }

  const bonus = player.bonusTraits.find((b) => b.id === bonusId);
  if (!bonus) {
    return { state, error: 'Дополнительное поле не найдено.' };
  }
  if (bonus.revealed) {
    return { state, error: 'Это поле уже вскрыто.' };
  }

  const updatedPlayers = state.players.map((p) =>
    p.id === playerId
      ? {
          ...p,
          bonusTraits: p.bonusTraits.map((b) =>
            b.id === bonusId ? { ...b, revealed: true } : b
          ),
        }
      : p
  );

  return {
    state: addSystemChat(
      { ...state, players: updatedPlayers },
      `${player.name} вскрывает доп. поле «${bonus.label}»: ${bonus.value}`
    ),
  };
}

function advanceRevealTurn(state: GameState): GameState {
  const aliveNotRevealed = state.turnOrder.filter((id) => {
    const p = state.players.find((pl) => pl.id === id);
    return p && p.alive && !p.revealedThisRound;
  });

  if (aliveNotRevealed.length === 0) {
    // Everyone revealed this round -> move to discussion
    return startDiscussionPhase(state);
  }

  const nextId = aliveNotRevealed[0];
  const nextIndex = state.turnOrder.indexOf(nextId);
  return {
    ...state,
    currentTurnIndex: nextIndex,
    phaseEndsAt:
      state.settings.turnSeconds > 0
        ? Date.now() + state.settings.turnSeconds * 1000
        : null,
  };
}

export function startRevealPhase(state: GameState): GameState {
  const aliveIds = state.turnOrder.filter((id) =>
    state.players.some((p) => p.id === id && p.alive)
  );
  const resetPlayers = state.players.map((p) => ({
    ...p,
    revealedThisRound: false,
    dragTargetId: undefined,
  }));

  const firstIndex = aliveIds.length > 0 ? state.turnOrder.indexOf(aliveIds[0]) : 0;

  return addSystemChat(
    {
      ...state,
      phase: 'reveal',
      dungeon: null,
      witchHuntActive: false,
      noSkipVoting: false,
      players: resetPlayers,
      currentTurnIndex: Math.max(0, firstIndex),
      phaseEndsAt:
        state.settings.turnSeconds > 0
          ? Date.now() + state.settings.turnSeconds * 1000
          : null,
    },
    `Раунд ${state.round}/${state.totalRounds}: фаза вскрытия характеристик.`
  );
}

export function startDiscussionPhase(state: GameState): GameState {
  const dungeon = isFearHungerQuestActive(state) ? createDungeonFloor(state) : null;
  const base = addSystemChat(
    {
      ...state,
      phase: 'discussion',
      dungeon,
      phaseEndsAt:
        state.settings.discussionSeconds > 0
          ? Date.now() + state.settings.discussionSeconds * 1000
          : null,
    },
    'Все игроки вскрыли карты! Начинается общее обсуждение.'
  );
  return dungeon
    ? addSystemChat(base, `🕯️ ${dungeon.floorTitle}: впереди «${dungeon.enemyTitle}»!`)
    : base;
}

export function startVotingPhase(state: GameState): GameState {
  const kicksNeeded = state.kicksPerRound[state.round - 1] ?? 1;
  if (kicksNeeded === 0) {
    return proceedAfterRoundResult(
      addSystemChat(
        {
          ...state,
          phase: 'round_result',
          lastRoundResult: {
            round: state.round,
            exiledIds: [],
            exiledNames: [],
            wasTie: false,
            reason: 'В этом раунде изгнаний нет — все знакомятся с ситуацией.',
          },
        },
        'Раунд 1 завершён без изгнаний.'
      ),
      false
    );
  }

  const alivePlayers = state.players.filter((p) => p.alive);
  const isFinalDuel = alivePlayers.length === 2 && kicksNeeded > 0;

  if (isFinalDuel) {
    const immune = alivePlayers.filter((p) => p.hasImmunity);
    if (immune.length === 1) {
      const winner = immune[0];
      const loser = alivePlayers.find((p) => p.id !== winner.id)!;
      const updatedPlayers = state.players.map((p) => {
        if (p.id === loser.id) {
          return { ...p, alive: false, hasImmunity: false, voteWeight: 1 };
        }
        return { ...p, hasImmunity: false, voteWeight: 1 };
      });
      return addSystemChat(
        {
          ...state,
          phase: 'round_result',
          players: updatedPlayers,
          votes: {},
          tiedCandidates: [],
          noSkipVoting: false,
          phaseEndsAt: null,
          lastRoundResult: {
            round: state.round,
            exiledIds: [loser.id],
            exiledNames: [loser.name],
            wasTie: false,
            reason: `В финальной дуэли у ${winner.name} неприкосновенность — ${loser.name} покидает бункер.`,
          },
        },
        `🛡️ В финальной дуэли у ${winner.name} неприкосновенность — ${loser.name} покидает бункер!`
      );
    }
  }

  const next = addSystemChat(
    {
      ...state,
      phase: 'voting',
      votes: {},
      tiedCandidates: [],
      noSkipVoting: isFinalDuel ? true : state.noSkipVoting,
      phaseEndsAt:
        state.settings.votingSeconds > 0
          ? Date.now() + state.settings.votingSeconds * 1000
          : null,
    },
    isFinalDuel
      ? `⚔️ Финальная дуэль! Осталось 2 игрока на ${state.bunker?.capacity ?? 1} место — пропуск раунда невозможен.`
      : `Голосование! В этом раунде может быть изгнано до ${kicksNeeded} чел. (или раунд можно пропустить).`
  );
  return maybeAddBotChat(next, 'voting');
}

export const SKIP_VOTE_ID = '__skip__';

export function castVote(
  state: GameState,
  voterId: string,
  targetPlayerId: string
): { state: GameState; error?: string } {
  if (state.phase !== 'voting') {
    return { state, error: 'Сейчас не фаза голосования.' };
  }

  const voter = state.players.find((p) => p.id === voterId);
  if (!voter || !voter.alive) {
    return { state, error: 'Вы не можете голосовать.' };
  }
  if (voter.voteWeight <= 0) {
    return { state, error: 'Вы лишены права голоса в этом раунде.' };
  }

  if (targetPlayerId !== SKIP_VOTE_ID) {
    const target = state.players.find((p) => p.id === targetPlayerId);
    if (!target || !target.alive) {
      return { state, error: 'Нельзя голосовать за выбывшего игрока.' };
    }
    if (voterId === targetPlayerId) {
      return { state, error: 'Нельзя голосовать против себя.' };
    }
    if (
      state.tiedCandidates.length > 0 &&
      !state.tiedCandidates.includes(targetPlayerId)
    ) {
      return { state, error: 'При переголосовании выберите одного из спорных кандидатов.' };
    }
  } else if (state.noSkipVoting) {
    return { state, error: 'В этом голосовании нельзя пропустить раунд!' };
  }

  const nextVotes = { ...state.votes, [voterId]: targetPlayerId };
  let next: GameState = { ...state, votes: nextVotes };

  const aliveVoters = next.players.filter((p) => p.alive && p.voteWeight > 0);
  if (Object.keys(nextVotes).length >= aliveVoters.length) {
    next = resolveVotes(next);
  }

  return { state: next };
}

export function resolveVotes(state: GameState): GameState {
  const kicksNeeded = state.kicksPerRound[state.round - 1] ?? 1;
  const alivePlayers = state.players.filter((p) => p.alive);
  const candidates =
    state.tiedCandidates.length > 0
      ? alivePlayers.filter((p) => state.tiedCandidates.includes(p.id))
      : alivePlayers;

  const tally = new Map<string, number>();
  for (const c of candidates) {
    if (!c.hasImmunity) {
      tally.set(c.id, 0);
    }
  }

  let skipVotes = 0;
  const voteDetails: VoteDetail[] = [];
  for (const [voterId, targetId] of Object.entries(state.votes)) {
    const voter = state.players.find((p) => p.id === voterId);
    if (!voter) continue;
    const weight = Math.max(0, voter.voteWeight);
    if (targetId === SKIP_VOTE_ID) {
      skipVotes += weight;
      voteDetails.push({
        voterId: voter.id,
        voterName: voter.name,
        targetId,
        targetName: 'Пропустить раунд',
        weight,
      });
      continue;
    }
    const target = state.players.find((p) => p.id === targetId);
    voteDetails.push({
      voterId: voter.id,
      voterName: voter.name,
      targetId,
      targetName: target?.name ?? 'Игрок',
      weight,
    });
    if (!target || target.hasImmunity || !tally.has(targetId)) continue;
    tally.set(targetId, (tally.get(targetId) ?? 0) + weight);
  }

  const sorted = [...tally.entries()].sort((a, b) => b[1] - a[1]);
  const topCandidateScore = sorted[0]?.[1] ?? 0;
  const resetPlayers = state.players.map((p) => ({
    ...p,
    hasImmunity: false,
    voteWeight: 1,
  }));

  if (skipVotes > 0 && skipVotes >= topCandidateScore) {
    if (state.witchHuntActive && !state.noSkipVoting) {
      return addSystemChat(
        {
          ...state,
          votes: {},
          tiedCandidates: [],
          noSkipVoting: true,
        },
        '🔥 Охота на ведьм не даёт уйти от ответа! Запускается повторное голосование без пропуска!'
      );
    }
    return addSystemChat(
      {
        ...state,
        phase: 'round_result',
        players: resetPlayers,
        votes: {},
        tiedCandidates: [],
        phaseEndsAt: null,
        lastRoundResult: {
          round: state.round,
          exiledIds: [],
          exiledNames: [],
          wasTie: false,
          reason: 'Большинство проголосовало за пропуск — в этом раунде никто не изгнан.',
          voteDetails,
        },
      },
      'Раунд пропущен — в этом раунде все остаются в бункере.'
    );
  }

  if (sorted.length === 0 || topCandidateScore === 0) {
    if (alivePlayers.length === 2 && kicksNeeded > 0) {
      const [pA, pB] = alivePlayers;
      const sA = scorePlayer(pA, false);
      const sB = scorePlayer(pB, false);
      const loser = sA === sB ? (Math.random() < 0.5 ? pA : pB) : sA < sB ? pA : pB;
      const winner = loser.id === pA.id ? pB : pA;
      const nextPlayers = resetPlayers.map((p) => (p.id === loser.id ? { ...p, alive: false } : p));
      return addSystemChat(
        {
          ...state,
          phase: 'round_result',
          players: nextPlayers,
          votes: {},
          tiedCandidates: [],
          noSkipVoting: false,
          phaseEndsAt: null,
          lastRoundResult: {
            round: state.round,
            exiledIds: [loser.id],
            exiledNames: [loser.name],
            wasTie: true,
            reason: `Ничья в финальной дуэли — бункер выбрал наиболее полезного выжившего (${winner.name}), ${loser.name} изгнан.`,
            voteDetails,
          },
        },
        `⚔️ Ничья в финальной дуэли — в бункере остаётся ${winner.name}, а ${loser.name} изгнан.`
      );
    }
    return addSystemChat(
      {
        ...state,
        phase: 'round_result',
        players: resetPlayers,
        votes: {},
        tiedCandidates: [],
        phaseEndsAt: null,
        lastRoundResult: {
          round: state.round,
          exiledIds: [],
          exiledNames: [],
          wasTie: false,
          reason: 'Никто не набрал голосов для изгнания — раунд пропущен.',
          voteDetails,
        },
      },
      'В этом раунде никто не изгнан.'
    );
  }

  const slotsToFill = Math.min(kicksNeeded, sorted.length);
  const cutoffScore = sorted[slotsToFill - 1][1];
  const aboveCutoff = sorted.filter(([, score]) => score > cutoffScore).map(([id]) => id);
  const atCutoff = sorted.filter(([, score]) => score === cutoffScore).map(([id]) => id);

  // Tie check: any tie for the exile slot skips the round instead of kicking randomly (except 1v1 duel)
  if (aboveCutoff.length + atCutoff.length > slotsToFill) {
    if (alivePlayers.length === 2) {
      const [pA, pB] = alivePlayers;
      const sA = scorePlayer(pA, false);
      const sB = scorePlayer(pB, false);
      const loser = sA === sB ? (Math.random() < 0.5 ? pA : pB) : sA < sB ? pA : pB;
      const winner = loser.id === pA.id ? pB : pA;
      const nextPlayers = resetPlayers.map((p) => (p.id === loser.id ? { ...p, alive: false } : p));
      return addSystemChat(
        {
          ...state,
          phase: 'round_result',
          players: nextPlayers,
          votes: {},
          tiedCandidates: [],
          noSkipVoting: false,
          phaseEndsAt: null,
          lastRoundResult: {
            round: state.round,
            exiledIds: [loser.id],
            exiledNames: [loser.name],
            wasTie: true,
            reason: `Ничья в финальной дуэли (${pA.name} и ${pB.name}) — по полезности для бункера остаётся ${winner.name}, ${loser.name} изгнан.`,
            voteDetails,
          },
        },
        `⚔️ Ничья в финальной дуэли — бункер оставляет ${winner.name}, а ${loser.name} изгнан.`
      );
    }
    const tiedNames = atCutoff
      .map((id) => state.players.find((p) => p.id === id)?.name ?? '')
      .join(', ');
    return maybeAddBotChat(
      addSystemChat(
        {
          ...state,
          phase: 'round_result',
          players: resetPlayers,
          votes: {},
          tiedCandidates: [],
          phaseEndsAt: null,
          lastRoundResult: {
            round: state.round,
            exiledIds: [],
            exiledNames: [],
            wasTie: true,
            reason: `Голоса разделились поровну (${tiedNames}) — раунд пропущен, никто не изгнан.`,
            voteDetails,
          },
        },
        `Ничья на голосовании (${tiedNames}) — раунд пропущен, все остаются в бункере.`
      ),
      'round_result',
      { wasTie: true }
    );
  }

  const baseExiledIds = [...aboveCutoff, ...atCutoff].slice(0, slotsToFill);
  const draggedIds: string[] = [];
  const dragNotes: string[] = [];

  for (const eid of baseExiledIds) {
    const exiledPlayer = state.players.find((p) => p.id === eid);
    if (exiledPlayer?.dragTargetId) {
      const victim = state.players.find(
        (p) =>
          p.id === exiledPlayer.dragTargetId &&
          p.alive &&
          !baseExiledIds.includes(p.id) &&
          !draggedIds.includes(p.id)
      );
      if (victim) {
        if (victim.hasImmunity) {
          dragNotes.push(`${exiledPlayer.name} пытался утащить ${victim.name}, но защита спасла цель!`);
        } else {
          draggedIds.push(victim.id);
          dragNotes.push(`${exiledPlayer.name} схватил за ногу ${victim.name} и утащил с собой!`);
        }
      }
    }
  }

  const exiledIds = [...baseExiledIds, ...draggedIds];
  const exiledNames = exiledIds.map(
    (id) => state.players.find((p) => p.id === id)?.name ?? 'Игрок'
  );

  const updatedPlayers = state.players.map((p) =>
    exiledIds.includes(p.id)
      ? { ...p, alive: false, hasImmunity: false, voteWeight: 1, dragTargetId: undefined }
      : { ...p, hasImmunity: false, voteWeight: 1, dragTargetId: undefined }
  );

  const reasonSuffix = dragNotes.length > 0 ? ` ${dragNotes.join(' ')}` : '';
  return maybeAddBotChat(
    addSystemChat(
      {
        ...state,
        phase: 'round_result',
        players: updatedPlayers,
        votes: {},
        tiedCandidates: [],
        phaseEndsAt: null,
        lastRoundResult: {
          round: state.round,
          exiledIds,
          exiledNames,
          wasTie: false,
          reason: `По итогам голосования бункер покидает: ${exiledNames.join(', ')}.${reasonSuffix}`,
          voteDetails,
        },
      },
      `Изгнаны из бункера: ${exiledNames.join(', ')}.${reasonSuffix}`
    ),
    'round_result',
    { wasTie: false, exiledIds }
  );
}

export function proceedAfterRoundResult(state: GameState, advanceFromRoundResult = true): GameState {
  if (!advanceFromRoundResult) {
    return state;
  }

  const aliveCount = state.players.filter((p) => p.alive).length;
  const capacity = state.bunker?.capacity ?? 1;
  const maxSafeRounds = Math.max(state.totalRounds + 8, state.players.length * 2 + 4);

  if (aliveCount <= capacity || state.round >= maxSafeRounds) {
    const revealedState = advanceBloodCommunion(state, true);
    const survivors = revealedState.players
      .filter((p) => p.alive)
      .map((p) => p.name)
      .join(', ');
    return maybeAddBotChat(
      addSystemChat(
        {
          ...revealedState,
          phase: 'game_over',
          phaseEndsAt: null,
        },
        `Игра окончена! Двери бункера закрываются. Внутри остались: ${survivors}.`
      ),
      'game_over'
    );
  }

  const nextState = advanceBloodCommunion(state, false);
  const nextRound = nextState.round + 1;
  let updatedBunker: BunkerInfo | null = nextState.bunker
    ? {
        ...nextState.bunker,
        cards: nextState.bunker.cards.map((c, idx) =>
          idx < nextRound ? { ...c, revealed: true } : c
        ),
      }
    : null;
  if (nextState.bunker && updatedBunker) {
    for (let idx = 0; idx < nextState.bunker.cards.length; idx++) {
      if (idx < nextRound && !nextState.bunker.cards[idx].revealed) {
        updatedBunker = applyBunkerCardEffect(updatedBunker, nextState.bunker.cards[idx]);
      }
    }
  }

  return startRevealPhase({
    ...nextState,
    round: nextRound,
    bunker: updatedBunker,
    lastRoundResult: null,
  });
}

export function useSpecialCard(
  state: GameState,
  playerId: string,
  cardId: string,
  targetPlayerId?: string,
  category?: TraitCategory
): { state: GameState; error?: string } {
  if (state.phase === 'lobby' || state.phase === 'game_over') {
    return { state, error: 'Спецкарты можно использовать только во время игры.' };
  }

  const player = state.players.find((p) => p.id === playerId);
  if (!player || !player.alive) {
    return { state, error: 'Выбывший игрок не может использовать спецкарты.' };
  }

  const card = player.specialCards.find((c) => c.id === cardId);
  if (!card || card.used) {
    return { state, error: 'Карта недоступна или уже использована.' };
  }

  let updatedPlayers = state.players.map((p) =>
    p.id === playerId
      ? {
          ...p,
          specialCards: p.specialCards.map((c) =>
            c.id === cardId ? { ...c, used: true } : c
          ),
        }
      : p
  );
  let updatedBunker = state.bunker;
  let updatedKicks = state.kicksPerRound;
  let updatedWitchHunt = state.witchHuntActive;
  let isAnonymousLog = false;
  let logText = `${player.name} применил спецкарту «${card.title}».`;
  const pool = mergeStatePool(state);

  switch (card.type) {
    case 'heal': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target) return { state, error: 'Выберите живого игрока для лечения.' };
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                health: { ...p.traits.health, value: 'Полностью здоров' },
              },
            }
          : p
      );
      logText = `${player.name} применил «${card.title}» на ${target.name} — здоровье восстановлено!`;
      break;
    }

    case 'harm_virus': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      let nextHealth: string;
      if (isHealthyStatus(target.traits.health.value)) {
        const diseases = pool.traits.health.filter((h) => !isHealthyStatus(h));
        const pickedDisease = shuffle(diseases)[0] ?? 'Острая инфекция';
        nextHealth = `${pickedDisease} [Лёгкая стадия]`;
      } else {
        nextHealth = safeHarmHealth(target);
      }
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                health: { ...p.traits.health, value: nextHealth },
              },
            }
          : p
      );
      logText = `${player.name} применил «${card.title}» на ${target.name}${healthChangeSuffix(target, nextHealth)}!`;
      break;
    }

    case 'swap_trait': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target || !category) {
        return { state, error: 'Выберите другого игрока и категорию для обмена.' };
      }
      const myTrait = player.traits[category];
      const targetTrait = target.traits[category];
      if (myTrait.removed || targetTrait.removed) {
        return { state, error: 'Нельзя обмениваться удалённой или отключённой характеристикой.' };
      }
      updatedPlayers = updatedPlayers.map((p) => {
        if (p.id === playerId) {
          return {
            ...p,
            traits: { ...p.traits, [category]: { ...targetTrait, revealed: myTrait.revealed } },
          };
        }
        if (p.id === target.id) {
          return {
            ...p,
            traits: { ...p.traits, [category]: { ...myTrait, revealed: targetTrait.revealed } },
          };
        }
        return p;
      });
      logText = `${player.name} обменялся категорией «${TRAIT_LABELS[category]}» с ${target.name}!`;
      break;
    }

    case 'steal_gear': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      if (target.traits.gear.removed) {
        return { state, error: 'У выбранного игрока уже нет крупного багажа.' };
      }
      const stolenValue = target.traits.gear.value;
      const trophy: BonusTrait = {
        id: uid('trophy'),
        label: 'Трофей',
        value: stolenValue,
        revealed: true,
        used: target.usedTraitAbilities.includes('gear'),
      };
      updatedPlayers = updatedPlayers.map((p) => {
        if (p.id === target.id) {
          return {
            ...p,
            traits: {
              ...p.traits,
              gear: { ...p.traits.gear, removed: true, revealed: true },
            },
          };
        }
        if (p.id === playerId) {
          return {
            ...p,
            bonusTraits: [...p.bonusTraits, trophy],
          };
        }
        return p;
      });
      logText = `${player.name} экспроприировал крупный багаж у ${target.name} («${stolenValue}»)!`;
      break;
    }

    case 'reroll_profession': {
      const newProf = formatRolledTrait('profession', shuffle(pool.traits.profession)[0]);
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === playerId
          ? {
              ...p,
              traits: {
                ...p.traits,
                profession: { ...p.traits.profession, value: newProf, removed: false },
              },
            }
          : p
      );
      logText = `${player.name} применил «${card.title}» и сменил профессию.`;
      break;
    }

    case 'reroll_target_trait': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target || !category) {
        return { state, error: 'Выберите игрока и характеристику для переролла.' };
      }
      if (target.traits[category].removed) {
        return { state, error: 'Эта характеристика удалена или отключена.' };
      }
      const catPool = pool.traits[category];
      const candidates = catPool.filter((v) => v !== target.traits[category].value);
      const picked = shuffle(candidates.length > 0 ? candidates : catPool)[0];
      const nextVal = formatRolledTrait(category, picked);
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                [category]: { ...p.traits[category], value: nextVal },
              },
            }
          : p
      );
      logText = `${player.name} перероллил «${TRAIT_LABELS[category]}» у игрока ${target.name}!`;
      break;
    }

    case 'reroll_all_health': {
      const healthPool = pool.traits.health;
      updatedPlayers = updatedPlayers.map((p) => {
        if (!p.alive || p.traits.health.removed) return p;
        const picked = formatRolledTrait('health', shuffle(healthPool)[0]);
        return {
          ...p,
          traits: {
            ...p.traits,
            health: { ...p.traits.health, value: picked },
          },
        };
      });
      logText = `${player.name} запустил «${card.title}» — здоровье всех живых игроков переброшено!`;
      break;
    }

    case 'force_reveal': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target || !category) {
        return { state, error: 'Выберите игрока и скрытую характеристику.' };
      }
      if (target.traits[category].removed || target.traits[category].revealed) {
        return { state, error: 'Эта характеристика уже вскрыта или удалена.' };
      }
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                [category]: { ...p.traits[category], revealed: true },
              },
            }
          : p
      );
      logText = `${player.name} заставил ${target.name} вскрыть «${TRAIT_LABELS[category]}»: ${target.traits[category].value}`;
      break;
    }

    case 'double_vote': {
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === playerId ? { ...p, voteWeight: p.voteWeight + 1 } : p
      );
      logText = `${player.name} активировал «${card.title}» (+1 к весу голоса)!`;
      break;
    }

    case 'silence_vote': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id ? { ...p, voteWeight: 0 } : p
      );
      logText = `${player.name} применил «${card.title}» — ${target.name} лишён права голоса в этом раунде!`;
      break;
    }

    case 'immunity': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target) return { state, error: 'Выберите живого игрока.' };
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id ? { ...p, hasImmunity: true } : p
      );
      logText = `${player.name} дал неприкосновенность игроку ${target.name} в этом раунде!`;
      break;
    }

    case 'banish_add_kick': {
      const roundIdx = Math.max(0, state.round - 1);
      updatedKicks = [...state.kicksPerRound];
      while (updatedKicks.length <= roundIdx) updatedKicks.push(0);
      updatedKicks[roundIdx] = Math.max(1, updatedKicks[roundIdx] + 1);
      updatedWitchHunt = true;
      isAnonymousLog = true;
      logText = `🔥 Кто-то тайно запустил «${card.title}» — в этом раунде изгоняется на 1 игрока больше (${updatedKicks[roundIdx]}) и нельзя уйти от изгнания!`;
      break;
    }

    case 'skip_round_kick': {
      const roundIdx = Math.max(0, state.round - 1);
      updatedKicks = [...state.kicksPerRound];
      while (updatedKicks.length <= roundIdx) updatedKicks.push(0);
      updatedKicks[roundIdx] = 0;
      logText = `${player.name} применил «${card.title}» — изгнание в этом раунде отменено!`;
      break;
    }

    case 'reroll_luggage': {
      const newGear = shuffle(pool.traits.gear)[0];
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === playerId
          ? {
              ...p,
              traits: {
                ...p.traits,
                gear: { ...p.traits.gear, value: newGear, removed: false },
              },
            }
          : p
      );
      logText = `${player.name} применил «${card.title}» и обновил крупный багаж.`;
      break;
    }

    case 'reveal_bunker': {
      if (updatedBunker) {
        const hiddenIdx = updatedBunker.cards.findIndex((c) => !c.revealed);
        if (hiddenIdx !== -1) {
          const revealedCard = updatedBunker.cards[hiddenIdx];
          updatedBunker = applyBunkerCardEffect(
            {
              ...updatedBunker,
              cards: updatedBunker.cards.map((c, i) =>
                i === hiddenIdx ? { ...c, revealed: true } : c
              ),
            },
            revealedCard
          );
          logText = `${player.name} разведал отсек бункера: «${revealedCard.title}»!`;
        }
      }
      break;
    }

    case 'sabotage_bunker': {
      if (updatedBunker) {
        const threats = pool.bunkerFeatures.filter((f) => f.isThreat);
        const picked = shuffle(threats)[0];
        if (picked) {
          const newCard: BunkerCard = {
            id: uid('sabotage'),
            title: picked.title,
            description: picked.description,
            isThreat: true,
            revealed: true,
          };
          const okRoomIdx = updatedBunker.rooms.findIndex((r) => r.status === 'ok');
          const nextRooms =
            okRoomIdx !== -1
              ? updatedBunker.rooms.map((r, i) =>
                  i === okRoomIdx ? { ...r, status: 'damaged' as BunkerRoomStatus } : r
                )
              : updatedBunker.rooms;
          updatedBunker = adjustBunkerStats(
            applyBunkerCardEffect(
              {
                ...updatedBunker,
                rooms: nextRooms,
                cards: [...updatedBunker.cards, newCard],
              },
              newCard
            ),
            { defense: -8, morale: -6 }
          );
          logText = `${player.name} устроил диверсию в бункере: добавлена угроза «${picked.title}»${okRoomIdx !== -1 ? ` и повреждён отсек «${updatedBunker.rooms[okRoomIdx].name}»` : ''}!`;
        }
      }
      break;
    }

    case 'add_bonus_trait': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target) return { state, error: 'Выберите живого игрока.' };
      const bonusPool = Math.random() < 0.5 ? pool.traits.fact : pool.traits.pocket;
      const bonus: BonusTrait = {
        id: uid('bonus'),
        label: 'Тайный козырь',
        value: shuffle(bonusPool)[0],
        revealed: false,
      };
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id ? { ...p, bonusTraits: [...p.bonusTraits, bonus] } : p
      );
      logText = `${player.name} добавил дополнительное поле игроку ${target.name}!`;
      break;
    }

    case 'remove_trait': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target || !category) {
        return { state, error: 'Выберите игрока и характеристику для удаления.' };
      }
      if (category === 'biology' || category === 'physiology' || category === 'health') {
        return { state, error: 'Биологию, физиологию и здоровье нельзя удалить шредером.' };
      }
      if (target.traits[category].removed) {
        return { state, error: 'Эта характеристика уже удалена.' };
      }
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                [category]: { ...p.traits[category], removed: true, revealed: true },
              },
            }
          : p
      );
      logText = `${player.name} пропустил через шредер «${TRAIT_LABELS[category]}» у игрока ${target.name}!`;
      break;
    }

    case 'clone_trait': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target || !category) {
        return { state, error: 'Выберите другого игрока и вскрытую характеристику.' };
      }
      const targetTrait = target.traits[category];
      if (!targetTrait.revealed || targetTrait.removed) {
        return { state, error: 'Можно копировать только уже вскрытую и не удалённую характеристику.' };
      }
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === playerId
          ? {
              ...p,
              traits: {
                ...p.traits,
                [category]: {
                  ...p.traits[category],
                  value: targetTrait.value,
                  removed: false,
                },
              },
            }
          : p
      );
      logText = `${player.name} скопировал «${TRAIT_LABELS[category]}» у ${target.name} («${targetTrait.value}»)!`;
      break;
    }

    case 'cursed_truth': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      const hiddenCats = shuffle(
        TRAIT_ORDER.filter((cat) => !target.traits[cat].revealed && !target.traits[cat].removed)
      ).slice(0, 2);
      const kompromatPool = [...pool.traits.fact, ...pool.traits.extra];
      const kompromat: BonusTrait = {
        id: uid('komp'),
        label: 'Компромат (18+)',
        value: shuffle(kompromatPool)[0],
        revealed: true,
      };
      updatedPlayers = updatedPlayers.map((p) => {
        if (p.id !== target.id) return p;
        const nextTraits = { ...p.traits };
        for (const cat of hiddenCats) {
          nextTraits[cat] = { ...nextTraits[cat], revealed: true };
        }
        return {
          ...p,
          traits: nextTraits,
          bonusTraits: [...p.bonusTraits, kompromat],
        };
      });
      const revealedNames = hiddenCats.map((c) => TRAIT_LABELS[c]).join(', ') || 'нет скрытых карт';
      logText = `${player.name} влил «${card.title}» в ${target.name}: вскрыто (${revealedNames}) + добавлен компромат «${kompromat.value}»!`;
      break;
    }

    case 'russian_roulette': {
      const lucky = Math.random() < 0.5;
      if (lucky) {
        updatedPlayers = updatedPlayers.map((p) =>
          p.id === playerId ? { ...p, hasImmunity: true } : p
        );
        logText = `${player.name} крутанул барабан «Русской рулетки» — ЩЕЛЧОК! Получена неприкосновенность на раунд!`;
      } else {
        const nextHealth = safeHarmHealth(player);
        updatedPlayers = updatedPlayers.map((p) =>
          p.id === playerId
            ? {
                ...p,
                traits: {
                  ...p.traits,
                  health: { ...p.traits.health, value: nextHealth, revealed: true },
                },
              }
            : p
        );
        logText = `${player.name} крутанул барабан «Русской рулетки» — ВЫСТРЕЛ! Здоровье: ${nextHealth}`;
      }
      break;
    }

    case 'bribe_bunker': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      updatedPlayers = updatedPlayers.map((p) => {
        if (p.id === target.id) return { ...p, voteWeight: 0 };
        if (p.id === playerId) return { ...p, voteWeight: p.voteWeight + 1 };
        return p;
      });
      logText = `${player.name} провернул «${card.title}»: ${target.name} лишён голоса, а вес голоса ${player.name} вырос на +1!`;
      break;
    }

    case 'truth_or_dare': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      const hiddenCats = TRAIT_ORDER.filter(
        (cat) => !target.traits[cat].revealed && !target.traits[cat].removed
      );
      if (hiddenCats.length > 0) {
        const picked = shuffle(hiddenCats)[0];
        updatedPlayers = updatedPlayers.map((p) =>
          p.id === target.id
            ? {
                ...p,
                traits: {
                  ...p.traits,
                  [picked]: { ...p.traits[picked], revealed: true },
                },
              }
            : p
        );
        logText = `${player.name} запустил «${card.title}» на ${target.name}: вскрыта «${TRAIT_LABELS[picked]}» (${target.traits[picked].value})!`;
      } else {
        updatedPlayers = updatedPlayers.map((p) =>
          p.id === target.id ? { ...p, voteWeight: 0 } : p
        );
        logText = `${player.name} запустил «${card.title}» на ${target.name}: скрытых карт нет — ${target.name} лишён голоса в этом раунде!`;
      }
      break;
    }

    case 'dark_deal': {
      const nextHealth = safeHarmHealth(player);
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === playerId
          ? {
              ...p,
              voteWeight: p.voteWeight + 1,
              traits: {
                ...p.traits,
                health: { ...p.traits.health, value: nextHealth, revealed: true },
              },
            }
          : p
      );
      logText = `${player.name} заключил «${card.title}»: вес голоса +1, но здоровье пострадало (${nextHealth})!`;
      break;
    }

    case 'organ_harvest': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      const nextTargetHealth = applyHarmToHealth(target.traits.health.value);
      updatedPlayers = updatedPlayers.map((p) => {
        if (p.id === playerId) {
          return {
            ...p,
            traits: {
              ...p.traits,
              health: { ...p.traits.health, value: 'Полностью здоров' },
            },
          };
        }
        if (p.id === target.id) {
          return {
            ...p,
            traits: {
              ...p.traits,
              health: { ...p.traits.health, value: nextTargetHealth },
            },
          };
        }
        return p;
      });
      const selfHealthNote = player.traits.health.revealed ? 'полностью здоров' : 'подлечился';
      const targetHealthNote = target.traits.health.revealed ? ` (${nextTargetHealth})` : '';
      logText = `${player.name} провернул «${card.title}» с ${target.name}: ${player.name} ${selfHealthNote}, а у ${target.name} осложнение${targetHealthNote}!`;
      break;
    }

    case 'expand_bunker': {
      if (!updatedBunker) return { state, error: 'Бункер не найден.' };
      updatedBunker = {
        ...updatedBunker,
        capacity: updatedBunker.capacity + 1,
      };
      logText = `${player.name} применил «${card.title}»: вместимость бункера увеличена до ${updatedBunker.capacity} мест!`;
      break;
    }

    case 'shrink_bunker': {
      if (!updatedBunker) return { state, error: 'Бункер не найден.' };
      updatedBunker = {
        ...updatedBunker,
        capacity: Math.max(1, updatedBunker.capacity - 1),
      };
      logText = `${player.name} применил «${card.title}»: вместимость бункера сократилась до ${updatedBunker.capacity} мест!`;
      break;
    }

    case 'revive_exiled': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && !p.alive
      );
      if (!target) return { state, error: 'Выберите выбывшего игрока для возвращения в бункер.' };
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? { ...p, alive: true, hasImmunity: false, voteWeight: 1 }
          : p
      );
      logText = `${player.name} объявил «${card.title}» — ${target.name} возвращается обратно в бункер!`;
      break;
    }

    case 'masterball': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      const revealedBonus = target.bonusTraits.find((bt) => bt.revealed);
      if (category && target.traits[category]?.revealed && !target.traits[category].removed) {
        const copiedVal = target.traits[category].value;
        updatedPlayers = updatedPlayers.map((p) =>
          p.id === playerId
            ? {
                ...p,
                traits: {
                  ...p.traits,
                  [category]: {
                    ...p.traits[category],
                    value: copiedVal,
                    removed: false,
                  },
                },
              }
            : p
        );
        logText = `${player.name} бросил Мастербол и поймал «${TRAIT_LABELS[category]}» у ${target.name}: ${copiedVal}!`;
      } else if (revealedBonus) {
        const trophy: BonusTrait = {
          id: uid('mb'),
          label: `Трофей Мастербола (${revealedBonus.label})`,
          value: revealedBonus.value,
          revealed: true,
          used: Boolean(revealedBonus.used || target.usedBonusAbilities?.includes(revealedBonus.id)),
        };
        updatedPlayers = updatedPlayers.map((p) =>
          p.id === playerId
            ? { ...p, bonusTraits: [...p.bonusTraits, trophy] }
            : p
        );
        logText = `${player.name} бросил Мастербол и переманил у ${target.name}: «${revealedBonus.value}»!`;
      } else {
        return {
          state,
          error: 'У цели нет вскрытой выбранной характеристики или вскрытого бонуса.',
        };
      }
      break;
    }

    case 'rare_candy': {
      const actor = updatedPlayers.find((p) => p.id === playerId) ?? player;
      const evo = applyEvolution(actor);
      updatedPlayers = updatedPlayers.map((p) => (p.id === playerId ? evo.player : p));
      logText = `${player.name} использовал «${card.title}»: ${evo.summary}`;
      break;
    }

    case 'pokecenter': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target) return { state, error: 'Выберите живого игрока.' };
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                health: { ...p.traits.health, value: 'Полностью здоров' },
              },
            }
          : p
      );
      logText = `${player.name} отправил ${target.name} в «${card.title}» — здоровье полностью восстановлено!`;
      break;
    }

    case 'team_rocket': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      const hadPocket = !target.traits.pocket.removed;
      const stolenValue = target.traits.pocket.value;
      updatedPlayers = updatedPlayers.map((p) => {
        if (p.id === target.id) {
          return {
            ...p,
            voteWeight: 0,
            traits: {
              ...p.traits,
              pocket: {
                ...p.traits.pocket,
                value: hadPocket ? 'Украдено Командой R' : p.traits.pocket.value,
                revealed: true,
              },
            },
          };
        }
        if (p.id === playerId && hadPocket) {
          const trophy: BonusTrait = {
            id: uid('tr'),
            label: 'Трофей Команды R',
            value: stolenValue,
            revealed: true,
            used: target.usedTraitAbilities.includes('pocket'),
          };
          return { ...p, bonusTraits: [...p.bonusTraits, trophy] };
        }
        return p;
      });
      logText = hadPocket
        ? `${player.name} устроил «${card.title}»: украл «${stolenValue}» у ${target.name} и заглушил его голос!`
        : `${player.name} устроил «${card.title}» против ${target.name} и заглушил его голос!`;
      break;
    }

    case 'fate_coin': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      const heads = Math.random() < 0.5;
      const victim = heads ? target : player;
      const nextHealth = applyHarmToHealth(victim.traits.health.value);
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === victim.id
          ? {
              ...p,
              voteWeight: 0,
              traits: {
                ...p.traits,
                health: { ...p.traits.health, value: nextHealth, revealed: true },
              },
            }
          : p
      );
      logText = heads
        ? `${player.name} бросил «${card.title}» — ОРЁЛ! ${target.name} ранен (${nextHealth}) и теряет голос!`
        : `${player.name} бросил «${card.title}» — РЕШКА! Монетка подвела: ${player.name} ранен (${nextHealth}) и теряет голос!`;
      break;
    }

    case 'bone_saw': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target) return { state, error: 'Выберите живого игрока.' };
      const curHealth = target.traits.health.value;
      const nextHealth =
        curHealth.includes('Тяжёлая стадия') || curHealth.includes('Средняя стадия') || curHealth.includes('Критическое')
          ? curHealth
              .replace(/\s*\(Критическое состояние\)/g, '')
              .replace('Тяжёлая стадия', 'Лёгкая стадия')
              .replace('Средняя стадия', 'Лёгкая стадия')
          : 'Полностью здоров';
      const phys = target.traits.physiology.value;
      const nextPhys = phys.includes('Ампутирована конечность')
        ? phys
        : `${phys} (Ампутирована конечность костяной пилой)`;
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                health: { ...p.traits.health, value: nextHealth },
                physiology: { ...p.traits.physiology, value: nextPhys, revealed: true },
              },
            }
          : p
      );
      const sawHealthNote = target.traits.health.revealed ? ` (${nextHealth})` : '';
      logText = `${player.name} применил «${card.title}» на ${target.name}: болезнь отступила${sawHealthNote}, но конечность ампутирована!`;
      break;
    }

    case 'ritual_circle': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target) return { state, error: 'Выберите живого игрока.' };
      const aged = ageBiologyValue(player.traits.biology.value, 20);
      updatedPlayers = updatedPlayers.map((p) => {
        if (p.id === playerId) {
          return {
            ...p,
            voteWeight: p.voteWeight + 1,
            traits: {
              ...p.traits,
              biology: p.traits.biology.removed
                ? p.traits.biology
                : { ...p.traits.biology, value: aged.nextBio },
            },
          };
        }
        if (p.id === target.id && target.id !== playerId) {
          return {
            ...p,
            traits: {
              ...p.traits,
              health: {
                ...p.traits.health,
                value: applyHarmToHealth(p.traits.health.value),
              },
            },
          };
        }
        return p;
      });
      const bioRevealNote = player.traits.biology.revealed ? ` (${aged.ageLabel} лет)` : '';
      logText =
        target.id !== playerId
          ? `${player.name} начертил «${card.title}»: постарел${bioRevealNote} ради +1 к голосу и проклял ${target.name}!`
          : `${player.name} начертил «${card.title}»: постарел${bioRevealNote} ради +1 к весу голоса!`;
      break;
    }

    case 'enlightenment_tome': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      const notes: string[] = [];
      if (updatedBunker) {
        const hiddenIdx = updatedBunker.cards.findIndex((c) => !c.revealed);
        if (hiddenIdx !== -1) {
          const revealedCard = updatedBunker.cards[hiddenIdx];
          updatedBunker = applyBunkerCardEffect(
            {
              ...updatedBunker,
              cards: updatedBunker.cards.map((c, i) =>
                i === hiddenIdx ? { ...c, revealed: true } : c
              ),
            },
            revealedCard
          );
          notes.push(`бункер: «${revealedCard.title}»`);
        }
      }
      const hiddenCats = TRAIT_ORDER.filter(
        (cat) => !target.traits[cat].revealed && !target.traits[cat].removed
      );
      if (hiddenCats.length > 0) {
        const picked = shuffle(hiddenCats)[0];
        updatedPlayers = updatedPlayers.map((p) =>
          p.id === target.id
            ? {
                ...p,
                traits: {
                  ...p.traits,
                  [picked]: { ...p.traits[picked], revealed: true },
                },
              }
            : p
        );
        notes.push(`${target.name} (${TRAIT_LABELS[picked]}): ${target.traits[picked].value}`);
      }
      if (notes.length === 0) {
        return { state, error: 'И карты бункера, и характеристики цели уже вскрыты.' };
      }
      logText = `${player.name} открыл «${card.title}» -> ${notes.join('; ')}.`;
      break;
    }

    case 'uno_reverse': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      updatedPlayers = updatedPlayers.map((p) => {
        if (p.id === playerId) {
          return {
            ...p,
            hasImmunity: true,
            voteWeight: Math.max(1, p.voteWeight),
          };
        }
        if (p.id === target.id) {
          return {
            ...p,
            hasImmunity: false,
            voteWeight: 0,
          };
        }
        return p;
      });
      logText = `${player.name} швырнул «${card.title}» в ${target.name} — получил иммунитет, а цель лишена голоса!`;
      break;
    }

    case 'drag_on_exile': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === playerId ? { ...p, dragTargetId: target.id } : p
      );
      logText = `${player.name} затаился («${card.title}»): если его изгонят в этом раунде, ${target.name} может улететь следом!`;
      break;
    }

    case 'triple_flip': {
      updatedPlayers = updatedPlayers.map((p) => {
        if (p.id === playerId) {
          return { ...p, hasImmunity: true };
        }
        if (p.dragTargetId === playerId) {
          return { ...p, dragTargetId: undefined };
        }
        return p;
      });
      logText = `${player.name} крутанул «${card.title}» — получил неприкосновенность и сбросил чужие захваты!`;
      break;
    }

    case 'dump_ballast': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      const ballastChoices = [
        'Долг по микрокредиту на 400%',
        'Чемодан бесполезного хлама (балласт)',
        'Мёртвый хомяк в трехлитровой банке (обуза)',
        'Громкий сломанный будильник без кнопки выкл.',
      ];
      const ballastVal = shuffle(ballastChoices)[0];
      const ballast: BonusTrait = {
        id: uid('ballast'),
        label: 'Подброшенный балласт',
        value: ballastVal,
        revealed: true,
      };
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id ? { ...p, bonusTraits: [...p.bonusTraits, ballast] } : p
      );
      logText = `${player.name} подбросил балласт игроку ${target.name}: «${ballastVal}»!`;
      break;
    }
  }

  let next = addSystemChat(
    {
      ...state,
      players: updatedPlayers,
      bunker: updatedBunker,
      kicksPerRound: updatedKicks,
      witchHuntActive: updatedWitchHunt,
    },
    logText
  );
  next = checkLightKiraExposure(next, playerId);
  next = maybeAddBotChat(next, 'ability', isAnonymousLog ? {} : { actorId: playerId });
  return { state: next };
}

const POKEMON_EVOLUTIONS: Array<{ match: string; evolved: string }> = [
  { match: 'мэджикарп', evolved: 'Гярадос (Ярость морского дракона: атака цели)' },
  { match: 'пикачу', evolved: 'Райчу (Мега-разряд: лишает цели голоса)' },
  { match: 'сквиртл', evolved: 'Бластойз (Панцирь-щит: защита от изгнания)' },
  { match: 'гастли', evolved: 'Генгар (Теневая разведка: вскрывает карту цели)' },
  { match: 'бульбазавр', evolved: 'Венузавр (Лианы и споры: чинит угрозу бункера)' },
  { match: 'чармандер', evolved: 'Чаризард (Дыхание дракона: наносит ранение цели)' },
];

const EEVEE_EVOLUTIONS = [
  'Вапореон (Водный барьер: защита от изгнания)',
  'Джолтеон (Молниеносный разряд: лишает цели голоса)',
  'Флареон (Огненный шквал: наносит ранение цели)',
  'Умбреон (Лунный взгляд: вскрывает карту цели)',
];

function applyEvolution(
  player: Player,
  bonusId?: string
): { player: Player; summary: string } {
  const targetBonus = bonusId
    ? player.bonusTraits.find((b) => b.id === bonusId)
    : player.bonusTraits.find((b) => {
        const lower = b.value.toLowerCase();
        return (
          b.label.toLowerCase().includes('покемон') ||
          lower.includes('иви') ||
          POKEMON_EVOLUTIONS.some((e) => lower.includes(e.match))
        );
      });

  if (targetBonus) {
    const lower = targetBonus.value.toLowerCase();
    let evolvedValue: string | null = null;
    if (lower.includes('иви')) {
      evolvedValue = shuffle(EEVEE_EVOLUTIONS)[0];
    } else {
      const found = POKEMON_EVOLUTIONS.find((e) => lower.includes(e.match));
      if (found) evolvedValue = found.evolved;
    }
    if (evolvedValue) {
      return {
        player: {
          ...player,
          bonusTraits: player.bonusTraits.map((b) =>
            b.id === targetBonus.id ? { ...b, value: evolvedValue!, revealed: true } : b
          ),
        },
        summary: `${targetBonus.value} эволюционировал в «${evolvedValue}»!`,
      };
    }
  }

  // Fallback: upgrade profession tier or heal health
  const prof = player.traits.profession;
  if (!prof.removed) {
    for (let i = 0; i < EXPERTISE_LEVELS.length - 1; i++) {
      const curTier = EXPERTISE_LEVELS[i];
      if (prof.value.includes(`(${curTier})`)) {
        const nextProf = prof.value.replace(`(${curTier})`, `(${EXPERTISE_LEVELS[i + 1]})`);
        return {
          player: {
            ...player,
            traits: { ...player.traits, profession: { ...prof, value: nextProf } },
          },
          summary: `навык профессии повышен: ${nextProf}!`,
        };
      }
    }
  }

  const healed = applyHealToHealth(player.traits.health.value);
  if (healed) {
    return {
      player: {
        ...player,
        traits: { ...player.traits, health: { ...player.traits.health, value: healed } },
      },
      summary: `жизненные силы пробудились -> ${healed}!`,
    };
  }

  return {
    player: { ...player, voteWeight: player.voteWeight + 1 },
    summary: 'уверенность выросла (+1 к весу голоса в раунде)!',
  };
}

export function useTraitAbility(
  state: GameState,
  playerId: string,
  category: TraitCategory,
  targetPlayerId?: string,
  targetCategory?: TraitCategory
): { state: GameState; error?: string } {
  if (state.phase === 'lobby' || state.phase === 'game_over') {
    return { state, error: 'Способности можно применять только во время игры.' };
  }

  const player = state.players.find((p) => p.id === playerId);
  if (!player || !player.alive) {
    return { state, error: 'Выбывший игрок не может применять способности.' };
  }

  if (player.usedTraitAbilities.includes(category)) {
    return { state, error: 'Способность этого слота уже использована.' };
  }

  const trait = player.traits[category];
  if (trait.removed) {
    return { state, error: 'Эта характеристика удалена или отключена.' };
  }
  const ability = getTraitAbility(category, trait.value);
  if (!ability) {
    return { state, error: 'У этой характеристики нет активной способности.' };
  }

  const updatedPlayers = state.players.map((p) =>
    p.id === playerId
      ? {
          ...p,
          usedTraitAbilities: [...p.usedTraitAbilities, category],
          traits: {
            ...p.traits,
            [category]: { ...p.traits[category], revealed: true },
          },
        }
      : p
  );

  return executeAbilityEffect(
    state,
    updatedPlayers,
    player,
    ability,
    trait.value,
    undefined,
    targetPlayerId,
    targetCategory
  );
}

export function useBonusTraitAbility(
  state: GameState,
  playerId: string,
  bonusId: string,
  targetPlayerId?: string,
  targetCategory?: TraitCategory
): { state: GameState; error?: string } {
  if (state.phase === 'lobby' || state.phase === 'game_over') {
    return { state, error: 'Способности можно применять только во время игры.' };
  }

  const player = state.players.find((p) => p.id === playerId);
  if (!player || !player.alive) {
    return { state, error: 'Выбывший игрок не может применять способности.' };
  }

  const bonus = player.bonusTraits.find((b) => b.id === bonusId);
  if (!bonus) {
    return { state, error: 'Дополнительное поле не найдено.' };
  }

  if (bonus.used || player.usedBonusAbilities?.includes(bonusId)) {
    return { state, error: 'Способность этой бонусной карты уже использована.' };
  }

  const ability = getBonusTraitAbility(bonus.label, bonus.value);
  if (!ability) {
    return { state, error: 'У этой карточки нет активной способности.' };
  }

  const updatedPlayers = state.players.map((p) =>
    p.id === playerId
      ? {
          ...p,
          usedBonusAbilities: [...(p.usedBonusAbilities ?? []), bonusId],
          bonusTraits: p.bonusTraits.map((b) =>
            b.id === bonusId ? { ...b, revealed: true, used: true } : b
          ),
        }
      : p
  );

  return executeAbilityEffect(
    state,
    updatedPlayers,
    player,
    ability,
    bonus.value,
    bonusId,
    targetPlayerId,
    targetCategory
  );
}

function executeAbilityEffect(
  state: GameState,
  initialPlayers: Player[],
  player: Player,
  ability: TraitAbilityInfo,
  sourceLabel: string,
  sourceBonusId?: string,
  targetPlayerId?: string,
  targetCategory?: TraitCategory
): { state: GameState; error?: string } {
  const playerId = player.id;
  const trait = { value: sourceLabel };
  let updatedPlayers = initialPlayers;
  let updatedBunker = state.bunker;
  let logText = `${player.name} применил способность «${ability.title}».`;
  const pool = mergeStatePool(state);

  switch (ability.kind) {
    case 'heal': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target) return { state, error: 'Выберите живого игрока для лечения.' };
      const healedHealth = applyHealToHealth(target.traits.health.value);
      if (!healedHealth) {
        return { state, error: `${target.name} уже полностью здоров — лечение не требуется.` };
      }
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                health: {
                  ...p.traits.health,
                  value: healedHealth,
                },
              },
            }
          : p
      );
      logText = `${player.name} («${trait.value}») подлечил игрока ${target.name}${healthChangeSuffix(target, healedHealth)}!`;
      break;
    }

    case 'harm': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      const nextHealth = safeHarmHealth(target);
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                health: { ...p.traits.health, value: nextHealth },
              },
            }
          : p
      );
      logText = `${player.name} применил «${trait.value}» против ${target.name}${healthChangeSuffix(target, nextHealth)}!`;
      break;
    }

    case 'infect': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      let nextHealth: string;
      if (isHealthyStatus(target.traits.health.value)) {
        const diseases = pool.traits.health.filter((h) => !isHealthyStatus(h));
        const pickedDisease = shuffle(diseases)[0] ?? 'Острая инфекция';
        nextHealth = `${pickedDisease} [Лёгкая стадия]`;
      } else {
        nextHealth = safeHarmHealth(target);
      }
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                health: { ...p.traits.health, value: nextHealth },
              },
            }
          : p
      );
      logText = `${player.name} («${trait.value}») заразил ${target.name}${healthChangeSuffix(target, nextHealth)}!`;
      break;
    }

    case 'repair_bunker': {
      if (!updatedBunker) return { state, error: 'Бункер не найден.' };
      const threat = updatedBunker.cards.find((c) => c.revealed && c.isThreat);
      const brokenRoom = updatedBunker.rooms.find((r) => r.status !== 'ok');
      if (!threat && !brokenRoom) {
        return { state, error: 'Сейчас нет открытых угроз или повреждённых отсеков для ремонта.' };
      }
      const nextCards = threat
        ? updatedBunker.cards.map((c) =>
            c.id === threat.id
              ? { ...c, isThreat: false, title: `Устранено: ${c.title}` }
              : c
          )
        : updatedBunker.cards;
      const nextRooms = brokenRoom
        ? updatedBunker.rooms.map((r) =>
            r.id === brokenRoom.id ? { ...r, status: 'ok' as BunkerRoomStatus } : r
          )
        : updatedBunker.rooms;
      updatedBunker = adjustBunkerStats(
        { ...updatedBunker, cards: nextCards, rooms: nextRooms },
        {
          energy: brokenRoom ? 10 : 6,
          defense: (threat ? 12 : 0) + (brokenRoom ? 8 : 0),
          morale: threat ? 6 : 4,
        }
      );
      const parts: string[] = [];
      if (threat) parts.push(`устранена угроза «${threat.title}»`);
      if (brokenRoom) parts.push(`восстановлен отсек «${brokenRoom.name}»`);
      logText = `${player.name} («${trait.value}») провёл ремонт: ${parts.join(' и ')}!`;
      break;
    }

    case 'reveal_bunker': {
      if (!updatedBunker) return { state, error: 'Бункер не найден.' };
      const hiddenIdx = updatedBunker.cards.findIndex((c) => !c.revealed);
      if (hiddenIdx === -1) {
        return { state, error: 'Все карты бункера уже открыты.' };
      }
      const revealedCard = updatedBunker.cards[hiddenIdx];
      updatedBunker = applyBunkerCardEffect(
        {
          ...updatedBunker,
          cards: updatedBunker.cards.map((c, i) =>
            i === hiddenIdx ? { ...c, revealed: true } : c
          ),
        },
        revealedCard
      );
      logText = `${player.name} («${trait.value}») открыл отсек бункера: «${revealedCard.title}»!`;
      break;
    }

    case 'scout': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока для разведки.' };
      const hiddenCats = TRAIT_ORDER.filter(
        (cat) => !target.traits[cat].revealed && !target.traits[cat].removed
      );
      if (hiddenCats.length === 0) {
        return { state, error: 'У выбранного игрока уже все характеристики открыты.' };
      }
      const picked = shuffle(hiddenCats)[0];
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                [picked]: { ...p.traits[picked], revealed: true },
              },
            }
          : p
      );
      logText = `${player.name} («${trait.value}») разведал «${TRAIT_LABELS[picked]}» у ${target.name}: ${target.traits[picked].value}`;
      break;
    }

    case 'gamble_steal': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      const won = Math.random() < 0.5;
      if (won) {
        if (target.traits.pocket.removed) {
          const trophy: BonusTrait = {
            id: uid('gamble'),
            label: 'Мелочь с азарта',
            value: 'Пустая пачка и чужая зажигалка',
            revealed: true,
          };
          updatedPlayers = updatedPlayers.map((p) =>
            p.id === playerId ? { ...p, bonusTraits: [...p.bonusTraits, trophy] } : p
          );
          logText = `${player.name} («${trait.value}») рискнул, обшарил ${target.name} и забрал зажигалку!`;
        } else {
          const stolen = target.traits.pocket.value;
          const trophy: BonusTrait = {
            id: uid('gamble'),
            label: 'Добыча с азарта',
            value: stolen,
            revealed: true,
            used: target.usedTraitAbilities.includes('pocket'),
          };
          updatedPlayers = updatedPlayers.map((p) => {
            if (p.id === target.id) {
              return {
                ...p,
                traits: {
                  ...p.traits,
                  pocket: { ...p.traits.pocket, removed: true, revealed: true },
                },
              };
            }
            if (p.id === playerId) {
              return { ...p, bonusTraits: [...p.bonusTraits, trophy] };
            }
            return p;
          });
          logText = `${player.name} («${trait.value}») рискнул (50/50 — УДАЧА!) и увёл у ${target.name}: «${stolen}»!`;
        }
      } else {
        const actor = updatedPlayers.find((p) => p.id === playerId) ?? player;
        const nextHealth = safeHarmHealth(actor);
        updatedPlayers = updatedPlayers.map((p) =>
          p.id === playerId
            ? {
                ...p,
                traits: {
                  ...p.traits,
                  health: { ...p.traits.health, value: nextHealth },
                },
              }
            : p
        );
        logText = `${player.name} («${trait.value}») рискнул против ${target.name}, но ПОПАЛСЯ и получил тумаков${healthChangeSuffix(actor, nextHealth)}!`;
      }
      break;
    }

    case 'steal_pocket': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      if (target.traits.pocket.removed) {
        return { state, error: 'У выбранного игрока уже пусто в карманах.' };
      }
      const stolenPocket = target.traits.pocket.value;
      const trophy: BonusTrait = {
        id: uid('pocket'),
        label: 'Карманный трофей',
        value: stolenPocket,
        revealed: true,
        used: target.usedTraitAbilities.includes('pocket'),
      };
      updatedPlayers = updatedPlayers.map((p) => {
        if (p.id === target.id) {
          return {
            ...p,
            traits: {
              ...p.traits,
              pocket: { ...p.traits.pocket, removed: true, revealed: true },
            },
          };
        }
        if (p.id === playerId) {
          return {
            ...p,
            bonusTraits: [...p.bonusTraits, trophy],
          };
        }
        return p;
      });
      logText = `${player.name} («${trait.value}») стащил мелкий инвентарь у ${target.name}: «${stolenPocket}»!`;
      break;
    }

    case 'calm_phobia': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target) return { state, error: 'Выберите живого игрока.' };
      const phobiaLower = target.traits.phobia.value.toLowerCase();
      if (
        target.traits.phobia.removed ||
        phobiaLower.includes('нет фоби') ||
        phobiaLower.includes('нет выражен') ||
        phobiaLower.includes('нет страхов') ||
        phobiaLower.includes('успокоена')
      ) {
        return { state, error: `${target.name} не нуждается в терапии фобии.` };
      }
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                phobia: { ...p.traits.phobia, value: 'Успокоена (без фобии)' },
              },
            }
          : p
      );
      logText = `${player.name} («${trait.value}») избавил ${target.name} от фобии!`;
      break;
    }

    case 'erase_field': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target || !targetCategory) {
        return { state, error: 'Выберите игрока и характеристику для удаления.' };
      }
      if (target.traits[targetCategory].removed) {
        return { state, error: 'Эта характеристика уже удалена.' };
      }
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                [targetCategory]: { ...p.traits[targetCategory], removed: true, revealed: true },
              },
            }
          : p
      );
      logText = `${player.name} («${trait.value}») зачистил «${TRAIT_LABELS[targetCategory]}» у игрока ${target.name}!`;
      break;
    }

    case 'craft_bonus': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target) return { state, error: 'Выберите живого игрока.' };
      const craftPool = Math.random() < 0.5 ? pool.traits.pocket : pool.traits.gear;
      const crafted: BonusTrait = {
        id: uid('craft'),
        label: 'Крафт',
        value: shuffle(craftPool)[0],
        revealed: true,
      };
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id ? { ...p, bonusTraits: [...p.bonusTraits, crafted] } : p
      );
      logText = `${player.name} («${trait.value}») смастерил для ${target.name}: «${crafted.value}»!`;
      break;
    }

    case 'boost_vote': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target) return { state, error: 'Выберите живого игрока.' };
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id ? { ...p, voteWeight: p.voteWeight + 1 } : p
      );
      logText = `${player.name} («${trait.value}») усилил голос игрока ${target.name} (+1)!`;
      break;
    }

    case 'silence_vote': {
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите другого живого игрока.' };
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id ? { ...p, voteWeight: 0 } : p
      );
      logText = `${player.name} («${trait.value}») лишил ${target.name} права голоса в этом раунде!`;
      break;
    }

    case 'protect': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target) return { state, error: 'Выберите живого игрока.' };
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id ? { ...p, hasImmunity: true } : p
      );
      logText = `${player.name} («${trait.value}») обеспечил неприкосновенность игроку ${target.name} на этот раунд!`;
      break;
    }

    case 'mutate_health': {
      const target = updatedPlayers.find((p) => p.id === (targetPlayerId || playerId) && p.alive);
      if (!target) return { state, error: 'Выберите живого игрока.' };
      const nextHealth = formatRolledTrait('health', shuffle(pool.traits.health)[0]);
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? {
              ...p,
              traits: {
                ...p.traits,
                health: { ...p.traits.health, value: nextHealth },
              },
            }
          : p
      );
      logText = `${player.name} («${trait.value}») вызвал мутацию здоровья у ${target.name}${healthChangeSuffix(target, nextHealth)}!`;
      break;
    }

    case 'coin_flip': {
      const heads = Math.random() < 0.5;
      const actor = updatedPlayers.find((p) => p.id === playerId) ?? player;
      if (heads) {
        const healed = applyHealToHealth(actor.traits.health.value);
        updatedPlayers = updatedPlayers.map((p) =>
          p.id === playerId
            ? {
                ...p,
                hasImmunity: true,
                traits: healed
                  ? { ...p.traits, health: { ...p.traits.health, value: healed } }
                  : p.traits,
              }
            : p
        );
        logText = healed
          ? `${player.name} («${trait.value}») бросил монетку — ОРЁЛ! Неприкосновенность в раунде и лечение${actor.traits.health.revealed ? ` -> ${healed}` : ''}!`
          : `${player.name} («${trait.value}») бросил монетку — ОРЁЛ! Неприкосновенность на этот раунд!`;
      } else {
        const nextHealth = safeHarmHealth(actor);
        updatedPlayers = updatedPlayers.map((p) =>
          p.id === playerId
            ? {
                ...p,
                traits: {
                  ...p.traits,
                  health: { ...p.traits.health, value: nextHealth },
                },
              }
            : p
        );
        logText = `${player.name} («${trait.value}») бросил монетку — РЕШКА! Судьба отвернулась${actor.traits.health.revealed ? `: ${nextHealth}` : ' (получено ранение)'}.`;
      }
      break;
    }

    case 'evolve_self': {
      const actor = updatedPlayers.find((p) => p.id === playerId) ?? player;
      const evo = applyEvolution(actor, sourceBonusId);
      updatedPlayers = updatedPlayers.map((p) => (p.id === playerId ? evo.player : p));
      logText = `${player.name} («${trait.value}») активировал эволюцию: ${evo.summary}`;
      break;
    }

    case 'death_note': {
      if (
        player.name === 'Бот Лайт' ||
        player.name === 'Бот Кира ★' ||
        player.kiraTransformed
      ) {
        return { state, error: 'Лайт/Кира не использует Тетрадь смерти напрямую.' };
      }
      const target = updatedPlayers.find(
        (p) => p.id === targetPlayerId && p.id !== playerId && p.alive
      );
      if (!target) return { state, error: 'Выберите живого игрока.' };
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === target.id
          ? { ...p, alive: false, hasImmunity: false, voteWeight: 1, dragTargetId: undefined }
          : p
      );
      logText = `📓 ${player.name} открывает «Тетрадь смерти» и записывает имя ${target.name} — у цели останавливается сердце!`;
      break;
    }

    case 'portal_escape': {
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === playerId
          ? {
              ...p,
              alive: false,
              escapedVictory: true,
              hasImmunity: false,
              voteWeight: 1,
              dragTargetId: undefined,
            }
          : p
      );
      logText = `🌀 ${player.name} открывает портал и сбегает в другую реальность (авто-победа ★)! Игра для остальных продолжается.`;
      break;
    }

    case 'blood_communion': {
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === playerId
          ? {
              ...p,
              bloodCommunionStage: 0,
              isAmorphousMonster: false,
              traits: {
                ...p.traits,
                health: { ...p.traits.health, value: 'Полностью здоров' },
              },
            }
          : p
      );
      logText = `${player.name} восстановил здоровье: Полностью здоров!`;
      break;
    }

    case 'revive_dead': {
      const deadList = updatedPlayers.filter((p) => !p.alive && !p.escapedVictory);
      if (deadList.length === 0) {
        return { state, error: 'Нет выбывших игроков для возвращения.' };
      }
      const revived = deadList[deadList.length - 1];
      updatedPlayers = updatedPlayers.map((p) =>
        p.id === revived.id ? { ...p, alive: true, hasImmunity: false, voteWeight: 1 } : p
      );
      logText = `⚰️ ${player.name} применил «Свиток некромантии» — ${revived.name} возвращается в бункер!`;
      break;
    }
  }

function reconcileStateAfterPlayerEliminated(state: GameState): GameState {
  if (state.phase === 'lobby' || state.phase === 'game_over') return state;

  const aliveIds = new Set(state.players.filter((p) => p.alive).map((p) => p.id));
  const cleanTransfers = (state.pendingTransfers ?? []).filter(
    (o) => aliveIds.has(o.fromPlayerId) && aliveIds.has(o.toPlayerId)
  );
  let next: GameState = { ...state, pendingTransfers: cleanTransfers };

  const capacity = next.bunker?.capacity ?? 1;
  if (aliveIds.size <= capacity) {
    return proceedAfterRoundResult({ ...next, phase: 'round_result' }, true);
  }

  if (next.phase === 'reveal') {
    const curTurnId = next.turnOrder[next.currentTurnIndex];
    const skippedBefore = next.turnOrder
      .slice(0, next.currentTurnIndex)
      .filter((id) => !aliveIds.has(id)).length;
    const filteredOrder = next.turnOrder.filter((id) => aliveIds.has(id));
    let nextIndex = Math.max(0, next.currentTurnIndex - skippedBefore);
    if (curTurnId && aliveIds.has(curTurnId)) {
      const idx = filteredOrder.indexOf(curTurnId);
      if (idx >= 0) nextIndex = idx;
    }
    if (nextIndex >= filteredOrder.length) {
      return startDiscussionPhase({ ...next, turnOrder: filteredOrder, currentTurnIndex: 0 });
    }
    next = {
      ...next,
      turnOrder: filteredOrder,
      currentTurnIndex: nextIndex,
    };
  } else if (next.phase === 'voting') {
    const cleanVotes: Record<string, string> = {};
    for (const [voterId, targetId] of Object.entries(next.votes)) {
      if (!aliveIds.has(voterId)) continue;
      if (targetId !== SKIP_VOTE_ID && !aliveIds.has(targetId)) continue;
      cleanVotes[voterId] = targetId;
    }
    const cleanTied = next.tiedCandidates.filter((id) => aliveIds.has(id));
    next = { ...next, votes: cleanVotes, tiedCandidates: cleanTied };
    const aliveVoters = next.players.filter((p) => p.alive && p.voteWeight > 0);
    if (aliveVoters.length > 0 && Object.keys(cleanVotes).length >= aliveVoters.length) {
      next = resolveVotes(next);
    }
  }

  return next;
}

  let next = addSystemChat(
    { ...state, players: updatedPlayers, bunker: updatedBunker },
    logText
  );
  next = checkLightKiraExposure(next, playerId);
  if (ability.kind === 'death_note' || ability.kind === 'portal_escape') {
    next = reconcileStateAfterPlayerEliminated(next);
  }
  next = maybeAddBotChat(next, 'ability', { actorId: playerId });
  return { state: next };
}

export function hostRerollPlayerTrait(
  state: GameState,
  targetPlayerId: string,
  category: TraitCategory
): GameState {
  const target = state.players.find((p) => p.id === targetPlayerId);
  if (!target) return state;

  const pool = mergeStatePool(state).traits[category];
  const currentVal = target.traits[category].value;
  const candidates = pool.filter((v) => v !== currentVal);
  const pickedRaw = shuffle(candidates.length > 0 ? candidates : pool)[0];
  const nextVal = formatRolledTrait(category, pickedRaw);

  const updatedPlayers = state.players.map((p) =>
    p.id === targetPlayerId
      ? {
          ...p,
          traits: {
            ...p.traits,
            [category]: { ...p.traits[category], value: nextVal },
          },
        }
      : p
  );

  return addSystemChat(
    { ...state, players: updatedPlayers },
    `Хост перероллил слот «${TRAIT_LABELS[category]}» у игрока ${target.name}.`
  );
}

export function hostUpdatePlayerTrait(
  state: GameState,
  targetPlayerId: string,
  category: TraitCategory,
  newValue: string,
  revealed?: boolean
): GameState {
  const target = state.players.find((p) => p.id === targetPlayerId);
  if (!target) return state;

  const clean = newValue.trim();
  const updatedPlayers = state.players.map((p) =>
    p.id === targetPlayerId
      ? {
          ...p,
          traits: {
            ...p.traits,
            [category]: {
              ...p.traits[category],
              value: clean || p.traits[category].value,
              revealed: revealed !== undefined ? revealed : p.traits[category].revealed,
            },
          },
        }
      : p
  );

  return addSystemChat(
    { ...state, players: updatedPlayers },
    `Хост обновил слот «${TRAIT_LABELS[category]}» у игрока ${target.name}.`
  );
}

export function hostRerollBonusTrait(
  state: GameState,
  targetPlayerId: string,
  bonusId: string
): GameState {
  const target = state.players.find((p) => p.id === targetPlayerId);
  if (!target) return state;
  const bonus = target.bonusTraits.find((b) => b.id === bonusId);
  if (!bonus) return state;

  const customDef = state.settings.customFields.find((cf) => cf.label === bonus.label);
  const packPool = mergeStatePool(state);
  const pool =
    customDef && customDef.pool.length > 0
      ? customDef.pool
      : [...packPool.traits.fact, ...packPool.traits.pocket];
  const candidates = pool.filter((v) => v !== bonus.value);
  const nextVal = shuffle(candidates.length > 0 ? candidates : pool)[0] ?? bonus.value;

  const updatedPlayers = state.players.map((p) =>
    p.id === targetPlayerId
      ? {
          ...p,
          bonusTraits: p.bonusTraits.map((b) =>
            b.id === bonusId ? { ...b, value: nextVal } : b
          ),
        }
      : p
  );

  return addSystemChat(
    { ...state, players: updatedPlayers },
    `Хост перероллил доп. поле «${bonus.label}» у игрока ${target.name}.`
  );
}

export function hostUpdateBonusTrait(
  state: GameState,
  targetPlayerId: string,
  bonusId: string,
  newValue: string,
  revealed?: boolean
): GameState {
  const target = state.players.find((p) => p.id === targetPlayerId);
  if (!target) return state;
  const bonus = target.bonusTraits.find((b) => b.id === bonusId);
  if (!bonus) return state;

  const clean = newValue.trim();
  const updatedPlayers = state.players.map((p) =>
    p.id === targetPlayerId
      ? {
          ...p,
          bonusTraits: p.bonusTraits.map((b) =>
            b.id === bonusId
              ? {
                  ...b,
                  value: clean || b.value,
                  revealed: revealed !== undefined ? revealed : b.revealed,
                }
              : b
          ),
        }
      : p
  );

  return addSystemChat(
    { ...state, players: updatedPlayers },
    `Хост обновил доп. поле «${bonus.label}» у игрока ${target.name}.`
  );
}

function executeBonusTransfer(
  state: GameState,
  fromPlayerId: string,
  bonusId: string,
  toPlayerId: string,
  acceptedByRecipient: boolean
): { state: GameState; error?: string } {
  const actor = state.players.find((p) => p.id === fromPlayerId && p.alive);
  const target = state.players.find((p) => p.id === toPlayerId && p.alive);
  if (!actor || !target) return { state, error: 'Игрок уже выбыл из игры.' };
  const bonus = actor.bonusTraits.find((b) => b.id === bonusId);
  if (!bonus) return { state, error: 'Предмет уже отсутствует у отправителя.' };

  let combinedMsg: string | null = null;
  const updatedPlayers = state.players.map((p) => {
    if (p.id === fromPlayerId) {
      return {
        ...p,
        bonusTraits: p.bonusTraits.filter((b) => b.id !== bonusId),
      };
    }
    if (p.id === toPlayerId) {
      const nextTarget: Player = {
        ...p,
        bonusTraits: [...p.bonusTraits, { ...bonus }],
      };
      const merged = combineMedallionIfReady(nextTarget);
      if (merged.combined) {
        combinedMsg = `🏅 ${target.name} собрал обе половинки медальона Древнего бога! Его здоровье теперь абсолютно и неуязвимо!`;
      }
      return merged.player;
    }
    return p;
  });

  let next = addSystemChat(
    { ...state, players: updatedPlayers },
    acceptedByRecipient
      ? `🤝 ${target.name} принял предмет «${bonus.value}» от ${actor.name}.`
      : `🤝 ${actor.name} передал предмет «${bonus.value}» игроку ${target.name}.`
  );
  if (combinedMsg) {
    next = addSystemChat(next, combinedMsg);
  }
  return { state: next };
}

function isBadTransferJunk(value: string): boolean {
  return /(проклят|гнил|одержим|паразит|шлак|труп крысы|долг|обуза|язва|зараз)/i.test(value);
}

export function transferBonusTrait(
  state: GameState,
  playerId: string,
  bonusId: string,
  targetPlayerId: string
): { state: GameState; error?: string } {
  if (state.phase === 'lobby' || state.phase === 'game_over') {
    return { state, error: 'Передавать предметы можно только во время игры.' };
  }
  const actor = state.players.find((p) => p.id === playerId && p.alive);
  if (!actor) return { state, error: 'Только живой игрок может передавать предметы.' };

  const target = state.players.find((p) => p.id === targetPlayerId && p.id !== playerId && p.alive);
  if (!target) return { state, error: 'Выберите другого живого игрока.' };

  const bonus = actor.bonusTraits.find((b) => b.id === bonusId);
  if (!bonus) return { state, error: 'Предмет не найден.' };
  if (bonus.used || actor.usedBonusAbilities?.includes(bonusId)) {
    return { state, error: 'Использованный трофей нельзя передать.' };
  }

  const existing = (state.pendingTransfers ?? []).find(
    (o) => o.fromPlayerId === playerId && o.bonusId === bonusId
  );
  if (existing) {
    return { state, error: 'Этот предмет уже предложен другому игроку и ждёт ответа.' };
  }

  if (target.isBot) {
    if (isBadTransferJunk(bonus.value)) {
      return {
        state: addSystemChat(
          state,
          `🚫 ${target.name} отказался принимать сомнительный предмет «${bonus.value}» от ${actor.name}.`
        ),
      };
    }
    return executeBonusTransfer(state, playerId, bonusId, targetPlayerId, true);
  }

  const offer: PendingTransferOffer = {
    id: `tr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    fromPlayerId: actor.id,
    fromPlayerName: actor.name,
    toPlayerId: target.id,
    toPlayerName: target.name,
    bonusId: bonus.id,
    bonusLabel: bonus.label,
    bonusValue: bonus.value,
  };

  return {
    state: {
      ...state,
      pendingTransfers: [...(state.pendingTransfers ?? []), offer],
    },
  };
}

export function respondTransferBonus(
  state: GameState,
  playerId: string,
  offerId: string,
  accept: boolean
): { state: GameState; error?: string } {
  const pending = state.pendingTransfers ?? [];
  const offer = pending.find((o) => o.id === offerId);
  if (!offer) {
    return { state, error: 'Предложение обмена уже неактуально.' };
  }

  const isRecipient = offer.toPlayerId === playerId;
  const isSenderCancel = offer.fromPlayerId === playerId && !accept;
  if (!isRecipient && !isSenderCancel) {
    return { state, error: 'Вы не можете ответить на это предложение.' };
  }

  const remaining = pending.filter((o) => o.id !== offerId);
  const cleanedState = { ...state, pendingTransfers: remaining };

  if (!accept) {
    if (isSenderCancel) {
      return { state: cleanedState };
    }
    return {
      state: addSystemChat(
        cleanedState,
        `🚫 ${offer.toPlayerName} отклонил передачу предмета от ${offer.fromPlayerName}.`
      ),
    };
  }

  return executeBonusTransfer(cleanedState, offer.fromPlayerId, offer.bonusId, offer.toPlayerId, true);
}

const DUNGEON_HELPERS: DungeonEngineHelpers = {
  safeHarmHealth,
  combineMedallionIfReady,
  addSystemChat,
};

export function chooseDungeonCombat(
  state: GameState,
  playerId: string,
  choice: DungeonCombatChoice
): { state: GameState; error?: string } {
  return submitDungeonCombatChoice(state, playerId, choice, DUNGEON_HELPERS);
}

export function forceResolveDungeonCombat(
  state: GameState
): { state: GameState; error?: string } {
  return resolveDungeonCombat(state, DUNGEON_HELPERS);
}

export function voteDungeonDistributor(
  state: GameState,
  voterId: string,
  targetPlayerId: string
): { state: GameState; error?: string } {
  return submitDistributorVote(state, voterId, targetPlayerId, DUNGEON_HELPERS);
}

export function forceResolveDungeonDistributor(
  state: GameState
): { state: GameState; error?: string } {
  return resolveDungeonDistributor(state, DUNGEON_HELPERS);
}

export function distributeDungeonLoot(
  state: GameState,
  actorId: string,
  assignments: Record<string, string>
): { state: GameState; error?: string } {
  return submitDungeonDistribution(state, actorId, assignments, DUNGEON_HELPERS);
}

export function addChatMessage(
  state: GameState,
  senderId: string,
  text: string
): GameState {
  const clean = text.trim().slice(0, 300);
  if (!clean) return state;
  const sender = state.players.find((p) => p.id === senderId);
  if (!sender) return state;

  const msg: ChatMessage = {
    id: uid('msg'),
    senderId,
    senderName: sender.name,
    text: clean,
    timestamp: Date.now(),
  };

  return {
    ...state,
    chat: [...state.chat.slice(-99), msg],
  };
}

export function getPlayerView(state: GameState, viewerId: string): PlayerView {
  const me = state.players.find((p) => p.id === viewerId) ?? null;

  const publicPlayers: PublicPlayer[] = state.players.map((p) => {
    const revealedTraits: Partial<Record<TraitCategory, string>> = {};
    const removedCategories: TraitCategory[] = [];
    let revealedCount = 0;
    for (const cat of TRAIT_ORDER) {
      if (p.traits[cat].removed) {
        removedCategories.push(cat);
        continue;
      }
      if (p.traits[cat].revealed || state.phase === 'game_over') {
        const maskBloodHealth =
          cat === 'health' &&
          p.id !== viewerId &&
          state.phase !== 'game_over' &&
          p.bloodCommunionStage !== undefined &&
          p.bloodCommunionStage < 3;
        revealedTraits[cat] = maskBloodHealth ? 'Полностью здоров' : p.traits[cat].value;
        revealedCount++;
      }
    }
    const revealedBonusTraits = p.bonusTraits
      .filter((b) => b.revealed || state.phase === 'game_over')
      .map(({ id, label, value }) => ({ id, label, value }));
    return {
      id: p.id,
      name: p.name,
      isHost: p.isHost,
      isBot: p.isBot,
      isEasterEgg: p.isEasterEgg,
      connected: p.connected,
      alive: p.alive,
      escapedVictory: p.escapedVictory,
      medallionImmunity: p.medallionImmunity,
      isAmorphousMonster: p.isAmorphousMonster,
      revealedTraits,
      revealedBonusTraits,
      removedCategories,
      revealedCount,
      revealedThisRound: p.revealedThisRound,
      hasImmunity: p.hasImmunity,
      silenced: p.voteWeight <= 0,
    };
  });

  const bunker: BunkerInfo | null = state.bunker
    ? {
        ...state.bunker,
        cards: state.bunker.cards.map((c) =>
          c.revealed || state.phase === 'game_over'
            ? c
            : {
                id: c.id,
                title: 'Скрытая карта бункера',
                description: 'Откроется в следующих раундах или картой разведки.',
                isThreat: false,
                revealed: false,
              }
        ),
      }
    : null;

  return {
    roomCode: state.roomCode,
    phase: state.phase,
    round: state.round,
    totalRounds: state.totalRounds,
    kicksThisRound: state.kicksPerRound[state.round - 1] ?? 0,
    settings: state.settings,
    me,
    players: publicPlayers,
    currentTurnPlayerId:
      state.phase === 'reveal' ? state.turnOrder[state.currentTurnIndex] ?? null : null,
    phaseEndsAt: state.phaseEndsAt,
    catastrophe: state.catastrophe,
    bunker,
    votedPlayerIds: Object.keys(state.votes),
    myVote: state.votes[viewerId] ?? null,
    tiedCandidates: state.tiedCandidates,
    witchHuntActive: state.witchHuntActive,
    noSkipVoting: state.noSkipVoting,
    lastRoundResult: state.lastRoundResult,
    chat: state.chat,
    pendingTransfers: (state.pendingTransfers ?? []).filter(
      (o) => o.fromPlayerId === viewerId || o.toPlayerId === viewerId
    ),
    dungeon: state.dungeon
      ? {
          ...state.dungeon,
          lootPool:
            state.dungeon.step === 'loot' && state.dungeon.distributorId === viewerId
              ? state.dungeon.lootPool
              : [],
          lootAssignments:
            state.phase === 'game_over' ? state.dungeon.lootAssignments : {},
        }
      : null,
  };
}

export function evaluateBunkerSurvival(
  view: Pick<PlayerView, 'catastrophe' | 'bunker' | 'players'>
): SurvivalEvaluation {
  const survivors = view.players.filter((p) => p.alive);
  if (survivors.length === 0) {
    return {
      status: 'fallen',
      title: 'Бункер пал',
      score: 0,
      resolvedThreats: [],
      unresolvedIssues: ['В бункере не осталось ни одного выжившего.'],
      summary: 'Никто не попал в убежище — поддерживать системы жизнеобеспечения некому.',
    };
  }

  const allTraitTexts: string[] = [];
  const abilityKinds = new Set<string>();

  for (const p of survivors) {
    for (const cat of TRAIT_ORDER) {
      const val = p.revealedTraits[cat];
      if (!val) continue;
      allTraitTexts.push(val.toLowerCase());
      const ab = getTraitAbility(cat, val);
      if (ab) abilityKinds.add(ab.kind);
    }
    for (const bt of p.revealedBonusTraits) {
      allTraitTexts.push(bt.value.toLowerCase());
      const bonusAb = getBonusTraitAbility(bt.label, bt.value);
      if (bonusAb) abilityKinds.add(bonusAb.kind);
    }
  }

  const bunkerText = (view.bunker?.cards ?? [])
    .filter((c) => !c.isThreat)
    .map((c) => `${c.title} ${c.description}`.toLowerCase())
    .join(' ');
  const combinedText = `${allTraitTexts.join(' ')} ${bunkerText} ${(view.bunker?.supplies ?? '').toLowerCase()}`;

  const hasMedical =
    abilityKinds.has('heal') ||
    ['хирург', 'врач', 'фельдшер', 'реаниматолог', 'медотсек', 'аптечк', 'алхимич'].some((kw) =>
      combinedText.includes(kw)
    );
  const hasTech =
    abilityKinds.has('repair_bunker') ||
    ['инженер', 'механик', 'электрик', 'сантехник', 'строитель', 'кузнец', 'артефактор', 'мастерская'].some(
      (kw) => combinedText.includes(kw)
    );
  const hasCombat =
    abilityKinds.has('harm') ||
    ['винтовк', 'арбалет', 'оружей', 'паладин', 'ведьмак', 'разведчик', 'телохранитель', 'топор'].some(
      (kw) => combinedText.includes(kw)
    );
  const hasFoodSupport = [
    'агроном',
    'повар',
    'трактирщик',
    'гидропон',
    'ферм',
    'грибниц',
    'семян',
    'охот',
  ].some((kw) => combinedText.includes(kw));

  const resolvedThreats: string[] = [];
  const unresolvedIssues: string[] = [];

  for (const card of view.bunker?.cards ?? []) {
    if (card.title.startsWith('Устранено:')) {
      resolvedThreats.push(card.title.replace(/^Устранено:\s*/, ''));
      continue;
    }
    if (card.isThreat) {
      const lowerThreat = `${card.title} ${card.description}`.toLowerCase();
      const isPestOrCreature = ['крыс', 'паук', 'пёс', 'тварь', 'голем', 'инкуб', 'мимик'].some((kw) =>
        lowerThreat.includes(kw)
      );
      const isMedicalThreat = ['плесень', 'спор', 'зараж', 'формалин', 'метанол', 'труп'].some((kw) =>
        lowerThreat.includes(kw)
      );
      const countered =
        (isPestOrCreature && (hasCombat || combinedText.includes('дезинсектор'))) ||
        (isMedicalThreat && (hasMedical || combinedText.includes('химлаборатор'))) ||
        hasTech;

      if (countered) {
        resolvedThreats.push(`${card.title} — нейтрализовано силами команды`);
      } else {
        unresolvedIssues.push(`Не устранена угроза бункера: «${card.title}»`);
      }
    } else {
      resolvedThreats.push(`Ресурс бункера: ${card.title}`);
    }
  }

  const severeSickCount = survivors.filter((p) => {
    const h = p.revealedTraits.health ?? '';
    return h.includes('Тяжёлая стадия') || h.includes('Критическое');
  }).length;
  if (severeSickCount > 0 && !hasMedical) {
    unresolvedIssues.push(`Тяжёлые недуги (${severeSickCount} чел.) без квалифицированной медпомощи`);
  } else if (hasMedical) {
    resolvedThreats.push('Медицинское обеспечение команды в норме');
  }

  if (survivors.length >= 2) {
    const hasFertile = survivors.some((p) => {
      const bio = (p.revealedTraits.biology ?? '').toLowerCase();
      return bio.includes('плодовит') || bio.includes('беременна');
    });
    if (!hasFertile) {
      unresolvedIssues.push('Среди выживших нет фертильных участников для продолжения рода');
    }
  }

  if (view.catastrophe) {
    const catLower = `${view.catastrophe.title} ${view.catastrophe.description}`.toLowerCase();
    const isBioCat = ['спор', 'чум', 'вирус', 'эпидем', 'патоген', 'грибк'].some((kw) =>
      catLower.includes(kw)
    );
    const isTechCat = ['ядерн', 'радиац', 'вспышк', 'озон', 'нанобот', 'ии', 'генератор', 'вулкан'].some(
      (kw) => catLower.includes(kw)
    );
    const isCombatCat = ['орк', 'нежит', 'дракон', 'демон', 'зомби', 'бешеного', 'маньяк', 'титан'].some(
      (kw) => catLower.includes(kw)
    );
    const catCountered =
      (isBioCat && hasMedical) ||
      (isTechCat && (hasTech || combinedText.includes('физик') || combinedText.includes('противогаз'))) ||
      (isCombatCat && hasCombat) ||
      (!isBioCat && !isTechCat && !isCombatCat && (hasTech || hasFoodSupport));

    if (catCountered) {
      resolvedThreats.push(`Команда готова к условиям катастрофы «${view.catastrophe.title}»`);
    } else {
      unresolvedIssues.push(`Уязвимость к последствиям катастрофы «${view.catastrophe.title}»`);
    }
  }

  if (!hasFoodSupport && (view.bunker?.supplies ?? '').toLowerCase().includes('дефицит')) {
    unresolvedIssues.push('Дефицит припасов без специалиста по выращиванию или готовке');
  }

  let statBonus = 0;
  if (view.bunker) {
    const brokenRooms = view.bunker.rooms.filter((r) => r.status !== 'ok');
    if (brokenRooms.length > 0) {
      unresolvedIssues.push(
        `Неисправные или заблокированные отсеки (${brokenRooms.length}): ${brokenRooms.map((r) => r.name).join(', ')}`
      );
    } else if (view.bunker.rooms.length > 0) {
      resolvedThreats.push('Все отсеки бункера исправны и функционируют');
    }

    const { energy, supplies, defense, morale } = view.bunker.stats;
    if (energy < 35) unresolvedIssues.push(`Критически низкий уровень энергии (${energy}%)`);
    if (supplies < 35) unresolvedIssues.push(`Критически низкий запас припасов (${supplies}%)`);
    if (defense < 35) unresolvedIssues.push(`Критически слабая оборона бункера (${defense}%)`);
    if (morale < 35) unresolvedIssues.push(`Критически низкая мораль в бункере (${morale}%)`);

    const avgStats = (energy + supplies + defense + morale) / 4;
    if (avgStats >= 65) {
      resolvedThreats.push(`Высокая устойчивость систем бункера (среднее ${Math.round(avgStats)}%)`);
    }
    statBonus = Math.round((avgStats - 55) * 0.25);
  }

  for (const s of survivors) {
    if (s.medallionImmunity) {
      resolvedThreats.push(`Целый медальон Древнего бога у ${s.name} (абсолютный иммунитет)`);
    }
    if (s.isAmorphousMonster) {
      unresolvedIssues.push(`Аморфный монстр в бункере (${s.name}) — пугает группу и не может размножаться`);
    }
  }

  const issuePenalty = survivors.length <= 2 ? 12 : 18;
  let score = 68 + Math.min(32, resolvedThreats.length * 8) + statBonus - unresolvedIssues.length * issuePenalty;
  score = Math.max(0, Math.min(100, score));

  let status: SurvivalEvaluation['status'];
  let title: string;
  let summary: string;

  if (unresolvedIssues.length === 0 || score >= 75) {
    status = 'survived';
    title = 'Бункер выстоял';
    summary =
      unresolvedIssues.length === 0
        ? 'Команда идеально дополняет друг друга: все угрозы закрыты, выживание гарантировано.'
        : 'Команда успешно справилась с ключевыми рисками и уверенно пережила изоляцию.';
  } else if (score >= 40) {
    status = 'losses';
    title = 'Выжили с потерями';
    summary =
      'Убежище протянуло до открытия дверей, но нехватка специалистов и незакрытые угрозы дорого обошлись команде.';
  } else {
    status = 'fallen';
    title = 'Бункер пал';
    summary =
      'Критические проблемы и отсутствие профильных навыков не оставили шансов пережить срок изоляции.';
  }

  return {
    status,
    title,
    score,
    resolvedThreats,
    unresolvedIssues,
    summary,
  };
}

export function runBotTurn(state: GameState): { state: GameState; acted: boolean } {
  if (state.phase === 'discussion' && state.dungeon && state.dungeon.step !== 'done') {
    return runDungeonBotTurn(state, DUNGEON_HELPERS);
  }

  if (state.phase === 'reveal') {
    const currentId = state.turnOrder[state.currentTurnIndex];
    const bot = state.players.find((p) => p.id === currentId && p.isBot && p.alive);
    if (!bot) return { state, acted: false };

    const hiddenCats = TRAIT_ORDER.filter(
      (cat) => !bot.traits[cat].revealed && !bot.traits[cat].removed
    );
    let nextState = state;
    if (hiddenCats.length > 0) {
      // Light hides pocket ('Тетрадь смерти') until all other traits are revealed
      const nonPocket =
        bot.name === 'Бот Лайт'
          ? hiddenCats.filter((c) => c !== 'pocket')
          : hiddenCats;
      const candidateCats = nonPocket.length > 0 ? nonPocket : hiddenCats;
      // Reveal the highest-scoring hidden trait to present the strongest case
      const bestCat = [...candidateCats].sort(
        (a, b) =>
          scoreTraitCard(b, bot.traits[b].value).score -
          scoreTraitCard(a, bot.traits[a].value).score
      )[0];
      const revealRes = revealTrait(nextState, bot.id, bestCat);
      if (!revealRes.error) {
        nextState = revealRes.state;
      }
    } else {
      nextState = startDiscussionPhase(nextState);
    }

    // Occasionally reveal a hidden pack/bonus trait and try using one helpful ability
    let updatedBot = nextState.players.find((p) => p.id === bot.id && p.alive);
    if (updatedBot && nextState.phase !== 'game_over') {
      const hiddenBonus = updatedBot.bonusTraits.find((b) => !b.revealed);
      if (hiddenBonus && Math.random() < 0.45) {
        const revBonus = revealBonusTrait(nextState, updatedBot.id, hiddenBonus.id);
        if (!revBonus.error) {
          nextState = revBonus.state;
          updatedBot = nextState.players.find((p) => p.id === bot.id && p.alive);
        }
      }
    }

    if (updatedBot && nextState.phase !== 'game_over') {
      let usedAnyAbility = false;
      for (const cat of TRAIT_ORDER) {
        const t = updatedBot.traits[cat];
        if (!t.revealed || t.removed || updatedBot.usedTraitAbilities.includes(cat)) continue;
        const ability = getTraitAbility(cat, t.value);
        if (!ability) continue;

        if (ability.kind === 'repair_bunker' && nextState.bunker) {
          const hasWork =
            nextState.bunker.cards.some((c) => c.revealed && c.isThreat) ||
            nextState.bunker.rooms.some((r) => r.status !== 'ok');
          if (hasWork) {
            const res = useTraitAbility(nextState, updatedBot.id, cat);
            if (!res.error) {
              nextState = res.state;
              usedAnyAbility = true;
            }
            break;
          }
        } else if (ability.kind === 'heal') {
          const sickTarget = nextState.players.find(
            (p) => p.alive && !isHealthyStatus(p.traits.health.value)
          );
          if (sickTarget) {
            const res = useTraitAbility(nextState, updatedBot.id, cat, sickTarget.id);
            if (!res.error) {
              nextState = res.state;
              usedAnyAbility = true;
            }
            break;
          }
        } else if (
          ability.kind === 'protect' ||
          ability.kind === 'boost_vote' ||
          ability.kind === 'craft_bonus' ||
          ability.kind === 'evolve_self'
        ) {
          const res = useTraitAbility(nextState, updatedBot.id, cat, updatedBot.id);
          if (!res.error) {
            nextState = res.state;
            usedAnyAbility = true;
          }
          break;
        } else if (
          ability.kind === 'portal_escape' &&
          updatedBot.name === 'Бот Рик' &&
          nextState.round >= 2 &&
          nextState.players.filter((p) => p.alive).length > (nextState.bunker?.capacity ?? 1) + 1 &&
          Math.random() < 0.35
        ) {
          nextState = postDirectBotMessage(
            nextState,
            updatedBot.id,
            'Вабба-лабба-даб-даб! Удачи в этом обречённом измерении, лузеры!',
            false
          );
          const res = useTraitAbility(nextState, updatedBot.id, cat, updatedBot.id);
          if (!res.error) {
            nextState = res.state;
            usedAnyAbility = true;
          }
          break;
        }
      }

      if (!usedAnyAbility) {
        for (const bt of updatedBot.bonusTraits) {
          if (!bt.revealed || updatedBot.usedBonusAbilities?.includes(bt.id)) continue;
          const bAbility = getBonusTraitAbility(bt.label, bt.value);
          if (!bAbility) continue;

          if (bAbility.kind === 'repair_bunker' && nextState.bunker) {
            const hasWork =
              nextState.bunker.cards.some((c) => c.revealed && c.isThreat) ||
              nextState.bunker.rooms.some((r) => r.status !== 'ok');
            if (hasWork) {
              const res = useBonusTraitAbility(nextState, updatedBot.id, bt.id);
              if (!res.error) nextState = res.state;
              break;
            }
          } else if (bAbility.kind === 'heal') {
            const sickTarget = nextState.players.find(
              (p) => p.alive && !isHealthyStatus(p.traits.health.value)
            );
            if (sickTarget) {
              const res = useBonusTraitAbility(nextState, updatedBot.id, bt.id, sickTarget.id);
              if (!res.error) nextState = res.state;
              break;
            }
          } else if (
            bAbility.kind === 'protect' ||
            bAbility.kind === 'boost_vote' ||
            bAbility.kind === 'craft_bonus' ||
            bAbility.kind === 'evolve_self'
          ) {
            const res = useBonusTraitAbility(nextState, updatedBot.id, bt.id, updatedBot.id);
            if (!res.error) nextState = res.state;
            break;
          }
        }
      }
    }

    return { state: nextState, acted: true };
  }

  if (state.phase === 'voting') {
    const bot = state.players.find(
      (p) => p.isBot && p.alive && p.voteWeight > 0 && state.votes[p.id] === undefined
    );
    if (!bot) return { state, acted: false };

    const botView = getPlayerView(state, bot.id);
    const validCandidates = botView.players.filter(
      (p) =>
        p.alive &&
        p.id !== bot.id &&
        (state.tiedCandidates.length === 0 || state.tiedCandidates.includes(p.id))
    );

    if (validCandidates.length === 0) {
      const skipRes = castVote(state, bot.id, SKIP_VOTE_ID);
      return { state: skipRes.state, acted: !skipRes.error };
    }

    // Score candidates using revealed info + small per-bot deterministic jitter (no array-index bias)
    const botHash = bot.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const hasGrudge = Boolean(
      bot.grudgeTargetId && validCandidates.some((c) => c.id === bot.grudgeTargetId)
    );
    const scored = validCandidates
      .map((cand) => {
        const baseScore = scorePlayer(cand, true);
        const immunePenalty = cand.hasImmunity ? 100 : 0;
        const grudgePenalty = bot.grudgeTargetId === cand.id ? -120 : 0;
        const candHash = cand.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
        const jokerNoise = bot.name === 'Бот Джокер' ? (((candHash + state.round * 7) % 9) - 4) : 0;
        const personalBias = ((botHash + candHash) % 5) - 2; // -2..+2 individual preference
        return {
          cand,
          rawScore: baseScore,
          effectiveScore: baseScore + immunePenalty + grudgePenalty + jokerNoise + personalBias,
        };
      })
      .sort((a, b) => a.effectiveScore - b.effectiveScore);

    const alivePlayers = state.players.filter((p) => p.alive);
    const activeCats =
      state.settings.enabledTraits && state.settings.enabledTraits.length > 0
        ? state.settings.enabledTraits
        : TRAIT_ORDER;
    let totalActiveSlots = 0;
    let revealedSlots = 0;
    for (const p of alivePlayers) {
      for (const cat of activeCats) {
        const t = p.traits[cat];
        if (t && !t.removed) {
          totalActiveSlots += 1;
          if (t.revealed) revealedSlots += 1;
        }
      }
    }
    const revealedRatio = totalActiveSlots > 0 ? revealedSlots / totalActiveSlots : 0;

    const weakestRaw = Math.min(...validCandidates.map((c) => scorePlayer(c, true)));
    const skipChance =
      hasGrudge || state.witchHuntActive || state.noSkipVoting || state.round >= 3 || revealedRatio >= 0.45
        ? 0
        : state.round <= 1
          ? alivePlayers.length >= 8
            ? 0.15
            : 0.35
          : weakestRaw >= 2
            ? 0.15
            : 0;
    if (Math.random() < skipChance) {
      const skipRes = castVote(state, bot.id, SKIP_VOTE_ID);
      return { state: skipRes.state, acted: !skipRes.error };
    }

    // Kira / grudge bots lock onto their grudge target directly
    if (hasGrudge && scored[0] && scored[0].cand.id === bot.grudgeTargetId) {
      const grudgeRes = castVote(state, bot.id, scored[0].cand.id);
      return { state: grudgeRes.state, acted: !grudgeRes.error };
    }

    // Concentrate votes late-game or in large lobbies to avoid endless ties
    const poolSize = state.round >= 3 || alivePlayers.length <= 6 ? Math.min(2, scored.length) : Math.min(3, scored.length);
    const pool = scored.slice(0, poolSize);
    const maxScore = pool[pool.length - 1].effectiveScore;
    const weights = pool.map((item, idx) =>
      idx === 0 && (state.round >= 3 || alivePlayers.length <= 6)
        ? Math.max(4, (maxScore - item.effectiveScore + 3) * 2)
        : Math.max(1, maxScore - item.effectiveScore + 2)
    );
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let roll = Math.random() * totalWeight;
    let chosen = pool[0].cand;
    for (let i = 0; i < pool.length; i++) {
      roll -= weights[i];
      if (roll <= 0) {
        chosen = pool[i].cand;
        break;
      }
    }

    const voteRes = castVote(state, bot.id, chosen.id);
    return { state: voteRes.state, acted: !voteRes.error };
  }

  return { state, acted: false };
}
