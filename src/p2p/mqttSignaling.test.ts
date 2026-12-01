import { describe, expect, it } from 'vitest';
import {
  buildMqttConnectPacket,
  buildMqttPublishPacket,
  buildMqttSubscribePacket,
  parseMqttBuffer,
} from './mqttSignaling';

describe('mqttSignaling codec', () => {
  it('encodes CONNECT, SUBSCRIBE, and decodes multiple PUBLISH packets cleanly', () => {
    const conn = buildMqttConnectPacket('bunker-test-1');
    expect(conn[0]).toBe(0x10);

    const sub = buildMqttSubscribePacket(1, 'bunker/v1/room/ABCDE/join');
    expect(sub[0]).toBe(0x82);

    const p1 = buildMqttPublishPacket('bunker/v1/room/ABCDE/join', JSON.stringify({ connId: 'c1', sdp: 'v=0...' }));
    const p2 = buildMqttPublishPacket('bunker/v1/room/ABCDE/ans/c1', JSON.stringify({ sdp: 'v=0-ans' }));

    // Combine two packets and a partial 3rd byte prefix to test framing
    const combined = new Uint8Array(p1.length + p2.length + 2);
    combined.set(p1, 0);
    combined.set(p2, p1.length);
    combined[p1.length + p2.length] = 0x30;
    combined[p1.length + p2.length + 1] = 0x20;

    const { packets, rest } = parseMqttBuffer(combined);
    expect(packets).toHaveLength(2);
    expect(packets[0].topic).toBe('bunker/v1/room/ABCDE/join');
    expect(JSON.parse(packets[0].payload!)).toEqual({ connId: 'c1', sdp: 'v=0...' });
    expect(packets[1].topic).toBe('bunker/v1/room/ABCDE/ans/c1');
    expect(JSON.parse(packets[1].payload!)).toEqual({ sdp: 'v=0-ans' });
    expect(rest.length).toBe(2);
  });
});
