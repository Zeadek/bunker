import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  LogOut,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Send,
  Shield,
  SlidersHorizontal,
  Sparkles,
  User,
  Users,
  Vote,
  X,
  Zap,
} from 'lucide-react';
import { getAbilityShortBadge, getBonusTraitAbility, getTraitAbility } from '../game/abilities';
import { mergePacks } from '../game/data';
import { SKIP_VOTE_ID, evaluateBunkerSurvival } from '../game/engine';
import { TraitText } from './TraitText';
import { DungeonQuestCard } from './DungeonQuestCard';
import {
  DungeonCombatChoice,
  GamePhase,
  Player,
  PlayerView,
  SpecialCard,
  TRAIT_LABELS,
  TRAIT_ORDER,
  TraitAbilityInfo,
  TraitCategory,
} from '../game/types';

interface GameScreenProps {
  view: PlayerView;
  isHost: boolean;
  errorText: string | null;
  onRevealTrait: (category: TraitCategory) => void;
  onRevealBonusTrait: (bonusId: string) => void;
  onUseSpecial: (cardId: string, targetPlayerId?: string, category?: TraitCategory) => void;
  onUseTraitAbility: (
    category: TraitCategory,
    targetPlayerId?: string,
    targetCategory?: TraitCategory
  ) => void;
  onUseBonusAbility?: (
    bonusId: string,
    targetPlayerId?: string,
    targetCategory?: TraitCategory
  ) => void;
  onTransferBonusTrait?: (bonusId: string, targetPlayerId: string) => void;
  onRespondTransferBonus?: (offerId: string, accept: boolean) => void;
  onDungeonCombatChoice?: (choice: DungeonCombatChoice) => void;
  onDungeonResolveCombat?: () => void;
  onDungeonVoteDistributor?: (targetPlayerId: string) => void;
  onDungeonResolveDistributor?: () => void;
  onDungeonDistributeLoot?: (assignments: Record<string, string>) => void;
  onCastVote: (targetPlayerId: string) => void;
  onSendChat: (text: string) => void;
  onHostNextPhase: () => void;
  onHostAutoReveal: () => void;
  onHostPlayAgain: () => void;
  onHostGetPlayer?: (playerId: string) => Player | null;
  onHostRerollTrait?: (playerId: string, category: TraitCategory) => void;
  onHostUpdateTrait?: (
    playerId: string,
    category: TraitCategory,
    value: string,
    revealed?: boolean
  ) => void;
  onHostRerollBonusTrait?: (playerId: string, bonusId: string) => void;
  onHostUpdateBonusTrait?: (
    playerId: string,
    bonusId: string,
    value: string,
    revealed?: boolean
  ) => void;
  onLeave: () => void;
}

const PHASE_TITLES: Record<GamePhase, string> = {
  lobby: 'Лобби',
  briefing: 'Брифинг',
  reveal: 'Вскрытие',
  discussion: 'Обсуждение',
  voting: 'Голосование',
  round_result: 'Итоги раунда',
  game_over: 'Финал',
};

const SHORT_TRAIT_LABELS: Record<TraitCategory, string> = {
  profession: 'Проф.',
  biology: 'Биол.',
  physiology: 'Физиол.',
  health: 'Здор.',
  hobby: 'Хобби',
  gear: 'Багаж',
  pocket: 'Карман',
  fact: 'Факт',
  phobia: 'Фобия',
  extra: 'Доп.',
};

interface CatastropheThemeStyle {
  label: string;
  icon: string;
  accent: string;
  border: string;
  background: string;
}

function getCatastropheThemeStyle(
  title: string,
  description: string,
  explicitTheme?: string
): CatastropheThemeStyle {
  const lower = `${title} ${description}`.toLowerCase();
  const resolved =
    explicitTheme ??
    (lower.includes('интернет') || lower.includes('wi-fi') || lower.includes('ии-') || lower.includes('сеть')
      ? 'cyber'
      : lower.includes('челнок') || lower.includes('сверхнов') || lower.includes('космос') || lower.includes('орбит')
        ? 'space'
        : lower.includes('покемон') || lower.includes('мьюту') || lower.includes('вольторб') || lower.includes('кайогр') || lower.includes('канто')
          ? 'pokemon'
          : lower.includes('прехевил') || lower.includes('ма’хабр') || lower.includes('глубин') || lower.includes('страх') || lower.includes('серн') || lower.includes('лун')
            ? 'eldritch'
            : lower.includes('вирус') || lower.includes('спор') || lower.includes('чум') || lower.includes('гриб') || lower.includes('эпидем')
              ? 'bio'
              : lower.includes('корол') || lower.includes('дракон') || lower.includes('маг') || lower.includes('орк') || lower.includes('суккуб')
                ? 'fantasy'
                : lower.includes('ядер') || lower.includes('радиац') || lower.includes('вспыш') || lower.includes('вулкан')
                  ? 'nuclear'
                  : 'classic');

  switch (resolved) {
    case 'cyber':
      return {
        label: 'ЦИФРОВОЙ КОЛЛАПС',
        icon: '📡',
        accent: '#38bdf8',
        border: 'rgba(56, 189, 248, 0.5)',
        background: 'linear-gradient(135deg, rgba(14, 116, 144, 0.22), rgba(15, 23, 42, 0.92))',
      };
    case 'space':
      return {
        label: 'КОСМИЧЕСКАЯ АВАРИЯ',
        icon: '🚀',
        accent: '#818cf8',
        border: 'rgba(129, 140, 248, 0.55)',
        background: 'linear-gradient(135deg, rgba(49, 46, 129, 0.28), rgba(11, 15, 25, 0.95))',
      };
    case 'pokemon':
      return {
        label: 'АНОМАЛИЯ КАНТО',
        icon: '⚡',
        accent: '#facc15',
        border: 'rgba(250, 204, 21, 0.5)',
        background: 'linear-gradient(135deg, rgba(161, 98, 7, 0.22), rgba(20, 24, 34, 0.94))',
      };
    case 'eldritch':
      return {
        label: 'ПОДЗЕМНЫЙ КОШМАР',
        icon: '🕯️',
        accent: '#fb7185',
        border: 'rgba(225, 29, 72, 0.55)',
        background: 'linear-gradient(135deg, rgba(136, 19, 55, 0.25), rgba(13, 15, 22, 0.96))',
      };
    case 'bio':
      return {
        label: 'БИОЛОГИЧЕСКАЯ УГРОЗА',
        icon: '☣️',
        accent: '#4ade80',
        border: 'rgba(74, 222, 128, 0.45)',
        background: 'linear-gradient(135deg, rgba(20, 83, 45, 0.24), rgba(13, 19, 28, 0.95))',
      };
    case 'fantasy':
      return {
        label: 'СМУТНЫЕ ВРЕМЕНА',
        icon: '👑',
        accent: '#fbbf24',
        border: 'rgba(245, 158, 11, 0.5)',
        background: 'linear-gradient(135deg, rgba(146, 64, 14, 0.25), rgba(18, 22, 31, 0.94))',
      };
    case 'nuclear':
      return {
        label: 'ГЛОБАЛЬНЫЙ КАТАКЛИЗМ',
        icon: '☢️',
        accent: '#fb923c',
        border: 'rgba(251, 146, 60, 0.5)',
        background: 'linear-gradient(135deg, rgba(154, 52, 18, 0.24), rgba(15, 20, 28, 0.94))',
      };
    case 'absurd':
      return {
        label: 'АБСУРДНЫЙ АПОКАЛИПСИС',
        icon: '🤡',
        accent: '#f472b6',
        border: 'rgba(244, 114, 182, 0.5)',
        background: 'linear-gradient(135deg, rgba(131, 24, 67, 0.22), rgba(15, 20, 30, 0.95))',
      };
    default:
      return {
        label: 'КАТАСТРОФА',
        icon: '🔥',
        accent: '#f87171',
        border: 'rgba(239, 68, 68, 0.45)',
        background: 'linear-gradient(135deg, rgba(127, 29, 29, 0.2), rgba(18, 25, 35, 0.95))',
      };
  }
}

