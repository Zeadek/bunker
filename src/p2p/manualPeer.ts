import { ClientAction, HostPacket } from '../game/types';

export interface IHostPeerSession {
  sendToPlayer(playerId: string, packet: HostPacket): void;
  getConnectedPlayerIds(): string[];
  destroy(): void;
}

export interface IClientPeerSession {
  sendAction(action: ClientAction): void;
  destroy(): void;
}

interface SignalPayload {
  type: 'offer' | 'answer';
  sdp: string;
}

const OFFER_PREFIX = 'BUNK-O:';
const ANSWER_PREFIX = 'BUNK-A:';
const ICE_GATHER_TIMEOUT_MS = 1500;

function encodeSignal(payload: SignalPayload): string {
  const json = JSON.stringify(payload);
  const b64 = btoa(unescape(encodeURIComponent(json)));
  return (payload.type === 'offer' ? OFFER_PREFIX : ANSWER_PREFIX) + b64;
}

function decodeSignal(raw: string, expectedType: 'offer' | 'answer'): SignalPayload {
  const trimmed = raw.trim();
  const prefix = expectedType === 'offer' ? OFFER_PREFIX : ANSWER_PREFIX;
  if (!trimmed.startsWith(prefix)) {
    throw new Error(
      expectedType === 'offer'
        ? 'Неверный код приглашения (должен начинаться с BUNK-O:).'
        : 'Неверный код ответа (должен начинаться с BUNK-A:).'
    );
  }
  const b64 = trimmed.slice(prefix.length);
  const json = decodeURIComponent(escape(atob(b64)));
  const parsed = JSON.parse(json) as SignalPayload;
  if (!parsed || parsed.type !== expectedType || typeof parsed.sdp !== 'string') {
    throw new Error('Повреждённый код подключения.');
  }
  return parsed;
}

function waitForIceGathering(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pc.removeEventListener('icegatheringstatechange', onState);
      resolve();
    }, ICE_GATHER_TIMEOUT_MS);

    const onState = () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', onState);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', onState);
  });
}

export class ManualHostSession implements IHostPeerSession {
  private pendingPeers = new Map<string, RTCPeerConnection>(); // inviteId -> pc
  private playerChannels = new Map<string, { pc: RTCPeerConnection; dc: RTCDataChannel }>();
  private destroyed = false;

  constructor(
    public readonly roomCode: string,
    private handlers: {
      onClientAction: (playerId: string, action: ClientAction) => void;
      onClientDisconnect: (playerId: string) => void;
      onError: (msg: string) => void;
    }
  ) {}

  async createInvite(): Promise<{ inviteId: string; offerCode: string }> {
    const inviteId = `inv-${Math.random().toString(36).slice(2, 8)}`;
    const pc = new RTCPeerConnection({ iceServers: [] });
    const dc = pc.createDataChannel('bunker', { ordered: true });
    this.pendingPeers.set(inviteId, pc);

    this.bindDataChannel(inviteId, pc, dc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc);

    const localSdp = pc.localDescription?.sdp;
    if (!localSdp) {
      throw new Error('Не удалось сформировать локальный SDP.');
    }
    return {
      inviteId,
      offerCode: encodeSignal({ type: 'offer', sdp: localSdp }),
    };
  }

  async acceptAnswer(inviteId: string, answerCode: string): Promise<void> {
    const pc = this.pendingPeers.get(inviteId);
    if (!pc) {
      throw new Error('Приглашение устарело или уже использовано. Создайте новое.');
    }
    const payload = decodeSignal(answerCode, 'answer');
    await pc.setRemoteDescription({ type: 'answer', sdp: payload.sdp });
  }

