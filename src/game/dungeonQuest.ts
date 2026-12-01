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
  value: 'Половинка медальона: Солнце',
};

const MEDALLION_MOON: Omit<DungeonLootItem, 'id'> = {
  label: 'Талисман',
  value: 'Половинка медальона: Луна',
};

const BLOOD_COMMUNION_LOOT: Omit<DungeonLootItem, 'id'> = {
  label: 'Запретный дар',
  value: 'Причастие крови',
};

const REVIVE_SCROLL_LOOT: Omit<DungeonLootItem, 'id'> = {
  label: 'Реликвия',
  value: 'Свиток некромантии',
};

const COMMON_LOOT_POOL: Array<Omit<DungeonLootItem, 'id'>> = [
  { label: 'Припасы', value: 'Бинт и флакон зелья лечения' },
  { label: 'Припасы', value: 'Тусклый факел' },
  { label: 'Припасы', value: 'Сухой паёк на два дня' },
  { label: 'Находка', value: 'Ржавый ключ от камер' },
  { label: 'Находка', value: 'Пустая стеклянная фляга' },
  { label: 'Фолиант', value: 'Том просвещения для разведки тайн' },
  { label: 'Талисман', value: 'Монетка судьбы' },
  { label: 'Снаряжение', value: 'Костяная пила для ампутации' },
  { label: 'Реликвия', value: 'Оберег защиты от изгнания' },
];

