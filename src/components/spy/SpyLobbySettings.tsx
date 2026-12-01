import React from 'react';
import { DEFAULT_SPY_SETTINGS } from '../../game/spy/spyEngine';
import type { SpyPackId, SpySettings } from '../../game/spy/spyTypes';
import { SPY_VARIANTS, SPY_WORD_PACKS } from '../../game/spy/spyWords';

interface SpyLobbySettingsProps {
  value?: SpySettings;
  onChange: (next: SpySettings) => void;
}

export const SpyLobbySettings: React.FC<SpyLobbySettingsProps> = ({ value, onChange }) => {
  const spyCfg: SpySettings = value ?? DEFAULT_SPY_SETTINGS;
  const updateSpy = (patch: Partial<SpySettings>) => onChange({ ...spyCfg, ...patch });

  const toggleSpyPack = (pid: SpyPackId) => {
    const has = spyCfg.packs.includes(pid);
    if (has && spyCfg.packs.length <= 1) return;
    updateSpy({
      packs: has ? spyCfg.packs.filter((id) => id !== pid) : [...spyCfg.packs, pid],
    });
  };

  const activeVariant = SPY_VARIANTS.find((v) => v.id === spyCfg.variant) ?? SPY_VARIANTS[0];

  return (
    <div className="card-subtle" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>
          Версия игры «Шпион»:
        </span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {SPY_VARIANTS.map((v) => {
            const selected = spyCfg.variant === v.id;
            return (
              <button
                key={v.id}
                type="button"
                className={`btn ${selected ? 'btn-primary' : 'btn-outline'}`}
                style={{ padding: '5px 10px', fontSize: 12 }}
                onClick={() => updateSpy({ variant: v.id })}
              >
                {v.name}
              </button>
            );
          })}
        </div>
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
          <strong style={{ color: '#fbbf24' }}>{activeVariant.badge}:</strong> {activeVariant.shortDesc}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>Шпионов:</span>
        {(
          [
            { val: 1, label: '1 шпион' },
            { val: 2, label: '2 шпиона' },
            { val: 0, label: 'Авто (1–2)' },
          ] as const
        ).map((opt) => (
          <button
            key={opt.val}
            type="button"
            className={`btn ${spyCfg.spyCount === opt.val ? 'btn-primary' : 'btn-outline'}`}
            style={{ padding: '4px 10px', fontSize: 12 }}
            onClick={() => updateSpy({ spyCount: opt.val })}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>Наборы слов:</span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {SPY_WORD_PACKS.map((p) => {
            const active = spyCfg.packs.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                className={`btn ${active ? 'btn-primary' : 'btn-outline'}`}
                style={{ padding: '5px 10px', fontSize: 12 }}
                onClick={() => toggleSpyPack(p.id)}
              >
                {p.emoji} {p.name}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={spyCfg.spyLastChance}
            onChange={(e) => updateSpy({ spyLastChance: e.target.checked })}
          />
          Последний шанс угадать слово при поимке
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={spyCfg.spyCanGuessEarly}
            onChange={(e) => updateSpy({ spyCanGuessEarly: e.target.checked })}
          />
          Шпион может назвать слово досрочно
        </label>
      </div>
    </div>
  );
};
