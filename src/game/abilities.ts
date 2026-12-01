import { TraitAbilityInfo, TraitAbilityKind, TraitCategory } from './types';

const HEAL_KEYWORDS = [
  'хирург',
  'ветеринар',
  'фармацевт',
  'стоматолог',
  'реаниматолог',
  'жрец',
  'паладин',
  'алхимик',
  'друид',
  'знахарк',
  'нарколог',
  'аптечк',
  'медицинский чемодан',
  'зелья лечения',
  'зелье лечения',
  'обезболива',
  'морфи',
  'донорск',
  'переливан',
  'зашивать',
  'накладывать гипс',
  'накладывать швы',
  'эликсира бодрости',
  'чанси',
  'аудино',
  'сильвиан',
  'синяя трава',
  'синей травы',
  'медцентр',
  'гипер-зел',
  'мед-нанобот',
  'имплантолог',
];

const HARM_KEYWORDS = [
  'кинжал',
  'винтовк',
  'лук',
  'посох огня',
  'топор',
  'лом и кувалд',
  'метательные ножи',
  'арбалет',
  'ассасин',
  'варвар',
  'ведьмак',
  'разведчик',
  'телохранитель',
  'палач',
  'головорез',
  'наёмник',
  'тесак',
  'бензопила',
  'бензорез',
  'гарпун',
  'перцов',
  'электрошокер',
  'кастет',
  'опасная бритва',
  'скальпель',
  'плётк',
  'метание ножей',
  'огненного шара',
  'бильярдным кием',
  'чармандер',
  'гро-горот',
  'миасмы',
  'гярадос',
  'мачоп',
  'клинок в предплечье',
  'десантник',
  'бластер',
];

const INFECT_KEYWORDS = [
  'вирусолог',
  'микробиолог',
  'некромант',
  'тёмный жрец',
  'отравитель',
  'ядом василиска',
  'ядовитых грибов',
  'формалин',
  'взрыв трупа',
  'кислот',
  'ядах и травах',
  'пробирк',
  'коффинг',
  'серного',
  'серной',
  'серном',
  'серный',
  'серных',
];

const REPAIR_KEYWORDS = [
  'инженер',
  'механик',
  'электрик',
  'сантехник',
  'строитель',
  'слесарь',
  'кузнец',
  'артефактор',
  'мастер рун',
  'инструмент',
  'наковальн',
  'сапёр',
  'сварк',
  'дезинсектор',
  'пожарный',
  '3d-принтер',
  'ремонт старой техники',
  'бульбазавр',
  'алл-мер',
  'сильф ко',
  'жизнеобеспечени',
  'плазменный резак',
  'наномашинами-ремонтниками',
  'сварщик-манипулятор',
  'изолент',
];

const REVEAL_BUNKER_KEYWORDS = [
  'архитектор',
  'геолог',
  'картограф',
  'стройке именно этого бункера',
  'схему скрытых труб',
  'ключ-вездеход',
  'карта секретных убежищ',
  'тайную карту туннелей',
  'тайный подземный ход',
  'сигилы богов',
  'скрытых ходов',
];

const SCOUT_KEYWORDS = [
  'рация',
  'ворон',
  'ночного видения',
  'компас',
  'дрон',
  'следопыт',
  'программист',
  'криминалист',
  'чародей',
  'плащ-невидимка',
  'судмедэксперт',
  'патологоанатом',
  'коллектор',
  'психиатр',
  'зеркало связи',
  'чтение людей',
  'подслушива',
  'пытать вопросами',
  'компромат',
  'кольцо телепатии',
  'чтения самых грязных мыслей',
  'папка с личными делами',
  'генгар',
  'абра',
  'рер',
  'энт',
  'энки',
  'нейросканер',
  'бортовые камеры',
  'ядро отключённого ии',
];

