import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Layers,
  MessageSquare,
  PlusCircle,
  Settings,
  ShieldAlert,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { SignalingConfig } from '../p2p/peerManager';

interface HomeScreenProps {
  initialRoomCode: string;
  initialName: string;
  signaling: SignalingConfig;
  statusText: string | null;
  errorText: string | null;
  onCreateRoom: (name: string) => void;
  onJoinRoom: (name: string, roomCode: string) => void;
  onCreateOfflineRoom?: (name: string) => void;
  onJoinOfflineRoom?: (name: string, offerCode: string) => Promise<string>;
  onSaveSignaling: (cfg: SignalingConfig) => void;
}

const CYRILLIC_TO_LATIN_CODE: Record<string, string> = {
  А: 'A',
  В: 'B',
  Е: 'E',
  К: 'K',
  М: 'M',
  Н: 'H',
  О: 'O',
  Р: 'P',
  С: 'C',
  Т: 'T',
  Х: 'X',
  У: 'Y',
};

function normalizeRoomCodeInput(raw: string): string {
  const roomParamMatch = raw.match(/[?&]room=([A-Za-z0-9]+)/i);
  const source = roomParamMatch ? roomParamMatch[1] : raw;
  const upper = source.trim().toUpperCase();
  let mapped = '';
  for (const ch of upper) {
    mapped += CYRILLIC_TO_LATIN_CODE[ch] ?? ch;
  }
  return mapped.replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  initialRoomCode,
  initialName,
  signaling,
  statusText,
  errorText,
  onCreateRoom,
  onJoinRoom,
  onCreateOfflineRoom,
  onJoinOfflineRoom,
  onSaveSignaling,
}) => {
  const [name, setName] = useState(initialName);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [showSettings, setShowSettings] = useState(false);
  const [cfg, setCfg] = useState<SignalingConfig>(signaling);
  const [showOffline, setShowOffline] = useState(false);
  const [offerInput, setOfferInput] = useState('');
  const [answerOutput, setAnswerOutput] = useState('');
  const [offlineError, setOfflineError] = useState<string | null>(null);
  const [offlineBusy, setOfflineBusy] = useState(false);
  const [copiedAnswer, setCopiedAnswer] = useState(false);

  const busy = Boolean(statusText);

  useEffect(() => {
    if (!showSettings) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSettings(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSettings]);

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <div className="hazard-bar" />

      <div className="home-shell">
        {/* Left Hero Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 14,
                  background: 'linear-gradient(135deg, rgba(245,158,11,0.22), rgba(245,158,11,0.06))',
                  border: '1px solid rgba(245,158,11,0.45)',
                  display: 'grid',
                  placeItems: 'center',
                  color: 'var(--amber)',
                  flexShrink: 0,
                }}
              >
                <ShieldAlert size={27} />
              </div>
              <div>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: 1.8,
                    color: 'var(--amber)',
                    textTransform: 'uppercase',
                  }}
                >
                  Дискуссионная игра на выживание
                </div>
                <h1 style={{ margin: '2px 0 0', fontSize: 32, letterSpacing: 1.2, lineHeight: 1.1 }}>
                  БУНКЕР
                </h1>
              </div>
            </div>

            <button
              className="btn btn-outline"
              onClick={() => {
                setCfg(signaling);
                setShowSettings(true);
              }}
              title="Настройки сети"
              aria-label="Настройки сети"
              style={{ padding: 10, flexShrink: 0 }}
            >
              <Settings size={18} />
            </button>
          </div>

          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: 'var(--muted)', maxWidth: 460 }}>
            Катастрофа уже произошла. Мест в убежище меньше, чем выживших. Вскрывайте досье по раундам,
            торгуйтесь и докажите, что без вас бункер не протянет.
          </p>

          <div className="home-features-grid">
            <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '11px 13px' }}>
              <Layers size={16} color="var(--amber)" />
              <div style={{ fontSize: 13, fontWeight: 700 }}>Тайное досье</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
                Профессия, здоровье, багаж и скрытые козыри.
              </div>
            </div>
            <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '11px 13px' }}>
              <MessageSquare size={16} color="var(--amber)" />
              <div style={{ fontSize: 13, fontWeight: 700 }}>Споры и блеф</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
                Перехватывайте чужие карты и переворачивайте голосования.
              </div>
            </div>
            <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '11px 13px' }}>
              <Users size={16} color="var(--amber)" />
              <div style={{ fontSize: 13, fontWeight: 700 }}>С друзьями или ботами</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
                Классические партии, особые вселенные и драфт-турнир.
              </div>
            </div>
          </div>
        </div>

        {/* Right Entry Card */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 15, padding: 20 }}>
          <div>
            <label
              htmlFor="home-player-name"
              style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--muted)', marginBottom: 6 }}
            >
              Ваше имя
            </label>
            <input
              id="home-player-name"
              className="input"
              placeholder="Например: Сталкер"
              maxLength={24}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <button
            className="btn btn-primary"
            style={{ width: '100%', padding: '13px 16px', fontSize: 15 }}
            disabled={busy || !name.trim()}
            onClick={() => onCreateRoom(name.trim())}
          >
            <PlusCircle size={18} />
            Создать комнату
          </button>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              color: 'var(--muted)',
              fontSize: 12,
            }}
          >
            <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
            <span>или войти по коду</span>
            <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input mono"
              placeholder="КОД КОМНАТЫ"
              value={roomCode}
              onChange={(e) => setRoomCode(normalizeRoomCodeInput(e.target.value))}
              style={{ textTransform: 'uppercase', letterSpacing: 2, fontWeight: 700 }}
            />
            <button
              className="btn btn-outline"
              disabled={busy || !name.trim() || roomCode.trim().length < 4}
              onClick={() => onJoinRoom(name.trim(), normalizeRoomCodeInput(roomCode))}
              style={{ whiteSpace: 'nowrap' }}
            >
              <KeyRound size={16} />
              Войти
            </button>
          </div>

          {statusText && (
            <div className="badge badge-amber" style={{ justifyContent: 'center', padding: 10 }}>
              <Wifi size={15} />
              {statusText}
            </div>
          )}

          {errorText && (
            <div className="badge badge-danger" style={{ justifyContent: 'center', padding: 10, whiteSpace: 'normal', textAlign: 'center' }}>
              {errorText}
            </div>
          )}

          {(onCreateOfflineRoom || onJoinOfflineRoom) && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <button
                type="button"
                className="btn btn-outline"
                style={{ width: '100%', fontSize: 12, padding: '8px 12px', color: 'var(--muted)' }}
                onClick={() => setShowOffline((v) => !v)}
              >
                <Wifi size={14} />
                {showOffline ? 'Скрыть локальный режим' : 'Нет интернета? Игра в одной сети Wi-Fi'}
              </button>

              {showOffline && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                  <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>
                    Позволяет собраться в одной сети Wi-Fi без доступа к интернету через обмен текстовыми кодами приглашения.
                  </div>

                  {onCreateOfflineRoom && (
                    <button
                      type="button"
                      className="btn btn-amber"
                      style={{ width: '100%', fontSize: 13 }}
                      disabled={!name.trim()}
                      onClick={() => onCreateOfflineRoom(name.trim())}
                    >
                      Создать локальную комнату
                    </button>
                  )}

                  {onJoinOfflineRoom && (
                    <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>Войти по коду приглашения:</div>
                      <textarea
                        className="input mono"
                        rows={2}
                        style={{ fontSize: 11, resize: 'vertical' }}
                        placeholder="Вставьте код приглашения от организатора…"
                        value={offerInput}
                        onChange={(e) => setOfferInput(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ fontSize: 12 }}
                        disabled={offlineBusy || !name.trim() || !offerInput.trim()}
                        onClick={async () => {
                          setOfflineError(null);
                          setOfflineBusy(true);
                          setCopiedAnswer(false);
                          try {
                            const ans = await onJoinOfflineRoom(name.trim(), offerInput);
                            setAnswerOutput(ans);
                          } catch (err) {
                            setOfflineError(err instanceof Error ? err.message : 'Ошибка подключения');
                          } finally {
                            setOfflineBusy(false);
                          }
                        }}
                      >
                        {offlineBusy ? 'Создание ответа…' : 'Сформировать код ответа'}
                      </button>

                      {answerOutput && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ fontSize: 11, color: '#34d399', fontWeight: 600 }}>
                            Отправьте этот код создателю комнаты и дождитесь входа:
                          </div>
                          <textarea
                            className="input mono"
                            rows={2}
                            readOnly
                            style={{ fontSize: 11 }}
                            value={answerOutput}
                          />
                          <button
                            type="button"
                            className="btn btn-outline"
                            style={{ fontSize: 12 }}
                            onClick={() => {
                              navigator.clipboard?.writeText(answerOutput);
                              setCopiedAnswer(true);
                            }}
                          >
                            {copiedAnswer ? <Check size={14} color="#34d399" /> : <Copy size={14} />}
                            {copiedAnswer ? 'Скопировано' : 'Копировать код ответа'}
                          </button>
                        </div>
                      )}

                      {offlineError && (
                        <div style={{ fontSize: 12, color: '#f87171' }}>{offlineError}</div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {signaling.useCustom && (
            <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center' }}>
              Выбран свой сервер подключения: {signaling.host}:{signaling.port}
            </div>
          )}
        </div>
      </div>

      {showSettings && (
        <div className="modal-backdrop" onClick={() => setShowSettings(false)}>
          <div
            className="card"
            style={{ width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 14 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 17 }}>Настройки сети</h3>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: 6 }}
                aria-label="Закрыть настройки сети"
                onClick={() => setShowSettings(false)}
              >
                <X size={16} />
              </button>
            </div>

            <label
              className="card-subtle"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, cursor: 'pointer' }}
            >
              <span style={{ fontSize: 13.5, fontWeight: 600 }}>Свой сервер подключения</span>
              <span className="toggle-switch">
                <input
                  type="checkbox"
                  checked={cfg.useCustom}
                  onChange={(e) => setCfg({ ...cfg, useCustom: e.target.checked })}
                />
                <span className="toggle-track" />
              </span>
            </label>

            {cfg.useCustom && (
              <>
                <input
                  className="input"
                  placeholder="Адрес (например 192.168.1.50)"
                  value={cfg.host}
                  onChange={(e) => setCfg({ ...cfg, host: e.target.value })}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input"
                    type="number"
                    placeholder="Порт"
                    value={cfg.port}
                    onChange={(e) => setCfg({ ...cfg, port: Number(e.target.value) || 9000 })}
                  />
                  <input
                    className="input"
                    placeholder="Путь (/bunker)"
                    value={cfg.path}
                    onChange={(e) => setCfg({ ...cfg, path: e.target.value })}
                  />
                </div>
                <label
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 13, cursor: 'pointer' }}
                >
                  <span>Защищённое соединение (HTTPS / WSS)</span>
                  <span className="toggle-switch">
                    <input
                      type="checkbox"
                      checked={cfg.secure}
                      onChange={(e) => setCfg({ ...cfg, secure: e.target.checked })}
                    />
                    <span className="toggle-track" />
                  </span>
                </label>
              </>
            )}

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>Резервный ретранслятор (TURN)</div>
              <input
                className="input"
                placeholder="turn:relay.example.com:3478 (необязательно)"
                value={cfg.turnUrl || ''}
                onChange={(e) => setCfg({ ...cfg, turnUrl: e.target.value })}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  placeholder="Логин"
                  value={cfg.turnUsername || ''}
                  onChange={(e) => setCfg({ ...cfg, turnUsername: e.target.value })}
                />
                <input
                  className="input"
                  type="password"
                  placeholder="Пароль"
                  value={cfg.turnCredential || ''}
                  onChange={(e) => setCfg({ ...cfg, turnCredential: e.target.value })}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button className="btn btn-outline" onClick={() => setShowSettings(false)}>
                Отмена
              </button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  onSaveSignaling(cfg);
                  setShowSettings(false);
                }}
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
