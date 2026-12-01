import { ChatMessage, GameState, Player, TraitCategory } from './types';

export type BotChatEvent =
  | 'game_start'
  | 'reveal'
  | 'ability'
  | 'voting'
  | 'round_result'
  | 'game_over';

export interface BotChatContext {
  actorId?: string;
  targetId?: string;
  category?: TraitCategory;
  value?: string;
  wasTie?: boolean;
  exiledIds?: string[];
}

const MAX_BOT_CHAT_PER_ROUND = 4;

const EASTER_EGG_LINES: Record<string, string[]> = {
  'Бот Лайт': [
    'Всё идёт строго по плану.',
    'Нужно спокойно вычислить, кто здесь лишний.',
    'Эмоции в бункере только мешают трезвому расчёту.',
  ],
  'Бот Кира ★': [
    'Я стану богом нового бункера.',
    'Справедливость восторжествует. Имя каждого на виду.',
    'Кто пойдёт против меня — сильно пожалеет.',
  ],
  'Бот Рик': [
    '*отрыжка* Вы серьёзно собрались делить консервы?',
    'Моё IQ выше суммы IQ всех в этом подвале.',
    'Если тут станет скучно — я просто свалю в измерение C-137.',
  ],
  'Бот Уайт': [
    'Я не в опасности. Я сам — опасность.',
    'Просто не мешайте мне работать с реактивами.',
    'Скажи моё имя, прежде чем голосовать против меня.',
  ],
  'Бот Геральт': [
    'Зараза... опять в тёмный подвал лезть.',
    'Ненавижу порталы. И собрания без дела тоже.',
    'Похоже, пахнет скверно — и это не только вентиляция.',
  ],
  'Бот Тони': [
    'Без моего реактора вы тут и недели не протянете.',
    'Гений, миллиардер, плейбой — и теперь ещё ваш сосед по бункеру.',
    'Я уже пересчитал шансы. Оставьте место для профи.',
  ],
  'Бот Эш': [
    'Я стану мастером выживания! Вот увидите!',
    'Главное — командный дух и немного удачи!',
    'Мы справимся с любой катастрофой!',
  ],
  'Бот Джесси': [
    'Готовьтесь к неприятностям — и сделайте их вдвойне!',
    'Кстати, никто не видел, что у вас в карманах?',
    'Команда R в бункере без очереди!',
  ],
  'Бот Проф. Оук': [
    'Напомни-ка... ты парень или девушка?',
    'Мои записи говорят, что нам срочно нужен план выживания.',
    'Хм, любопытный экземпляр характеристик!',
  ],
  'Бот Кахара': [
    'Орёл или решка? В подземельях только так и решают.',
    'Видел я места и похуже этого бункера.',
    'Держите карманы крепче, я бывший наёмник.',
  ],
  "Бот Эн'ки": [
    'Смертные так смешно цепляются за лишний паёк.',
    'Тьма снаружи куда честнее ваших улыбок.',
    'Знание требует жертв. Кто первый?',
  ],
  "Бот Д'Арсе": [
    'Я прикрою отряд, пока мы держимся вместе.',
    'Честь важнее лишней банки тушёнки!',
    'Нельзя бросать своих на произвол судьбы.',
  ],
  'Бот Рагнвальд': [
    'Пусть твари только сунутся в шлюз — встречу топором.',
    'Меньше пустых споров, больше дела.',
    'Я не боюсь того, что ждёт снаружи.',
  ],
  'Бот Шепард': [
    'Я капитан Шепард, и это мой любимый бункер на Земле.',
    'Держать строй, бойцы! Выживем вместе.',
    'Нам нужно доложить о готовности систем.',
  ],
  'Бот Рипли': [
    'Если кто-то начнёт кашлять — сразу в шлюз, я серьёзно.',
    'Я уже пережила ксеноморфа, переживу и это голосование.',
    'Проверьте фильтры, прежде чем кого-то выгонять.',
  ],
  'Бот Солид Снейк': [
    '*шуршит картонной коробкой* ...Меня здесь нет.',
    'Коробка — лучшая тактическая защита в этом бункере.',
    'Будьте начеку. Враг может быть среди нас.',
  ],
  'Бот Гордон': [
    '...',
    '*молча сжимает красную монтировку*',
    '*поправляет очки и многозначительно кивает*',
  ],
  'Бот Доктор Кто': [
    'Не волнуйтесь, я Доктор! Правда, ТАРДИС снаружи застряла.',
    'Звуковая отвёртка говорит, что тут всё держится на скотче.',
    'Спокойно, я спасал планеты и в худшем состоянии.',
  ],
  'Бот Джокер': [
    'Зачем быть таким серьёзным? Это же просто конец света! Ха-ха!',
    'Давайте устроим маленький хаос на голосовании~',
    'А что, если выгнать самого полезного? Чисто ради шутки!',
  ],
};

const GENERIC_START_LINES = [
  'Ну что, посмотрим, кто тут реально полезен.',
  'Надеюсь, в этом бункере хотя бы кофе есть.',
  'Всем привет! Давайте без глупых вылетов в первый раунд.',
  'Ситуация жёсткая, но прорвёмся.',
];

const GENERIC_GOOD_REVEAL_LINES = [
  'Вот это уже серьёзный козырь для бункера!',
  'Со мной вы точно не пропадёте.',
  'Ну как вам такой расклад? Полезно же!',
];

const GENERIC_BAD_REVEAL_LINES = [
  'Ладно, не самая лучшая карта, но я ещё пригодлюсь!',
  'Эй, не спешите судить по одной строчке!',
  'Бывает и хуже... наверное.',
];

