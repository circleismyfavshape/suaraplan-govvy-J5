import { describe, expect, it } from "vitest";
import { applyTranscript, crc32, decodeMessage, encodeAudioEvent, toPcm16k } from "../app/lib/transcribe";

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

  it("turns 48 kHz float audio into 16 kHz 16-bit PCM", () => {
    const pcm = toPcm16k(new Float32Array(4800).fill(0.5), 48000);
    expect(pcm.length).toBe(1600 * 2);
    expect(new DataView(pcm.buffer).getInt16(0, true)).toBe(Math.floor(0.5 * 0x7fff));
  });
});