  private bindDataChannel(inviteId: string, pc: RTCPeerConnection, dc: RTCDataChannel): void {
    let boundPlayerId: string | null = null;

    dc.onmessage = (event) => {
      if (this.destroyed) return;
      try {
        const action = JSON.parse(String(event.data)) as ClientAction;
        if (!action || typeof action !== 'object') return;

        if (action.type === 'HELLO') {
          this.pendingPeers.delete(inviteId);
          const prev = this.playerChannels.get(action.playerId);
          if (prev && prev.dc !== dc) {
            try {
              prev.dc.close();
              prev.pc.close();
            } catch {
              // ignore
            }
          }
          boundPlayerId = action.playerId;
          this.playerChannels.set(action.playerId, { pc, dc });
          this.handlers.onClientAction(action.playerId, action);
          return;
        }

        if (boundPlayerId) {
          this.handlers.onClientAction(boundPlayerId, action);
        }
      } catch {
        // ignore malformed JSON
      }
    };

    const handleClose = () => {
      this.pendingPeers.delete(inviteId);
      if (boundPlayerId && this.playerChannels.get(boundPlayerId)?.dc === dc) {
        this.playerChannels.delete(boundPlayerId);
        this.handlers.onClientDisconnect(boundPlayerId);
      }
    };

    dc.onclose = handleClose;
    dc.onerror = handleClose;
  }

  sendToPlayer(playerId: string, packet: HostPacket): void {
    const entry = this.playerChannels.get(playerId);
    if (entry && entry.dc.readyState === 'open') {
      entry.dc.send(JSON.stringify(packet));
    }
  }

  getConnectedPlayerIds(): string[] {
    return [...this.playerChannels.keys()];
  }

  destroy(): void {
    this.destroyed = true;
    for (const pc of this.pendingPeers.values()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    this.pendingPeers.clear();
    for (const { dc, pc } of this.playerChannels.values()) {
      try {
        dc.close();
        pc.close();
      } catch {
        // ignore
      }
    }
    this.playerChannels.clear();
  }
}

export class ManualClientSession implements IClientPeerSession {
  private pc: RTCPeerConnection;
  private dc: RTCDataChannel | null = null;
  private destroyed = false;

  constructor(
    private readonly playerId: string,
    private readonly playerName: string,
    private handlers: {
      onConnected: () => void;
      onPacket: (packet: HostPacket) => void;
      onDisconnected: () => void;
      onError: (msg: string) => void;
    }
  ) {
    this.pc = new RTCPeerConnection({ iceServers: [] });

    this.pc.ondatachannel = (event) => {
      const dc = event.channel;
      this.dc = dc;

      dc.onopen = () => {
        if (this.destroyed) return;
        dc.send(
          JSON.stringify({
            type: 'HELLO',
            playerId: this.playerId,
            name: this.playerName,
          } satisfies ClientAction)
        );
        this.handlers.onConnected();
      };

      dc.onmessage = (msgEvent) => {
        if (this.destroyed) return;
        try {
          const packet = JSON.parse(String(msgEvent.data)) as HostPacket;
          if (!packet || typeof packet !== 'object' || packet.type === 'PING') return;
          this.handlers.onPacket(packet);
        } catch {
          // ignore
        }
      };

      dc.onclose = () => {
        if (!this.destroyed) {
          this.handlers.onDisconnected();
        }
      };

      dc.onerror = () => {
        if (!this.destroyed) {
          this.handlers.onError('Ошибка локального канала данных.');
        }
      };
    };
  }

  async acceptOfferAndCreateAnswer(offerCode: string): Promise<string> {
    const payload = decodeSignal(offerCode, 'offer');
    await this.pc.setRemoteDescription({ type: 'offer', sdp: payload.sdp });
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    await waitForIceGathering(this.pc);
    const localSdp = this.pc.localDescription?.sdp;
    if (!localSdp) {
      throw new Error('Не удалось сформировать ответный SDP.');
    }
    return encodeSignal({ type: 'answer', sdp: localSdp });
  }

  sendAction(action: ClientAction): void {
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(action));
    }
  }

  destroy(): void {
    this.destroyed = true;
    try {
      this.dc?.close();
      this.pc.close();
    } catch {
      // ignore
    }
  }
}
