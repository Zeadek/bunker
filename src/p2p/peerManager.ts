import Peer, { DataConnection } from 'peerjs';
import { ClientAction, HostPacket } from '../game/types';
import { MqttClientSession, MqttHostSignaling } from './mqttSignaling';

export interface SignalingConfig {
  useCustom: boolean;
  host: string;
  port: number;
  path: string;
  secure: boolean;
  turnUrl?: string;
  turnUsername?: string;
  turnCredential?: string;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:global.stun.twilio.com:3478' },
  // Public fallback TURN relays for strict mobile CGNAT / basement connections
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

const CONNECT_TIMEOUT_MS = 35000;
const MAX_CONNECT_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1800;
const HEARTBEAT_INTERVAL_MS = 12000;

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function getOrCreatePlayerId(): string {
  const key = 'bunker_p2p_player_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `pl-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export function loadSignalingConfig(): SignalingConfig {
  try {
    const raw = localStorage.getItem('bunker_p2p_signaling');
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    useCustom: false,
    host: 'localhost',
    port: 9000,
    path: '/bunker',
    secure: false,
    turnUrl: '',
    turnUsername: '',
    turnCredential: '',
  };
}

export function saveSignalingConfig(cfg: SignalingConfig): void {
  localStorage.setItem('bunker_p2p_signaling', JSON.stringify(cfg));
}

function buildIceServers(cfg?: SignalingConfig): RTCIceServer[] {
  const servers: RTCIceServer[] = [];
  if (cfg?.turnUrl?.trim()) {
    servers.push({
      urls: cfg.turnUrl.trim(),
      username: cfg.turnUsername?.trim() || undefined,
      credential: cfg.turnCredential?.trim() || undefined,
    });
  }
  servers.push(...DEFAULT_ICE_SERVERS);
  return servers;
}

function createPeerInstance(peerId?: string, cfg?: SignalingConfig): Peer {
  const options: Record<string, unknown> = {
    config: {
      iceServers: buildIceServers(cfg),
      iceCandidatePoolSize: 4,
    },
    debug: 1,
  };
  if (cfg?.useCustom && cfg.host) {
    options.host = cfg.host;
    options.port = cfg.port;
    options.path = cfg.path || '/';
    options.secure = cfg.secure;
  }
  return peerId ? new Peer(peerId, options) : new Peer(options);
}

export class HostPeerSession {
  private peer: Peer;
  private mqttHost: MqttHostSignaling | null = null;
  private connections = new Map<string, DataConnection>(); // playerId -> conn
  private connToPlayer = new Map<string, string>(); // conn.peer -> playerId
  private destroyed = false;
  private ready = false;
  private mqttReady = false;
  private mqttFailed = false;
  private peerFailed = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    public readonly roomCode: string,
    signaling: SignalingConfig,
    private handlers: {
      onReady: () => void;
      onClientAction: (playerId: string, action: ClientAction) => void;
      onClientDisconnect: (playerId: string) => void;
      onError: (msg: string) => void;
    }
  ) {
    const notifyReadyOnce = () => {
      if (this.destroyed || this.ready) return;
      this.ready = true;
      this.handlers.onReady();
    };

    if (!signaling.useCustom) {
      this.mqttHost = new MqttHostSignaling(roomCode, buildIceServers(signaling), {
        onReady: () => {
          this.mqttReady = true;
          notifyReadyOnce();
        },
        onClientAction: (playerId, action) => this.handlers.onClientAction(playerId, action),
        onClientDisconnect: (playerId) => {
          if (!this.connections.get(playerId)?.open) {
            this.handlers.onClientDisconnect(playerId);
          }
        },
        onError: () => {
          this.mqttFailed = true;
          if (!this.ready && this.peerFailed) {
            this.handlers.onError('Не удалось подключиться к серверам комнаты. Проверьте интернет.');
          }
        },
      });
    } else {
      this.mqttFailed = true;
    }

    this.peer = createPeerInstance(`bunker-p2p-${roomCode}`, signaling);

    this.peer.on('open', () => {
      notifyReadyOnce();
    });

    this.peer.on('disconnected', () => {
      if (this.destroyed) return;
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => {
        if (!this.destroyed && this.peer.disconnected && !this.peer.destroyed) {
          try {
            this.peer.reconnect();
          } catch {
            // ignore
          }
        }
      }, 2000);
    });

    this.peer.on('connection', (conn) => {
      conn.on('data', (raw) => {
        const action = raw as ClientAction;
        if (!action || typeof action !== 'object') return;

        if (action.type === 'HELLO') {
          const prevConn = this.connections.get(action.playerId);
          if (prevConn && prevConn !== conn) {
            this.connToPlayer.delete(prevConn.peer);
            try {
              prevConn.close();
            } catch {
              // ignore
            }
          }
          this.connections.set(action.playerId, conn);
          this.connToPlayer.set(conn.peer, action.playerId);
          this.handlers.onClientAction(action.playerId, action);
          return;
        }

        const playerId = this.connToPlayer.get(conn.peer);
        if (playerId) {
          this.handlers.onClientAction(playerId, action);
        }
      });

      const handleDrop = () => {
        const playerId = this.connToPlayer.get(conn.peer);
        if (!playerId) return;
        this.connToPlayer.delete(conn.peer);
        if (this.connections.get(playerId) === conn) {
          this.connections.delete(playerId);
          this.handlers.onClientDisconnect(playerId);
        }
      };

      conn.on('close', handleDrop);
      conn.on('error', handleDrop);
    });

