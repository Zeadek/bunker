import { ClientAction, HostPacket } from '../game/types';

export const DEFAULT_MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeRemainingLength(len: number): number[] {
  const out: number[] = [];
  let x = len;
  do {
    let digit = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) digit |= 0x80;
    out.push(digit);
  } while (x > 0);
  return out;
}

function encodeUtf8String(str: string): Uint8Array {
  const bytes = encoder.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

export function buildMqttConnectPacket(clientId: string): Uint8Array {
  const proto = encodeUtf8String('MQTT');
  const cid = encodeUtf8String(clientId);
  const varHeaderAndPayloadLen = proto.length + 1 + 1 + 2 + cid.length;
  const remLen = encodeRemainingLength(varHeaderAndPayloadLen);
  const packet = new Uint8Array(1 + remLen.length + varHeaderAndPayloadLen);
  let offset = 0;
  packet[offset++] = 0x10; // CONNECT
  for (const b of remLen) packet[offset++] = b;
  packet.set(proto, offset);
  offset += proto.length;
  packet[offset++] = 0x04; // Protocol level 4 (MQTT 3.1.1)
  packet[offset++] = 0x02; // Clean session
  packet[offset++] = 0x00;
  packet[offset++] = 0x1e; // Keepalive 30s
  packet.set(cid, offset);
  return packet;
}

export function buildMqttSubscribePacket(packetId: number, topic: string): Uint8Array {
  const topicBytes = encodeUtf8String(topic);
  const varAndPayloadLen = 2 + topicBytes.length + 1;
  const remLen = encodeRemainingLength(varAndPayloadLen);
  const packet = new Uint8Array(1 + remLen.length + varAndPayloadLen);
  let offset = 0;
  packet[offset++] = 0x82; // SUBSCRIBE QoS 1
  for (const b of remLen) packet[offset++] = b;
  packet[offset++] = (packetId >> 8) & 0xff;
  packet[offset++] = packetId & 0xff;
  packet.set(topicBytes, offset);
  offset += topicBytes.length;
  packet[offset++] = 0x00; // QoS 0
  return packet;
}

export function buildMqttPublishPacket(topic: string, payload: string): Uint8Array {
  const topicBytes = encodeUtf8String(topic);
  const payloadBytes = encoder.encode(payload);
  const varAndPayloadLen = topicBytes.length + payloadBytes.length;
  const remLen = encodeRemainingLength(varAndPayloadLen);
  const packet = new Uint8Array(1 + remLen.length + varAndPayloadLen);
  let offset = 0;
  packet[offset++] = 0x30; // PUBLISH QoS 0
  for (const b of remLen) packet[offset++] = b;
  packet.set(topicBytes, offset);
  offset += topicBytes.length;
  packet.set(payloadBytes, offset);
  return packet;
}

export interface ParsedMqttPacket {
  type: number;
  topic?: string;
  payload?: string;
}

export function parseMqttBuffer(buf: Uint8Array): { packets: ParsedMqttPacket[]; rest: Uint8Array } {
  const packets: ParsedMqttPacket[] = [];
  let offset = 0;

  while (offset + 2 <= buf.length) {
    const header = buf[offset];
    const type = (header >> 4) & 0x0f;

    let multiplier = 1;
    let remLen = 0;
    let remBytes = 0;
    let incomplete = false;
    while (true) {
      if (offset + 1 + remBytes >= buf.length) {
        incomplete = true;
        break;
      }
      const byte = buf[offset + 1 + remBytes];
      remLen += (byte & 0x7f) * multiplier;
      remBytes++;
      if ((byte & 0x80) === 0) break;
      multiplier *= 128;
      if (remBytes > 4) break;
    }
    if (incomplete) break;

    const totalLen = 1 + remBytes + remLen;
    if (offset + totalLen > buf.length) break;

    const bodyStart = offset + 1 + remBytes;
    const bodyEnd = offset + totalLen;

    if (type === 3) {
      // PUBLISH
      if (bodyStart + 2 <= bodyEnd) {
        const topicLen = (buf[bodyStart] << 8) | buf[bodyStart + 1];
        const topicEnd = bodyStart + 2 + topicLen;
        if (topicEnd <= bodyEnd) {
          const qos = (header >> 1) & 0x03;
          const payloadStart = qos > 0 ? topicEnd + 2 : topicEnd;
          if (payloadStart <= bodyEnd) {
            const topic = decoder.decode(buf.subarray(bodyStart + 2, topicEnd));
            const payload = decoder.decode(buf.subarray(payloadStart, bodyEnd));
            packets.push({ type, topic, payload });
          }
        }
      }
    } else {
      packets.push({ type });
    }

    offset += totalLen;
  }

  return { packets, rest: buf.subarray(offset) };
}

class MqttWsClient {
  private ws: WebSocket | null = null;
  private buffer: Uint8Array = new Uint8Array(0);
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private nextPacketId = 1;
  private destroyed = false;
  public connected = false;

  constructor(
    private readonly clientId: string,
    private readonly brokerUrls: string[],
    private readonly handlers: {
      onReady: () => void;
      onMessage: (topic: string, payload: string) => void;
      onError: (msg: string) => void;
    }
  ) {
    this.tryBroker(0);
  }

  private tryBroker(idx: number): void {
    if (this.destroyed) return;
    if (idx >= this.brokerUrls.length) {
      this.handlers.onError('Резервные серверы подключения недоступны.');
      return;
    }

    const url = this.brokerUrls[idx];
    let settled = false;
    let ws: WebSocket;
    try {
      ws = new WebSocket(url, 'mqtt');
      ws.binaryType = 'arraybuffer';
    } catch {
      this.tryBroker(idx + 1);
      return;
    }

    this.ws = ws;
    this.buffer = new Uint8Array(0);
    const connectTimer = setTimeout(() => {
      if (!settled && !this.destroyed) {
        settled = true;
        try {
          ws.close();
        } catch {
          // ignore
        }
        this.tryBroker(idx + 1);
      }
    }, 5000);

    ws.onopen = () => {
      if (this.destroyed) return;
      ws.send(buildMqttConnectPacket(this.clientId));
    };

    ws.onmessage = (ev) => {
      if (this.destroyed) return;
      const chunk = new Uint8Array(ev.data as ArrayBuffer);
      const merged = new Uint8Array(this.buffer.length + chunk.length);
      merged.set(this.buffer);
      merged.set(chunk, this.buffer.length);
      const { packets, rest } = parseMqttBuffer(merged);
      this.buffer = rest;

      for (const pkt of packets) {
        if (pkt.type === 2) {
          // CONNACK
          if (!settled) {
            settled = true;
            clearTimeout(connectTimer);
            this.connected = true;
            this.startPing();
            this.handlers.onReady();
          }
        } else if (pkt.type === 3 && pkt.topic && pkt.payload !== undefined) {
          this.handlers.onMessage(pkt.topic, pkt.payload);
        }
      }
    };

    ws.onerror = () => {
      if (!settled && !this.destroyed) {
        settled = true;
        clearTimeout(connectTimer);
        this.tryBroker(idx + 1);
      }
    };

    ws.onclose = () => {
      if (!settled && !this.destroyed) {
        settled = true;
        clearTimeout(connectTimer);
        this.tryBroker(idx + 1);
      } else if (this.connected && !this.destroyed) {
        this.connected = false;
        this.stopPing();
        // Auto-reconnect on idle drop so room stays reachable
        this.reconnectTimer = setTimeout(() => {
          if (!this.destroyed) {
            this.tryBroker(idx);
          }
        }, 1500);
      }
    };
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(new Uint8Array([0xc0, 0x00]));
      }
    }, 20000);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  subscribe(topic: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(buildMqttSubscribePacket(this.nextPacketId++, topic));
  }

  publish(topic: string, payload: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(buildMqttPublishPacket(topic, payload));
  }

  destroy(): void {
    this.destroyed = true;
    this.connected = false;
    this.stopPing();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    this.ws = null;
  }
}