const STEAL_POCKET_KEYWORDS = [
  'вор',
  'карманник',
  'контрабандист',
  'отмычк',
  'локпикинг',
  'вскрытие сейфов',
  'грабёж',
  'стилет',
  'мяут',
  'карманным котом',
  'сделка с карманным',
  'кража инвентаря',
  'магнитный захват',
  'пылесосер',
  'взломщик шлюзов',
];

const CALM_PHOBIA_KEYWORDS = [
  'психотерапевт',
  'психоаналитик',
  'сексопатолог',
  'бард',
  'гитара',
  'лютня',
  'успокоения людей',
  'флейта',
  'йога',
  'абсент',
  'благовон',
  'антидепрес',
  'лопунни',
  'антистресс',
];

const ERASE_FIELD_KEYWORDS = [
  'юрист',
  'кризис-менеджер',
  'чистильщик мест преступлений',
  'подделывать подписи',
  'чужой паспорт',
  'инквизитор',
  'известь и 50 чёрных',
  'танатопрактик',
  'могильщик',
];

const CRAFT_BONUS_KEYWORDS = [
  'повар',
  'трактирщик',
  'пивоварение',
  'самогоноварен',
  'швея',
  'котёл для зелий',
  'теплица',
  'кулинария',
  'гидропоника',
  'агроном',
  'резьба по дереву',
  'самодельные фильтры',
];

const BOOST_VOTE_KEYWORDS = [
  'блогер',
  'менеджер по продажам',
  'переговорщик',
  'лидер',
  'стендап',
  'менестрель',
  'стриптизёр',
  'доминатор',
  'казино и борделя',
  'переспал с начальником',
  'торговец редкостями',
  'куртизанка',
];

const SILENCE_VOTE_KEYWORDS = [
  'кляп',
  'наручники',
  'кандалы',
  'сонный порошок',
  'снотворн',
  'проклятие немоты',
  'скотч и хомут',
  'транквилизатор',
  'стяжек',
  'пикачу',
  'психическ',
  'глушилк',
];

const PROTECT_KEYWORDS = [
  'бронежилет',
  'щит',
  'амулет защиты',
  'освящён',
  'гварди',
  'камень ордена',
  'невосприимчив',
  'вытатуирован код',
  'мистер майм',
  'снорлакс',
  'страха и голода',
  'энергобарьер',
  'силовой щит',
  'супергерой в фольге',
  'скафандр с запасом',
];

const MUTATE_HEALTH_KEYWORDS = [
  'дозиметр',
  'экспериментальных зелий',
  'дикая магия',
  'проклятых безделушек',
  'коктейлей из аптечки',
  'приворотн',
  'ликантроп',
  'виверн',
];

const COIN_FLIP_KEYWORDS = [
  'монетк',
  'тогепи',
  'метроном',
  'рулетк',
  'кахара',
];

const EVOLVE_SELF_KEYWORDS = [
  'мэджикарп',
  'иви',
  'пикачу',
  'гастли',
  'чармандер',
  'сквиртл',
  'бульбазавр',
  'эволюц',
  'пробуждени',
  'винушк',
  'разгонный чип',
];

const GAMBLE_STEAL_KEYWORDS = [
  'ставка 50/50',
  'риск-краж',
  'авантюрист-карманник',
  'кинуть кость',
];

const ABILITY_ELIGIBLE_CATEGORIES: TraitCategory[] = [
  'profession',
  'hobby',
  'gear',
  'pocket',
  'fact',
  'extra',
];

const ABILITY_BADGES: Record<TraitAbilityKind, string> = {
  heal: '⚡ Лечение',
  harm: '⚡ Атака',
  infect: '☣️ Заражение',
  repair_bunker: '🔧 Ремонт',
  reveal_bunker: '🗺️ Бункер',
  scout: '🔍 Разведка',
  steal_pocket: '🦝 Кража',
  calm_phobia: '🕊️ Терапия',
  erase_field: '✂️ Зачистка',
  craft_bonus: '🛠️ Крафт',
  boost_vote: '📢 Авторитет',
  silence_vote: '🤐 Кляп',
  protect: '🛡️ Защита',
  mutate_health: '🧬 Мутация',
  coin_flip: '🪙 Монетка',
  evolve_self: '✨ Эволюция',
  gamble_steal: '🎲 Риск-кража',
  death_note: '📓 Тетрадь',
  portal_escape: '🌀 Портал',
  blood_communion: '🩸 Причастие',
  revive_dead: '⚰️ Воскрешение',
};

