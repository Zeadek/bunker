import React, { useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Home,
  LogOut,
  RotateCcw,
  Send,
  Shield,
  Sparkles,
  Vote,
} from 'lucide-react';
import type { SpyPlayerView } from '../../game/spy/spyTypes';
import { getSpyVariantInfo } from '../../game/spy/spyWords';

interface SpyGameScreenProps {
  view: SpyPlayerView;
  isHost: boolean;
  errorText: string | null;
  onSubmitClue: (text?: string) => void;
  onToggleReadyToVote: () => void;
  onHostStartVoting: () => void;
  onCastVote: (targetPlayerId: string) => void;
  onSubmitGuess: (guess: string, isEarly?: boolean) => void;
  onHostPlayAgain: () => void;
  onHostBackToLobby: () => void;
  onLeave: () => void;
}

const ROLE_LABELS: Record<string, string> = {
  civilian: 'Мирный',
  spy: 'Шпион',
  undercover: 'Под прикрытием',
  mr_white: 'Мистер Уайт',
};

export const SpyGameScreen: React.FC<SpyGameScreenProps> = ({
  view,
  isHost,
  errorText,
  onSubmitClue,
  onToggleReadyToVote,
  onHostStartVoting,
  onCastVote,
  onSubmitGuess,
  onHostPlayAgain,
  onHostBackToLobby,
  onLeave,
}) => {
  const [hideCard, setHideCard] = useState(false);
  const [clueInput, setClueInput] = useState('');
  const [earlyGuessInput, setEarlyGuessInput] = useState('');
  const [showEarlyGuess, setShowEarlyGuess] = useState(false);
  const [finalGuessInput, setFinalGuessInput] = useState('');

  const variantInfo = getSpyVariantInfo(view.settings.variant);
  const isMyTurn = view.phase === 'clues' && view.currentTurnPlayerId === view.myPlayerId;
  const isSpy = view.myDisplayedRole === 'spy' || view.myDisplayedRole === 'mr_white';
  const amCaughtSpy = view.phase === 'spy_guess' && view.caughtSpyId === view.myPlayerId;
  const iAmReadyToVote = view.readyToVoteIds.includes(view.myPlayerId);
  const currentTurnPlayer = view.players.find((p) => p.id === view.currentTurnPlayerId);
  const caughtSpyPlayer = view.players.find((p) => p.id === view.caughtSpyId);

  const handleSendClue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMyTurn) return;
    onSubmitClue(clueInput.trim() || undefined);
    setClueInput('');
  };

  const handleEarlyGuessSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!earlyGuessInput.trim()) return;
    onSubmitGuess(earlyGuessInput.trim(), true);
    setEarlyGuessInput('');
    setShowEarlyGuess(false);
  };

  const handleFinalGuessSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalGuessInput.trim()) return;
    onSubmitGuess(finalGuessInput.trim(), false);
    setFinalGuessInput('');
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        padding: '14px 14px 48px',
        maxWidth: 960,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      {/* Top Bar */}
      <div
        className="card"
        style={{
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="badge badge-amber" style={{ fontSize: 12 }}>
            🕵️ {variantInfo.name}
          </span>
          <span className="badge badge-neutral" style={{ fontSize: 12 }}>
            {view.packName}
          </span>
          <span className="badge badge-blue" style={{ fontSize: 12 }}>
            Круг {view.round}
          </span>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
            Комната: <strong>{view.roomCode}</strong>
          </span>
        </div>

        <button
          type="button"
          className="btn btn-outline"
          style={{ padding: '6px 12px', fontSize: 12.5 }}
          onClick={onLeave}
        >
          <LogOut size={14} /> Выйти
        </button>
      </div>

      {errorText && (
        <div
          className="card-subtle"
          style={{
            padding: '10px 14px',
            borderColor: 'rgba(239, 68, 68, 0.4)',
            color: '#fca5a5',
            fontSize: 13,
          }}
        >
          {errorText}
        </div>
      )}

      {/* Secret Card */}
      <div
        className="card"
        style={{
          padding: 18,
          borderColor:
            view.phase === 'game_over'
              ? 'var(--border)'
              : isSpy
                ? 'rgba(239, 68, 68, 0.45)'
                : 'rgba(16, 185, 129, 0.35)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 10,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted)' }}>
            Ваша секретная карта
          </div>
          <button
            type="button"
            className="btn btn-outline"
            style={{ padding: '4px 10px', fontSize: 12 }}
            onClick={() => setHideCard((v) => !v)}
          >
            {hideCard ? <Eye size={13} /> : <EyeOff size={13} />}
            {hideCard ? 'Показать' : 'Скрыть'}
          </button>
        </div>

        {hideCard ? (
          <div style={{ padding: '14px 0', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
            Карта скрыта — нажмите «Показать», когда никто не подсматривает.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {isSpy ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 22, fontWeight: 800, color: '#f87171' }}>
                  🕵️ {view.myDisplayedRole === 'mr_white' ? 'Вы — Мистер Уайт!' : 'Вы — Шпион!'}
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  Вы не знаете загаданное слово. Слушайте подсказки других, не выдавайте себя и
                  постарайтесь догадаться, о чём речь ({view.packName}).
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 12.5, color: '#34d399', fontWeight: 700 }}>
                  {view.settings.variant === 'spyfall' ? 'СЕКРЕТНАЯ ЛОКАЦИЯ' : 'ЗАГАДАННОЕ СЛОВО'}
                </div>
                <div style={{ fontSize: 24, fontWeight: 800 }}>{view.myWord}</div>
                {view.myLocationRole && (
                  <div style={{ fontSize: 13.5, color: '#fbbf24' }}>
                    Ваша роль: <strong>{view.myLocationRole}</strong>
                  </div>
                )}
                <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{variantInfo.rulesHint}</div>
              </div>
            )}

            {/* Early Guess for Spy */}
            {view.phase === 'clues' && isSpy && view.settings.spyCanGuessEarly && (
              <div style={{ marginTop: 4 }}>
                {!showEarlyGuess ? (
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{
                      padding: '6px 12px',
                      fontSize: 12.5,
                      borderColor: 'rgba(245, 158, 11, 0.45)',
                      color: '#fbbf24',
                    }}
                    onClick={() => setShowEarlyGuess(true)}
                  >
                    <Sparkles size={13} /> Рискнуть и назвать слово досрочно
                  </button>
                ) : (
                  <form
                    onSubmit={handleEarlyGuessSubmit}
                    style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
                  >
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: 180 }}
                      placeholder="Введите загаданное слово..."
                      value={earlyGuessInput}
                      onChange={(e) => setEarlyGuessInput(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary" style={{ padding: '8px 14px' }}>
                      Проверить
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ padding: '8px 12px' }}
                      onClick={() => setShowEarlyGuess(false)}
                    >
                      Отмена
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Chameleon 4x4 Grid */}
      {view.settings.variant === 'chameleon' && view.chameleonGrid && (
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
            Сетка «Хамелеона» (4×4)
            {amCaughtSpy && (
              <span style={{ color: '#fbbf24', marginLeft: 8 }}>
                — Нажмите на слово, чтобы угадать!
              </span>
            )}
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: 8,
            }}
          >
            {view.chameleonGrid.map((word) => {
              const isSecret = !hideCard && view.myWord === word;
              const isRevealed = view.phase === 'game_over' && view.revealedSecretWord === word;
              return (
                <button
                  key={word}
                  type="button"
                  disabled={!amCaughtSpy}
                  onClick={() => {
                    if (amCaughtSpy) onSubmitGuess(word, false);
                  }}
                  className="card-subtle"
                  style={{
                    padding: '10px 10px',
                    textAlign: 'center',
                    fontSize: 13,
                    fontWeight: isSecret || isRevealed ? 700 : 500,
                    cursor: amCaughtSpy ? 'pointer' : 'default',
                    borderColor: isRevealed
                      ? 'rgba(245, 158, 11, 0.7)'
                      : isSecret
                        ? 'rgba(16, 185, 129, 0.6)'
                        : amCaughtSpy
                          ? 'rgba(245, 158, 11, 0.45)'
                          : undefined,
                    background: isSecret
                      ? 'rgba(16, 185, 129, 0.14)'
                      : isRevealed
                        ? 'rgba(245, 158, 11, 0.14)'
                        : undefined,
                  }}
                >
                  {word}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Spyfall Locations Reference */}
      {view.settings.variant === 'spyfall' && view.spyfallLocations && (
        <div className="card-subtle" style={{ padding: 12 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8, color: 'var(--muted)' }}>
            Возможные локации в наборе ({view.spyfallLocations.length}):
            {amCaughtSpy && (
              <span style={{ color: '#fbbf24', marginLeft: 6 }}>
                Нажмите на локацию, чтобы угадать!
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {view.spyfallLocations.map((loc) => (
              <button
                key={loc}
                type="button"
                disabled={!amCaughtSpy && !(isSpy && view.phase === 'clues' && view.settings.spyCanGuessEarly)}
                onClick={() => {
                  if (amCaughtSpy) onSubmitGuess(loc, false);
                  else if (isSpy && view.phase === 'clues' && view.settings.spyCanGuessEarly) {
                    setEarlyGuessInput(loc);
                    setShowEarlyGuess(true);
                  }
                }}
                className="badge badge-neutral"
                style={{
                  fontSize: 12,
                  padding: '4px 9px',
                  cursor: amCaughtSpy || isSpy ? 'pointer' : 'default',
                  border:
                    view.phase === 'game_over' && view.revealedSecretWord === loc
                      ? '1px solid #fbbf24'
                      : undefined,
                }}
              >
                {loc}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Phase: Clues Circle */}
      {view.phase === 'clues' && (
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>
                Круг подсказок и вопросов
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                Сейчас ходит:{' '}
                <strong style={{ color: isMyTurn ? '#34d399' : '#f8fafc' }}>
                  {currentTurnPlayer?.name ?? '—'}
                  {isMyTurn ? ' (Вы!)' : ''}
                </strong>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn ${iAmReadyToVote ? 'btn-primary' : 'btn-outline'}`}
                style={{ padding: '6px 12px', fontSize: 12.5 }}
                onClick={onToggleReadyToVote}
              >
                <Check size={14} />
                {iAmReadyToVote ? 'Готов к голосованию' : 'Пора голосовать'}
                {view.readyToVoteIds.length > 0 ? ` (${view.readyToVoteIds.length})` : ''}
              </button>

              {isHost && (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: '6px 12px', fontSize: 12.5 }}
                  onClick={onHostStartVoting}
                >
                  <Vote size={14} /> Начать голосование
                </button>
              )}
            </div>
          </div>

          {/* Turn Order Chips */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {view.turnOrder.map((pid, idx) => {
              const p = view.players.find((pl) => pl.id === pid);
              if (!p) return null;
              const active = pid === view.currentTurnPlayerId;
              return (
                <span
                  key={pid}
                  className={`badge ${active ? 'badge-amber' : 'badge-neutral'}`}
                  style={{
                    fontSize: 12,
                    padding: '4px 10px',
                    outline: active ? '1px solid rgba(245,158,11,0.7)' : undefined,
                  }}
                >
                  {idx + 1}. {p.name}
                  {p.id === view.myPlayerId ? ' (Вы)' : ''}
                </span>
              );
            })}
          </div>

          {/* Active Turn Input */}
          {isMyTurn && (
            <form
              onSubmit={handleSendClue}
              className="card-subtle"
              style={{
                padding: 12,
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
                alignItems: 'center',
                borderColor: 'rgba(16, 185, 129, 0.45)',
              }}
            >
              <input
                className="input"
                style={{ flex: 1, minWidth: 200 }}
                placeholder="Напишите подсказку, ассоциацию или вопрос..."
                value={clueInput}
                onChange={(e) => setClueInput(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" style={{ padding: '8px 14px' }}>
                <Send size={14} /> {clueInput.trim() ? 'Отправить и передать ход' : 'Передать ход (голос)'}
              </button>
            </form>
          )}

          {/* Clues History */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
            {view.clues.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                Пока нет текстовых подсказок — можно говорить в голосе и передавать ход по кругу,
                либо писать подсказки сюда.
              </div>
            ) : (
              view.clues.map((c) => (
                <div
                  key={c.id}
                  className="card-subtle"
                  style={{ padding: '8px 12px', fontSize: 13, display: 'flex', justifyContent: 'space-between', gap: 8 }}
                >
                  <span>
                    <strong style={{ color: '#fbbf24' }}>{c.playerName}:</strong> {c.text}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--muted)', flexShrink: 0 }}>
                    Круг {c.round}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Phase: Voting */}
      {view.phase === 'voting' && (
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>🗳️ Голосование: кто Шпион?</div>
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>
            Выберите подозреваемого. Если мирные ошибутся или будет ничья — победит шпион!
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 8,
            }}
          >
            {view.players
              .filter((p) => p.alive)
              .map((p) => {
                const isSelected = view.myVote === p.id;
                const hasVoted = view.votedPlayerIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`btn ${isSelected ? 'btn-primary' : 'btn-outline'}`}
                    style={{
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                    }}
                    onClick={() => onCastVote(p.id)}
                  >
                    <span>
                      {p.name}
                      {p.id === view.myPlayerId ? ' (Вы)' : ''}
                    </span>
                    <span style={{ fontSize: 11, opacity: 0.85 }}>
                      {hasVoted ? '✓ Голос отдан' : 'Ждём'}
                    </span>
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* Phase: Spy Last Chance Guess */}
      {view.phase === 'spy_guess' && (
        <div
          className="card"
          style={{
            padding: 18,
            borderColor: 'rgba(245, 158, 11, 0.55)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ fontSize: 17, fontWeight: 800, color: '#fbbf24' }}>
            🎯 Шпион раскрыт! Последний шанс
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>
            Игроки вычислили шпиона: <strong>{caughtSpyPlayer?.name ?? 'Шпион'}</strong>. Если он
            угадает загаданное слово — победа достанется ему!
          </div>

          {amCaughtSpy ? (
            view.settings.variant === 'chameleon' ? (
              <div style={{ fontSize: 13, color: '#34d399', fontWeight: 600 }}>
                Нажмите на одно из 16 слов на сетке «Хамелеона» выше!
              </div>
            ) : (
              <form
                onSubmit={handleFinalGuessSubmit}
                style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
              >
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 220 }}
                  placeholder="Введите загаданное слово..."
                  value={finalGuessInput}
                  onChange={(e) => setFinalGuessInput(e.target.value)}
                />
                <button type="submit" className="btn btn-primary" style={{ padding: '8px 16px' }}>
                  Ответить
                </button>
              </form>
            )
          ) : (
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              ⏳ Ждём ответ от {caughtSpyPlayer?.name ?? 'шпиона'}…
            </div>
          )}
        </div>
      )}

      {/* Phase: Game Over */}
      {view.phase === 'game_over' && (
        <div
          className="card"
          style={{
            padding: 18,
            borderColor:
              view.winner === 'civilians'
                ? 'rgba(16, 185, 129, 0.5)'
                : 'rgba(239, 68, 68, 0.5)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div
            style={{
              fontSize: 20,
              fontWeight: 800,
              color: view.winner === 'civilians' ? '#34d399' : '#f87171',
            }}
          >
            {view.winner === 'civilians' ? '🏆 Победа мирных!' : '🕵️ Победа шпиона!'}
          </div>
          <div style={{ fontSize: 14 }}>{view.winReason}</div>

          <div
            className="card-subtle"
            style={{ padding: 12, display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 13.5 }}
          >
            <div>
              Загаданное слово: <strong style={{ color: '#fbbf24' }}>{view.revealedSecretWord}</strong>
            </div>
            {view.revealedDecoyWord && (
              <div>
                Слово прикрытия: <strong style={{ color: '#f87171' }}>{view.revealedDecoyWord}</strong>
              </div>
            )}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: 8,
            }}
          >
            {view.players.map((p) => {
              const spyish = p.role && p.role !== 'civilian';
              return (
                <div
                  key={p.id}
                  className="card-subtle"
                  style={{
                    padding: '8px 12px',
                    borderColor: spyish ? 'rgba(239, 68, 68, 0.4)' : undefined,
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 13 }}>
                    {p.name} {p.id === view.myPlayerId ? '(Вы)' : ''}
                  </div>
                  <div style={{ fontSize: 12, color: spyish ? '#f87171' : '#34d399' }}>
                    {p.role ? ROLE_LABELS[p.role] ?? p.role : '—'}
                    {p.locationRole ? ` • ${p.locationRole}` : ''}
                    {p.word ? ` • «${p.word}»` : ''}
                  </div>
                </div>
              );
            })}
          </div>

          {isHost && (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: '9px 16px' }}
                onClick={onHostPlayAgain}
              >
                <RotateCcw size={15} /> Сыграть ещё раз
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '9px 16px' }}
                onClick={onHostBackToLobby}
              >
                <Home size={15} /> В лобби
              </button>
            </div>
          )}
        </div>
      )}

      {/* Event Log */}
      <div className="card-subtle" style={{ padding: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', marginBottom: 6 }}>
          <Shield size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
          Журнал партии
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 140, overflowY: 'auto' }}>
          {view.log.slice(-15).map((entry, idx) => (
            <div key={idx} style={{ fontSize: 12, color: 'var(--muted)' }}>
              {entry}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
