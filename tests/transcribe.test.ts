import { describe, expect, it, vi } from "vitest";
import { applyTranscript, crc32, decodeMessage, encodeAudioEvent, startTranscribe, toPcm16k } from "../app/lib/transcribe";

describe("Transcribe event stream", () => {
  it("uses the standard CRC32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("frames an audio chunk the way Transcribe reads it", () => {
    const pcm = new Uint8Array([1, 2, 3, 4]);
    const message = encodeAudioEvent(pcm);
    const view = new DataView(message.buffer);
    expect(view.getUint32(0)).toBe(message.length);
    const decoded = decodeMessage(message);
    expect(decoded.headers).toEqual({ ":content-type": "application/octet-stream", ":event-type": "AudioEvent", ":message-type": "event" });
    expect(message.subarray(message.length - 8, message.length - 4)).toEqual(pcm);
  });

  it("ends the stream with an empty audio event", () => {
    expect(decodeMessage(encodeAudioEvent(new Uint8Array(0))).body).toBeNull();
  });

  it("rejects a damaged message", () => {
    const message = encodeAudioEvent(new Uint8Array([9, 9]));
    message[message.length - 6] ^= 0xff;
    expect(() => decodeMessage(message)).toThrow();
  });

  it("keeps finished phrases and replaces the partial one", () => {
    const state = { done: "", partial: "" };
    const event = (said: string, partial: boolean) => ({
      headers: { ":message-type": "event" },
      body: { Transcript: { Results: [{ IsPartial: partial, Alternatives: [{ Transcript: said }] }] } },
    });
    expect(applyTranscript(state, event("Taman permainan", true))).toBe("Taman permainan");
    expect(applyTranscript(state, event("Taman permainan di Jalan 19/9", false))).toBe("Taman permainan di Jalan 19/9");
    expect(applyTranscript(state, event("akan", true))).toBe("Taman permainan di Jalan 19/9 akan");
  });

  it("delivers the final words after the resident stops recording", async () => {
    const stopTrack = vi.fn();
    let ready!: (socket: MockSocket) => void;
    const connected = new Promise<MockSocket>((resolve) => { ready = resolve; });
    class MockSocket {
      static OPEN = 1;
      readyState = MockSocket.OPEN;
      onmessage?: (event: { data: ArrayBuffer }) => void;
      onclose?: () => void;
      send = vi.fn();
      constructor() { ready(this); }
      close() { this.onclose?.(); }
    }

    vi.stubGlobal("window", { setTimeout });
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => ({
      getTracks: () => [{ stop: stopTrack }],
    }) } });
    vi.stubGlobal("WebSocket", MockSocket);
    const transcript = vi.fn();
    const end = vi.fn();
    const session = startTranscribe("ms", async () => ({ url: "wss://example.test" }), transcript, end);
    try {
      const socket = await connected;
      session.stop();
      expect(stopTrack).toHaveBeenCalledOnce();
      expect(decodeMessage(socket.send.mock.calls[0][0]).body).toBeNull();
      const message = encodeAudioEvent(new TextEncoder().encode(JSON.stringify({
        Transcript: { Results: [{ IsPartial: false, Alternatives: [{ Transcript: "Adakah taman ini akan dibaiki?" }] }] },
      })));
      socket.onmessage?.({ data: message.buffer });
      socket.close();
      expect(transcript).toHaveBeenCalledWith("Adakah taman ini akan dibaiki?");
      expect(end).toHaveBeenCalledOnce();
    } finally {
      session.cancel();
      vi.unstubAllGlobals();
    }
  });

  it("turns 48 kHz float audio into 16 kHz 16-bit PCM", () => {
    const pcm = toPcm16k(new Float32Array(4800).fill(0.5), 48000);
    expect(pcm.length).toBe(1600 * 2);
    expect(new DataView(pcm.buffer).getInt16(0, true)).toBe(Math.floor(0.5 * 0x7fff));
  });
});
