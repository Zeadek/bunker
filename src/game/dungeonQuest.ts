import { getTraitAbility } from './abilities';
import {
  BonusTrait,
  DungeonCombatChoice,
  DungeonLootItem,
  DungeonState,
  GameState,
  Player,
} from './types';

export interface DungeonEngineHelpers {
  safeHarmHealth: (player: Player) => string;
  combineMedallionIfReady: (player: Player) => { player: Player; combined: boolean };
  addSystemChat: (state: GameState, text: string) => GameState;
}

interface FloorTemplate {
  floorTitle: string;
  enemyTitle: string;
  enemyDescription: string;
}

const DUNGEON_FLOORS: FloorTemplate[] = [
  {
    floorTitle: 'Этаж 1: Вход в Подземелье',
    enemyTitle: 'Страж-мясник с тесаком',
    enemyDescription: 'Огромная изуродованная фигура перегораживает спуск в тюремные камеры.',
  },
  {
    floorTitle: 'Этаж 2: Кровавые камеры',
    enemyTitle: 'Стая безглазых гончих',
    enemyDescription: 'Твари чуют страх и живую плоть — проскочить тихо не выйдет.',
  },
  {
    floorTitle: 'Этаж 3: Шахты и Катакомбы',
    enemyTitle: 'Тёмный жрец Пустоты',
    enemyDescription: 'Шепчет проклятия из-под капюшона и готовит ритуал крови.',
  },
  {
    floorTitle: 'Этаж 4+: Древний город Ма’хабра',
    enemyTitle: 'Аватар слепого Гро-горота',
    enemyDescription: 'Сам воздух давит на рассудок — цена ошибки здесь максимальна.',
  },
];

const MEDALLION_SUN: Omit<DungeonLootItem, 'id'> = {
  label: 'Талисман',
  value: 'Половинка медальона: Солнце (соберите обе для абсолютного здоровья)',
};

const MEDALLION_MOON: Omit<DungeonLootItem, 'id'> = {
  label: 'Талисман',
  value: 'Половинка медальона: Луна (соберите обе для абсолютного здоровья)',
};

const BLOOD_COMMUNION_LOOT: Omit<DungeonLootItem, 'id'> = {
  label: 'Запретный дар',
  value: 'Причастие крови (тайное исцеление)',
};

const GOOD_LOOT_POOL: Array<Omit<DungeonLootItem, 'id'>> = [
  { label: 'Трофей подземелья', value: 'Синий флакон (зелье лечения)' },
  { label: 'Реликвия', value: 'Оберег Древнего бога (защита от изгнания)' },
  { label: 'Фолиант', value: 'Том просвещения (разведка тайн)' },
  { label: 'Талисман', value: 'Монетка удачи Кахары (бросок судьбы 50/50)' },
  { label: 'Снаряжение', value: 'Костяная пила (атака и ампутация)' },
  { label: 'Реликвия', value: 'Знак Сильвиан (лечение и восстановление)' },
];

const CURSED_LOOT_POOL: Array<Omit<DungeonLootItem, 'id'>> = [
  { label: 'Проклятый трофей', value: 'Гнилой паёк из камер (обуза)', isCursed: true },
  { label: 'Проклятый трофей', value: 'Ржавый обломок кандалов (балласт)', isCursed: true },
  { label: 'Проклятый трофей', value: 'Истлевшая тряпка культиста (бесполезно)', isCursed: true },
];

