import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Eye,
  Flame,
  FlaskConical,
  Layers,
  LogOut,
  Play,
  Settings,
  Shield,
  Sparkles,
  Users,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { getAbilityShortBadge } from '../game/abilities';
import { ALL_PACKS, SPECIAL_CARD_TEMPLATES } from '../game/data';
import { computeAutoBunkerSeats } from '../game/engine';
import { DEFAULT_SPY_SETTINGS } from '../game/spy/spyEngine';
import type { SpyPackId, SpySettings } from '../game/spy/spyTypes';
import { SPY_VARIANTS, SPY_WORD_PACKS } from '../game/spy/spyWords';
import { TraitText } from './TraitText';
import {
  AdultIntensity,
  GamePack,
  GameSettings,
  PackId,
  PlayerView,
  TRAIT_LABELS,
  TRAIT_ORDER,
} from '../game/types';

function formatPlayersCount(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} игрок`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} игрока`;
  return `${count} игроков`;
}

interface LobbyScreenProps {
  view: PlayerView;
  isHost: boolean;
  isOfflineHost?: boolean;
  onCreateOfflineInvite?: () => Promise<{ inviteId: string; offerCode: string }>;
  onAcceptOfflineAnswer?: (inviteId: string, answerCode: string) => Promise<void>;
  errorText?: string | null;
  onUpdateSettings: (settings: GameSettings) => void;
  onAddBot?: () => void;
  onRemoveBot?: (botId: string) => void;
  onStartGame: () => void;
  onLeave: () => void;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  view,
  isHost,
  isOfflineHost,
  onCreateOfflineInvite,
  onAcceptOfflineAnswer,
  errorText,
  onUpdateSettings,
  onAddBot,
  onRemoveBot,
  onStartGame,
  onLeave,
}) => {
  const [copied, setCopied] = useState(false);
  const [offlineInvite, setOfflineInvite] = useState<{ inviteId: string; offerCode: string } | null>(null);
  const [offlineAnswerInput, setOfflineAnswerInput] = useState('');
  const [offlineStatus, setOfflineStatus] = useState<string | null>(null);
  const [copiedOffer, setCopiedOffer] = useState(false);
  const [showPackModal, setShowPackModal] = useState(false);
  const [inspectPack, setInspectPack] = useState<GamePack | null>(null);
  const [inspectTab, setInspectTab] = useState<string>('profession');
  const [inspectFilter, setInspectFilter] = useState<'all' | 'adult' | 'absurd' | 'test'>('all');
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldPool, setNewFieldPool] = useState('');
  const [settingsTab, setSettingsTab] = useState<'main' | 'advanced'>('main');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (inspectPack) setInspectPack(null);
      else if (showPackModal) setShowPackModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectPack, showPackModal]);

  const copyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${view.roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      await navigator.clipboard.writeText(view.roomCode).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const packList = Object.values(ALL_PACKS);

  const togglePack = (packId: PackId) => {
    const current = view.settings.packs;
    const exists = current.includes(packId);
    const nextPacks = exists ? current.filter((id) => id !== packId) : [...current, packId];
    onUpdateSettings({ ...view.settings, packs: nextPacks });
  };

  const toggleTrait = (cat: typeof TRAIT_ORDER[number]) => {
    const current = view.settings.enabledTraits ?? TRAIT_ORDER;
    const exists = current.includes(cat);
    if (exists && current.length <= 1) return;
    const nextTraits = exists ? current.filter((c) => c !== cat) : [...current, cat];
    onUpdateSettings({ ...view.settings, enabledTraits: nextTraits });
  };

  const addCustomField = () => {
    const label = newFieldLabel.trim();
    const pool = newFieldPool
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!label || pool.length === 0) return;
    const nextFields = [
      ...(view.settings.customFields ?? []),
      { id: `cf-${Date.now().toString(36)}`, label, pool },
    ];
    onUpdateSettings({ ...view.settings, customFields: nextFields });
    setNewFieldLabel('');
    setNewFieldPool('');
  };

  const removeCustomField = (id: string) => {
    onUpdateSettings({
      ...view.settings,
      customFields: (view.settings.customFields ?? []).filter((f) => f.id !== id),
    });
  };

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <div className="hazard-bar" />
      <div className="container" style={{ maxWidth: 1120, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.4, color: 'var(--muted)' }}>КОД КОМНАТЫ</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span className="mono" style={{ fontSize: 28, fontWeight: 800, color: 'var(--amber)', letterSpacing: 3 }}>
                {view.roomCode}
              </span>
              <button className="btn btn-outline" onClick={copyInvite} style={{ padding: '6px 11px', fontSize: 13 }}>
                {copied ? <Check size={15} color="#34d399" /> : <Copy size={15} />}
                {copied ? 'Скопировано' : 'Пригласить'}
              </button>
            </div>
          </div>

          <button className="btn btn-outline" onClick={onLeave}>
            <LogOut size={16} />
            Выйти
          </button>
        </div>

        {errorText && (
          <div
            className="card"
            style={{
              borderColor: 'rgba(239, 68, 68, 0.5)',
              background: 'rgba(239, 68, 68, 0.12)',
              color: '#fca5a5',
              padding: '10px 14px',
              fontSize: 13,
            }}
          >
            {errorText}
          </div>
        )}

        <div className="lobby-layout">
          <div className="lobby-col">
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                  <Users size={18} color="var(--amber)" />
                  Игроки ({view.players.length} / {view.settings.maxPlayers})
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {isHost && onAddBot && (
                    <button
                      type="button"
                      className="btn btn-amber"
                      style={{ padding: '5px 11px', fontSize: 12 }}
                      disabled={view.players.length >= view.settings.maxPlayers}
                      onClick={onAddBot}
                    >
                      + Бот
                    </button>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: 8 }}>
            {view.players.map((p) => (
              <div
                key={p.id}
                className="card-subtle"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, padding: '9px 11px' }}
              >
                <span style={{ fontWeight: 600, fontSize: 13.5, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                  {p.isHost && <span className="badge badge-amber">Хост</span>}
                  {p.isBot && (
                    <span className="badge" style={{ gap: 4 }}>
                      <Bot size={11} /> БОТ{p.isEasterEgg ? ' ★' : ''}
                    </span>
                  )}
                  {isHost && p.isBot && onRemoveBot && (
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ padding: 5, fontSize: 11, borderRadius: 7 }}
                      aria-label={`Удалить ${p.name}`}
                      onClick={() => onRemoveBot(p.id)}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {isHost && isOfflineHost && onCreateOfflineInvite && onAcceptOfflineAnswer && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10, borderColor: 'rgba(245,158,11,0.35)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--amber)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Wifi size={15} /> Подключить игрока по Wi-Fi
              </div>
              <button
                type="button"
                className="btn btn-amber"
                style={{ padding: '5px 10px', fontSize: 12 }}
                onClick={async () => {
                  setOfflineStatus(null);
                  setCopiedOffer(false);
                  setOfflineAnswerInput('');
                  try {
                    const inv = await onCreateOfflineInvite();
                    setOfflineInvite(inv);
                  } catch (err) {
                    setOfflineStatus(err instanceof Error ? err.message : 'Ошибка создания приглашения');
                  }
                }}
              >
                + Создать код приглашения
              </button>
            </div>

            {offlineInvite && (
              <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  1. Передайте этот код игроку:
                </div>
                <textarea
                  className="input mono"
                  rows={2}
                  readOnly
                  style={{ fontSize: 11 }}
                  value={offlineInvite.offerCode}
                />
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ fontSize: 12, alignSelf: 'flex-start' }}
                  onClick={() => {
                    navigator.clipboard?.writeText(offlineInvite.offerCode);
                    setCopiedOffer(true);
                  }}
                >
                  {copiedOffer ? <Check size={14} color="#34d399" /> : <Copy size={14} />}
                  {copiedOffer ? 'Скопировано' : 'Копировать приглашение'}
                </button>

                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                  2. Вставьте ответный код игрока:
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input mono"
                    style={{ fontSize: 11 }}
                    placeholder="Вставьте ответный код…"
                    value={offlineAnswerInput}
                    onChange={(e) => setOfflineAnswerInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ fontSize: 12, whiteSpace: 'nowrap' }}
                    disabled={!offlineAnswerInput.trim()}
                    onClick={async () => {
                      setOfflineStatus(null);
                      try {
                        await onAcceptOfflineAnswer(offlineInvite.inviteId, offlineAnswerInput);
                        setOfflineInvite(null);
                        setOfflineAnswerInput('');
                        setOfflineStatus('Игрок подключён');
                      } catch (err) {
                        setOfflineStatus(err instanceof Error ? err.message : 'Неверный код ответа');
                      }
                    }}
                  >
                    Принять
                  </button>
                </div>
              </div>
            )}

            {offlineStatus && (
              <div style={{ fontSize: 12, color: offlineStatus === 'Игрок подключён' ? '#34d399' : '#f87171' }}>
                {offlineStatus}
              </div>
            )}
          </div>
        )}

        {/* Compact Pack Summary Card */}
        <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, flex: 1 }}>
            <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Layers size={18} color="var(--amber)" />
              Наборы карточек
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {view.settings.packs.length === 0 ? (
                <span className="badge badge-danger">Выберите хотя бы 1 набор</span>
              ) : (
                view.settings.packs.map((id) => {
                  const pack = ALL_PACKS[id];
                  if (!pack) return null;
                  return (
                    <span key={id} className="badge badge-amber">
                      {pack.name}
                    </span>
                  );
                })
              )}
              {view.settings.enableAdultContent && (
                <span className="badge badge-danger">18+</span>
              )}
              {view.settings.enableAbsurdContent && (
                <span className="badge badge-amber">Шуточные</span>
              )}
              {view.settings.enableTestCards && (
                <span className="badge" style={{ borderColor: 'rgba(139,92,246,0.5)', color: '#c4b5fd' }}>
                  Эксперимент
                </span>
              )}
            </div>
          </div>

              <button className="btn btn-outline" onClick={() => setShowPackModal(true)}>
                <Layers size={16} />
                {isHost ? 'Выбрать / Состав' : 'Состав'}
              </button>
            </div>

            <div className="lobby-start-desktop">
              {isHost ? (
                <button
                  className="btn btn-primary"
                  style={{ width: '100%', padding: '14px 16px', fontSize: 15 }}
                  disabled={view.players.length < 1 || view.settings.packs.length === 0}
                  title={view.settings.packs.length === 0 ? 'Выберите хотя бы один набор карточек' : undefined}
                  onClick={onStartGame}
                >
                  <Play size={18} />
                  {view.players.length === 1
                    ? 'Начать игру (соло)'
                    : `Начать игру • ${formatPlayersCount(view.players.length)}`}
                </button>
              ) : (
                <div className="card" style={{ textAlign: 'center', color: 'var(--muted)' }}>
                  Ожидаем, пока организатор запустит игру…
                </div>
              )}
            </div>
          </div>

          {isHost && (
            <div className="lobby-col">
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontWeight: 700 }}>Настройки партии</div>
                  <div
                    style={{
                      display: 'inline-flex',
                      gap: 4,
                      background: 'var(--bg-elevated)',
                      padding: 4,
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                    }}
                  >
                    <button
                      type="button"
                      className={`btn ${settingsTab === 'main' ? 'btn-primary' : 'btn-outline'}`}
                      style={{ padding: '5px 11px', fontSize: 12, border: 'none' }}
                      onClick={() => setSettingsTab('main')}
                    >
                      Основные
                    </button>
                    <button
                      type="button"
                      className={`btn ${settingsTab === 'advanced' ? 'btn-primary' : 'btn-outline'}`}
                      style={{ padding: '5px 11px', fontSize: 12, border: 'none' }}
                      onClick={() => setSettingsTab('advanced')}
                    >
                      <Settings size={13} /> Таймеры и поля
                    </button>
                  </div>
                </div>

                {settingsTab === 'main' ? (
                  <>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span style={{ fontSize: 12, color: 'var(--muted)' }}>Режим:</span>
                      {(
                        [
                          { id: 'classic', label: 'Классический Бункер', icon: <Shield size={14} /> },
                          { id: 'combo', label: 'Блиц-драфт', icon: <Zap size={14} /> },
                          { id: 'spy', label: 'Шпион', icon: <Eye size={14} /> },
                        ] as const
                      ).map((mode) => {
                        const active = (view.settings.gameMode ?? 'classic') === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            className={`btn ${active ? 'btn-primary' : 'btn-outline'}`}
                            style={{ padding: '6px 12px', fontSize: 13 }}
                            onClick={() =>
                              onUpdateSettings({
                                ...view.settings,
                                gameMode: mode.id,
                                comboRounds: view.settings.comboRounds ?? 5,
                                spySettings: view.settings.spySettings ?? DEFAULT_SPY_SETTINGS,
                              })
                            }
                          >
                            {mode.icon}
                            {mode.label}
                          </button>
                        );
                      })}
                    </div>

                    {(view.settings.gameMode ?? 'classic') === 'spy' && (() => {
                      const spyCfg: SpySettings = view.settings.spySettings ?? DEFAULT_SPY_SETTINGS;
                      const updateSpy = (patch: Partial<SpySettings>) =>
                        onUpdateSettings({
                          ...view.settings,
                          spySettings: { ...spyCfg, ...patch },
                        });
                      const toggleSpyPack = (pid: SpyPackId) => {
                        const has = spyCfg.packs.includes(pid);
                        if (has && spyCfg.packs.length <= 1) return;
                        updateSpy({
                          packs: has
                            ? spyCfg.packs.filter((id) => id !== pid)
                            : [...spyCfg.packs, pid],
                        });
                      };
                      const activeVariant =
                        SPY_VARIANTS.find((v) => v.id === spyCfg.variant) ?? SPY_VARIANTS[0];

                      return (
                        <div
                          className="card-subtle"
                          style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 12 }}
                        >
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
                              <strong style={{ color: '#fbbf24' }}>{activeVariant.badge}:</strong>{' '}
                              {activeVariant.shortDesc}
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
                            <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>
                              Наборы слов:
                            </span>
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
                    })()}

                    {(view.settings.gameMode ?? 'classic') === 'combo' && (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>Раундов в блиц-драфте:</span>
                        {[3, 5, 7].map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            className={`btn ${(view.settings.comboRounds ?? 5) === cnt ? 'btn-primary' : 'btn-outline'}`}
                            style={{ padding: '4px 10px', fontSize: 12 }}
                            onClick={() => onUpdateSettings({ ...view.settings, comboRounds: cnt })}
                          >
                            {cnt} раундов
                          </button>
                        ))}
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                      <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 600 }}>Мест в бункере</span>
                          <span className="badge badge-amber" style={{ fontSize: 11.5 }}>
                            {view.settings.bunkerSeats === 0
                              ? `Авто (${computeAutoBunkerSeats(view.players.length, view.settings.packs)})`
                              : view.settings.bunkerSeats}
                          </span>
                        </div>
                        <input
                          className="range-slider"
                          type="range"
                          min={0}
                          max={Math.max(1, view.players.length - 1)}
                          value={Math.min(view.settings.bunkerSeats, Math.max(1, view.players.length - 1))}
                          onChange={(e) =>
                            onUpdateSettings({
                              ...view.settings,
                              bunkerSeats: Number(e.target.value) || 0,
                            })
                          }
                        />
                      </div>

                      <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 600 }}>Спецкарт на игрока</span>
                          <span className="badge badge-amber" style={{ fontSize: 11.5 }}>
                            {view.settings.specialCardsPerPlayer ?? 2}
                          </span>
                        </div>
                        <input
                          className="range-slider"
                          type="range"
                          min={0}
                          max={5}
                          value={view.settings.specialCardsPerPlayer ?? 2}
                          onChange={(e) =>
                            onUpdateSettings({
                              ...view.settings,
                              specialCardsPerPlayer: Number(e.target.value) || 0,
                            })
                          }
                        />
                      </div>
                    </div>

                {/* 18+ toggle & intensity */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label
                    className="card-subtle"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      cursor: 'pointer',
                      borderColor: view.settings.enableAdultContent ? 'rgba(239,68,68,0.5)' : undefined,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Flame size={15} color="#f87171" /> 18+ карточки в паке
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                        Добавляет чёрный юмор, жёсткие сюжеты, компромат и 18+ спецкарты.
                      </div>
                    </div>
                    <span className="toggle-switch danger">
                      <input
                        type="checkbox"
                        checked={Boolean(view.settings.enableAdultContent)}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...view.settings,
                            enableAdultContent: e.target.checked,
                            adultIntensity: view.settings.adultIntensity ?? 'mixed',
                          })
                        }
                      />
                      <span className="toggle-track" />
                    </span>
                  </label>

                  {view.settings.enableAdultContent && (
                    <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 6, borderColor: 'rgba(239,68,68,0.35)' }}>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>Доля 18+ карточек в раздаче:</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {(
                          [
                            { id: 'mixed', label: 'Смешанно (обычно)' },
                            { id: 'high', label: 'Чаще 18+ (×4)' },
                            { id: 'only', label: 'Приоритет 18+ (максимум)' },
                          ] as Array<{ id: AdultIntensity; label: string }>
                        ).map((opt) => {
                          const active = (view.settings.adultIntensity ?? 'mixed') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              className={`btn ${active ? 'btn-danger' : 'btn-outline'}`}
                              style={{ padding: '5px 10px', fontSize: 12 }}
                              onClick={() =>
                                onUpdateSettings({ ...view.settings, adultIntensity: opt.id })
                              }
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Absurd / Humor toggle */}
                  <label
                    className="card-subtle"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      cursor: 'pointer',
                      borderColor: view.settings.enableAbsurdContent ? 'rgba(245,158,11,0.55)' : undefined,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Sparkles size={15} color="var(--amber)" /> Шуточные и абсурдные карточки
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                        Добавляет комедийные катаклизмы и абсурдные черты (с 18+ открывает жёсткий юмор).
                      </div>
                    </div>
                    <span className="toggle-switch">
                      <input
                        type="checkbox"
                        checked={Boolean(view.settings.enableAbsurdContent)}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...view.settings,
                            enableAbsurdContent: e.target.checked,
                          })
                        }
                      />
                      <span className="toggle-track" />
                    </span>
                  </label>

                  {/* Experimental Mechanics toggle */}
                  <label
                    className="card-subtle"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      cursor: 'pointer',
                      borderColor: view.settings.enableTestCards ? 'rgba(139,92,246,0.55)' : undefined,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <FlaskConical size={15} color="#c4b5fd" /> Экспериментальные карты
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                        Редкие спецкарты: «Карта UNO», «Утащить за ногу», «Тройное сальто» и «Балласт».
                      </div>
                    </div>
                    <span className="toggle-switch violet">
                      <input
                        type="checkbox"
                        checked={Boolean(view.settings.enableTestCards)}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...view.settings,
                            enableTestCards: e.target.checked,
                          })
                        }
                      />
                      <span className="toggle-track" />
                    </span>
                  </label>
                </div>
                  </>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                      <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 600 }}>Таймер хода</span>
                          <span className="badge badge-amber" style={{ fontSize: 11.5 }}>
                            {view.settings.turnSeconds === 0 ? 'Без таймера' : `${view.settings.turnSeconds} сек`}
                          </span>
                        </div>
                        <input
                          className="range-slider"
                          type="range"
                          min={0}
                          max={180}
                          step={15}
                          value={Math.min(180, view.settings.turnSeconds)}
                          onChange={(e) =>
                            onUpdateSettings({
                              ...view.settings,
                              turnSeconds: Number(e.target.value) || 0,
                            })
                          }
                        />
                      </div>
                      <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 600 }}>Обсуждение</span>
                          <span className="badge badge-amber" style={{ fontSize: 11.5 }}>
                            {view.settings.discussionSeconds === 0 ? 'Без таймера' : `${view.settings.discussionSeconds} сек`}
                          </span>
                        </div>
                        <input
                          className="range-slider"
                          type="range"
                          min={0}
                          max={300}
                          step={15}
                          value={Math.min(300, view.settings.discussionSeconds)}
                          onChange={(e) =>
                            onUpdateSettings({
                              ...view.settings,
                              discussionSeconds: Number(e.target.value) || 0,
                            })
                          }
                        />
                      </div>
                    </div>

                    {/* Enabled trait categories */}
                    <div>
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>
                        Активные поля персонажей (нажмите, чтобы отключить лишние):
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {TRAIT_ORDER.map((cat) => {
                          const active = (view.settings.enabledTraits ?? TRAIT_ORDER).includes(cat);
                          return (
                            <button
                              key={cat}
                              type="button"
                              className={`badge ${active ? 'badge-amber' : ''}`}
                              style={{ cursor: 'pointer', opacity: active ? 1 : 0.45 }}
                              onClick={() => toggleTrait(cat)}
                            >
                              {TRAIT_LABELS[cat]}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Custom fields */}
                    <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>Кастомные поля (доп. характеристики)</div>
                      {(view.settings.customFields ?? []).length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {view.settings.customFields.map((cf) => (
                            <div
                              key={cf.id}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 8,
                                fontSize: 12,
                                padding: '4px 8px',
                                background: 'rgba(255,255,255,0.03)',
                                borderRadius: 6,
                              }}
                            >
                              <span>
                                <strong>{cf.label}</strong> ({cf.pool.length} вар.)
                              </span>
                              <button
                                type="button"
                                className="btn btn-outline"
                                style={{ padding: '2px 8px', fontSize: 11 }}
                                onClick={() => removeCustomField(cf.id)}
                              >
                                Убрать
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, alignItems: 'center' }}>
                        <input
                          className="input"
                          placeholder="Поле (напр. Тату)"
                          value={newFieldLabel}
                          onChange={(e) => setNewFieldLabel(e.target.value)}
                        />
                        <input
                          className="input"
                          placeholder="Варианты через запятую"
                          value={newFieldPool}
                          onChange={(e) => setNewFieldPool(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-amber"
                          style={{ padding: '9px 12px', fontSize: 12 }}
                          onClick={addCustomField}
                        >
                          Добавить
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="lobby-start-mobile">
          {isHost ? (
            <button
              className="btn btn-primary"
              style={{ width: '100%', padding: '14px 16px', fontSize: 15 }}
              disabled={view.players.length < 1 || view.settings.packs.length === 0}
              title={view.settings.packs.length === 0 ? 'Выберите хотя бы один набор карточек' : undefined}
              onClick={onStartGame}
            >
              <Play size={18} />
              {view.players.length === 1
                ? 'Начать игру (соло)'
                : `Начать игру • ${formatPlayersCount(view.players.length)}`}
            </button>
          ) : (
            <div className="card" style={{ textAlign: 'center', color: 'var(--muted)' }}>
              Ожидаем, пока организатор запустит игру…
            </div>
          )}
        </div>
      </div>

      {/* Pack Selection Modal */}
      {showPackModal && !inspectPack && (
        <div className="modal-backdrop" onClick={() => setShowPackModal(false)}>
          <div
            className="card"
            style={{
              width: '100%',
              maxWidth: 560,
              maxHeight: '85dvh',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0 }}>Наборы карточек</h3>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  {isHost
                    ? 'Нажмите на карточку, чтобы включить или отключить набор.'
                    : 'Активные наборы текущей партии.'}
                </div>
              </div>
              <button
                className="btn btn-outline"
                style={{ padding: 6 }}
                aria-label="Закрыть окно выбора паков"
                onClick={() => setShowPackModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {packList.map((pack) => {
                const selected = view.settings.packs.includes(pack.id);
                return (
                  <div
                    key={pack.id}
                    className="card-subtle"
                    onClick={() => isHost && togglePack(pack.id)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      cursor: isHost ? 'pointer' : 'default',
                      borderColor: selected ? 'var(--amber)' : 'var(--border)',
                      background: selected ? 'var(--amber-dim)' : 'var(--surface-2)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span
                          style={{
                            width: 20,
                            height: 20,
                            borderRadius: 6,
                            display: 'grid',
                            placeItems: 'center',
                            border: selected ? '1px solid var(--amber)' : '1px solid var(--border-strong)',
                            background: selected ? 'var(--amber)' : 'transparent',
                            color: '#080b10',
                            flexShrink: 0,
                          }}
                        >
                          {selected && <Check size={13} strokeWidth={3} />}
                        </span>
                        <strong style={{ fontSize: 15 }}>{pack.name}</strong>
                      </div>
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ padding: '5px 10px', fontSize: 12, flexShrink: 0 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setInspectTab('profession');
                          setInspectPack(pack);
                        }}
                      >
                        <Eye size={13} /> Состав
                      </button>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>{pack.description}</div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingTop: 4, borderTop: '1px solid var(--border)' }}>
              <span style={{ fontSize: 12, color: view.settings.packs.length === 0 ? '#f87171' : 'var(--muted)' }}>
                {view.settings.packs.length === 0
                  ? 'Выберите хотя бы один набор'
                  : `Выбрано наборов: ${view.settings.packs.length}`}
              </span>
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: '7px 16px', fontSize: 13 }}
                onClick={() => setShowPackModal(false)}
              >
                Готово
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pack Inspector Modal */}
      {inspectPack && (() => {
        const matchesFilter = (flags: { isAdult?: boolean; isAbsurd?: boolean; isTest?: boolean }) => {
          if (inspectFilter === 'adult') return Boolean(flags.isAdult);
          if (inspectFilter === 'absurd') return Boolean(flags.isAbsurd);
          if (inspectFilter === 'test') return Boolean(flags.isTest);
          return true;
        };

        const catItems = [
          ...inspectPack.catastrophes.map((c) => ({ item: c, isAdult: Boolean(c.isAdult), isAbsurd: Boolean(c.isAbsurd) })),
          ...inspectPack.adult.catastrophes.map((c) => ({ item: c, isAdult: true, isAbsurd: Boolean(c.isAbsurd) })),
          ...(inspectPack.absurd?.catastrophes ?? []).map((c) => ({ item: c, isAdult: Boolean(c.isAdult), isAbsurd: true })),
          ...(inspectPack.absurdAdult?.catastrophes ?? []).map((c) => ({ item: c, isAdult: true, isAbsurd: true })),
        ].filter((e) => matchesFilter(e));

        const bunkerItems = [
          ...inspectPack.bunkerFeatures.map((b) => ({ item: b, isAdult: Boolean(b.isAdult), isAbsurd: Boolean(b.isAbsurd) })),
          ...inspectPack.adult.bunkerFeatures.map((b) => ({ item: b, isAdult: true, isAbsurd: Boolean(b.isAbsurd) })),
          ...(inspectPack.absurd?.bunkerFeatures ?? []).map((b) => ({ item: b, isAdult: Boolean(b.isAdult), isAbsurd: true })),
          ...(inspectPack.absurdAdult?.bunkerFeatures ?? []).map((b) => ({ item: b, isAdult: true, isAbsurd: true })),
        ].filter((e) => matchesFilter(e));

        const specialItems = SPECIAL_CARD_TEMPLATES.filter(
          (sc) =>
            matchesFilter(sc) &&
            (!sc.packs || sc.packs.includes(inspectPack.id))
        );

        const bonusItems = (inspectPack.bonusFields ?? []).flatMap((bf) => [
          ...bf.pool.map((val) => ({ label: bf.label, val, isAdult: false, isAbsurd: false })),
          ...(bf.adultPool ?? []).map((val) => ({ label: bf.label, val, isAdult: true, isAbsurd: false })),
        ]).filter((e) => matchesFilter(e));

        const getTraitItems = (cat: typeof TRAIT_ORDER[number]) =>
          [
            ...inspectPack.traits[cat].map((val) => ({ val, isAdult: false, isAbsurd: false })),
            ...inspectPack.adult.traits[cat].map((val) => ({ val, isAdult: true, isAbsurd: false })),
            ...(inspectPack.absurd?.traits?.[cat] ?? []).map((val) => ({ val, isAdult: false, isAbsurd: true })),
            ...(inspectPack.absurdAdult?.traits?.[cat] ?? []).map((val) => ({ val, isAdult: true, isAbsurd: true })),
          ].filter((e) => matchesFilter(e));

        return (
          <div className="modal-backdrop" onClick={() => setInspectPack(null)}>
            <div
              className="card"
              style={{
                width: '100%',
                maxWidth: 700,
                maxHeight: '85dvh',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  {showPackModal && (
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ padding: '5px 9px', fontSize: 12, flexShrink: 0 }}
                      onClick={() => setInspectPack(null)}
                    >
                      <ArrowLeft size={14} /> Наборы
                    </button>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ margin: 0 }}>Состав: {inspectPack.name}</h3>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>{inspectPack.description}</div>
                  </div>
                </div>
                <button
                  className="btn btn-outline"
                  style={{ padding: 6, flexShrink: 0 }}
                  aria-label="Закрыть инспектор пака"
                  onClick={() => {
                    setInspectPack(null);
                    setShowPackModal(false);
                  }}
                >
                  <X size={18} />
                </button>
              </div>

              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn ${inspectFilter === 'all' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => setInspectFilter('all')}
                >
                  Все карты
                </button>
                <button
                  type="button"
                  className={`btn ${inspectFilter === 'adult' ? 'btn-danger' : 'btn-outline'}`}
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => setInspectFilter('adult')}
                >
                  <Flame size={12} /> 18+
                </button>
                <button
                  type="button"
                  className={`btn ${inspectFilter === 'absurd' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => setInspectFilter('absurd')}
                >
                  <Sparkles size={12} /> Шуточные
                </button>
                <button
                  type="button"
                  className={`btn ${inspectFilter === 'test' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => {
                    setInspectFilter('test');
                    setInspectTab('specials');
                  }}
                >
                  <FlaskConical size={12} /> Эксперимент
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button
                  className={`badge ${inspectTab === 'catastrophes' ? 'badge-amber' : ''}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setInspectTab('catastrophes')}
                >
                  Катастрофы ({catItems.length})
                </button>
                <button
                  className={`badge ${inspectTab === 'bunker' ? 'badge-amber' : ''}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setInspectTab('bunker')}
                >
                  Бункеры ({bunkerItems.length})
                </button>
                <button
                  className={`badge ${inspectTab === 'specials' ? 'badge-amber' : ''}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setInspectTab('specials')}
                >
                  Спецкарты ({specialItems.length})
                </button>
                {(inspectPack.bonusFields?.length ?? 0) > 0 && (
                  <button
                    className={`badge ${inspectTab === 'bonus' ? 'badge-amber' : ''}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setInspectTab('bonus')}
                  >
                    Фирм. слот ({bonusItems.length})
                  </button>
                )}
                {TRAIT_ORDER.map((cat) => (
                  <button
                    key={cat}
                    className={`badge ${inspectTab === cat ? 'badge-amber' : ''}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setInspectTab(cat)}
                  >
                    {TRAIT_LABELS[cat]} ({getTraitItems(cat).length})
                  </button>
                ))}
              </div>

              <div
                style={{
                  overflowY: 'auto',
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  padding: 8,
                  background: '#0d131c',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                }}
              >
                {inspectTab === 'catastrophes' &&
                  catItems.map(({ item: c, isAdult, isAbsurd }) => (
                    <div key={c.id} className="card-subtle">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontWeight: 700, fontSize: 13 }}>{c.title} ({c.duration})</span>
                        <div style={{ display: 'flex', gap: 4 }}>
                          {isAbsurd && <span className="badge badge-amber">🤡</span>}
                          {isAdult && <span className="badge badge-danger">18+</span>}
                        </div>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{c.description}</div>
                    </div>
                  ))}

                {inspectTab === 'bunker' &&
                  bunkerItems.map(({ item: b, isAdult, isAbsurd }, i) => (
                    <div key={i} className="card-subtle">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <strong style={{ fontSize: 13 }}>{b.title}</strong>
                        <div style={{ display: 'flex', gap: 4 }}>
                          {isAbsurd && <span className="badge badge-amber">🤡</span>}
                          {isAdult && <span className="badge badge-danger">18+</span>}
                          <span className={`badge ${b.isThreat ? 'badge-danger' : 'badge-ok'}`}>
                            {b.isThreat ? 'Угроза' : 'Ресурс'}
                          </span>
                        </div>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{b.description}</div>
                    </div>
                  ))}

                {inspectTab === 'specials' &&
                  specialItems.map((sc) => (
                    <div key={sc.type} className="card-subtle">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 13 }}>{sc.title}</strong>
                        <div style={{ display: 'flex', gap: 4 }}>
                          {sc.isTest && (
                            <span className="badge" style={{ borderColor: 'rgba(139,92,246,0.5)', color: '#c4b5fd' }}>
                              🧪 Тест
                            </span>
                          )}
                          {sc.isAbsurd && <span className="badge badge-amber">🤡</span>}
                          {sc.packs && sc.packs.length > 0 && (
                            <span className="badge badge-amber">Эксклюзив пака</span>
                          )}
                          {sc.isAdult && <span className="badge badge-danger">18+</span>}
                        </div>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{sc.description}</div>
                    </div>
                  ))}

                {inspectTab === 'bonus' &&
                  bonusItems.map((b, i) => (
                    <div
                      key={i}
                      className="card-subtle"
                      style={{
                        fontSize: 13,
                        padding: '8px 12px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <span>
                        <strong style={{ color: '#34d399', marginRight: 6 }}>{b.label}:</strong>
                        <TraitText text={b.val} />
                      </span>
                      {b.isAdult && <span className="badge badge-danger">18+</span>}
                    </div>
                  ))}

                {TRAIT_ORDER.includes(inspectTab as typeof TRAIT_ORDER[number]) &&
                  getTraitItems(inspectTab as typeof TRAIT_ORDER[number]).map(({ val, isAdult, isAbsurd }, i) => {
                    const cat = inspectTab as typeof TRAIT_ORDER[number];
                    const abilityBadge = getAbilityShortBadge(cat, val);
                    return (
                      <div
                        key={i}
                        className="card-subtle"
                        style={{
                          fontSize: 13,
                          padding: '8px 12px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <span>{i + 1}. {val}</span>
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          {isAbsurd && <span className="badge badge-amber">🤡</span>}
                          {isAdult && <span className="badge badge-danger">18+</span>}
                          {abilityBadge && (
                            <span className="badge badge-amber">
                              {abilityBadge}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