export function resolveAbilityFromText(value: string): TraitAbilityInfo | null {
  const lower = value.toLowerCase();

  if (lower.includes('тетрадь смерти')) {
    return {
      kind: 'death_note',
      title: 'Тетрадь смерти',
      description: 'Записать имя любого живого игрока, выводя его из игры (1 раз).',
      needsTargetPlayer: true,
      canTargetSelf: false,
    };
  }

  if (lower.includes('портальная пушка')) {
    return {
      kind: 'portal_escape',
      title: 'Портальный побег',
      description: 'Открыть портал в другую реальность (авто-победа ★, игра для остальных продолжается).',
      needsTargetPlayer: false,
      canTargetSelf: true,
    };
  }

  if (lower.includes('причастие плоти') || lower.includes('причастие крови')) {
    return {
      kind: 'blood_communion',
      title: 'Причастие крови',
      description:
        'Маскирует здоровье под «Полностью здоров», но запускает скрытое разложение до Аморфного монстра.',
      needsTargetPlayer: false,
      canTargetSelf: true,
    };
  }

  if (lower.includes('свиток некромантии') || lower.includes('зов из-за грани')) {
    return {
      kind: 'revive_dead',
      title: 'Вернуть выбывшего',
      description: 'Возвращает последнего или случайного выбывшего игрока в бункер с правом голоса.',
      needsTargetPlayer: false,
      canTargetSelf: true,
    };
  }

  if (lower.includes('брак плоти')) {
    return {
      kind: 'protect',
      title: 'Прикрытие',
      description: 'Даёт неприкосновенность от изгнания в этом раунде (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: true,
    };
  }

  if (HEAL_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'heal',
      title: 'Вылечить игрока',
      description: 'Снижает стадию болезни/ранения на 1 шаг (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: true,
    };
  }

  if (INFECT_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'infect',
      title: 'Заразить игрока',
      description: 'Подбрасывает недуг здоровому или усиливает болезнь цели (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: false,
    };
  }

  if (HARM_KEYWORDS.some((kw) => lower.includes(kw)) && !lower.includes('мэджикарп')) {
    return {
      kind: 'harm',
      title: 'Ранить игрока',
      description: 'Наносит ранение или усиливает стадию недуга на 1 шаг (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: false,
    };
  }

  if (REPAIR_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'repair_bunker',
      title: 'Устранить угрозу',
      description: 'Нейтрализует одну открытую угрозу бункера (1 раз за игру).',
      needsTargetPlayer: false,
    };
  }

  if (REVEAL_BUNKER_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'reveal_bunker',
      title: 'Разведать бункер',
      description: 'Открывает одну скрытую карту особенности или угрозы бункера (1 раз за игру).',
      needsTargetPlayer: false,
    };
  }

  if (SCOUT_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'scout',
      title: 'Разведка досье',
      description: 'Вскрывает случайную скрытую характеристику выбранного игрока (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: false,
    };
  }

  if (COIN_FLIP_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'coin_flip',
      title: 'Бросок монетки',
      description:
        'Бросок судьбы 50/50 — удача даёт защиту/лечение, провал наносит лёгкую рану (1 раз за игру).',
      needsTargetPlayer: false,
      canTargetSelf: true,
    };
  }

  if (GAMBLE_STEAL_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'gamble_steal',
      title: 'Авантюрная кража (50/50)',
      description:
        'Риск 50/50: при удаче забирает мелкий инвентарь цели себе как трофей, при провале — ранение и позор (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: false,
    };
  }

  if (STEAL_POCKET_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'steal_pocket',
      title: 'Карманная кража',
      description: 'Забирает мелкий инвентарь цели себе как бонусный трофей (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: false,
    };
  }

  if (CALM_PHOBIA_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'calm_phobia',
      title: 'Успокоить фобию',
      description: 'Избавляет выбранного игрока (или себя) от фобии (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: true,
    };
  }

  if (ERASE_FIELD_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'erase_field',
      title: 'Стереть характеристику',
      description: 'Удаляет выбранную характеристику у цели или у себя (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: true,
      needsTraitCategory: true,
    };
  }

  if (CRAFT_BONUS_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'craft_bonus',
      title: 'Создать припас',
      description: 'Добавляет игроку (или себе) полезное дополнительное поле (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: true,
    };
  }

  if (BOOST_VOTE_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'boost_vote',
      title: 'Усилить голос',
      description: 'Добавляет +1 к весу голоса выбранного игрока на голосовании (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: true,
    };
  }

  if (SILENCE_VOTE_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'silence_vote',
      title: 'Лишить голоса',
      description: 'Затыкает выбранного игрока на ближайшем голосовании (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: false,
    };
  }

  if (PROTECT_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'protect',
      title: 'Прикрытие',
      description: 'Даёт неприкосновенность от изгнания в этом раунде (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: true,
    };
  }

  if (MUTATE_HEALTH_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'mutate_health',
      title: 'Мутация здоровья',
      description: 'Непредсказуемо перебрасывает карту здоровья цели (1 раз за игру).',
      needsTargetPlayer: true,
      canTargetSelf: true,
    };
  }

  if (EVOLVE_SELF_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      kind: 'evolve_self',
      title: 'Эволюция / Пробуждение',
      description:
        'Пробуждение/эволюция покемона или усиление своей черты (1 раз за игру).',
      needsTargetPlayer: false,
      canTargetSelf: true,
    };
  }

  return null;
}

