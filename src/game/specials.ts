import { SpecialCard, SpecialCardType } from './types';

export const SPECIAL_CARD_TEMPLATES: Array<Omit<SpecialCard, 'id' | 'used'>> = [
  {
    type: 'heal',
    title: 'Чудо-вакцина',
    description: 'Полностью излечивает здоровье выбранного игрока (или себя) до идеального состояния.',
    needsTargetPlayer: true,
    allowSelfTarget: true,
  },
  {
    type: 'harm_virus',
    title: 'Разбитая пробирка',
    description: 'Подбрасывает выбранному игроку случайную заразу или усиливает его недуг на 1 стадию.',
    needsTargetPlayer: true,
    allowSelfTarget: false,
  },
  {
    type: 'swap_trait',
    title: 'Рокировка',
    description: 'Обменяйтесь выбранной категорией характеристик с другим живым игроком.',
    needsTargetPlayer: true,
    allowSelfTarget: false,
    needsTraitCategory: true,
  },
  {
    type: 'steal_gear',
    title: 'Экспроприация',
    description: 'Отнимает крупный багаж у выбранного игрока и добавляет вам как дополнительный слот «Трофей».',
    needsTargetPlayer: true,
    allowSelfTarget: false,
  },
  {
    type: 'reroll_profession',
    title: 'Переквалификация',
    description: 'Заменяет вашу профессию на новую случайную из выбранных наборов.',
  },
  {
    type: 'reroll_target_trait',
    title: 'Пендель судьбы',
    description: 'Принудительно переролливает выбранную характеристику указанного игрока (или свою).',
    needsTargetPlayer: true,
    allowSelfTarget: true,
    needsTraitCategory: true,
  },
  {
    type: 'reroll_all_health',
    title: 'Тотальный медосмотр',
    description: 'Заново перебрасывает карты Здоровья ВСЕМ живым участникам бункера!',
  },
  {
    type: 'force_reveal',
    title: 'Допрос с пристрастием',
    description: 'Заставляет выбранного игрока немедленно вскрыть указанную характеристику.',
    needsTargetPlayer: true,
    allowSelfTarget: false,
    needsTraitCategory: true,
  },
  {
    type: 'double_vote',
    title: 'Двойной голос',
    description: 'Вес вашего голоса на ближайшем голосовании увеличивается на +1.',
  },
  {
    type: 'silence_vote',
    title: 'Кляп и скотч',
    description: 'Лишает выбранного игрока права голоса на ближайшем голосовании.',
    needsTargetPlayer: true,
    allowSelfTarget: false,
  },
  {
    type: 'immunity',
    title: 'Неприкосновенность',
    description: 'Защищает выбранного игрока (или себя) от изгнания в этом раунде.',
    needsTargetPlayer: true,
    allowSelfTarget: true,
  },
  {
    type: 'banish_add_kick',
    title: 'Охота на ведьм (+1)',
    description: 'В текущем раунде из бункера придётся выгнать на 1 человека больше!',
  },
  {
    type: 'skip_round_kick',
    title: 'Вето коменданта',
    description: 'Отменяет изгнание в текущем раунде — все временно остаются в бункере.',
  },
  {
    type: 'reroll_luggage',
    title: 'Заначка',
    description: 'Заменяет ваш крупный багаж на новый случайный предмет из колоды.',
  },
  {
    type: 'reveal_bunker',
    title: 'Разведка отсека',
    description: 'Немедленно открывает одну скрытую карту особенности или угрозы бункера.',
  },
  {
    type: 'sabotage_bunker',
    title: 'Случайная диверсия',
    description: 'Подбрасывает новую открытую угрозу бункера из колоды — пусть инженеры попотеют!',
  },
  {
    type: 'add_bonus_trait',
    title: 'Тайный козырь (+поле)',
    description: 'Добавляет выбранному игроку (или себе) новое дополнительное поле со случайным фактом или предметом.',
    needsTargetPlayer: true,
    allowSelfTarget: true,
  },
  {
    type: 'remove_trait',
    title: 'Шредер досье (-поле)',
    description: 'Безвозвратно удаляет указанную характеристику у выбранного игрока или у себя!',
    needsTargetPlayer: true,
    allowSelfTarget: true,
    needsTraitCategory: true,
  },
  {
    type: 'clone_trait',
    title: 'Наглый плагиат',
    description: 'Копирует уже вскрытую характеристику выбранного игрока и ставит её вам.',
    needsTargetPlayer: true,
    allowSelfTarget: false,
    needsTraitCategory: true,
  },
  {
    type: 'cursed_truth',
    title: 'Сыворотка пьяной правды',
    description: '18+: Подливает цели ядерный коктейль — вскрывает до 2 её скрытых карт и дописывает в досье позорный компромат!',
    isAdult: true,
    needsTargetPlayer: true,
    allowSelfTarget: false,
  },
  {
    type: 'russian_roulette',
    title: 'Русская рулетка',
    description: '18+: Крутите барабан на удачу: 50% шанс сорвать неприкосновенность на раунд или 50% прострелить себе колено.',
    isAdult: true,
  },
  {
    type: 'bribe_bunker',
    title: 'Грязный шантаж',
    description: '18+: Достаёт фото с корпоратива! Цель в ужасе молчит на голосовании, а её голос переходит к вам.',
    isAdult: true,
    needsTargetPlayer: true,
    allowSelfTarget: false,
  },
  {
    type: 'truth_or_dare',
    title: 'Правда или позор',
    description: '18+: Цель обязана немедленно вскрыть случайную скрытую карту; если вскрывать нечего — она теряет голос в этом раунде!',
    isAdult: true,
    needsTargetPlayer: true,
    allowSelfTarget: false,
  },
  {
    type: 'dark_deal',
    title: 'Кровавый бартер',
    description: '18+: Вы получаете +1 к весу голоса на голосовании, но расплачиваетесь лёгким ранением («Кровавая клятва»).',
    isAdult: true,
  },
  {
    type: 'organ_harvest',
    title: 'Чёрная трансплантология',
    description: '18+: Ночная операция по-чёрному! Вы становитесь «Полностью здоров», а выбранный донор получает осложнение на 1 стадию.',
    isAdult: true,
    needsTargetPlayer: true,
    allowSelfTarget: false,
  },
  {
    type: 'expand_bunker',
    title: 'Пристройка отсека',
    description: 'Расширяет бункер: добавляет +1 дополнительное место для выживших!',
  },
  {
    type: 'shrink_bunker',
    title: 'Обвал секции',
    description: 'Часть коридора обрушилась: уменьшает вместимость бункера на 1 место (минимум 1).',
  },
  {
    type: 'revive_exiled',
    title: 'Амнистия',
    description: 'Возвращает одного ранее изгнанного игрока обратно в бункер (снова в игре)!',
    needsTargetPlayer: true,
    allowSelfTarget: false,
    allowDeadTarget: true,
  },
  {
    type: 'masterball',
    title: 'Мастербол',
    description:
      'Захватывает копию вскрытой характеристики или бонусного поля выбранного игрока и добавляет вам.',
    packs: ['pokemon'],
    needsTargetPlayer: true,
    allowSelfTarget: false,
    needsTraitCategory: true,
  },
  {
    type: 'rare_candy',
    title: 'Редкая конфета',
    description:
      'Эволюционирует вашего Покемона-напарника (например, Мэджикарп → Гярадос, Иви → случайная форма) или усиливает случайную вашу черту!',
    packs: ['pokemon'],
    allowSelfTarget: true,
  },
  {
    type: 'pokecenter',
    title: 'Покецентр',
    description:
      'Полностью излечивает выбранного игрока (или себя) до состояния «Полностью здоров».',
    packs: ['pokemon'],
    needsTargetPlayer: true,
    allowSelfTarget: true,
  },
  {
    type: 'team_rocket',
    title: 'Диверсия Команды R',
    description:
      'Крадёт мелкий инвентарь цели в ваш трофейный слот и глушит её голос в текущем раунде!',
    packs: ['pokemon'],
    needsTargetPlayer: true,
    allowSelfTarget: false,
  },
  {
    type: 'fate_coin',
    title: 'Монетка судьбы',
    description:
      'Бросок 50/50 — орёл: выбранная цель получает ранение и теряет голос; решка: ранение и потеря голоса достаются вам!',
    packs: ['fear_hunger'],
    needsTargetPlayer: true,
    allowSelfTarget: false,
  },
  {
    type: 'bone_saw',
    title: 'Костяная пила',
    description:
      'Отсекает заразу: снимает тяжёлую болезнь цели/себя до здорового или лёгкой стадии, но вписывает потерю конечности в физиологию.',
    packs: ['fear_hunger'],
    needsTargetPlayer: true,
    allowSelfTarget: true,
  },
  {
    type: 'ritual_circle',
    title: 'Ритуальный круг',
    description:
      'Вы стареете на 20 лет, но получаете +1 к весу голоса (а если выбран другой игрок — он также получает ранение).',
    packs: ['fear_hunger'],
    needsTargetPlayer: true,
    allowSelfTarget: true,
  },
  {
    type: 'enlightenment_tome',
    title: 'Том Просвещения',
    description:
      'Немедленно вскрывает 1 скрытую карту бункера и случайную скрытую карту выбранного игрока.',
    packs: ['fear_hunger'],
    needsTargetPlayer: true,
    allowSelfTarget: false,
  },
  {
    type: 'uno_reverse',
    title: 'Карта UNO (Реверс)',
    description:
      '🧪 Тест: снимает с вас немоту и даёт неприкосновенность, а выбранному игроку возвращает тишину (лишает голоса) на этот раунд!',
    isTest: true,
    needsTargetPlayer: true,
    allowSelfTarget: false,
  },
  {
    type: 'drag_on_exile',
    title: 'Схватить за ногу',
    description:
      '🧪 Тест: привязываетесь к выбранному игроку на этот раунд — если вас изгонят на голосовании, он вылетает вместе с вами (если без иммунитета)!',
    isTest: true,
    needsTargetPlayer: true,
    allowSelfTarget: false,
  },
  {
    type: 'triple_flip',
    title: 'Тройное сальто',
    description:
      '🧪 Тест: акробатический уворот! Даёт неприкосновенность от изгнания (и срывает чужую хватку, если вас пытались утащить за ногу).',
    isTest: true,
  },
  {
    type: 'dump_ballast',
    title: 'Подкинуть балласт',
    description:
      '🧪 Тест: подбрасывает выбранному игроку вскрытый бесполезный груз («Долг по микрокредиту» / «Труп крысы»), который портит ему рейтинг и репутацию!',
    isTest: true,
    needsTargetPlayer: true,
    allowSelfTarget: false,
  },
];

export function createSpecialCard(type: SpecialCardType, id: string): SpecialCard {
  const tpl = SPECIAL_CARD_TEMPLATES.find((t) => t.type === type) ?? SPECIAL_CARD_TEMPLATES[0];
  return { ...tpl, id, used: false };
}
