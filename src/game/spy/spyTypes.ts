export type SpyVariant =
  | 'classic'
  | 'spyfall'
  | 'chameleon'
  | 'undercover'
  | 'mr_white';

export type SpyPackId =
  | 'dota2'
  | 'locations'
  | 'games'
  | 'everyday'
  | 'professions';

export type SpyRole = 'civilian' | 'spy' | 'undercover' | 'mr_white';

export type SpyPhase =
  | 'lobby'
  | 'clues'
  | 'voting'
  | 'spy_guess'
  | 'game_over';

export interface SpyWordEntry {
  word: string;
  aliases?: string[];
}

export interface SpyLocationEntry {
  name: string;
  aliases?: string[];
  roles: string[];
}

export interface SpyUndercoverPair {
  civilian: SpyWordEntry;
  undercover: SpyWordEntry;
}

export interface SpyWordPack {
  id: SpyPackId;
  name: string;
  emoji: string;
  description: string;
  words: SpyWordEntry[];
  locations: SpyLocationEntry[];
  pairs: SpyUndercoverPair[];
}

export interface SpyPlayer {
  id: string;
  name: string;
  isBot?: boolean;
  connected: boolean;
  alive: boolean;
  role: SpyRole;
  /** Слово, которое видит игрок (у Шпиона и Мистера Уайта — null). */
  word: string | null;
  /** Роль на локации (только в режиме Spyfall). */
  locationRole?: string | null;
}

export interface SpyClueMessage {
  id: string;
  playerId: string;
  playerName: string;
  round: number;
  text: string;
  timestamp: number;
}

export interface SpySettings {
  variant: SpyVariant;
  packs: SpyPackId[];
  spyCount: 0 | 1 | 2; // 0 = auto (1 при <=5 игроках, 2 при 6+)
  spyCanGuessEarly: boolean;
  spyLastChance: boolean;
}

export interface SpyGameState {
  roomCode: string;
  hostId: string;
  settings: SpySettings;
  phase: SpyPhase;
  round: number;
  packId: SpyPackId;
  packName: string;
  secretWord: string;
  secretAliases: string[];
  /** Для режима Под прикрытием (Undercover). */
  decoyWord?: string;
  /** Для режима Хамелеон (сетка 4x4 из 16 слов). */
  chameleonGrid?: string[];
  /** Список локаций текущего пака для подсказки в Spyfall. */
  spyfallLocations?: string[];
  players: SpyPlayer[];
  turnOrder: string[];
  currentTurnIndex: number;
  /** Игроки, нажавшие «Готов к голосованию» в фазе clues. */
  readyToVoteIds: string[];
  clues: SpyClueMessage[];
  votes: Record<string, string>;
  caughtSpyId?: string;
  lastSpyGuess?: string;
  winner?: 'civilians' | 'spy';
  winReason?: string;
  log: string[];
}

export interface SpyPlayerView {
  roomCode: string;
  hostId: string;
  myPlayerId: string;
  settings: SpySettings;
  phase: SpyPhase;
  round: number;
  packId: SpyPackId;
  packName: string;
  /** Видно только мирным/под прикрытием, либо всем в game_over. */
  myWord: string | null;
  /** Скрыто до game_over; в Undercover прикрытый видит 'civilian'. */
  myDisplayedRole: SpyRole;
  myLocationRole: string | null;
  chameleonGrid?: string[];
  spyfallLocations?: string[];
  /** Раскрывается только в game_over. */
  revealedSecretWord?: string;
  revealedDecoyWord?: string;
  players: Array<{
    id: string;
    name: string;
    isBot?: boolean;
    connected: boolean;
    alive: boolean;
    role?: SpyRole;
    word?: string | null;
    locationRole?: string | null;
  }>;
  turnOrder: string[];
  currentTurnPlayerId: string | null;
  readyToVoteIds: string[];
  clues: SpyClueMessage[];
  votedPlayerIds: string[];
  myVote: string | null;
  caughtSpyId?: string;
  lastSpyGuess?: string;
  winner?: 'civilians' | 'spy';
  winReason?: string;
  log: string[];
}