export function getTraitAbility(
  category: TraitCategory,
  value: string
): TraitAbilityInfo | null {
  if (!ABILITY_ELIGIBLE_CATEGORIES.includes(category)) {
    return null;
  }
  return resolveAbilityFromText(value);
}

export function getBonusTraitAbility(
  _label: string,
  value: string
): TraitAbilityInfo | null {
  return resolveAbilityFromText(value);
}

export function getAbilityShortBadge(category: TraitCategory, value: string): string | null {
  const info = getTraitAbility(category, value);
  if (!info) return null;
  return ABILITY_BADGES[info.kind];
}

export function isHealthyStatus(health: string): boolean {
  const lower = health.toLowerCase();
  return lower.includes('полностью здоров') || lower.includes('абсолютно здоров');
}

export function applyHealToHealth(health: string): string | null {
  if (isHealthyStatus(health)) {
    return null; // Cannot heal a healthy person
  }
  if (health.includes('Тяжёлая стадия')) {
    return health.replace('Тяжёлая стадия', 'Средняя стадия');
  }
  if (health.includes('Средняя стадия')) {
    return health.replace('Средняя стадия', 'Лёгкая стадия');
  }
  if (health.includes('Лёгкая стадия')) {
    return 'Полностью здоров';
  }
  // If no explicit stage tag, cure to healthy
  return 'Полностью здоров';
}

export function applyHarmToHealth(health: string): string {
  if (isHealthyStatus(health)) {
    return 'Ранение после стычки [Лёгкая стадия]';
  }
  if (health.includes('Лёгкая стадия')) {
    return health.replace('Лёгкая стадия', 'Средняя стадия');
  }
  if (health.includes('Средняя стадия')) {
    return health.replace('Средняя стадия', 'Тяжёлая стадия');
  }
  if (health.includes('Тяжёлая стадия')) {
    return health.includes('Критическое')
      ? health
      : `${health} (Критическое состояние)`;
  }
  return `${health} [Средняя стадия]`;
}