const GENERIC_TEASE_LINES = [
  'Ого, вот это неожиданно...',
  'Хм, запишем это на карандаш к голосованию.',
  'Звучит сомнительно, если честно.',
  'Интересно, что там ещё скрыто в остальных картах?',
];

const GENERIC_VOTING_LINES = [
  'Придётся принимать тяжёлое решение.',
  'Надо смотреть на реальную пользу для бункера.',
  'Не хочу ошибиться с выбором, но тянуть нельзя.',
  'Кто тут темнит больше всех?',
];

const GENERIC_TIE_LINES = [
  'Фух, ничья — все пока остаются.',
  'Голоса разделились, идём дальше без потерь.',
];

const GENERIC_EXILE_LINES = [
  'Жёстко, но правила есть правила.',
  'Надеюсь, мы не прогадали с этим решением.',
  'На одно место стало свободнее...',
];

const GENERIC_GAME_OVER_LINES = [
  'Двери закрылись. Посмотрим, на что мы способны!',
  'Вот и финал отбора. Всем удачи в бункере!',
];

function pickRandom<T>(arr: T[]): T | undefined {
  if (arr.length === 0) return undefined;
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickFreshLine(pool: string[], recentTexts: Set<string>): string | undefined {
  const fresh = pool.filter((line) => !recentTexts.has(line));
  return pickRandom(fresh.length > 0 ? fresh : pool);
}

function appendBotChat(state: GameState, bot: Player, text: string, countInLimit = true): GameState {
  const msg: ChatMessage = {
    id: `botmsg-${Math.random().toString(36).slice(2, 9)}`,
    senderId: bot.id,
    senderName: bot.name,
    text,
    timestamp: Date.now(),
  };

  const prevMeta = state.botChatMeta;
  const currentCount =
    prevMeta && prevMeta.round === state.round ? prevMeta.countThisRound : 0;

  return {
    ...state,
    chat: [...state.chat.slice(-99), msg],
    botChatMeta: countInLimit
      ? { round: state.round, countThisRound: currentCount + 1 }
      : { round: state.round, countThisRound: currentCount },
  };
}

export function postDirectBotMessage(
  state: GameState,
  botId: string,
  text: string,
  countInLimit = false
): GameState {
  const bot = state.players.find((p) => p.id === botId && p.isBot);
  if (!bot || !text.trim()) return state;
  return appendBotChat(state, bot, text.trim(), countInLimit);
}

export function maybeAddBotChat(
  state: GameState,
  event: BotChatEvent,
  context: BotChatContext = {}
): GameState {
  if (state.phase === 'lobby') return state;

  const aliveBots = state.players.filter((p) => p.isBot && p.alive);
  if (aliveBots.length === 0) return state;

  const currentCount =
    state.botChatMeta && state.botChatMeta.round === state.round
      ? state.botChatMeta.countThisRound
      : 0;

  if (event !== 'game_over' && currentCount >= MAX_BOT_CHAT_PER_ROUND) {
    return state;
  }

  const triggerChance: Record<BotChatEvent, number> = {
    game_start: 0.85,
    reveal: 0.36,
    ability: 0.4,
    voting: 0.35,
    round_result: 0.55,
    game_over: 0.85,
  };

  if (Math.random() > triggerChance[event]) {
    return state;
  }

  const recentTexts = new Set(state.chat.slice(-8).map((m) => m.text));

  // Prefer the acting bot on its own reveal, otherwise pick a random alive bot
  let speaker: Player | undefined;
  if (event === 'reveal' && context.actorId) {
    const actorBot = aliveBots.find((b) => b.id === context.actorId);
    if (actorBot && Math.random() < 0.65) {
      speaker = actorBot;
    }
  }
  if (!speaker) {
    const candidates =
      context.actorId && aliveBots.length > 1
        ? aliveBots.filter((b) => b.id !== context.actorId)
        : aliveBots;
    speaker = pickRandom(candidates.length > 0 ? candidates : aliveBots);
  }
  if (!speaker) return state;

  // Easter-egg bots prefer their signature personality lines
  const eggLines = EASTER_EGG_LINES[speaker.name];
  if (eggLines && (speaker.name === 'Бот Гордон' || Math.random() < 0.72)) {
    const line = pickFreshLine(eggLines, recentTexts);
    if (line) return appendBotChat(state, speaker, line, event !== 'game_over');
  }

  let pool: string[] = GENERIC_TEASE_LINES;
  if (event === 'game_start') {
    pool = GENERIC_START_LINES;
  } else if (event === 'reveal') {
    const val = (context.value ?? '').toLowerCase();
    const isSelf = context.actorId === speaker.id;
    if (isSelf) {
      const looksBad =
        val.includes('тяжёл') ||
        val.includes('фоби') ||
        val.includes('страх') ||
        val.includes('бесплод') ||
        val.includes('нет ');
      pool = looksBad ? GENERIC_BAD_REVEAL_LINES : GENERIC_GOOD_REVEAL_LINES;
    } else {
      pool = GENERIC_TEASE_LINES;
    }
  } else if (event === 'voting') {
    pool = GENERIC_VOTING_LINES;
  } else if (event === 'round_result') {
    pool = context.wasTie ? GENERIC_TIE_LINES : GENERIC_EXILE_LINES;
  } else if (event === 'game_over') {
    pool = GENERIC_GAME_OVER_LINES;
  }

  const line = pickFreshLine(pool, recentTexts);
  if (!line) return state;
  return appendBotChat(state, speaker, line, event !== 'game_over');
}