function waitForIce(pc: RTCPeerConnection, timeoutMs = 2400): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pc.removeEventListener('icegatheringstatechange', onState);
      resolve();
    }, timeoutMs);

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

export class MqttHostSignaling {
  private mqtts: MqttWsClient[] = [];
  private channels = new Map<string, { pc: RTCPeerConnection; dc: RTCDataChannel }>();
  private relayPlayers = new Map<string, MqttWsClient>();
  private seenConnIds = new Set<string>();
  private heartbeatTimer: ReturnType<typeof setInterval>;
  private destroyed = false;
  private readyFired = false;
  private failedCount = 0;

  constructor(
    private readonly roomCode: string,
    private readonly iceServers: RTCIceServer[],
    private readonly handlers: {
      onReady: () => void;
      onClientAction: (playerId: string, action: ClientAction) => void;
      onClientDisconnect: (playerId: string) => void;
      onError: (msg: string) => void;
    }
  ) {
    const code = roomCode.trim().toUpperCase();
    const joinTopic = `bunker/v1/room/${code}/join`;
    const relayTopicPrefix = `bunker/v1/room/${code}/c2h/`;

    this.mqtts = DEFAULT_MQTT_BROKERS.map((brokerUrl, idx) => {
      const clientId = `bh-${code}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
      const client = new MqttWsClient(clientId, [brokerUrl], {
        onReady: () => {
          if (this.destroyed) return;
          client.subscribe(joinTopic);
          client.subscribe(`${relayTopicPrefix}+`);
          if (!this.readyFired) {
            this.readyFired = true;
            this.handlers.onReady();
          }
        },
        onMessage: (topic, payload) => {
          if (this.destroyed) return;
          if (topic.startsWith(relayTopicPrefix)) {
            const pid = topic.slice(relayTopicPrefix.length);
            if (!pid) return;
            try {
              const action = JSON.parse(payload) as ClientAction;
              if (!action || typeof action !== 'object') return;
              this.relayPlayers.set(pid, client);
              this.handlers.onClientAction(pid, action);
            } catch {
              // ignore
            }
            return;
          }
          void this.handleJoinOffer(code, payload, client);
        },
        onError: () => {
          this.failedCount += 1;
          if (!this.destroyed && !this.readyFired && this.failedCount >= DEFAULT_MQTT_BROKERS.length) {
            this.handlers.onError('Резервные серверы подключения недоступны.');
          }
        },
      });
      return client;
    });

    this.heartbeatTimer = setInterval(() => {
      if (this.destroyed) return;
      const ping = JSON.stringify({ type: 'PING' } satisfies HostPacket);
      for (const entry of this.channels.values()) {
        if (entry.dc.readyState === 'open') {
          try {
            entry.dc.send(ping);
          } catch {
            // ignore
          }
        }
      }
      for (const [pid, relayClient] of this.relayPlayers.entries()) {
        if (relayClient.connected) {
          relayClient.publish(`bunker/v1/room/${code}/h2c/${pid}`, ping);
        }
      }
    }, 12000);
  }

  private async handleJoinOffer(
    code: string,
    raw: string,
    replyClient: MqttWsClient
  ): Promise<void> {
    let parsed: { connId?: string; sdp?: string };
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (!parsed.connId || !parsed.sdp || this.seenConnIds.has(parsed.connId)) return;
    this.seenConnIds.add(parsed.connId);

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    let boundPlayerId: string | null = null;

    pc.ondatachannel = (ev) => {
      const dc = ev.channel;
      dc.onmessage = (msgEv) => {
        if (this.destroyed) return;
        try {
          const action = JSON.parse(String(msgEv.data)) as ClientAction;
          if (!action || typeof action !== 'object') return;
          if (action.type === 'HELLO') {
            const prev = this.channels.get(action.playerId);
            if (prev && prev.dc !== dc) {
              try {
                prev.dc.close();
                prev.pc.close();
              } catch {
                // ignore
              }
            }
            boundPlayerId = action.playerId;
            this.channels.set(action.playerId, { pc, dc });
            this.handlers.onClientAction(action.playerId, action);
            return;
          }
          if (boundPlayerId) {
            this.handlers.onClientAction(boundPlayerId, action);
          }
        } catch {
          // ignore
        }
      };

      const drop = () => {
        if (boundPlayerId && this.channels.get(boundPlayerId)?.dc === dc) {
          this.channels.delete(boundPlayerId);
          this.handlers.onClientDisconnect(boundPlayerId);
        }
      };
      dc.onclose = drop;
      dc.onerror = drop;
    };

    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: parsed.sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitForIce(pc, 1500);
      const ansSdp = pc.localDescription?.sdp;
      if (ansSdp && !this.destroyed) {
        replyClient.publish(
          `bunker/v1/room/${code}/ans/${parsed.connId}`,
          JSON.stringify({ sdp: ansSdp })
        );
      }
    } catch {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
  }

  hasPlayer(playerId: string): boolean {
    const entry = this.channels.get(playerId);
    if (entry && entry.dc.readyState === 'open') return true;
    return this.relayPlayers.has(playerId);
  }

  getConnectedPlayerIds(): string[] {
    const ids = new Set(this.channels.keys());
    for (const id of this.relayPlayers.keys()) ids.add(id);
    return [...ids];
  }

  sendToPlayer(playerId: string, packet: HostPacket): boolean {
    const entry = this.channels.get(playerId);
    if (entry && entry.dc.readyState === 'open') {
      entry.dc.send(JSON.stringify(packet));
      return true;
    }
    const relayClient = this.relayPlayers.get(playerId);
    if (relayClient && relayClient.connected) {
      const code = this.roomCode.trim().toUpperCase();
      relayClient.publish(`bunker/v1/room/${code}/h2c/${playerId}`, JSON.stringify(packet));
      return true;
    }
    return false;
  }

  destroy(): void {
    this.destroyed = true;
    clearInterval(this.heartbeatTimer);
    for (const entry of this.channels.values()) {
      try {
        entry.dc.close();
        entry.pc.close();
      } catch {
        // ignore
      }
    }
    this.channels.clear();
    this.relayPlayers.clear();
    for (const m of this.mqtts) m.destroy();
    this.mqtts = [];
  }
}

export class MqttClientSession {
  private mqtts: MqttWsClient[] = [];
  private activeBroker: MqttWsClient | null = null;
  private pc: RTCPeerConnection;
  private dc: RTCDataChannel;
  private destroyed = false;
  private opened = false;
  private relayMode = false;
  private answerReceived = false;
  private timeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private relayFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private relayWatchdogTimer: ReturnType<typeof setInterval> | null = null;
  private lastHostPacketAt = 0;
  private resendTimer: ReturnType<typeof setInterval> | null = null;
  private cachedOfferSdp: string | null = null;
  private failedBrokers = 0;

  constructor(
    private readonly roomCode: string,
    private readonly playerId: string,
    private readonly playerName: string,
    iceServers: RTCIceServer[],
    private readonly handlers: {
      onConnected: () => void;
      onPacket: (packet: HostPacket) => void;
      onDisconnected: () => void;
      onError: (msg: string) => void;
      onStatus?: (msg: string) => void;
    }
  ) {
    const code = roomCode.trim().toUpperCase();
    const connId = `c-${Math.random().toString(36).slice(2, 10)}`;
    const ansTopic = `bunker/v1/room/${code}/ans/${connId}`;
    const h2cTopic = `bunker/v1/room/${code}/h2c/${playerId}`;
    const joinTopic = `bunker/v1/room/${code}/join`;

    this.pc = new RTCPeerConnection({ iceServers });
    this.dc = this.pc.createDataChannel('bunker', { ordered: true });
    this.bindDataChannel();

    this.pc.oniceconnectionstatechange = () => {
      if (this.destroyed || this.opened || this.relayMode) return;
      if (this.pc.iceConnectionState === 'failed') {
        this.enableRelayMode();
      }
    };

    this.timeoutTimer = setTimeout(() => {
      if (!this.opened && !this.destroyed) {
        this.handlers.onError('Комната не найдена или недоступна. Проверьте код и попробуйте снова.');
        this.destroy();
      }
    }, 25000);

    this.mqtts = DEFAULT_MQTT_BROKERS.map((brokerUrl, idx) => {
      const client = new MqttWsClient(`bc-${code}-${connId}-${idx}`, [brokerUrl], {
        onReady: () => {
          if (this.destroyed) return;
          client.subscribe(ansTopic);
          client.subscribe(h2cTopic);
          if (!this.activeBroker) this.activeBroker = client;
          void this.sendOffer(joinTopic, connId, client);
        },
        onMessage: (topic, payload) => {
          if (this.destroyed) return;
          if (topic === h2cTopic) {
            if (!this.relayMode) return;
            this.lastHostPacketAt = Date.now();
            try {
              const pkt = JSON.parse(payload) as HostPacket;
              if (!pkt || typeof pkt !== 'object' || pkt.type === 'PING') return;
              this.handlers.onPacket(pkt);
            } catch {
              // ignore
            }
            return;
          }
          if (this.answerReceived) return;
          try {
            const parsed = JSON.parse(payload) as { sdp?: string };
            if (parsed.sdp) {
              this.answerReceived = true;
              this.activeBroker = client;
              if (this.resendTimer) {
                clearInterval(this.resendTimer);
                this.resendTimer = null;
              }
              this.handlers.onStatus?.('Ответ получен, устанавливаем P2P…');
              void this.pc.setRemoteDescription({ type: 'answer', sdp: parsed.sdp });
              if (!this.relayFallbackTimer) {
                this.relayFallbackTimer = setTimeout(() => {
                  if (!this.destroyed && !this.opened && !this.relayMode) {
                    this.enableRelayMode();
                  }
                }, 5500);
              }
            }
          } catch {
            // ignore
          }
        },
        onError: () => {
          this.failedBrokers += 1;
          if (!this.opened && !this.destroyed && this.failedBrokers >= DEFAULT_MQTT_BROKERS.length) {
            this.handlers.onError('Резервные серверы подключения недоступны.');
            this.destroy();
          }
        },
      });
      return client;
    });
  }

  private enableRelayMode(): void {
    if (this.destroyed || this.opened || this.relayMode) return;
    const broker = this.activeBroker ?? this.mqtts.find((m) => m.connected);
    if (!broker) return;
    this.activeBroker = broker;
    this.relayMode = true;
    this.opened = true;
    this.lastHostPacketAt = Date.now();
    if (this.relayWatchdogTimer) {
      clearInterval(this.relayWatchdogTimer);
    }
    this.relayWatchdogTimer = setInterval(() => {
      if (this.destroyed || !this.relayMode) return;
      if (Date.now() - this.lastHostPacketAt > 30000) {
        this.opened = false;
        this.relayMode = false;
        if (this.relayWatchdogTimer) {
          clearInterval(this.relayWatchdogTimer);
          this.relayWatchdogTimer = null;
        }
        this.handlers.onDisconnected();
        this.destroy();
      }
    }, 5000);
    if (this.timeoutTimer) {
      clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
    if (this.relayFallbackTimer) {
      clearTimeout(this.relayFallbackTimer);
      this.relayFallbackTimer = null;
    }
    if (this.relayWatchdogTimer) {
      clearInterval(this.relayWatchdogTimer);
      this.relayWatchdogTimer = null;
    }
    if (this.resendTimer) {
      clearInterval(this.resendTimer);
      this.resendTimer = null;
    }
    const code = this.roomCode.trim().toUpperCase();
    broker.publish(
      `bunker/v1/room/${code}/c2h/${this.playerId}`,
      JSON.stringify({
        type: 'HELLO',
        playerId: this.playerId,
        name: this.playerName,
      } satisfies ClientAction)
    );
    this.handlers.onConnected();
  }

  private async sendOffer(joinTopic: string, connId: string, client: MqttWsClient): Promise<void> {
    try {
      if (!this.cachedOfferSdp) {
        this.handlers.onStatus?.('Подключение через резервный канал…');
        const offer = await this.pc.createOffer();
        await this.pc.setLocalDescription(offer);
        await waitForIce(this.pc, 1500);
        this.cachedOfferSdp = this.pc.localDescription?.sdp ?? null;
      }
      if (this.cachedOfferSdp && !this.destroyed && !this.answerReceived) {
        client.publish(joinTopic, JSON.stringify({ connId, sdp: this.cachedOfferSdp }));
        if (!this.resendTimer) {
          this.resendTimer = setInterval(() => {
            if (this.destroyed || this.answerReceived || !this.cachedOfferSdp) return;
            for (const m of this.mqtts) {
              if (m.connected) {
                m.publish(joinTopic, JSON.stringify({ connId, sdp: this.cachedOfferSdp }));
              }
            }
          }, 3500);
        }
      }
    } catch {
      if (!this.opened && !this.destroyed) {
        this.handlers.onError('Не удалось установить WebRTC-соединение.');
        this.destroy();
      }
    }
  }

  private bindDataChannel(): void {
    this.dc.onopen = () => {
      if (this.destroyed || this.relayMode) return;
      this.opened = true;
      if (this.timeoutTimer) {
        clearTimeout(this.timeoutTimer);
        this.timeoutTimer = null;
      }
      if (this.relayFallbackTimer) {
        clearTimeout(this.relayFallbackTimer);
        this.relayFallbackTimer = null;
      }
      if (this.resendTimer) {
        clearInterval(this.resendTimer);
        this.resendTimer = null;
      }
      // Signal channel is no longer needed once WebRTC DataChannel is open
      for (const m of this.mqtts) m.destroy();
      this.mqtts = [];
      this.dc.send(
        JSON.stringify({
          type: 'HELLO',
          playerId: this.playerId,
          name: this.playerName,
        } satisfies ClientAction)
      );
      this.handlers.onConnected();
    };

    this.dc.onmessage = (ev) => {
      if (this.relayMode) return;
      try {
        const pkt = JSON.parse(String(ev.data)) as HostPacket;
        if (!pkt || typeof pkt !== 'object') return;
        if (pkt.type === 'PING') return;
        this.handlers.onPacket(pkt);
      } catch {
        // ignore
      }
    };

    const onDrop = () => {
      if (this.destroyed || this.relayMode) return;
      if (this.opened) {
        this.opened = false;
        this.handlers.onDisconnected();
      }
    };

    this.dc.onclose = onDrop;
    this.dc.onerror = onDrop;
  }

  sendAction(action: ClientAction): void {
    if (this.relayMode) {
      const broker = this.activeBroker ?? this.mqtts.find((m) => m.connected);
      if (broker && broker.connected) {
        const code = this.roomCode.trim().toUpperCase();
        broker.publish(`bunker/v1/room/${code}/c2h/${this.playerId}`, JSON.stringify(action));
      }
      return;
    }
    if (this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(action));
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.timeoutTimer) {
      clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
    if (this.relayFallbackTimer) {
      clearTimeout(this.relayFallbackTimer);
      this.relayFallbackTimer = null;
    }
    if (this.relayWatchdogTimer) {
      clearInterval(this.relayWatchdogTimer);
      this.relayWatchdogTimer = null;
    }
    if (this.resendTimer) {
      clearInterval(this.resendTimer);
      this.resendTimer = null;
    }
    for (const m of this.mqtts) m.destroy();
    this.mqtts = [];
    try {
      this.dc.close();
      this.pc.close();
    } catch {
      // ignore
    }
  }
}
