/*
 * Voice input through Amazon Transcribe streaming, for browsers without built-in speech recognition (Firefox, some
 * in-app browsers) or whose speech service refuses. The API signs a 60-second WebSocket link; the microphone audio goes
 * from the browser straight to Transcribe in Singapore and only the words come back. Nothing is recorded or stored.
 *
 * Transcribe's WebSocket speaks the AWS event-stream format: each audio chunk is a binary message with headers and two
 * CRC32 checksums. encodeAudioEvent and decodeMessage are that format, kept pure so they can be tested.
 */

const MAX_SECONDS = 60;

/* ---------------------------------------------------------------- event stream */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const text = new TextEncoder();

function encodeHeaders(headers: Record<string, string>): Uint8Array {
  const parts: number[] = [];
  for (const [name, value] of Object.entries(headers)) {
    const n = text.encode(name), v = text.encode(value);
    parts.push(n.length, ...n, 7, (v.length >> 8) & 0xff, v.length & 0xff, ...v);
  }
  return Uint8Array.from(parts);
}

/** One audio chunk (16-bit little-endian PCM) as an event-stream message. An empty chunk ends the stream. */
export function encodeAudioEvent(pcm: Uint8Array): Uint8Array<ArrayBuffer> {
  const headers = encodeHeaders({ ":content-type": "application/octet-stream", ":event-type": "AudioEvent", ":message-type": "event" });
  const total = 12 + headers.length + pcm.length + 4;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, total);
  view.setUint32(4, headers.length);
  view.setUint32(8, crc32(out, 0, 8));
  out.set(headers, 12);
  out.set(pcm, 12 + headers.length);
  view.setUint32(total - 4, crc32(out, 0, total - 4));
  return out;
}

export type StreamMessage = { headers: Record<string, string>; body: unknown };

/** Reads one event-stream message from Transcribe. Throws if either checksum is wrong. */
export function decodeMessage(data: Uint8Array): StreamMessage {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const total = view.getUint32(0), headerLength = view.getUint32(4);
  if (total !== data.length || view.getUint32(8) !== crc32(data, 0, 8) || view.getUint32(total - 4) !== crc32(data, 0, total - 4))
    throw new Error("A voice message arrived damaged.");
  const headers: Record<string, string> = {};
  const decoder = new TextDecoder();
  let at = 12;
  while (at < 12 + headerLength) {
    const nameLength = data[at];
    const name = decoder.decode(data.subarray(at + 1, at + 1 + nameLength));
    at += 1 + nameLength;
    const type = data[at];
    at += 1;
    if (type !== 7) throw new Error("Unexpected header type in a voice message.");
    const length = view.getUint16(at);
    headers[name] = decoder.decode(data.subarray(at + 2, at + 2 + length));
    at += 2 + length;
  }
  const payload = decoder.decode(data.subarray(12 + headerLength, total - 4));
  let body: unknown = payload;
  try { body = payload ? JSON.parse(payload) : null; } catch { /* keep the text */ }
  return { headers, body };
}

/* ------------------------------------------------------------------- audio */

/** Float samples at the microphone's rate to 16-bit PCM at 16 kHz (simple averaging, which is plenty for speech). */
export function toPcm16k(input: Float32Array, inputRate: number): Uint8Array {
  const ratio = inputRate / 16000;
  const length = Math.floor(input.length / ratio);
  const out = new DataView(new ArrayBuffer(length * 2));
  for (let i = 0; i < length; i++) {
    const from = Math.floor(i * ratio), to = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = from; j < to; j++) sum += input[j];
    const s = Math.max(-1, Math.min(1, sum / Math.max(1, to - from)));
    out.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(out.buffer);
}

type TranscriptResult = { IsPartial: boolean; Alternatives?: { Transcript: string }[] };

