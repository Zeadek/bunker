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
  onVoteDistributor: (targetPlayerId: string) => void;
  onResolveDistributor: () => void;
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
  onVoteDistributor,
  onResolveDistributor,
  onDistributeLoot,
}) => {
  const alivePlayers = players.filter((p) => p.alive);
  const myChoice = dungeon.combatChoices[meId];
  const chosenCount = alivePlayers.filter((p) => Boolean(dungeon.combatChoices[p.id])).length;
  const myDistVote = dungeon.distributorVotes?.[meId];
  const distVotedCount = alivePlayers.filter((p) => Boolean(dungeon.distributorVotes?.[p.id])).length;
  const distributor = players.find((p) => p.id === dungeon.distributorId);
  const isDistributor = meId === dungeon.distributorId;

  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [selectedLootId, setSelectedLootId] = useState<string | null>(null);

  useEffect(() => {
    if (dungeon.step === 'loot') {
      setAssignments({});
      setSelectedLootId(null);
    }
  }, [dungeon.step, dungeon.floor]);

  const assignedLootIds = new Set(Object.values(assignments).filter(Boolean));
  const unassignedLoot = dungeon.lootPool.filter((item) => !assignedLootIds.has(item.id));

  const assignLootToPlayer = (playerId: string, lootId: string) => {
    setAssignments((prev) => {
      const next = { ...prev };
      // Remove lootId from any previous player so cards never duplicate
      for (const [pid, lid] of Object.entries(next)) {
        if (lid === lootId) delete next[pid];
      }
      next[playerId] = lootId;
      return next;
    });
    setSelectedLootId(null);
  };

  const clearPlayerLoot = (playerId: string) => {
    setAssignments((prev) => {
      const next = { ...prev };
      delete next[playerId];
      return next;
    });
  };

  const randomizeRemaining = () => {
    const shuffledPool = [...dungeon.lootPool].sort(() => Math.random() - 0.5);
    const shuffledPlayers = [...alivePlayers].sort(() => Math.random() - 0.5);
    const next: Record<string, string> = {};
    for (let i = 0; i < Math.min(shuffledPool.length, shuffledPlayers.length); i++) {
      next[shuffledPlayers[i].id] = shuffledPool[i].id;
    }
    setAssignments(next);
    setSelectedLootId(null);
  };

  const assignedCount = Object.values(assignments).filter(Boolean).length;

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
            : dungeon.step === 'elect_distributor'
              ? `Выбор Раздающего (${distVotedCount}/${alivePlayers.length})`
              : dungeon.step === 'loot'
                ? `Делёжка (${assignedCount}/${dungeon.lootPool.length})`
                : 'Этаж пройден'}
        </span>
      </div>

      <div style={{ fontSize: 13, color: 'var(--muted)' }}>{dungeon.enemyDescription}</div>

      {dungeon.step === 'combat' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {meAlive ? (
            myChoice ? (
              <div className="badge badge-ok" style={{ alignSelf: 'flex-start' }}>
                ✓ Ваш выбор сделан. Ждём остальных...
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button className="btn btn-danger" style={{ fontSize: 12 }} onClick={() => onCombatChoice('vanguard')}>
                  ⚔️ Авангард (бой / риск гибели)
                </button>
                <button className="btn btn-outline" style={{ fontSize: 12 }} onClick={() => onCombatChoice('trick')}>
                  🕵️ Обман (риск голоса и раны)
                </button>
                <button className="btn btn-amber" style={{ fontSize: 12 }} onClick={() => onCombatChoice('coin')}>
                  🪙 Монетка 50/50 (иммунитет / смерть)
                </button>
                {alivePlayers.length >= 4 && (
                  <button
                    className="btn btn-outline"
                    style={{ fontSize: 12, borderColor: 'rgba(239,68,68,0.5)', color: '#fca5a5' }}
                    title="Если ещё один игрок выберет это, вы сольётесь в сильного Брака плоти (один выбывает)"
                    onClick={() => onCombatChoice('marriage')}
                  >
                    🩸 Союз плоти (слияние двоих)
                  </button>
                )}
              </div>
            )
          ) : (
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Вы выбыли и наблюдаете за спуском.</div>
          )}

          {isHost && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-outline" style={{ fontSize: 11, padding: '4px 10px' }} onClick={onResolveCombat}>
                Завершить бой сейчас
              </button>
            </div>
          )}
        </div>
      )}

      {dungeon.combatSummary.length > 0 && (
        <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, maxHeight: 140, overflowY: 'auto' }}>
          {dungeon.combatSummary.map((line, idx) => (
            <div key={idx}>{line}</div>
          ))}
        </div>
      )}

      {dungeon.step === 'elect_distributor' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--amber)' }}>
            🗳️ Выберите Раздающего — кому доверите распределить найденные припасы?
          </div>
          {meAlive ? (
            myDistVote ? (
              <div className="badge badge-ok" style={{ alignSelf: 'flex-start' }}>
                ✓ Вы проголосовали за: {players.find((p) => p.id === myDistVote)?.name ?? 'игрока'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {alivePlayers.map((p) => (
                  <button
                    key={p.id}
                    className="btn btn-outline"
                    style={{ fontSize: 12, padding: '5px 10px' }}
                    onClick={() => onVoteDistributor(p.id)}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            )
          ) : (
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Ожидаем голосования живых игроков...</div>
          )}
          {isHost && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-outline" style={{ fontSize: 11, padding: '4px 10px' }} onClick={onResolveDistributor}>
                Выбрать Раздающего сейчас
              </button>
            </div>
          )}
        </div>
      )}

      {dungeon.step === 'loot' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#34d399' }}>
            🎁 Раздающий: {distributor?.name ?? '—'} (найдено {dungeon.lootPool.length} припасов на {alivePlayers.length} живых)
          </div>

          {isDistributor ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                Перетащите карточку на игрока или кликните по карточке → затем по плитке игрока. Лишних припасов нет — кто-то останется с пустыми руками!
              </div>

              {/* Physical Loot Cards on the table */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 6,
                  padding: 8,
                  borderRadius: 10,
                  background: 'rgba(15, 23, 42, 0.75)',
                  border: '1px dashed var(--border)',
                }}
              >
                {unassignedLoot.length === 0 ? (
                  <span style={{ fontSize: 12, color: '#34d399' }}>✓ Все припасы распределены по игрокам!</span>
                ) : (
                  unassignedLoot.map((item) => {
                    const isSelected = selectedLootId === item.id;
                    return (
                      <div
                        key={item.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', item.id);
                          setSelectedLootId(item.id);
                        }}
                        onClick={() => setSelectedLootId(isSelected ? null : item.id)}
                        style={{
                          cursor: 'grab',
                          padding: '6px 10px',
                          borderRadius: 8,
                          fontSize: 12,
                          fontWeight: 600,
                          border: isSelected ? '2px solid var(--amber)' : '1px solid var(--border)',
                          background: item.isCursed ? 'rgba(127, 29, 29, 0.35)' : 'rgba(30, 41, 59, 0.9)',
                          color: 'var(--text)',
                          userSelect: 'none',
                        }}
                      >
                        📦 {item.value}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Player Drop Tiles */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))', gap: 6 }}>
                {alivePlayers.map((p) => {
                  const assignedId = assignments[p.id];
                  const assignedItem = dungeon.lootPool.find((i) => i.id === assignedId);
                  return (
                    <div
                      key={p.id}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const lid = e.dataTransfer.getData('text/plain') || selectedLootId;
                        if (lid) assignLootToPlayer(p.id, lid);
                      }}
                      onClick={() => {
                        if (selectedLootId) {
                          assignLootToPlayer(p.id, selectedLootId);
                        } else if (assignedItem) {
                          clearPlayerLoot(p.id);
                        }
                      }}
                      style={{
                        padding: '7px 9px',
                        borderRadius: 8,
                        border: assignedItem
                          ? '1px solid rgba(16, 185, 129, 0.55)'
                          : selectedLootId
                            ? '1px dashed var(--amber)'
                            : '1px solid var(--border)',
                        background: assignedItem ? 'rgba(16, 185, 129, 0.1)' : 'rgba(15, 23, 42, 0.45)',
                        cursor: selectedLootId || assignedItem ? 'pointer' : 'default',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3,
                      }}
                    >
                      <span style={{ fontSize: 12, fontWeight: 700 }}>{p.name}</span>
                      <span style={{ fontSize: 11, color: assignedItem ? '#34d399' : 'var(--muted)' }}>
                        {assignedItem ? `🎁 ${assignedItem.value} (снять ×)` : 'Пусто'}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <button className="btn btn-outline" style={{ fontSize: 12 }} onClick={randomizeRemaining}>
                  🎲 Раздать случайно
                </button>
                <button
                  className="btn btn-amber"
                  style={{ fontSize: 12 }}
                  disabled={assignedCount === 0}
                  onClick={() => onDistributeLoot(assignments)}
                >
                  🎁 Подтвердить раздачу ({assignedCount})
                </button>
              </div>
            </div>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              Ожидаем, пока {distributor?.name ?? 'Раздающий'} распределит {dungeon.lootPool.length} припас(ов) в закрытую...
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