    this.peer.on('error', (err) => {
      if (this.destroyed) return;
      if (
        err.type === 'network' ||
        err.type === 'server-error' ||
        err.type === 'socket-error' ||
        err.type === 'unavailable-id'
      ) {
        this.peerFailed = true;
        if (this.ready || this.mqttReady) return;
        if (this.mqttFailed) {
          this.handlers.onError(
            err.type === 'unavailable-id'
              ? 'Комната с таким кодом занята. Попробуйте создать новую.'
              : 'Сервер подключения недоступен из вашей сети. Смените сеть (Wi-Fi / 4G), проверьте VPN или укажите свой сервер в настройках.'
          );
        }
        return;
      }
      this.handlers.onError(`Ошибка комнаты: ${err.message || err.type}`);
    });

    // Keep mobile NAT mappings alive during slow discussions
    this.heartbeatTimer = setInterval(() => {
      if (this.destroyed) return;
      for (const conn of this.connections.values()) {
        if (conn.open) {
          try {
            conn.send({ type: 'PING' } satisfies HostPacket);
          } catch {
            // ignore
          }
        }
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  sendToPlayer(playerId: string, packet: HostPacket): void {
    const conn = this.connections.get(playerId);
    if (conn && conn.open) {
      conn.send(packet);
      return;
    }
    this.mqttHost?.sendToPlayer(playerId, packet);
  }

  getConnectedPlayerIds(): string[] {
    const ids = new Set(this.connections.keys());
    for (const id of this.mqttHost?.getConnectedPlayerIds() ?? []) {
      ids.add(id);
    }
    return [...ids];
  }

  destroy(): void {
    this.destroyed = true;
    this.mqttHost?.destroy();
    this.mqttHost = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const conn of this.connections.values()) {
      conn.close();
    }
    this.connections.clear();
    this.connToPlayer.clear();
    this.peer.destroy();
  }
}

export class ClientPeerSession {
  private peer: Peer;
  private conn: DataConnection | null = null;
  private fallbackClient: MqttClientSession | null = null;
  private connectTimeout: ReturnType<typeof setTimeout> | null = null;
  private signalingTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private opened = false;
  private destroyed = false;
  private attempt = 1;

  constructor(
    private readonly roomCode: string,
    private readonly playerId: string,
    private readonly playerName: string,
    private readonly signaling: SignalingConfig,
    private handlers: {
      onConnected: () => void;
      onPacket: (packet: HostPacket) => void;
      onDisconnected: () => void;
      onError: (msg: string) => void;
      onStatus?: (msg: string) => void;
    }
  ) {
    this.peer = createPeerInstance(undefined, signaling);
    this.setupPeerEvents();
  }

  private clearTimers(): void {
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    if (this.signalingTimer) {
      clearTimeout(this.signalingTimer);
      this.signalingTimer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private switchToMqttFallback(reason: string): boolean {
    if (this.destroyed || this.opened || this.fallbackClient || this.signaling.useCustom) {
      return false;
    }
    this.clearTimers();
    try {
      this.conn?.close();
    } catch {
      // ignore
    }
    try {
      this.peer.destroy();
    } catch {
      // ignore
    }
    this.handlers.onStatus?.(reason);
    this.fallbackClient = new MqttClientSession(
      this.roomCode,
      this.playerId,
      this.playerName,
      buildIceServers(this.signaling),
      {
        onConnected: () => {
          this.opened = true;
          this.handlers.onConnected();
        },
        onPacket: (pkt) => this.handlers.onPacket(pkt),
        onDisconnected: () => this.handlers.onDisconnected(),
        onError: (msg) => {
          this.handlers.onError(msg);
          this.destroy();
        },
        onStatus: (msg) => this.handlers.onStatus?.(msg),
      }
    );
    return true;
  }

  private setupPeerEvents(): void {
    this.clearTimers();
    this.connectTimeout = setTimeout(() => {
      if (!this.opened && !this.destroyed) {
        if (!this.switchToMqttFallback('Таймаут, пробуем резервный канал…')) {
          this.scheduleRetry('Таймаут ожидания ответа от хоста');
        }
      }
    }, CONNECT_TIMEOUT_MS);

    if (!this.signaling.useCustom) {
      this.signalingTimer = setTimeout(() => {
        if (!this.destroyed && !this.opened) {
          this.switchToMqttFallback('Переключение на резервный канал…');
        }
      }, 3500);
    }

    this.peer.on('open', () => {
      if (!this.destroyed && !this.fallbackClient) {
        this.openDataConnection();
      }
    });

    this.peer.on('disconnected', () => {
      if (this.destroyed) return;
      try {
        if (!this.peer.destroyed) {
          this.peer.reconnect();
        }
      } catch {
        // ignore
      }
    });

    this.peer.on('error', (err) => {
      if (this.destroyed) return;
      if (err.type === 'peer-unavailable') {
        if (this.switchToMqttFallback('Поиск комнаты через резервный канал…')) {
          return;
        }
        if (this.attempt < MAX_CONNECT_ATTEMPTS) {
          this.scheduleRetry('Комната пока не найдена');
          return;
        }
        this.clearTimers();
        this.handlers.onError('Комната не найдена. Проверьте код или доступность создателя комнаты.');
        this.destroy();
        return;
      }

      if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
        if (this.opened || this.fallbackClient) return;
        if (this.switchToMqttFallback('Переключение на резервный канал…')) {
          return;
        }
        if (this.attempt < MAX_CONNECT_ATTEMPTS) {
          try {
            this.peer.destroy();
          } catch {
            // ignore
          }
          this.scheduleRetry('Сбой сервера подключения');
          return;
        }
        this.clearTimers();
        this.handlers.onError(
          'Сервер подключения недоступен из вашей сети. Смените сеть (Wi-Fi / 4G), проверьте VPN или укажите свой сервер в настройках.'
        );
        this.destroy();
        return;
      }

      if (!this.opened && this.attempt < MAX_CONNECT_ATTEMPTS) {
        this.scheduleRetry(err.message || err.type);
        return;
      }

      this.clearTimers();
      this.handlers.onError(`Ошибка подключения: ${err.message || err.type}`);
    });
  }

  private openDataConnection(): void {
    if (this.destroyed) return;
    const targetId = `bunker-p2p-${this.roomCode.trim().toUpperCase()}`;
    const conn = this.peer.connect(targetId, { reliable: true });
    this.conn = conn;

    conn.on('open', () => {
      if (this.destroyed) return;
      this.opened = true;
      this.attempt = 1;
      this.clearTimers();
      conn.send({
        type: 'HELLO',
        playerId: this.playerId,
        name: this.playerName,
      } satisfies ClientAction);
      this.handlers.onConnected();
    });

    conn.on('data', (raw) => {
      const packet = raw as HostPacket;
      if (!packet || typeof packet !== 'object') return;
      if (packet.type === 'PING') return;
      this.handlers.onPacket(packet);
    });

    conn.on('close', () => {
      if (this.destroyed) return;
      if (this.opened) {
        this.opened = false;
        this.handlers.onDisconnected();
        this.destroy();
      }
    });

    conn.on('error', () => {
      if (this.destroyed) return;
      if (!this.opened && this.attempt < MAX_CONNECT_ATTEMPTS) {
        this.scheduleRetry('Сбой канала данных');
      }
    });
  }

  private scheduleRetry(reason: string, wasConnected = false): void {
    if (this.destroyed) return;
    this.clearTimers();

    if (this.attempt >= MAX_CONNECT_ATTEMPTS) {
      if (wasConnected) {
        this.handlers.onDisconnected();
      } else {
        this.handlers.onError(
          `Не удалось подключиться (${reason}). На плохой связи попробуйте подключиться через Wi-Fi или повторите ещё раз.`
        );
      }
      this.destroy();
      return;
    }

    this.attempt += 1;
    this.handlers.onStatus?.(
      `${reason}. Попытка ${this.attempt} из ${MAX_CONNECT_ATTEMPTS}…`
    );

    try {
      this.conn?.close();
    } catch {
      // ignore
    }

    this.retryTimer = setTimeout(() => {
      if (this.destroyed) return;
      if (this.peer.destroyed) {
        this.peer = createPeerInstance(undefined, this.signaling);
        this.setupPeerEvents();
        return;
      }
      this.connectTimeout = setTimeout(() => {
        if (!this.opened && !this.destroyed) {
          this.scheduleRetry('Таймаут ожидания ответа от хоста', wasConnected);
        }
      }, CONNECT_TIMEOUT_MS);

      if (this.peer.open) {
        this.openDataConnection();
      } else {
        try {
          this.peer.reconnect();
        } catch {
          this.peer = createPeerInstance(undefined, this.signaling);
          this.setupPeerEvents();
        }
      }
    }, RETRY_DELAY_MS);
  }

  sendAction(action: ClientAction): void {
    if (this.fallbackClient) {
      this.fallbackClient.sendAction(action);
      return;
    }
    if (this.conn && this.conn.open) {
      this.conn.send(action);
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.clearTimers();
    this.fallbackClient?.destroy();
    this.fallbackClient = null;
    try {
      this.conn?.close();
    } catch {
      // ignore
    }
    try {
      this.peer.destroy();
    } catch {
      // ignore
    }
  }
}