/** Folds one Transcribe message into the text so far: finished phrases are kept, the partial one is replaced. */
export function applyTranscript(state: { done: string; partial: string }, message: StreamMessage) {
  const results = ((message.body as { Transcript?: { Results?: TranscriptResult[] } })?.Transcript?.Results) ?? [];
  for (const r of results) {
    const said = r.Alternatives?.[0]?.Transcript ?? "";
    if (r.IsPartial) state.partial = said;
    else { state.done = (state.done + " " + said).trim(); state.partial = ""; }
  }
  return (state.done + " " + state.partial).trim();
}

/* --------------------------------------------------------------- the session */

export type VoiceSession = { stop: () => void; cancel: () => void };

/** Streams recognized text until the resident stops recording or leaves the composer. */
export function startTranscribe(
  language: "en" | "ms",
  signUrl: (language: "en" | "ms") => Promise<{ url: string }>,
  onText: (text: string) => void,
  onEnd: (error?: string) => void,
): VoiceSession {
  let ended = false;
  let stopping = false;
  let stream: MediaStream | undefined;
  let context: AudioContext | undefined;
  let socket: WebSocket | undefined;
  let timer = 0;

  function releaseMicrophone() {
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
    void context?.close().catch(() => undefined);
    context = undefined;
  }

  function cancel() {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    releaseMicrophone();
    socket?.close();
  }

  function finish(error?: string) {
    if (ended) return;
    cancel();
    onEnd(error);
  }

  function stop() {
    if (ended || stopping) return;
    if (socket?.readyState !== WebSocket.OPEN) {
      finish();
      return;
    }
    stopping = true;
    clearTimeout(timer);
    releaseMicrophone();
    // Send the end-of-stream marker and accept the final transcript before closing.
    try {
      socket.send(encodeAudioEvent(new Uint8Array(0)));
      timer = window.setTimeout(() => finish(), 1500);
    } catch {
      finish();
    }
  }

  async function connect() {
    if (ended) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
    } catch (error) {
      const name = (error as DOMException)?.name;
      finish(name === "NotAllowedError" ? "Microphone access is blocked. Allow it in the address bar, or type instead."
        : name === "NotFoundError" ? "No microphone was found. Connect one, or type instead." : "The microphone couldn't start. Type instead.");
      return;
    }
    if (ended) {
      releaseMicrophone();
      return;
    }
    try {
      const { url } = await signUrl(language);
      if (ended) return;
      socket = new WebSocket(url);
    } catch {
      finish("Couldn't reach the voice service. Type instead, or try again.");
      return;
    }

    const state = { done: "", partial: "" };
    socket.binaryType = "arraybuffer";
    socket.onmessage = (event) => {
      if (ended) return;
      try {
        const message = decodeMessage(new Uint8Array(event.data as ArrayBuffer));
        if (message.headers[":message-type"] !== "event") {
          const detail = (message.body as { Message?: string })?.Message;
          finish(detail && /language/i.test(detail) ? "That language isn't available for voice right now. Type instead."
            : "Voice input stopped. Type instead, or try again.");
          return;
        }
        onText(applyTranscript(state, message));
      } catch {
        finish("Voice input stopped. Type instead, or try again.");
      }
    };
    socket.onerror = () => finish("Couldn't reach the voice service. Type instead, or try again.");
    socket.onclose = () => finish();
    socket.onopen = () => {
      if (ended || !stream) return;
      try {
        const audio = new AudioContext();
        context = audio;
        const source = audio.createMediaStreamSource(stream);
        // ScriptProcessor avoids a separate worklet file. At 48 kHz, 4096 samples is about 85 ms.
        const processor = audio.createScriptProcessor(4096, 1, 1);
        processor.onaudioprocess = (event) => {
          if (ended || stopping || socket?.readyState !== WebSocket.OPEN) return;
          const samples = event.inputBuffer.getChannelData(0);
          socket.send(encodeAudioEvent(toPcm16k(samples, audio.sampleRate)));
        };
        source.connect(processor);
        processor.connect(audio.destination);
        timer = window.setTimeout(stop, MAX_SECONDS * 1000);
      } catch {
        finish("The microphone couldn't start. Type instead.");
      }
    };
  }

  void Promise.resolve().then(connect);
  return { stop, cancel };
}