function uid(prefix = 'dq'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function isFearHungerQuestActive(state: GameState): boolean {
  return state.settings.packs.length === 1 && state.settings.packs[0] === 'fear_hunger';
}

export function createDungeonFloor(state: GameState): DungeonState {
  const floorIdx = Math.min(DUNGEON_FLOORS.length - 1, Math.max(0, state.round - 1));
  const tpl = DUNGEON_FLOORS[floorIdx];
  return {
    floor: state.round,
    floorTitle: tpl.floorTitle,
    enemyTitle: tpl.enemyTitle,
    enemyDescription: tpl.enemyDescription,
    step: 'combat',
    combatChoices: {},
    combatSummary: [],
    distributorId: null,
    lootPool: [],
    lootAssignments: {},
    resolvedLootNotes: [],
  };
}

function hasCombatEdge(player: Player): boolean {
  if (player.isAmorphousMonster) return true;
  for (const cat of ['profession', 'gear', 'pocket'] as const) {
    const val = player.traits[cat]?.value ?? '';
    const ability = getTraitAbility(cat, val);
    if (ability && (ability.kind === 'harm' || ability.kind === 'protect' || ability.kind === 'coin_flip')) {
      return true;
    }
  }
  return false;
}

function generateLootPool(state: GameState, count: number): DungeonLootItem[] {
  const items: Array<Omit<DungeonLootItem, 'id'>> = [];

  // Make sure medallion halves and blood communion can appear across floors
  const existingValues = state.players.flatMap((p) => p.bonusTraits.map((b) => b.value.toLowerCase()));
  const hasSun = existingValues.some((v) => v.includes('солнце'));
  const hasMoon = existingValues.some((v) => v.includes('луна'));

  if (!hasSun && (state.round === 1 || Math.random() < 0.65)) {
    items.push(MEDALLION_SUN);
  }
  if (!hasMoon && (state.round >= 2 || Math.random() < 0.45)) {
    items.push(MEDALLION_MOON);
  }
  if (Math.random() < 0.65) {
    items.push(BLOOD_COMMUNION_LOOT);
  }

  // Always include at least 1 cursed/junk item if there are >= 2 players
  if (count >= 2) {
    items.push(shuffle(CURSED_LOOT_POOL)[0]);
  }

  const goodShuffled = shuffle(GOOD_LOOT_POOL);
  let gIdx = 0;
  while (items.length < count) {
    if (items.length % 3 === 2) {
      items.push(shuffle(CURSED_LOOT_POOL)[0]);
    } else {
      items.push(goodShuffled[gIdx % goodShuffled.length]);
      gIdx++;
    }
  }

  return shuffle(items.slice(0, count)).map((item) => ({
    ...item,
    id: uid('loot'),
  }));
}

export function resolveDungeonCombat(
  state: GameState,
  helpers: DungeonEngineHelpers
): { state: GameState; error?: string } {
  if (!state.dungeon || state.dungeon.step !== 'combat') {
    return { state, error: 'Сейчас не боевая комната подземелья.' };
  }

  const alivePlayers = state.players.filter((p) => p.alive);
  if (alivePlayers.length === 0) return { state };

  const choices = { ...state.dungeon.combatChoices };
  for (const p of alivePlayers) {
    if (!choices[p.id]) {
      choices[p.id] = 'vanguard';
    }
  }

  const summary: string[] = [];
  const meritScores: Record<string, number> = {};
  let updatedPlayers = [...state.players];

  for (const p of alivePlayers) {
    meritScores[p.id] = 0;
    const choice = choices[p.id];
    const currentActor = updatedPlayers.find((pl) => pl.id === p.id) ?? p;

    if (choice === 'vanguard') {
      const winChance = hasCombatEdge(currentActor) ? 0.78 : 0.45;
      if (Math.random() < winChance) {
        meritScores[p.id] += 3 + Math.random();
        summary.push(`⚔️ ${p.name} пошёл в авангард и оттеснил тварь!`);
      } else {
        const nextHealth = helpers.safeHarmHealth(currentActor);
        updatedPlayers = updatedPlayers.map((pl) =>
          pl.id === p.id
            ? { ...pl, traits: { ...pl.traits, health: { ...pl.traits.health, value: nextHealth } } }
            : pl
        );
        summary.push(`🩸 ${p.name} попал под удар в авангарде (${nextHealth}).`);
      }
    } else if (choice === 'trick') {
      if (Math.random() < 0.55) {
        meritScores[p.id] += 1.5 + Math.random();
        summary.push(`🕵️ ${p.name} ловко обошёл ловушку и вышел сухим из воды.`);
      } else {
        updatedPlayers = updatedPlayers.map((pl) =>
          pl.id === p.id ? { ...pl, voteWeight: Math.max(0, pl.voteWeight - 1) } : pl
        );
        summary.push(`🕯️ ${p.name} в панике потерял самообладание (-1 к голосу в этом раунде).`);
      }
    } else {
      // coin 50/50
      if (Math.random() < 0.5) {
        meritScores[p.id] += 4 + Math.random();
        updatedPlayers = updatedPlayers.map((pl) =>
          pl.id === p.id ? { ...pl, hasImmunity: true } : pl
        );
        summary.push(`🪙 ${p.name} бросил монетку судьбы — ОРЁЛ! Нашёл благословение (иммунитет).`);
      } else {
        const nextHealth = helpers.safeHarmHealth(currentActor);
        updatedPlayers = updatedPlayers.map((pl) =>
          pl.id === p.id
            ? { ...pl, traits: { ...pl.traits, health: { ...pl.traits.health, value: nextHealth } } }
            : pl
        );
        summary.push(`🪙 ${p.name} проиграл бросок монетки — РЕШКА! Получил ранение (${nextHealth}).`);
      }
    }
  }

  const bestPlayer = [...alivePlayers].sort(
    (a, b) => (meritScores[b.id] ?? 0) - (meritScores[a.id] ?? 0)
  )[0];
  const distributorId = bestPlayer?.id ?? alivePlayers[0].id;
  const lootPool = generateLootPool(state, alivePlayers.length);

  const nextDungeon: DungeonState = {
    ...state.dungeon,
    combatChoices: choices,
    combatSummary: summary,
    step: 'loot',
    distributorId,
    lootPool,
    lootAssignments: {},
  };

  const distributorName = bestPlayer?.name ?? 'Раздающий';
  const next = helpers.addSystemChat(
    { ...state, players: updatedPlayers, dungeon: nextDungeon },
    `🕯️ Бой на этаже ${state.dungeon.floor} завершён! Раздающим добычи выбран: ${distributorName}.`
  );
  return { state: next };
}

export function submitDungeonCombatChoice(
  state: GameState,
  playerId: string,
  choice: DungeonCombatChoice,
  helpers: DungeonEngineHelpers
): { state: GameState; error?: string } {
  if (state.phase !== 'discussion' || !state.dungeon || state.dungeon.step !== 'combat') {
    return { state, error: 'Сейчас нельзя сделать выбор в подземелье.' };
  }
  const actor = state.players.find((p) => p.id === playerId && p.alive);
  if (!actor) return { state, error: 'Только живой игрок может участвовать в спуске.' };

  const updatedChoices = {
    ...state.dungeon.combatChoices,
    [playerId]: choice,
  };
  const nextState: GameState = {
    ...state,
    dungeon: {
      ...state.dungeon,
      combatChoices: updatedChoices,
    },
  };

  const aliveIds = nextState.players.filter((p) => p.alive).map((p) => p.id);
  const allChosen = aliveIds.every((id) => Boolean(updatedChoices[id]));
  if (allChosen) {
    return resolveDungeonCombat(nextState, helpers);
  }
  return { state: nextState };
}

export function submitDungeonDistribution(
  state: GameState,
  actorId: string,
  assignments: Record<string, string>,
  helpers: DungeonEngineHelpers
): { state: GameState; error?: string } {
  if (state.phase !== 'discussion' || !state.dungeon || state.dungeon.step !== 'loot') {
    return { state, error: 'Сейчас не фаза раздачи добычи.' };
  }
  if (state.dungeon.distributorId !== actorId) {
    return { state, error: 'Только выбранный Раздающий может распределять добычу.' };
  }

  const alivePlayers = state.players.filter((p) => p.alive);
  const poolById = new Map(state.dungeon.lootPool.map((item) => [item.id, item]));
  const usedLootIds = new Set<string>();

  for (const p of alivePlayers) {
    const lootId = assignments[p.id];
    if (!lootId || !poolById.has(lootId) || usedLootIds.has(lootId)) {
      return { state, error: 'Каждому живому игроку нужно выдать уникальную карточку добычи.' };
    }
    usedLootIds.add(lootId);
  }

  const combinedMessages: string[] = [];
  const updatedPlayers = state.players.map((p) => {
    if (!p.alive) return p;
    const loot = poolById.get(assignments[p.id]);
    if (!loot) return p;
    const bonus: BonusTrait = {
      id: loot.id,
      label: loot.label,
      value: loot.value,
      revealed: false, // Closed distribution: players see only their own loot
    };
    const nextPlayer: Player = {
      ...p,
      bonusTraits: [...p.bonusTraits, bonus],
    };
    const merged = helpers.combineMedallionIfReady(nextPlayer);
    if (merged.combined) {
      combinedMessages.push(
        `🏅 ${p.name} собрал обе половинки медальона Древнего бога! Его здоровье теперь абсолютно и неуязвимо!`
      );
    }
    return merged.player;
  });

  const actorName = state.players.find((p) => p.id === actorId)?.name ?? 'Раздающий';
  let next: GameState = {
    ...state,
    players: updatedPlayers,
    dungeon: {
      ...state.dungeon,
      step: 'done',
      lootAssignments: assignments,
      resolvedLootNotes: [
        `${actorName} распределил ${alivePlayers.length} наград(ы) в закрытую. Смотрите своё досье!`,
      ],
    },
  };
  next = helpers.addSystemChat(
    next,
    `🎁 ${actorName} раздал добычу подземелья в закрытую! Проверьте свои доп. поля.`
  );
  for (const msg of combinedMessages) {
    next = helpers.addSystemChat(next, msg);
  }
  return { state: next };
}

export function runDungeonBotTurn(
  state: GameState,
  helpers: DungeonEngineHelpers
): { state: GameState; acted: boolean } {
  if (state.phase !== 'discussion' || !state.dungeon) {
    return { state, acted: false };
  }

  if (state.dungeon.step === 'combat') {
    const pendingBot = state.players.find(
      (p) => p.isBot && p.alive && !state.dungeon!.combatChoices[p.id]
    );
    if (!pendingBot) return { state, acted: false };

    let choice: DungeonCombatChoice = 'trick';
    if (hasCombatEdge(pendingBot)) {
      choice = 'vanguard';
    } else if (pendingBot.name === 'Бот Кахара' || Math.random() < 0.3) {
      choice = 'coin';
    } else if (Math.random() < 0.45) {
      choice = 'vanguard';
    }

    const res = submitDungeonCombatChoice(state, pendingBot.id, choice, helpers);
    return { state: res.state, acted: !res.error };
  }

  if (state.dungeon.step === 'loot' && state.dungeon.distributorId) {
    const distBot = state.players.find(
      (p) => p.id === state.dungeon!.distributorId && p.isBot && p.alive
    );
    if (!distBot) return { state, acted: false };

    const alivePlayers = state.players.filter((p) => p.alive);
    // Bot keeps a good item for itself and shuffles the rest
    const sortedLoot = [...state.dungeon.lootPool].sort(
      (a, b) => Number(Boolean(a.isCursed)) - Number(Boolean(b.isCursed))
    );
    const assignments: Record<string, string> = {};
    assignments[distBot.id] = sortedLoot[0].id;
    const remainingLoot = shuffle(sortedLoot.slice(1));
    const others = alivePlayers.filter((p) => p.id !== distBot.id);
    others.forEach((p, idx) => {
      assignments[p.id] = remainingLoot[idx].id;
    });

    const res = submitDungeonDistribution(state, distBot.id, assignments, helpers);
    return { state: res.state, acted: !res.error };
  }

  return { state, acted: false };
}