export const GameScreen: React.FC<GameScreenProps> = ({
  view,
  isHost,
  errorText,
  onRevealTrait,
  onRevealBonusTrait,
  onUseSpecial,
  onUseTraitAbility,
  onUseBonusAbility,
  onTransferBonusTrait,
  onRespondTransferBonus,
  onDungeonCombatChoice,
  onDungeonResolveCombat,
  onDungeonVoteDistributor,
  onDungeonResolveDistributor,
  onDungeonDistributeLoot,
  onCastVote,
  onSendChat,
  onHostNextPhase,
  onHostAutoReveal,
  onHostPlayAgain,
  onHostGetPlayer,
  onHostRerollTrait,
  onHostUpdateTrait,
  onHostRerollBonusTrait,
  onHostUpdateBonusTrait,
  onLeave,
}) => {
  const PANEL_ORDER = ['me', 'players', 'bunker', 'chat'] as const;
  type GamePanel = (typeof PANEL_ORDER)[number];

  const [activePanel, setActivePanel] = useState<GamePanel>('me');
  const [mySubTab, setMySubTab] = useState<'traits' | 'cards'>('traits');
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 960 : true
  );
  const [showExiledDossier, setShowExiledDossier] = useState(false);
  const [showDeadPlayers, setShowDeadPlayers] = useState(false);
  const [chatFilter, setChatFilter] = useState<'chat' | 'log' | 'all'>('chat');
  const [transferBonusId, setTransferBonusId] = useState<string | null>(null);
  const [unreadChat, setUnreadChat] = useState(0);
  const lastSeenChatCountRef = useRef(view.chat.length);
  const [chatInput, setChatInput] = useState('');
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [activeSpecial, setActiveSpecial] = useState<SpecialCard | null>(null);
  const [activeAbility, setActiveAbility] = useState<{
    category?: TraitCategory;
    bonusId?: string;
    info: TraitAbilityInfo;
  } | null>(null);
  const [targetPlayerId, setTargetPlayerId] = useState('');
  const [targetCategory, setTargetCategory] = useState<TraitCategory>('profession');
  const [showMasterPanel, setShowMasterPanel] = useState(false);
  const [masterPlayerId, setMasterPlayerId] = useState('');
  const [masterRevealSpoilers, setMasterRevealSpoilers] = useState(false);
  const [masterEdits, setMasterEdits] = useState<Partial<Record<TraitCategory, string>>>({});
  const [masterBonusEdits, setMasterBonusEdits] = useState<Record<string, string>>({});
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const stepPanel = (delta: -1 | 1) => {
    setActivePanel((prev) => {
      const idx = PANEL_ORDER.indexOf(prev);
      const nextIdx = (idx + delta + PANEL_ORDER.length) % PANEL_ORDER.length;
      return PANEL_ORDER[nextIdx];
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeSpecial) setActiveSpecial(null);
        else if (activeAbility) setActiveAbility(null);
        else if (showMasterPanel) setShowMasterPanel(false);
        return;
      }
      if (activeSpecial || activeAbility || showMasterPanel || view.phase === 'briefing') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') stepPanel(-1);
      else if (e.key === 'ArrowRight') stepPanel(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSpecial, activeAbility, showMasterPanel, view.phase]);

  useEffect(() => {
    if (!view.phaseEndsAt) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((view.phaseEndsAt! - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const timer = setInterval(update, 500);
    return () => clearInterval(timer);
  }, [view.phaseEndsAt]);

  useEffect(() => {
    const onResize = () => {
      setIsDesktop(window.innerWidth >= 960);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (view.phase === 'reveal') {
      setActivePanel('me');
    } else if (view.phase === 'voting' || view.phase === 'round_result' || view.phase === 'game_over') {
      setActivePanel('players');
    }
  }, [view.phase]);

  const isChatOpen = activePanel === 'chat';

  useEffect(() => {
    if (isChatOpen) {
      setUnreadChat(0);
      lastSeenChatCountRef.current = view.chat.length;
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    } else if (view.chat.length > lastSeenChatCountRef.current) {
      setUnreadChat((prev) => prev + (view.chat.length - lastSeenChatCountRef.current));
      lastSeenChatCountRef.current = view.chat.length;
    }
  }, [view.chat.length, isChatOpen]);

  const me = view.me;
  const isMyTurn = Boolean(me && me.alive && view.currentTurnPlayerId === me.id);
  const currentTurnPlayer = view.players.find((p) => p.id === view.currentTurnPlayerId);

  const openSpecialModal = (card: SpecialCard) => {
    if (!card.needsTargetPlayer && !card.needsTraitCategory) {
      onUseSpecial(card.id);
      return;
    }
    const allowSelf = card.allowSelfTarget !== false;
    const preferOther = card.type === 'remove_trait' || card.type === 'reroll_target_trait';
    const firstTarget = card.allowDeadTarget
      ? view.players.find((p) => !p.alive && p.id !== me?.id)?.id ?? ''
      : !allowSelf || preferOther
        ? view.players.find((p) => p.alive && p.id !== me?.id)?.id ?? (allowSelf ? me?.id ?? '' : '')
        : me?.id ?? view.players.find((p) => p.alive)?.id ?? '';
    setTargetPlayerId(firstTarget);
    setTargetCategory('profession');
    setActiveSpecial(card);
  };

  const submitSpecialModal = () => {
    if (!activeSpecial) return;
    onUseSpecial(
      activeSpecial.id,
      activeSpecial.needsTargetPlayer ? targetPlayerId : undefined,
      activeSpecial.needsTraitCategory ? targetCategory : undefined
    );
    setActiveSpecial(null);
  };

  const openAbilityModal = (category: TraitCategory, info: TraitAbilityInfo) => {
    if (!info.needsTargetPlayer && !info.needsTraitCategory) {
      onUseTraitAbility(category);
      return;
    }
    const allowSelf = Boolean(info.canTargetSelf);
    const firstTarget = allowSelf
      ? me?.id ?? view.players.find((p) => p.alive)?.id ?? ''
      : view.players.find((p) => p.alive && p.id !== me?.id)?.id ?? '';
    setTargetPlayerId(firstTarget);
    setTargetCategory('profession');
    setActiveAbility({ category, info });
  };

  const openBonusAbilityModal = (bonusId: string, info: TraitAbilityInfo) => {
    if (!info.needsTargetPlayer && !info.needsTraitCategory) {
      onUseBonusAbility?.(bonusId);
      return;
    }
    const allowSelf = Boolean(info.canTargetSelf);
    const firstTarget = allowSelf
      ? me?.id ?? view.players.find((p) => p.alive)?.id ?? ''
      : view.players.find((p) => p.alive && p.id !== me?.id)?.id ?? '';
    setTargetPlayerId(firstTarget);
    setTargetCategory('profession');
    setActiveAbility({ bonusId, info });
  };

  const openMasterPanel = () => {
    const firstId = view.players[0]?.id ?? '';
    setMasterPlayerId(firstId);
    setMasterRevealSpoilers(false);
    setMasterEdits({});
    setShowMasterPanel(true);
  };

  const renderMySection = () => (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, flexWrap: 'wrap' }}>
          <User size={18} color="var(--amber)" />
          Мой персонаж
          {me && !me.alive && <span className="badge badge-danger">Изгнан</span>}
          {me && me.alive && me.voteWeight <= 0 && <span className="badge badge-danger">🤐 Лишён голоса</span>}
          {me && me.alive && me.voteWeight > 1 && <span className="badge badge-amber">Голос ×{me.voteWeight}</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {isMyTurn && <span className="badge badge-amber">Ваш ход: вскройте карту!</span>}
          {me && !me.alive && (
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: '4px 10px', fontSize: 12 }}
              onClick={() => setShowExiledDossier((v) => !v)}
            >
              {showExiledDossier ? 'Скрыть досье' : 'Показать досье'}
            </button>
          )}
        </div>
      </div>

      {me && (!me.alive && !showExiledDossier) && (
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
          Вы были изгнаны из бункера. Нажмите «Показать досье», чтобы просмотреть свои характеристики.
        </div>
      )}

      {me && (me.alive || showExiledDossier) && (
        <>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn ${mySubTab === 'traits' ? 'btn-amber' : 'btn-outline'}`}
              style={{ padding: '5px 12px', fontSize: 12.5 }}
              onClick={() => setMySubTab('traits')}
            >
              Характеристики
            </button>
            <button
              type="button"
              className={`btn ${mySubTab === 'cards' ? 'btn-amber' : 'btn-outline'}`}
              style={{ padding: '5px 12px', fontSize: 12.5 }}
              onClick={() => setMySubTab('cards')}
            >
              <Sparkles size={13} />
              Спецкарты и трофеи ({me.specialCards.filter((s) => !s.used).length + (me.bonusTraits?.length ?? 0)})
            </button>
          </div>

          {mySubTab === 'traits' && (
          <div className="traits-grid">
            {TRAIT_ORDER.map((cat) => {
              const trait = me.traits[cat];
              const isRemoved = Boolean(trait.removed);
              const canReveal =
                view.phase === 'reveal' && isMyTurn && !trait.revealed && !isRemoved && me.alive;
              const ability = isRemoved ? null : getTraitAbility(cat, trait.value);
              const abilityUsed = me.usedTraitAbilities.includes(cat);

              return (
                <div
                  key={cat}
                  className="card-subtle"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'flex-start',
                    gap: 6,
                    padding: '10px 12px',
                    opacity: isRemoved ? 0.55 : 1,
                    borderColor: isRemoved
                      ? 'rgba(239,68,68,0.3)'
                      : trait.revealed
                        ? 'rgba(16,185,129,0.35)'
                        : canReveal
                          ? 'rgba(245,158,11,0.3)'
                          : undefined,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      {TRAIT_LABELS[cat]}
                    </div>
                    {isRemoved ? (
                      <span className="badge badge-danger" style={{ flexShrink: 0, fontSize: 10.5, padding: '2px 7px' }}>
                        Удалено
                      </span>
                    ) : trait.revealed || view.phase === 'game_over' ? (
                      <span className="badge badge-ok" style={{ flexShrink: 0, fontSize: 10.5, padding: '2px 7px' }}>
                        <Eye size={11} /> {trait.revealed ? 'Вскрыто' : 'Открыто'}
                      </span>
                    ) : canReveal ? (
                      <button
                        className="btn btn-reveal"
                        style={{ padding: '4px 10px', fontSize: 11, flexShrink: 0 }}
                        onClick={() => onRevealTrait(cat)}
                      >
                        Вскрыть
                      </button>
                    ) : (
                      <span className="badge" style={{ flexShrink: 0, fontSize: 10.5, padding: '2px 7px' }}>Скрыто</span>
                    )}
                  </div>

                  <div
                    style={{
                      fontSize: 13.5,
                      fontWeight: 600,
                      lineHeight: 1.4,
                      wordBreak: 'break-word',
                      overflowWrap: 'anywhere',
                      textDecoration: isRemoved ? 'line-through' : undefined,
                    }}
                  >
                    {isRemoved ? (
                      'Удалено / Отключено'
                    ) : (
                      <TraitText
                        text={trait.value}
                        extraNote={
                          ability && me.alive && view.phase !== 'game_over'
                            ? `${ability.title}: ${ability.description}${!trait.revealed && !abilityUsed ? ' (сначала вскройте карту)' : ''}`
                            : undefined
                        }
                      />
                    )}
                  </div>

                  {ability && me.alive && view.phase !== 'game_over' && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid var(--border)', paddingTop: 6, marginTop: 'auto' }}>
                      {abilityUsed ? (
                        <span className="badge" style={{ fontSize: 11 }}>Способность использована</span>
                      ) : (
                        <button
                          className="btn btn-outline"
                          disabled={!trait.revealed}
                          title={!trait.revealed ? 'Сначала вскройте эту характеристику' : ability.description}
                          style={{
                            padding: '4px 9px',
                            fontSize: 11,
                            borderColor: trait.revealed ? 'var(--amber)' : 'var(--border)',
                            color: trait.revealed ? 'var(--amber)' : 'var(--muted)',
                            opacity: trait.revealed ? 1 : 0.55,
                          }}
                          onClick={() => openAbilityModal(cat, ability)}
                        >
                          <Zap size={12} /> {ability.title}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          )}

          {mySubTab === 'cards' && (
          <>
          {me.bonusTraits && me.bonusTraits.length > 0 && (
            <div style={{ marginTop: 4 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8, color: '#34d399' }}>
                Дополнительные поля и трофеи
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {me.bonusTraits.map((bt) => {
                  const bonusAbility = getBonusTraitAbility(bt.label, bt.value);
                  const bonusUsed = Boolean(bt.used || me.usedBonusAbilities?.includes(bt.id));
                  const outgoingOffer = (view.pendingTransfers ?? []).find(
                    (o) => o.fromPlayerId === me.id && o.bonusId === bt.id
                  );
                  return (
                    <div
                      key={bt.id}
                      className="card-subtle"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        borderColor: bt.revealed || view.phase === 'game_over' ? 'rgba(16,185,129,0.35)' : undefined,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 11, color: '#34d399', textTransform: 'uppercase' }}>
                            {bt.label}
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 600, wordBreak: 'break-word' }}>
                            <TraitText
                              text={bt.value}
                              extraNote={
                                bonusAbility && me.alive && view.phase !== 'game_over'
                                  ? `${bonusAbility.title}: ${bonusAbility.description}${!bt.revealed && !bonusUsed ? ' (сначала вскройте карту)' : ''}`
                                  : undefined
                              }
                            />
                          </div>
                        </div>
                        {bt.revealed || view.phase === 'game_over' ? (
                          <span className="badge badge-ok" style={{ flexShrink: 0 }}>
                            <Eye size={13} /> {bt.revealed ? 'Вскрыто' : 'Открыто'}
                          </span>
                        ) : me.alive ? (
                          <button
                            className="btn btn-outline"
                            style={{ padding: '5px 10px', fontSize: 12, flexShrink: 0 }}
                            onClick={() => onRevealBonusTrait(bt.id)}
                          >
                            Вскрыть
                          </button>
                        ) : (
                          <span className="badge" style={{ flexShrink: 0 }}>Скрыто</span>
                        )}
                      </div>

                      {(bonusAbility || onTransferBonusTrait) && me.alive && view.phase !== 'game_over' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid var(--border)', paddingTop: 5 }}>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
                            {onTransferBonusTrait && !bonusUsed && view.players.some((pl) => pl.alive && pl.id !== me.id) && (
                              outgoingOffer ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <span className="badge badge-amber" style={{ fontSize: 11 }}>
                                    Ждёт ответа ({outgoingOffer.toPlayerName})
                                  </span>
                                  {onRespondTransferBonus && (
                                    <button
                                      type="button"
                                      className="btn btn-outline"
                                      style={{ padding: '3px 8px', fontSize: 11 }}
                                      onClick={() => onRespondTransferBonus(outgoingOffer.id, false)}
                                    >
                                      Отменить
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <button
                                  className="btn btn-outline"
                                  style={{ padding: '4px 9px', fontSize: 11 }}
                                  onClick={() => setTransferBonusId(transferBonusId === bt.id ? null : bt.id)}
                                >
                                  🤝 Передать
                                </button>
                              )
                            )}
                            {bonusAbility && onUseBonusAbility && (bonusUsed ? (
                              <span className="badge" style={{ fontSize: 11 }}>Способность использована</span>
                            ) : (
                              <button
                                className="btn btn-outline"
                                disabled={!bt.revealed}
                                title={!bt.revealed ? 'Сначала вскройте эту карточку' : bonusAbility.description}
                                style={{
                                  padding: '4px 9px',
                                  fontSize: 11,
                                  borderColor: bt.revealed ? 'var(--amber)' : 'var(--border)',
                                  color: bt.revealed ? 'var(--amber)' : 'var(--muted)',
                                  opacity: bt.revealed ? 1 : 0.55,
                                }}
                                onClick={() => openBonusAbilityModal(bt.id, bonusAbility)}
                              >
                                <Zap size={12} /> {bonusAbility.title}
                              </button>
                            ))}
                          </div>
                          {transferBonusId === bt.id && onTransferBonusTrait && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                              <span style={{ fontSize: 11, color: 'var(--muted)' }}>Кому:</span>
                              {view.players
                                .filter((pl) => pl.alive && pl.id !== me.id)
                                .map((pl) => (
                                  <button
                                    key={pl.id}
                                    className="btn btn-outline"
                                    style={{ padding: '2px 7px', fontSize: 11 }}
                                    onClick={() => {
                                      onTransferBonusTrait(bt.id, pl.id);
                                      setTransferBonusId(null);
                                    }}
                                  >
                                    {pl.name}
                                  </button>
                                ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ marginTop: 4 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={16} color="var(--amber)" />
              Спецкарты действий
            </div>
            <div className="specials-grid">
              {me.specialCards.map((sc) => (
                <div key={sc.id} className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>{sc.title}</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {sc.isAdult && <span className="badge badge-danger">18+</span>}
                      {sc.used && <span className="badge">Использовано</span>}
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', flex: 1 }}>{sc.description}</div>
                  {!sc.used && me.alive && view.phase !== 'game_over' && (
                    <button
                      className="btn btn-outline"
                      style={{ padding: '6px 10px', fontSize: 12 }}
                      onClick={() => openSpecialModal(sc)}
                    >
                      Применить
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
          </>
          )}
        </>
      )}
    </div>
  );

  const renderPlayersSection = () => (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, flexWrap: 'wrap' }}>
          <Users size={18} color="var(--amber)" />
          <span>Игроки: {view.players.filter((p) => p.alive).length} в игре</span>
          <span className="badge" style={{ fontSize: 11.5 }}>Мест: {view.bunker?.capacity ?? '?'}</span>
        </div>
        {view.phase === 'voting' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="badge badge-amber">
              Проголосовало: {view.votedPlayerIds.length} из {view.players.filter((p) => p.alive && !p.silenced).length}
            </span>
            {me?.alive && me.voteWeight <= 0 ? (
              <span className="badge badge-danger">Лишён голоса</span>
            ) : (
              <>
                {me?.alive && !view.myVote && (!view.noSkipVoting ? (
                  <button
                    className="btn btn-outline"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    title="Пропустить раунд (никого не выгонять)"
                    onClick={() => onCastVote(SKIP_VOTE_ID)}
                  >
                    Пропустить раунд
                  </button>
                ) : (
                  <span className="badge badge-danger" title="Охота на ведьм: пропуск запрещён">
                    Без пропуска
                  </span>
                ))}
                {view.myVote === SKIP_VOTE_ID && (
                  <span className="badge">За пропуск</span>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {view.phase === 'briefing' &&
      view.players.every((p) => p.revealedCount === 0 && p.revealedBonusTraits.length === 0 && p.removedCategories.length === 0) ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {view.players.map((p) => (
            <div key={p.id} className="card-subtle" style={{ padding: '7px 11px', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontWeight: 700, fontSize: 13 }}>{p.name}</span>
              {p.id === me?.id && <span className="badge">Вы</span>}
              {p.isBot && <span className="badge"><Bot size={11} /> БОТ{p.isEasterEgg ? ' ★' : ''}</span>}
            </div>
          ))}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 10 }}>
          {view.players
            .filter((p) => p.alive || showDeadPlayers)
            .sort((a, b) => Number(b.alive) - Number(a.alive))
            .map((p) => {
            const isTurn = view.phase === 'reveal' && view.currentTurnPlayerId === p.id;
            const canVoteFor =
              view.phase === 'voting' &&
              me?.alive &&
              me.voteWeight > 0 &&
              p.alive &&
              p.id !== me.id &&
              !view.myVote &&
              (view.tiedCandidates.length === 0 || view.tiedCandidates.includes(p.id));

            return (
              <div
                key={p.id}
                className="card-subtle"
                style={{
                  padding: '9px 11px',
                  opacity: p.alive ? 1 : 0.55,
                  borderColor: isTurn ? 'var(--amber)' : undefined,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{p.name}</span>
                    {p.id === me?.id && <span className="badge">Вы</span>}
                    {p.isBot && (
                      <span className="badge">
                        <Bot size={11} /> БОТ{p.isEasterEgg ? ' ★' : ''}
                      </span>
                    )}
                    {p.hasImmunity && (
                      <span className="badge badge-ok">
                        <Shield size={12} /> Иммунитет
                      </span>
                    )}
                    {p.silenced && <span className="badge badge-danger">Лишён голоса</span>}
                    {p.medallionImmunity && <span className="badge badge-ok">Неуязвим</span>}
                    {p.isAmorphousMonster && <span className="badge badge-danger">Монстр</span>}
                    {view.phase === 'voting' && view.votedPlayerIds.includes(p.id) && (
                      <span className="badge badge-ok">✓ Голос отдан</span>
                    )}
                    {!p.alive &&
                      (p.escapedVictory ? (
                        <span className="badge badge-ok">В другой реальности ★</span>
                      ) : (
                        <span className="badge badge-danger">Изгнан</span>
                      ))}
                    {!p.connected && <span className="badge">Офлайн</span>}
                    {isTurn && <span className="badge badge-amber">Ходит</span>}
                  </div>

                  {canVoteFor && (
                    <button
                      className="btn btn-vote-danger"
                      disabled={p.hasImmunity}
                      title={p.hasImmunity ? 'У игрока иммунитет' : 'Проголосовать за изгнание'}
                      style={{ padding: '5px 11px', fontSize: 12, flexShrink: 0 }}
                      onClick={() => onCastVote(p.id)}
                    >
                      <Vote size={13} /> Изгнать
                    </button>
                  )}
                  {view.myVote === p.id && <span className="badge badge-danger">Ваш голос</span>}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
                  {TRAIT_ORDER.map((cat) => {
                    if (p.removedCategories.includes(cat)) {
                      return (
                        <span
                          key={cat}
                          className="player-trait-chip"
                          style={{ opacity: 0.5, textDecoration: 'line-through' }}
                        >
                          {SHORT_TRAIT_LABELS[cat]}: удалено
                        </span>
                      );
                    }
                    const val = p.revealedTraits[cat];
                    if (!val) return null;
                    return (
                      <span key={cat} className="player-trait-chip">
                        <strong style={{ color: 'var(--amber)' }}>{SHORT_TRAIT_LABELS[cat]}:</strong>
                        <TraitText text={val} />
                      </span>
                    );
                  })}
                  {p.revealedBonusTraits.map((bt) => (
                    <span key={bt.id} className="player-trait-chip" style={{ borderColor: 'rgba(16,185,129,0.35)' }}>
                      <strong style={{ color: '#34d399' }}>{bt.label}:</strong>
                      <TraitText text={bt.value} />
                    </span>
                  ))}
                  {p.revealedCount === 0 && p.revealedBonusTraits.length === 0 && p.removedCategories.length === 0 && (
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                      Характеристики ещё не вскрыты
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          {view.players.some((p) => !p.alive) && (
            <button
              type="button"
              className="btn btn-outline"
              style={{ fontSize: 12, padding: '5px 10px', alignSelf: 'flex-start' }}
              onClick={() => setShowDeadPlayers((v) => !v)}
            >
              {showDeadPlayers
                ? 'Скрыть выбывших'
                : `Показать выбывших (${view.players.filter((p) => !p.alive).length})`}
            </button>
          )}
        </div>
      )}
    </div>
  );

  const renderBunkerSection = () => {
    const catTheme = view.catastrophe
      ? getCatastropheThemeStyle(
          view.catastrophe.title,
          view.catastrophe.description,
          view.catastrophe.theme
        )
      : null;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {view.catastrophe && catTheme && (
          <div
            className="card"
            style={{
              borderColor: catTheme.border,
              background: catTheme.background,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: catTheme.accent, fontWeight: 800, fontSize: 15 }}>
                <span>{catTheme.icon}</span>
                <span>{catTheme.label}: {view.catastrophe.title}</span>
              </div>
              <span className="badge" style={{ borderColor: catTheme.border, color: catTheme.accent }}>
                ⏱️ Срок изоляции: {view.catastrophe.duration}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, whiteSpace: 'pre-line' }}>
              {view.catastrophe.description}
            </p>
          </div>
        )}

      {view.bunker && (() => {
        const visibleCards = view.bunker.cards.filter((bc) => bc.revealed || view.phase === 'game_over');
        const hiddenCount = view.bunker.cards.length - visibleCards.length;
        return (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Shield size={18} color="var(--amber)" />
                {view.bunker.title}
              </div>
              <div style={{ fontSize: 12, color: 'var(--amber)', marginTop: 2 }}>
                📍 {view.bunker.location}
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                Площадь: <strong style={{ color: 'var(--text)' }}>{view.bunker.areaSqm} м²</strong> • Мест:{' '}
                <strong style={{ color: 'var(--text)' }}>{view.bunker.capacity}</strong>
              </div>
              <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>
                <strong style={{ color: 'var(--text)' }}>Припасы:</strong> {view.bunker.supplies}
              </div>
            </div>

            {/* Revealed Bunker Event/Feature Cards + Hidden Counter */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>
                  Особенности и угрозы
                </span>
                {hiddenCount > 0 && (
                  <span className="badge" style={{ whiteSpace: 'nowrap' }}>🔒 Скрыто карт: {hiddenCount}</span>
                )}
              </div>

              {visibleCards.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Вскрытых карт бункера пока нет — они открываются по ходу раундов или разведкой.
                </div>
              ) : (
                visibleCards.map((bc) => {
                  const isResolved = bc.title.startsWith('Устранено:');
                  return (
                    <div
                      key={bc.id}
                      className="card-subtle"
                      style={{
                        borderColor: bc.isThreat && !isResolved ? 'rgba(239,68,68,0.4)' : undefined,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8 }}>
                        <span style={{ fontWeight: 700, fontSize: 13 }}>{bc.title}</span>
                        {isResolved ? (
                          <span className="badge badge-ok">Устранено</span>
                        ) : (
                          <span className={`badge ${bc.isThreat ? 'badge-danger' : 'badge-ok'}`}>
                            {bc.isThreat ? 'Угроза' : 'Ресурс'}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{bc.description}</div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })()}
      </div>
    );
  };

  const renderChatSection = () => {
    const filteredChat = view.chat.filter((m) =>
      chatFilter === 'chat' ? !m.isSystem : chatFilter === 'log' ? Boolean(m.isSystem) : true
    );
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <MessageSquare size={18} color="var(--amber)" />
            {chatFilter === 'chat' ? 'Живой чат' : chatFilter === 'log' ? 'Лог событий' : 'Чат и лог'}
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            {(
              [
                ['chat', 'Чат', <MessageSquare key="i" size={12} />],
                ['log', 'Лог', <ScrollText key="i" size={12} />],
                ['all', 'Все', null],
              ] as const
            ).map(([key, label, icon]) => (
              <button
                key={key}
                type="button"
                className={chatFilter === key ? 'btn btn-amber' : 'btn btn-outline'}
                style={{ padding: '4px 9px', fontSize: 11.5 }}
                onClick={() => setChatFilter(key)}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
        </div>

        <div
          ref={chatScrollRef}
          style={{
            height: isDesktop ? 360 : 280,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: 8,
            background: '#0d131c',
            borderRadius: 10,
            border: '1px solid var(--border)',
          }}
        >
          {filteredChat.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              {chatFilter === 'chat' ? 'Сообщений пока нет. Напишите первым!' : 'Событий пока нет.'}
            </div>
          ) : (
            filteredChat.map((m) => (
              <div key={m.id} style={{ fontSize: 13, lineHeight: 1.4 }}>
                {m.isSystem ? (
                  <span style={{ color: 'var(--amber)' }}>• {m.text}</span>
                ) : (
                  <>
                    <strong style={{ color: '#93c5fd' }}>{m.senderName}: </strong>
                    <span>{m.text}</span>
                  </>
                )}
              </div>
            ))
          )}
        </div>

      <form
        style={{ display: 'flex', gap: 8 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!chatInput.trim()) return;
          onSendChat(chatInput);
          setChatInput('');
        }}
      >
        <input
          className="input"
          placeholder="Написать в чат…"
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
        />
        <button className="btn btn-primary" type="submit" aria-label="Отправить сообщение" style={{ padding: '0 14px' }}>
          <Send size={16} />
        </button>
      </form>
    </div>
    );
  };

  const eligibleVotersCount = view.players.filter((p) => p.alive && !p.silenced).length;
  const allVotesCollected = eligibleVotersCount > 0 && view.votedPlayerIds.length >= eligibleVotersCount;
  const latestSystemEvent = [...view.chat].reverse().find((m) => m.isSystem)?.text ?? null;
  const needsVoteAction = Boolean(view.phase === 'voting' && me?.alive && me.voteWeight > 0 && !view.myVote);

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <div className="hazard-bar" />

      {/* Sticky Compact Header */}
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 30,
          background: 'rgba(11, 15, 20, 0.88)',
          backdropFilter: 'blur(10px)',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div
          className="container"
          style={{
            padding: '10px 16px',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className="mono badge badge-amber">#{view.roomCode}</span>
            <span className="badge">Р{view.round}/{view.totalRounds}</span>
            <span className="badge badge-ok">{PHASE_TITLES[view.phase]}</span>
            {secondsLeft !== null && (
              <span className="badge badge-amber mono">
                <Clock size={12} /> {secondsLeft}с
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {isHost && view.phase === 'reveal' && (
              <button
                className="btn btn-outline"
                style={{ padding: '7px 12px', fontSize: 13 }}
                title={`Автовыбор карты для ${currentTurnPlayer?.name ?? 'игрока'}`}
                onClick={onHostAutoReveal}
              >
                Автоход
              </button>
            )}
            {isHost && view.phase === 'discussion' && (
              <button className="btn btn-primary" style={{ padding: '7px 12px', fontSize: 13 }} onClick={onHostNextPhase}>
                {view.kicksThisRound > 0 ? 'К голосованию' : 'Завершить раунд'}
              </button>
            )}
            {isHost && view.phase === 'voting' && (
              <button
                className={`btn ${allVotesCollected ? 'btn-danger' : 'btn-outline'}`}
                style={{ padding: '7px 12px', fontSize: 13 }}
                onClick={onHostNextPhase}
              >
                Подвести итоги
              </button>
            )}
            {isHost && view.phase === 'round_result' && (
              <button className="btn btn-primary" style={{ padding: '7px 12px', fontSize: 13 }} onClick={onHostNextPhase}>
                Следующий раунд
              </button>
            )}
            {isHost && view.phase === 'game_over' && (
              <button className="btn btn-primary" style={{ padding: '7px 12px', fontSize: 13 }} onClick={onHostPlayAgain}>
                <RotateCcw size={14} /> Сыграть ещё
              </button>
            )}
            {isHost && (
              <button
                className="btn btn-outline"
                style={{ padding: '7px 10px', fontSize: 13 }}
                onClick={openMasterPanel}
                title="Мастер-панель (редактор слотов игроков)"
              >
                <SlidersHorizontal size={14} /> Редактор
              </button>
            )}
            <button
              className="btn btn-outline"
              style={{ padding: '7px 10px' }}
              onClick={onLeave}
              title="Выйти"
              aria-label="Выйти из комнаты"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </div>

      <div className="container game-container" style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
        {/* 1-line System Event Ticker */}
        {latestSystemEvent && view.phase !== 'briefing' && (
          <div className="ticker-bar" title={latestSystemEvent}>
            ⚡ {latestSystemEvent}
          </div>
        )}

        {/* Incoming Item Transfer Confirmation Banners */}
        {me?.alive &&
          onRespondTransferBonus &&
          (view.pendingTransfers ?? [])
            .filter((o) => o.toPlayerId === me.id)
            .map((offer) => (
              <div
                key={offer.id}
                className="card"
                style={{
                  borderColor: 'rgba(245, 158, 11, 0.5)',
                  background: 'rgba(245, 158, 11, 0.1)',
                  padding: '10px 14px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 13.5, lineHeight: 1.4 }}>
                  🤝 <strong>{offer.fromPlayerName}</strong> хочет передать вам предмет:{' '}
                  <strong style={{ color: 'var(--amber)' }}>
                    {offer.bonusLabel}: {offer.bonusValue}
                  </strong>
                </div>
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ padding: '6px 12px', fontSize: 12.5 }}
                    onClick={() => onRespondTransferBonus(offer.id, false)}
                  >
                    Отклонить
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '6px 12px', fontSize: 12.5 }}
                    onClick={() => onRespondTransferBonus(offer.id, true)}
                  >
                    Принять
                  </button>
                </div>
              </div>
            ))}

        {view.phase === 'discussion' &&
          view.dungeon &&
          onDungeonCombatChoice &&
          onDungeonResolveCombat &&
          onDungeonVoteDistributor &&
          onDungeonResolveDistributor &&
          onDungeonDistributeLoot && (
            <DungeonQuestCard
              dungeon={view.dungeon}
              meId={me?.id ?? ''}
              meAlive={Boolean(me?.alive)}
              isHost={isHost}
              players={view.players}
              onCombatChoice={onDungeonCombatChoice}
              onResolveCombat={onDungeonResolveCombat}
              onVoteDistributor={onDungeonVoteDistributor}
              onResolveDistributor={onDungeonResolveDistributor}
              onDistributeLoot={onDungeonDistributeLoot}
            />
          )}

        {me?.bloodCommunionStage !== undefined && !me.isAmorphousMonster && view.phase !== 'game_over' && (
          <div
            style={{
              padding: '7px 12px',
              borderRadius: 9,
              background: 'rgba(185, 28, 28, 0.14)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              fontSize: 12,
              color: '#fca5a5',
            }}
          >
            🩸 Личное ощущение («Причастие крови»): стадия разложения {me.bloodCommunionStage}/4 — для других вы пока выглядите здоровым.
          </div>
        )}

        {/* Phase / Result Banner */}
        {errorText && (
          <div className="badge badge-danger" style={{ padding: 10 }}>
            <AlertTriangle size={15} /> {errorText}
          </div>
        )}

        {view.phase === 'round_result' && view.lastRoundResult && (
          <div className="card" style={{ borderColor: 'var(--amber)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontWeight: 700 }}>Итоги раунда {view.lastRoundResult.round}</div>
            <div style={{ fontSize: 14 }}>{view.lastRoundResult.reason}</div>
            {view.lastRoundResult.voteDetails && view.lastRoundResult.voteDetails.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                {view.lastRoundResult.voteDetails.map((vd) => (
                  <span key={vd.voterId} className="badge" style={{ color: 'var(--text)' }}>
                    <strong>{vd.voterName}</strong> → {vd.targetName}
                    {vd.weight > 1 ? ` (×${vd.weight})` : ''}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {view.phase === 'game_over' && (() => {
          const survival = evaluateBunkerSurvival(view);
          const verdictBorder =
            survival.status === 'survived'
              ? 'var(--ok)'
              : survival.status === 'losses'
                ? 'var(--amber)'
                : '#ef4444';
          const verdictBg =
            survival.status === 'survived'
              ? 'rgba(16,185,129,0.08)'
              : survival.status === 'losses'
                ? 'rgba(245,158,11,0.08)'
                : 'rgba(239,68,68,0.08)';
          const verdictColor =
            survival.status === 'survived'
              ? '#34d399'
              : survival.status === 'losses'
                ? 'var(--amber)'
                : '#f87171';
          return (
            <div className="card" style={{ borderColor: verdictBorder, background: verdictBg, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 18, color: verdictColor }}>
                  <CheckCircle2 size={22} /> Разбор выживания: {survival.title}
                </div>
                <span className="badge badge-amber mono">Шанс выживания: {survival.score}%</span>
              </div>

              <div style={{ fontSize: 14 }}>
                Внутри остались:{' '}
                <strong>
                  {view.players
                    .filter((p) => p.alive)
                    .map((p) => p.name)
                    .join(', ') || 'никого'}
                </strong>
                . {survival.summary}
              </div>

              {view.players.some((p) => p.escapedVictory) && (
                <div style={{ fontSize: 13, color: '#34d399', fontWeight: 600 }}>
                  🌀 Сбежали в другую реальность (авто-победа ★):{' '}
                  {view.players
                    .filter((p) => p.escapedVictory)
                    .map((p) => p.name)
                    .join(', ')}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                {survival.resolvedThreats.length > 0 && (
                  <div className="card-subtle" style={{ borderColor: 'rgba(16,185,129,0.3)' }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#34d399', marginBottom: 6 }}>
                      Закрытые угрозы и плюсы ({survival.resolvedThreats.length})
                    </div>
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: 'var(--text)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {survival.resolvedThreats.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {survival.unresolvedIssues.length > 0 && (
                  <div className="card-subtle" style={{ borderColor: 'rgba(239,68,68,0.35)' }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#f87171', marginBottom: 6 }}>
                      Незакрытые проблемы ({survival.unresolvedIssues.length})
                    </div>
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: 'var(--text)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {survival.unresolvedIssues.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* Briefing Fullscreen Scene vs Main Game Table */}
        {view.phase === 'briefing' && view.catastrophe ? (() => {
          const catTheme = getCatastropheThemeStyle(
            view.catastrophe.title,
            view.catastrophe.description,
            view.catastrophe.theme
          );
          const starterCard = view.bunker?.cards.find((c) => c.revealed);
          return (
            <div style={{ maxWidth: 940, width: '100%', margin: '8px auto 28px', display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Dominant World-Scale Threat Banner */}
              <div
                className="card"
                style={{
                  borderColor: catTheme.border,
                  borderLeft: `4px solid ${catTheme.accent}`,
                  background: catTheme.background,
                  padding: '24px 26px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span
                    className="badge"
                    style={{ borderColor: catTheme.border, color: catTheme.accent, fontWeight: 800, fontSize: 12, letterSpacing: 0.6 }}
                  >
                    {catTheme.icon} {catTheme.label}
                  </span>
                  <span className="badge" style={{ borderColor: catTheme.border, fontSize: 13, padding: '5px 12px' }}>
                    Изоляция: <strong style={{ color: 'var(--text)', marginLeft: 4 }}>{view.catastrophe.duration}</strong>
                  </span>
                </div>

                <h2 style={{ margin: 0, fontSize: 28, lineHeight: 1.2, color: catTheme.accent }}>
                  {view.catastrophe.title}
                </h2>

                <div style={{ fontSize: 15.5, lineHeight: 1.65, color: 'var(--text)', whiteSpace: 'pre-line', maxWidth: 780 }}>
                  {view.catastrophe.description}
                </div>
              </div>

              {/* Compact Technical Bunker Passport + Entry Control */}
              <div className="briefing-split">
                {view.bunker && (
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '16px 18px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 0.9, color: 'var(--muted)', textTransform: 'uppercase' }}>
                          Убежище
                        </div>
                        <div style={{ fontWeight: 800, fontSize: 16, display: 'flex', alignItems: 'center', gap: 7, marginTop: 2 }}>
                          <Shield size={16} color="var(--amber)" />
                          {view.bunker.title}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--amber)', marginTop: 2 }}>
                          {view.bunker.location}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span className="badge">{view.bunker.areaSqm} м²</span>
                        <span className="badge badge-amber">
                          Мест: {view.bunker.capacity} из {view.players.length}
                        </span>
                      </div>
                    </div>

                    {view.bunker.layoutNote && (
                      <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.45 }}>
                        {view.bunker.layoutNote}
                      </div>
                    )}

                    <div style={{ fontSize: 12.5, color: 'var(--muted)', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                      <strong style={{ color: 'var(--text)' }}>Припасы:</strong> {view.bunker.supplies}
                    </div>

                    {starterCard && (
                      <div
                        className="card-subtle"
                        style={{
                          padding: '8px 11px',
                          borderColor: starterCard.isThreat ? 'rgba(239,68,68,0.4)' : 'rgba(16,185,129,0.35)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                          <strong style={{ fontSize: 12.5 }}>{starterCard.title}</strong>
                          <span className={`badge ${starterCard.isThreat ? 'badge-danger' : 'badge-ok'}`} style={{ fontSize: 11 }}>
                            {starterCard.isThreat ? 'Стартовая угроза' : 'Стартовый плюс'}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>{starterCard.description}</div>
                      </div>
                    )}
                  </div>
                )}

                <div
                  className="card"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 14,
                    padding: '18px 20px',
                    borderColor: 'rgba(245, 158, 11, 0.25)',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>Вход в бункер</div>
                    <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.5 }}>
                      Изучите катастрофу и характеристики убежища. Досье игроков откроются сразу после начала партии.
                    </div>
                  </div>
                  {isHost ? (
                    <button
                      className="btn btn-primary"
                      style={{ width: '100%', padding: '12px 16px', fontSize: 15 }}
                      onClick={onHostNextPhase}
                    >
                      <Play size={16} /> Войти в бункер
                    </button>
                  ) : (
                    <div className="badge badge-amber" style={{ padding: '10px 12px', justifyContent: 'center' }}>
                      Ожидаем старта от организатора…
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })() : (
        <>
        {/* Desktop Panel Carousel Bar (with ← / → buttons and keyboard arrows) */}
        {isDesktop && (
          <div className="carousel-bar">
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: '7px 10px' }}
              title="Предыдущая панель (←)"
              aria-label="Предыдущая панель"
              onClick={() => stepPanel(-1)}
            >
              <ChevronLeft size={16} />
            </button>

            <div className="carousel-tabs">
              <button
                type="button"
                className={`btn ${activePanel === 'me' ? 'btn-primary' : 'btn-outline'}`}
                style={{ padding: '7px 10px', fontSize: 12.5, border: 'none' }}
                onClick={() => setActivePanel('me')}
              >
                <User size={14} /> Мой персонаж
                {isMyTurn && (
                  <span style={{ width: 7, height: 7, borderRadius: 999, background: '#10b981', display: 'inline-block' }} />
                )}
              </button>
              <button
                type="button"
                className={`btn ${activePanel === 'players' ? 'btn-primary' : 'btn-outline'}`}
                style={{ padding: '7px 10px', fontSize: 12.5, border: 'none' }}
                onClick={() => setActivePanel('players')}
              >
                <Users size={14} /> Игроки ({view.players.filter((p) => p.alive).length})
                {needsVoteAction && (
                  <span style={{ width: 7, height: 7, borderRadius: 999, background: '#ef4444', display: 'inline-block' }} />
                )}
              </button>
              <button
                type="button"
                className={`btn ${activePanel === 'bunker' ? 'btn-primary' : 'btn-outline'}`}
                style={{ padding: '7px 10px', fontSize: 12.5, border: 'none' }}
                onClick={() => setActivePanel('bunker')}
              >
                <Shield size={14} /> Катастрофа и Бункер
              </button>
              <button
                type="button"
                className={`btn ${activePanel === 'chat' ? 'btn-primary' : 'btn-outline'}`}
                style={{ padding: '7px 10px', fontSize: 12.5, border: 'none' }}
                onClick={() => setActivePanel('chat')}
              >
                <MessageSquare size={14} /> Чат
                {unreadChat > 0 && (
                  <span className="badge badge-danger" style={{ padding: '1px 6px', fontSize: 10 }}>
                    {unreadChat}
                  </span>
                )}
              </button>
            </div>

            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: '7px 10px' }}
              title="Следующая панель (→)"
              aria-label="Следующая панель"
              onClick={() => stepPanel(1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}

        {/* Focused Single-Panel View (swappable via buttons, arrows, or mobile tabs) */}
        <div className="game-layout">
          <div className="game-col">
            {activePanel === 'me' && renderMySection()}
            {activePanel === 'players' && renderPlayersSection()}
            {activePanel === 'bunker' && renderBunkerSection()}
            {activePanel === 'chat' && renderChatSection()}
          </div>
        </div>

        {/* Mobile Bottom Navigation */}
        <div className="mobile-tabs">
          <button
            className={`btn ${activePanel === 'me' ? 'btn-primary' : 'btn-outline'}`}
            style={{ padding: '8px 4px', fontSize: 12, position: 'relative' }}
            onClick={() => setActivePanel('me')}
          >
            <User size={15} /> Карта
            {isMyTurn && (
              <span style={{ width: 7, height: 7, borderRadius: 999, background: '#10b981', display: 'inline-block' }} />
            )}
          </button>
          <button
            className={`btn ${activePanel === 'players' ? 'btn-primary' : 'btn-outline'}`}
            style={{ padding: '8px 4px', fontSize: 12, position: 'relative' }}
            onClick={() => setActivePanel('players')}
          >
            <Users size={15} /> Игроки
            {needsVoteAction && (
              <span style={{ width: 7, height: 7, borderRadius: 999, background: '#ef4444', display: 'inline-block' }} />
            )}
          </button>
          <button
            className={`btn ${activePanel === 'bunker' ? 'btn-primary' : 'btn-outline'}`}
            style={{ padding: '8px 4px', fontSize: 12 }}
            onClick={() => setActivePanel('bunker')}
          >
            <Shield size={15} /> Бункер
          </button>
          <button
            className={`btn ${activePanel === 'chat' ? 'btn-primary' : 'btn-outline'}`}
            style={{ padding: '8px 4px', fontSize: 12, position: 'relative' }}
            onClick={() => setActivePanel('chat')}
          >
            <MessageSquare size={15} /> Чат
            {unreadChat > 0 && (
              <span style={{ width: 7, height: 7, borderRadius: 999, background: '#f59e0b', display: 'inline-block' }} />
            )}
          </button>
        </div>
        </>
        )}
      </div>

      {/* Special Card Modal */}
      {activeSpecial && (() => {
        const specialTargets = view.players.filter((p) => {
          if (activeSpecial.allowDeadTarget) {
            return !p.alive && p.id !== me?.id;
          }
          return p.alive && (activeSpecial.allowSelfTarget === false ? p.id !== me?.id : true);
        });
        const missingTarget = activeSpecial.needsTargetPlayer && (specialTargets.length === 0 || !targetPlayerId);
        return (
          <div className="modal-backdrop" onClick={() => setActiveSpecial(null)}>
            <div
              className="card"
              style={{ width: '100%', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 12 }}
              onClick={(e) => e.stopPropagation()}
            >
              <h3 style={{ margin: 0 }}>{activeSpecial.title}</h3>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>{activeSpecial.description}</p>

              {activeSpecial.needsTargetPlayer && (
                <div>
                  <label style={{ fontSize: 12, color: 'var(--muted)' }}>Выберите игрока</label>
                  {specialTargets.length === 0 ? (
                    <div className="badge badge-danger" style={{ marginTop: 4 }}>Нет доступных целей</div>
                  ) : (
                    <select
                      className="input"
                      value={targetPlayerId}
                      onChange={(e) => setTargetPlayerId(e.target.value)}
                    >
                      {specialTargets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} {p.id === me?.id ? '(Вы)' : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {activeSpecial.needsTraitCategory && (
                <div>
                  <label style={{ fontSize: 12, color: 'var(--muted)' }}>Выберите категорию</label>
                  <select
                    className="input"
                    value={targetCategory}
                    onChange={(e) => setTargetCategory(e.target.value as TraitCategory)}
                  >
                    {TRAIT_ORDER.filter((cat) =>
                      activeSpecial?.type === 'remove_trait'
                        ? cat !== 'biology' && cat !== 'physiology' && cat !== 'health'
                        : true
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {TRAIT_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button className="btn btn-outline" onClick={() => setActiveSpecial(null)}>
                  Отмена
                </button>
                <button
                  className="btn btn-primary"
                  disabled={missingTarget}
                  onClick={submitSpecialModal}
                >
                  Применить
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Trait Ability Modal */}
      {activeAbility && (() => {
        const abilityTargets = view.players.filter(
          (p) => p.alive && (activeAbility.info.canTargetSelf ? true : p.id !== me?.id)
        );
        const missingTarget = activeAbility.info.needsTargetPlayer && (abilityTargets.length === 0 || !targetPlayerId);
        return (
          <div className="modal-backdrop" onClick={() => setActiveAbility(null)}>
            <div
              className="card"
              style={{ width: '100%', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 12 }}
              onClick={(e) => e.stopPropagation()}
            >
              <h3 style={{ margin: 0 }}>{activeAbility.info.title}</h3>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
                {activeAbility.info.description}
              </p>
              {activeAbility.info.needsTargetPlayer && (
                <div>
                  <label style={{ fontSize: 12, color: 'var(--muted)' }}>Выберите игрока</label>
                  {abilityTargets.length === 0 ? (
                    <div className="badge badge-danger" style={{ marginTop: 4 }}>Нет доступных целей</div>
                  ) : (
                    <select
                      className="input"
                      value={targetPlayerId}
                      onChange={(e) => setTargetPlayerId(e.target.value)}
                    >
                      {abilityTargets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} {p.id === me?.id ? '(Вы)' : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
              {activeAbility.info.needsTraitCategory && (
                <div>
                  <label style={{ fontSize: 12, color: 'var(--muted)' }}>Выберите категорию</label>
                  <select
                    className="input"
                    value={targetCategory}
                    onChange={(e) => setTargetCategory(e.target.value as TraitCategory)}
                  >
                    {TRAIT_ORDER.filter((cat) =>
                      activeSpecial?.type === 'remove_trait'
                        ? cat !== 'biology' && cat !== 'physiology' && cat !== 'health'
                        : true
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {TRAIT_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button className="btn btn-outline" onClick={() => setActiveAbility(null)}>
                  Отмена
                </button>
                <button
                  className="btn btn-primary"
                  disabled={missingTarget}
                  onClick={() => {
                    const tPlayer = activeAbility.info.needsTargetPlayer ? targetPlayerId : undefined;
                    const tCat = activeAbility.info.needsTraitCategory ? targetCategory : undefined;
                    if (activeAbility.bonusId) {
                      onUseBonusAbility?.(activeAbility.bonusId, tPlayer, tCat);
                    } else if (activeAbility.category) {
                      onUseTraitAbility(activeAbility.category, tPlayer, tCat);
                    }
                    setActiveAbility(null);
                  }}
                >
                  Применить
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Host Master Panel Modal */}
      {showMasterPanel && isHost && (() => {
        const masterTargetPublic = view.players.find((p) => p.id === masterPlayerId);
        const masterFullPlayer = onHostGetPlayer?.(masterPlayerId) ?? null;
        const enabledSet = new Set(view.settings.enabledTraits ?? TRAIT_ORDER);
        const visibleCats = TRAIT_ORDER.filter(
          (cat) => enabledSet.has(cat) && !masterTargetPublic?.removedCategories.includes(cat)
        );
        const mergedPool = mergePacks(
          view.settings.packs,
          view.settings.enableAdultContent,
          view.settings.adultIntensity ?? 'mixed',
          Boolean(view.settings.enableAbsurdContent),
          Boolean(view.settings.enableTestCards)
        );
        const bonusSuggestions = Array.from(
          new Set((mergedPool.bonusFields ?? []).flatMap((bf) => bf.pool))
        );
        return (
          <div className="modal-backdrop" onClick={() => setShowMasterPanel(false)}>
            <div
              className="card"
              style={{
                width: '100%',
                maxWidth: 650,
                maxHeight: '85dvh',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h3 style={{ margin: 0 }}>Мастер-панель хоста</h3>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    Вписывайте или выбирайте карты с эффектами вслепую — без спойлера текущих характеристик.
                  </div>
                </div>
                <button
                  className="btn btn-outline"
                  style={{ padding: 6 }}
                  aria-label="Закрыть редактор"
                  onClick={() => setShowMasterPanel(false)}
                >
                  <X size={18} />
                </button>
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <select
                  className="input"
                  style={{ flex: 1, minWidth: 180 }}
                  value={masterPlayerId}
                  onChange={(e) => {
                    setMasterPlayerId(e.target.value);
                    setMasterRevealSpoilers(false);
                    setMasterEdits({});
                    setMasterBonusEdits({});
                  }}
                >
                  {view.players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.id === me?.id ? '(Вы)' : ''}
                    </option>
                  ))}
                </select>

                <button
                  className={`btn ${masterRevealSpoilers ? 'btn-danger' : 'btn-outline'}`}
                  onClick={() => {
                    const next = !masterRevealSpoilers;
                    setMasterRevealSpoilers(next);
                    if (next && masterFullPlayer) {
                      const vals: Partial<Record<TraitCategory, string>> = {};
                      for (const c of TRAIT_ORDER) vals[c] = masterFullPlayer.traits[c].value;
                      setMasterEdits(vals);
                      const bVals: Record<string, string> = {};
                      for (const b of masterFullPlayer.bonusTraits) bVals[b.id] = b.value;
                      setMasterBonusEdits(bVals);
                    } else {
                      setMasterEdits({});
                      setMasterBonusEdits({});
                    }
                  }}
                >
                  <Eye size={15} />
                  {masterRevealSpoilers ? 'Скрыть статы (вслепую)' : 'Показать вручную (спойлер)'}
                </button>
              </div>

              <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                {visibleCats.map((cat) => {
                  const trait = masterRevealSpoilers ? masterFullPlayer?.traits[cat] : null;
                  const poolChoices = Array.from(new Set(mergedPool.traits[cat]))
                    .map((val) => ({ val, badge: getAbilityShortBadge(cat, val) }))
                    .sort((a, b) => Number(Boolean(b.badge)) - Number(Boolean(a.badge)));
                  const editVal = masterEdits[cat] ?? (masterRevealSpoilers && trait ? trait.value : '');

                  return (
                    <div key={cat} className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 12, color: 'var(--amber)' }}>
                          {TRAIT_LABELS[cat]}
                        </strong>
                        <button
                          className="btn btn-outline"
                          style={{ padding: '4px 10px', fontSize: 12 }}
                          onClick={() => {
                            onHostRerollTrait?.(masterPlayerId, cat);
                            if (masterRevealSpoilers && onHostGetPlayer) {
                              const updated = onHostGetPlayer(masterPlayerId);
                              if (updated) {
                                setMasterEdits((prev) => ({ ...prev, [cat]: updated.traits[cat].value }));
                              }
                            }
                          }}
                        >
                          <RefreshCw size={12} /> Перероллить вслепую
                        </button>
                      </div>

                      <select
                        className="input"
                        style={{ padding: '6px 8px', fontSize: 12 }}
                        value=""
                        onChange={(e) => {
                          if (!e.target.value) return;
                          setMasterEdits((prev) => ({ ...prev, [cat]: e.target.value }));
                        }}
                      >
                        <option value="">✨ Выбрать карту / эффект из пула…</option>
                        {poolChoices.map((ch, idx) => (
                          <option key={idx} value={ch.val}>
                            {ch.badge ? `[${ch.badge}] ` : ''}{ch.val}
                          </option>
                        ))}
                      </select>

                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <input
                          className="input"
                          style={{ padding: '6px 10px', fontSize: 13 }}
                          placeholder={masterRevealSpoilers ? 'Значение карты…' : 'Вписать свою или выбранную карту вслепую…'}
                          value={editVal}
                          onChange={(e) =>
                            setMasterEdits((prev) => ({ ...prev, [cat]: e.target.value }))
                          }
                        />
                        <button
                          className="btn btn-primary"
                          style={{ padding: '6px 10px', fontSize: 12, flexShrink: 0 }}
                          disabled={!editVal.trim()}
                          onClick={() => {
                            onHostUpdateTrait?.(masterPlayerId, cat, editVal.trim());
                            if (!masterRevealSpoilers) {
                              setMasterEdits((prev) => ({ ...prev, [cat]: '' }));
                            }
                          }}
                        >
                          {masterRevealSpoilers ? 'Сохр.' : 'Заменить'}
                        </button>
                        {masterRevealSpoilers && trait && (
                          <button
                            className={`badge ${trait.revealed ? 'badge-ok' : ''}`}
                            style={{ cursor: 'pointer', flexShrink: 0 }}
                            onClick={() =>
                              onHostUpdateTrait?.(
                                masterPlayerId,
                                cat,
                                editVal.trim() || trait.value,
                                !trait.revealed
                              )
                            }
                          >
                            {trait.revealed ? 'Открыто' : 'Скрыто'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {masterFullPlayer && masterFullPlayer.bonusTraits.length > 0 && (
                  <>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#34d399', marginTop: 4 }}>
                      Дополнительные и кастомные поля
                    </div>
                    {masterFullPlayer.bonusTraits.map((bt) => {
                      const bEditVal =
                        masterBonusEdits[bt.id] ?? (masterRevealSpoilers ? bt.value : '');
                      return (
                        <div key={bt.id} className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <strong style={{ fontSize: 12, color: '#34d399' }}>
                              {bt.label}
                            </strong>
                            <button
                              className="btn btn-outline"
                              style={{ padding: '4px 10px', fontSize: 12 }}
                              onClick={() => {
                                onHostRerollBonusTrait?.(masterPlayerId, bt.id);
                                if (masterRevealSpoilers && onHostGetPlayer) {
                                  const updated = onHostGetPlayer(masterPlayerId);
                                  const updBonus = updated?.bonusTraits.find((b) => b.id === bt.id);
                                  if (updBonus) {
                                    setMasterBonusEdits((prev) => ({ ...prev, [bt.id]: updBonus.value }));
                                  }
                                }
                              }}
                            >
                              <RefreshCw size={12} /> Перероллить вслепую
                            </button>
                          </div>

                          {bonusSuggestions.length > 0 && (
                            <select
                              className="input"
                              style={{ padding: '6px 8px', fontSize: 12 }}
                              value=""
                              onChange={(e) => {
                                if (!e.target.value) return;
                                setMasterBonusEdits((prev) => ({ ...prev, [bt.id]: e.target.value }));
                              }}
                            >
                              <option value="">✨ Выбрать бонусную карту / эффект…</option>
                              {bonusSuggestions.map((val, idx) => (
                                <option key={idx} value={val}>
                                  {val}
                                </option>
                              ))}
                            </select>
                          )}

                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input
                              className="input"
                              style={{ padding: '6px 10px', fontSize: 13 }}
                              placeholder={masterRevealSpoilers ? 'Значение…' : 'Вписать новое значение вслепую…'}
                              value={bEditVal}
                              onChange={(e) =>
                                setMasterBonusEdits((prev) => ({ ...prev, [bt.id]: e.target.value }))
                              }
                            />
                            <button
                              className="btn btn-primary"
                              style={{ padding: '6px 10px', fontSize: 12, flexShrink: 0 }}
                              disabled={!bEditVal.trim()}
                              onClick={() => {
                                onHostUpdateBonusTrait?.(masterPlayerId, bt.id, bEditVal.trim());
                                if (!masterRevealSpoilers) {
                                  setMasterBonusEdits((prev) => ({ ...prev, [bt.id]: '' }));
                                }
                              }}
                            >
                              {masterRevealSpoilers ? 'Сохр.' : 'Заменить'}
                            </button>
                            {masterRevealSpoilers && (
                              <button
                                className={`badge ${bt.revealed ? 'badge-ok' : ''}`}
                                style={{ cursor: 'pointer', flexShrink: 0 }}
                                onClick={() =>
                                  onHostUpdateBonusTrait?.(
                                    masterPlayerId,
                                    bt.id,
                                    bEditVal.trim() || bt.value,
                                    !bt.revealed
                                  )
                                }
                              >
                                {bt.revealed ? 'Открыто' : 'Скрыто'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
