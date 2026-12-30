import { localAudio, whisperInput } from './local-audio.js';
import { randomUUID } from 'node:crypto';
import type { Room, AudioSource } from '@livekit/rtc-node';
import type { Caller } from './voice-speech.service.js';
import { voiceError } from './exceptions/voice-http.exception.js';

interface Preview {
  id: string;
  agentId: string;
  room: Room;
  source: AudioSource;
  lifetime: AbortController;
  busy: boolean;
  frames: Buffer[];

  close: () => void;
}

// Preview sessions are local to the API process. No provider keys or transcripts are retained.
const sessions = new Map<string, Preview>();
function owner(caller: Caller) {
  if (!caller.userId) throw voiceError(403, 'LIVE_LOGIN', 'Sign in to test a live conversation.');
  return caller.organizationId + '/' + caller.userId;
}

export function previewFor(caller: Caller, agentId: string, id: string) {
  const session = sessions.get(owner(caller));
  if (!session || session.id !== id || session.agentId !== agentId)
    throw voiceError(404, 'LIVE_EXPIRED', 'This test ended. Start another conversation.');
  return session;
}

export function previewReady() {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  if (!localAudio() && process.env.ELEVENLABS_MOCK === 'true')
    throw voiceError(409, 'LIVE_DEMO', 'Live tests require real ElevenLabs audio. Start the local API with --live-voice and connect ElevenLabs.');
  if (!url?.startsWith('wss://') || !key || !secret)
    throw voiceError(503, 'LIVE_CONFIG', 'LiveKit is not configured on this server.');
  return { url, key, secret };
}

export async function openPreview(caller: Caller, agentId: string, signal: AbortSignal) {
  const user = owner(caller);
  const { url, key, secret } = previewReady();
  const [rtc, { AccessToken, TrackSource }] = await Promise.all([import('@livekit/rtc-node'), import('livekit-server-sdk')]);
  signal.throwIfAborted();
  if (sessions.has(user)) throw voiceError(409, 'LIVE_ACTIVE', 'End your current live test before starting another.');
  if (sessions.size >= 20) throw voiceError(503, 'LIVE_BUSY', 'Live tests are busy. Try again shortly.');
  const id = randomUUID();
  const name = 'preview-' + id;
  const local = whisperInput();
  const token = (identity: string, publish: boolean) => {
    const access = new AccessToken(key, secret, { identity, ttl: '90s' });
    access.addGrant({ roomJoin: true, room: name, canPublish: publish || local, canPublishSources: [TrackSource.MICROPHONE], canSubscribe: !publish || local, canPublishData: false });
    return access.toJwt();
  };
  const room = new rtc.Room();
  const source = new rtc.AudioSource(48000, 1, 200);
  const lifetime = new AbortController();
  const frames: Buffer[] = [];
  const close = () => {
    if (lifetime.signal.aborted) return;
    lifetime.abort();
    frames.length = 0;
    clearTimeout(timeout);
    sessions.delete(user);
    void room.disconnect().catch(() => {});
    void source.close().catch(() => {});
  };
  const timeout = setTimeout(close, 30000);
  sessions.set(user, { id, agentId, room, source, lifetime, frames, busy: false, close });
  signal.addEventListener('abort', close, { once: true });
  room.on('disconnected', close);
  room.on('participantDisconnected', close);
  if (local) room.on('trackSubscribed', (track, publication, participant) => {
    if (participant.identity !== 'listener' || publication.source !== rtc.TrackSource.SOURCE_MICROPHONE) return;
    const stream = new rtc.AudioStream(track, { sampleRate: 16000, numChannels: 1, frameSizeMs: 20 });
    frames.length = 0;
    void (async () => {
      const reader = stream.getReader();
      try {
        let bytes = 0;
        while (!lifetime.signal.aborted) {
          const { value, done } = await reader.read();
          if (done || lifetime.signal.aborted) break;
          const chunk = Buffer.from(new Uint8Array(value.data.buffer, value.data.byteOffset, value.data.byteLength));
          bytes += chunk.length;
          if (bytes > 960000) break;
          frames.push(chunk);
        }
      } finally { await reader.cancel(); }
    })().catch(close);
  });
  // Prime the receiving browser before its first utterance. Some clients wait for RTP to unmute.
  room.on('localTrackSubscribed', () => {
    if (!lifetime.signal.aborted)
      void source.captureFrame(new rtc.AudioFrame(new Int16Array(4800), 48000, 1, 4800)).catch(close);
  });
  room.on('participantConnected', () => {
    clearTimeout(timeout);
    const limit = setTimeout(close, 5 * 60000);
    lifetime.signal.addEventListener('abort', () => clearTimeout(limit), { once: true });
  });
  try {
    await room.connect(url, await token('agent', true), { autoSubscribe: local, dynacast: false });
    if (lifetime.signal.aborted) {
      await room.disconnect();
      throw Error('Expired');
    }
    const track = rtc.LocalAudioTrack.createAudioTrack('agent-voice', source);
    await room.localParticipant!.publishTrack(track, new rtc.TrackPublishOptions({ source: rtc.TrackSource.SOURCE_MICROPHONE }));
    return { id, url, local, tts: localAudio() ? 'Kokoro' : 'ElevenLabs', token: await token('listener', false) };
  } catch {
    close();
    throw voiceError(503, 'LIVE_CONNECTION', 'Could not connect the agent to LiveKit. Check the project credentials and network.');
  }
}

export async function playPreview(session: Preview, bytes: Buffer, signal: AbortSignal) {
  const [{ MPEGDecoder }, { AudioFrame }] = await Promise.all([import('mpg123-decoder'), import('@livekit/rtc-node')]);
  const decoder = new MPEGDecoder();
  await decoder.ready;
  try {
    const { channelData, sampleRate, samplesDecoded } = decoder.decode(bytes);
    const mono = channelData[0];
    if (!mono || !samplesDecoded || !sampleRate) throw Error('Invalid MP3');
    // Resample the speech channel to 48 kHz and pace 10 ms frames through the bounded RTC queue.
    const ratio = sampleRate / 48000;
    for (let start = 0; start * ratio < samplesDecoded; start += 480) {
      signal.throwIfAborted();
      const pcm = new Int16Array(480);
      for (let i = 0; i < pcm.length; i++) {
        const x = (start + i) * ratio;
        const j = Math.floor(x);
        const a = mono[j] ?? 0;
        const sample = a + ((mono[j + 1] ?? a) - a) * (x - j);
        pcm[i] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
      }
      await session.source.captureFrame(new AudioFrame(pcm, 48000, 1, 480));
    }
    await session.source.waitForPlayout();
  } finally {
    decoder.free();
  }
}
