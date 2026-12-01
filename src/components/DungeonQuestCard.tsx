import React, { useEffect, useState } from 'react';
import { DungeonCombatChoice, DungeonState, PublicPlayer } from '../game/types';

interface DungeonQuestCardProps {
  dungeon: DungeonState;
  meId: string;
  meAlive: boolean;
  isHost: boolean;
  players: PublicPlayer[];
  onCombatChoice: (choice: DungeonCombatChoice) => void;
  onResolveCombat: () => void;
  onDistributeLoot: (assignments: Record<string, string>) => void;
}

export const DungeonQuestCard: React.FC<DungeonQuestCardProps> = ({
  dungeon,
  meId,
  meAlive,
  isHost,
  players,
  onCombatChoice,
  onResolveCombat,
  onDistributeLoot,
}) => {
  const alivePlayers = players.filter((p) => p.alive);
  const myChoice = dungeon.combatChoices[meId];
  const chosenCount = alivePlayers.filter((p) => Boolean(dungeon.combatChoices[p.id])).length;
  const distributor = players.find((p) => p.id === dungeon.distributorId);
  const isDistributor = meId === dungeon.distributorId;

  const [assignments, setAssignments] = useState<Record<string, string>>({});

  useEffect(() => {
    if (dungeon.step === 'loot' && isDistributor && dungeon.lootPool.length >= alivePlayers.length) {
      const initial: Record<string, string> = {};
      alivePlayers.forEach((p, idx) => {
        if (dungeon.lootPool[idx]) {
          initial[p.id] = dungeon.lootPool[idx].id;
        }
      });
      setAssignments(initial);
    }
  }, [dungeon.step, dungeon.floor, isDistributor, dungeon.lootPool.length, alivePlayers.length]);

  const randomizeAssignments = () => {
    const shuffled = [...dungeon.lootPool].sort(() => Math.random() - 0.5);
    const next: Record<string, string> = {};
    alivePlayers.forEach((p, idx) => {
      if (shuffled[idx]) next[p.id] = shuffled[idx].id;
    });
    setAssignments(next);
  };

  const assignedValues = Object.values(assignments);
  const allUniqueAssigned =
    alivePlayers.every((p) => Boolean(assignments[p.id])) &&
    new Set(assignedValues).size === alivePlayers.length;

  return (
    <div
      className="card"
      style={{
        borderColor: 'rgba(245, 158, 11, 0.45)',
        background: 'linear-gradient(180deg, rgba(127, 29, 29, 0.16), rgba(17, 24, 39, 0.85))',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--amber)' }}>
          🕯️ {dungeon.floorTitle} — {dungeon.enemyTitle}
        </div>
        <span className="badge badge-amber">
          {dungeon.step === 'combat'
            ? `Бой (${chosenCount}/${alivePlayers.length})`
            : dungeon.step === 'loot'
              ? 'Комната наград'
              : 'Этаж пройден'}
        </span>
      </div>

      <div style={{ fontSize: 13, color: 'var(--muted)' }}>{dungeon.enemyDescription}</div>

      {dungeon.step === 'combat' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {meAlive ? (
            myChoice ? (
              <div className="badge badge-ok" style={{ alignSelf: 'flex-start' }}>
                ✓ Выбор сделан ({myChoice === 'vanguard' ? 'Авангард' : myChoice === 'trick' ? 'Обман' : 'Монетка'}). Ждём остальных...
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button className="btn btn-danger" style={{ fontSize: 12 }} onClick={() => onCombatChoice('vanguard')}>
                  ⚔️ Авангард (бой / награда)
                </button>
                <button className="btn btn-outline" style={{ fontSize: 12 }} onClick={() => onCombatChoice('trick')}>
                  🕵️ Обман (риск голоса)
                </button>
                <button className="btn btn-amber" style={{ fontSize: 12 }} onClick={() => onCombatChoice('coin')}>
                  🪙 Монетка 50/50 (иммунитет / рана)
                </button>
              </div>
            )
          ) : (
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Вы изгнаны и наблюдаете за спуском.</div>
          )}

          {isHost && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-outline" style={{ fontSize: 11, padding: '4px 10px' }} onClick={onResolveCombat}>
                Завершить комнату сейчас
              </button>
            </div>
          )}
        </div>
      )}

      {dungeon.combatSummary.length > 0 && (
        <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          {dungeon.combatSummary.map((line, idx) => (
            <div key={idx}>{line}</div>
          ))}
        </div>
      )}

      {dungeon.step === 'loot' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#34d399' }}>
            🎁 Раздающий добычу: {distributor?.name ?? '—'}
          </div>

          {isDistributor ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                Распределите по 1 карточке каждому живому игроку в закрытую (только вы видите весь список):
              </div>
              {alivePlayers.map((p) => (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ minWidth: 110, fontSize: 13, fontWeight: 600 }}>{p.name}</span>
                  <select
                    className="input"
                    style={{ flex: 1, minWidth: 200, fontSize: 12, padding: '5px 8px' }}
                    value={assignments[p.id] ?? ''}
                    onChange={(e) => setAssignments((prev) => ({ ...prev, [p.id]: e.target.value }))}
                  >
                    {dungeon.lootPool.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.value}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <button className="btn btn-outline" style={{ fontSize: 12 }} onClick={randomizeAssignments}>
                  🎲 Перемешать
                </button>
                <button
                  className="btn btn-amber"
                  style={{ fontSize: 12 }}
                  disabled={!allUniqueAssigned}
                  onClick={() => onDistributeLoot(assignments)}
                >
                  🎁 Раздать в закрытую
                </button>
              </div>
              {!allUniqueAssigned && (
                <div style={{ fontSize: 11, color: '#f87171' }}>
                  Каждая карточка должна быть выдана ровно одному игроку без повторов.
                </div>
              )}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              Ожидаем, пока {distributor?.name ?? 'Раздающий'} распределит трофеи в закрытую...
            </div>
          )}
        </div>
      )}

      {dungeon.step === 'done' && dungeon.resolvedLootNotes.length > 0 && (
        <div style={{ fontSize: 12, color: '#34d399' }}>
          {dungeon.resolvedLootNotes.join(' ')}
        </div>
      )}
    </div>
  );
};