const CURSED_LOOT_POOL: Array<Omit<DungeonLootItem, 'id'>> = [
  { label: 'Проклятый трофей', value: 'Гнилой паёк из камер', isCursed: true },
  { label: 'Проклятый трофей', value: 'Ржавый обломок кандалов', isCursed: true },
  { label: 'Проклятый трофей', value: 'Истлевшая тряпка культиста', isCursed: true },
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
    distributorVotes: {},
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

function isCriticallyHurt(player: Player): boolean {
  const low = player.traits.health.value.toLowerCase();
  return low.includes('тяжёлая стадия') || low.includes('критическое');
}

function generateLootPool(state: GameState, aliveCount: number): DungeonLootItem[] {
  // Real scarcity: fewer items than alive players (2..6)
  const targetCount = Math.max(2, Math.min(6, Math.ceil(aliveCount * 0.55)));
  const items: Array<Omit<DungeonLootItem, 'id'>> = [];

  const existingValues = state.players.flatMap((p) => p.bonusTraits.map((b) => b.value.toLowerCase()));
  const hasSun = existingValues.some((v) => v.includes('солнце'));
  const hasMoon = existingValues.some((v) => v.includes('луна'));
  const hasExiled = state.players.some((p) => !p.alive && !p.escapedVictory);

  if (!hasSun && (state.round === 1 || Math.random() < 0.45)) {
    items.push(MEDALLION_SUN);
  }
  if (!hasMoon && state.round >= 2 && Math.random() < 0.45) {
    items.push(MEDALLION_MOON);
  }
  if (Math.random() < 0.4) {
    items.push(BLOOD_COMMUNION_LOOT);
  }
  if (hasExiled && Math.random() < 0.35) {
    items.push(REVIVE_SCROLL_LOOT);
  }

  if (targetCount >= 3) {
    items.push(shuffle(CURSED_LOOT_POOL)[0]);
  }

  const commonShuffled = shuffle(COMMON_LOOT_POOL);
  let idx = 0;
  while (items.length < targetCount) {
    items.push(commonShuffled[idx % commonShuffled.length]);
    idx++;
  }

  return shuffle(items.slice(0, targetCount)).map((item) => ({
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
  let updatedPlayers = [...state.players];
  const floor = state.dungeon.floor;

  // Handle Marriage of Flesh pairs first
  const marriageCandidates = alivePlayers.filter((p) => choices[p.id] === 'marriage');
  const mergedOutIds = new Set<string>();
  for (let i = 0; i + 1 < marriageCandidates.length; i += 2) {
    const primary = marriageCandidates[i];
    const partner = marriageCandidates[i + 1];
    mergedOutIds.add(partner.id);
    updatedPlayers = updatedPlayers.map((pl) => {
      if (pl.id === primary.id) {
        return {
          ...pl,
          hasImmunity: true,
          voteWeight: pl.voteWeight + 1,
          traits: {
            ...pl.traits,
            health: { ...pl.traits.health, value: 'Брак плоти (сильное слияние)', revealed: true },
          },
        };
      }
      if (pl.id === partner.id) {
        return { ...pl, alive: false, hasImmunity: false, voteWeight: 1 };
      }
      return pl;
    });
    summary.push(
      `🩸 ${primary.name} и ${partner.name} слились в «Брак плоти» — один стал могучим, второй растворился в союзе!`
    );
  }
  if (marriageCandidates.length % 2 === 1) {
    const loner = marriageCandidates[marriageCandidates.length - 1];
    updatedPlayers = updatedPlayers.map((pl) =>
      pl.id === loner.id ? { ...pl, voteWeight: Math.max(0, pl.voteWeight - 1) } : pl
    );
    summary.push(`🕯️ ${loner.name} звал кого-то в «Союз плоти», но все отшатнулись (-1 к голосу).`);
  }

  for (const p of alivePlayers) {
    if (mergedOutIds.has(p.id) || choices[p.id] === 'marriage') continue;
    const choice = choices[p.id];
    const actor = updatedPlayers.find((pl) => pl.id === p.id) ?? p;
    if (!actor.alive) continue;

    if (choice === 'vanguard') {
      const winChance = hasCombatEdge(actor) ? 0.75 : 0.42;
      if (Math.random() < winChance) {
        summary.push(`⚔️ ${p.name} пошёл в авангард и удержал натиск врага!`);
      } else {
        const fatalChance = isCriticallyHurt(actor) ? 0.35 : floor >= 3 ? 0.2 : 0;
        if (!actor.medallionImmunity && !actor.isAmorphousMonster && Math.random() < fatalChance) {
          updatedPlayers = updatedPlayers.map((pl) =>
            pl.id === p.id ? { ...pl, alive: false, hasImmunity: false, voteWeight: 1 } : pl
          );
          summary.push(`💀 ${p.name} пал в бою на этаже ${floor}!`);
        } else {
          const nextHealth = helpers.safeHarmHealth(actor);
          updatedPlayers = updatedPlayers.map((pl) =>
            pl.id === p.id
              ? { ...pl, traits: { ...pl.traits, health: { ...pl.traits.health, value: nextHealth } } }
              : pl
          );
          summary.push(`🩸 ${p.name} получил ранение в авангарде (${nextHealth}).`);
        }
      }
    } else if (choice === 'trick') {
      if (Math.random() < 0.55) {
        summary.push(`🕵️ ${p.name} ловко проскочил ловушки этажа.`);
      } else {
        const nextHealth = helpers.safeHarmHealth(actor);
        updatedPlayers = updatedPlayers.map((pl) =>
          pl.id === p.id
            ? {
                ...pl,
                voteWeight: Math.max(0, pl.voteWeight - 1),
                traits: { ...pl.traits, health: { ...pl.traits.health, value: nextHealth } },
              }
            : pl
        );
        summary.push(`🕯️ ${p.name} угодил в ловушку (-1 к голосу и ${nextHealth}).`);
      }
    } else {
      // coin 50/50: high reward, lethal risk
      if (Math.random() < 0.5) {
        updatedPlayers = updatedPlayers.map((pl) =>
          pl.id === p.id ? { ...pl, hasImmunity: true } : pl
        );
        summary.push(`🪙 ${p.name} вытянул ОРЛА! Благословение судьбы (иммунитет от изгнания).`);
      } else {
        const fatalChance = isCriticallyHurt(actor) ? 0.5 : floor >= 3 ? 0.4 : 0.18;
        if (!actor.medallionImmunity && !actor.isAmorphousMonster && Math.random() < fatalChance) {
          updatedPlayers = updatedPlayers.map((pl) =>
            pl.id === p.id ? { ...pl, alive: false, hasImmunity: false, voteWeight: 1 } : pl
          );
          summary.push(`💀 ${p.name} проиграл бросок монетки — РЕШКА! Смертельная ловушка.`);
        } else {
          const nextHealth = helpers.safeHarmHealth(actor);
          updatedPlayers = updatedPlayers.map((pl) =>
            pl.id === p.id
              ? { ...pl, traits: { ...pl.traits, health: { ...pl.traits.health, value: nextHealth } } }
              : pl
          );
          summary.push(`🪙 ${p.name} проиграл монетку — РЕШКА! Тяжёлая рана (${nextHealth}).`);
        }
      }
    }
  }

  const remainingAlive = updatedPlayers.filter((p) => p.alive);
  if (remainingAlive.length === 0) {
    const deadDungeon: DungeonState = {
      ...state.dungeon,
      combatChoices: choices,
      combatSummary: summary,
      step: 'done',
    };
    return {
      state: helpers.addSystemChat(
        { ...state, players: updatedPlayers, dungeon: deadDungeon },
        `💀 Никто не пережил этаж ${floor}.`
      ),
    };
  }

  const nextDungeon: DungeonState = {
    ...state.dungeon,
    combatChoices: choices,
    combatSummary: summary,
    step: 'elect_distributor',
    distributorVotes: {},
    distributorId: null,
    lootPool: [],
    lootAssignments: {},
  };

  const next = helpers.addSystemChat(
    { ...state, players: updatedPlayers, dungeon: nextDungeon },
    `🕯️ Бой на этаже ${floor} окончен! Выберите Раздающего для дележки найденных припасов.`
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
  if (aliveIds.every((id) => Boolean(updatedChoices[id]))) {
    return resolveDungeonCombat(nextState, helpers);
  }
  return { state: nextState };
}

export function resolveDungeonDistributor(
  state: GameState,
  helpers: DungeonEngineHelpers
): { state: GameState; error?: string } {
  if (!state.dungeon || state.dungeon.step !== 'elect_distributor') {
    return { state, error: 'Сейчас не голосование за Раздающего.' };
  }
  const alivePlayers = state.players.filter((p) => p.alive);
  if (alivePlayers.length === 0) return { state };

  const tally = new Map<string, number>();
  for (const p of alivePlayers) tally.set(p.id, 0);
  for (const targetId of Object.values(state.dungeon.distributorVotes)) {
    if (tally.has(targetId)) {
      tally.set(targetId, (tally.get(targetId) ?? 0) + 1);
    }
  }
  const sorted = [...tally.entries()].sort((a, b) => b[1] - a[1]);
  const topScore = sorted[0]?.[1] ?? 0;
  const leaders = sorted.filter(([, s]) => s === topScore).map(([id]) => id);
  const pickedId = leaders[Math.floor(Math.random() * leaders.length)] ?? alivePlayers[0].id;
  const pickedName = alivePlayers.find((p) => p.id === pickedId)?.name ?? 'Раздающий';

  const lootPool = generateLootPool(state, alivePlayers.length);
  const nextDungeon: DungeonState = {
    ...state.dungeon,
    step: 'loot',
    distributorId: pickedId,
    lootPool,
  };

  return {
    state: helpers.addSystemChat(
      { ...state, dungeon: nextDungeon },
      `🎁 Группа выбрала Раздающего: ${pickedName}! Найдено ${lootPool.length} припасов на ${alivePlayers.length} чел.`
    ),
  };
}

export function submitDistributorVote(
  state: GameState,
  voterId: string,
  targetPlayerId: string,
  helpers: DungeonEngineHelpers
): { state: GameState; error?: string } {
  if (state.phase !== 'discussion' || !state.dungeon || state.dungeon.step !== 'elect_distributor') {
    return { state, error: 'Сейчас не выбор Раздающего.' };
  }
  const voter = state.players.find((p) => p.id === voterId && p.alive);
  const target = state.players.find((p) => p.id === targetPlayerId && p.alive);
  if (!voter || !target) return { state, error: 'Выберите живого игрока.' };

  const nextVotes = {
    ...state.dungeon.distributorVotes,
    [voterId]: targetPlayerId,
  };
  const nextState: GameState = {
    ...state,
    dungeon: {
      ...state.dungeon,
      distributorVotes: nextVotes,
    },
  };

  const aliveIds = nextState.players.filter((p) => p.alive).map((p) => p.id);
  if (aliveIds.every((id) => Boolean(nextVotes[id]))) {
    return resolveDungeonDistributor(nextState, helpers);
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

  const aliveIds = new Set(state.players.filter((p) => p.alive).map((p) => p.id));
  const poolById = new Map(state.dungeon.lootPool.map((item) => [item.id, item]));
  const usedLootIds = new Set<string>();
  const cleanAssignments: Record<string, string> = {};

  for (const [playerId, lootId] of Object.entries(assignments)) {
    if (!lootId) continue;
    if (!aliveIds.has(playerId) || !poolById.has(lootId) || usedLootIds.has(lootId)) {
      return { state, error: 'Некорректное распределение карточек.' };
    }
    usedLootIds.add(lootId);
    cleanAssignments[playerId] = lootId;
  }

  if (Object.keys(cleanAssignments).length === 0 && state.dungeon.lootPool.length > 0) {
    return { state, error: 'Раздайте хотя бы один предмет из найденных.' };
  }

  const combinedMessages: string[] = [];
  const updatedPlayers = state.players.map((p) => {
    const lootId = cleanAssignments[p.id];
    if (!p.alive || !lootId) return p;
    const loot = poolById.get(lootId);
    if (!loot) return p;
    const bonus: BonusTrait = {
      id: loot.id,
      label: loot.label,
      value: loot.value,
      revealed: false,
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
  const givenCount = Object.keys(cleanAssignments).length;
  let next: GameState = {
    ...state,
    players: updatedPlayers,
    dungeon: {
      ...state.dungeon,
      step: 'done',
      lootAssignments: cleanAssignments,
      resolvedLootNotes: [
        `${actorName} распределил ${givenCount} припасов в закрытую. Кому досталось — смотрите в своём досье!`,
      ],
    },
  };
  next = helpers.addSystemChat(
    next,
    `🎁 ${actorName} раздал ${givenCount} припасов в закрытую!`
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
    } else if (isCriticallyHurt(pendingBot) && state.round >= 2 && Math.random() < 0.4) {
      choice = 'marriage';
    } else if (pendingBot.name === 'Бот Кахара' || Math.random() < 0.25) {
      choice = 'coin';
    } else if (Math.random() < 0.5) {
      choice = 'vanguard';
    }

    const res = submitDungeonCombatChoice(state, pendingBot.id, choice, helpers);
    return { state: res.state, acted: !res.error };
  }

  if (state.dungeon.step === 'elect_distributor') {
    const pendingBot = state.players.find(
      (p) => p.isBot && p.alive && !state.dungeon!.distributorVotes[p.id]
    );
    if (!pendingBot) return { state, acted: false };
    const alivePlayers = state.players.filter((p) => p.alive);
    const target =
      Math.random() < 0.35
        ? pendingBot
        : alivePlayers[Math.floor(Math.random() * alivePlayers.length)];
    const res = submitDistributorVote(state, pendingBot.id, target.id, helpers);
    return { state: res.state, acted: !res.error };
  }

  if (state.dungeon.step === 'loot' && state.dungeon.distributorId) {
    const distBot = state.players.find(
      (p) => p.id === state.dungeon!.distributorId && p.isBot && p.alive
    );
    if (!distBot) return { state, acted: false };

    const alivePlayers = state.players.filter((p) => p.alive);
    const sortedLoot = [...state.dungeon.lootPool].sort(
      (a, b) => Number(Boolean(a.isCursed)) - Number(Boolean(b.isCursed))
    );
    const assignments: Record<string, string> = {};
    if (sortedLoot.length > 0) {
      assignments[distBot.id] = sortedLoot[0].id;
    }
    const remainingLoot = shuffle(sortedLoot.slice(1));
    const others = shuffle(alivePlayers.filter((p) => p.id !== distBot.id));
    for (let i = 0; i < Math.min(others.length, remainingLoot.length); i++) {
      assignments[others[i].id] = remainingLoot[i].id;
    }

    const res = submitDungeonDistribution(state, distBot.id, assignments, helpers);
    return { state: res.state, acted: !res.error };
  }

  return { state, acted: false };
}
