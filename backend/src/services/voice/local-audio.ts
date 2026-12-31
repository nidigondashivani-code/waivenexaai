import { voiceError } from './exceptions/voice-http.exception.js';

export const localAudio = () => process.env.VOICE_LOCAL_AUDIO === 'true';

export const whisperInput = () => localAudio() || process.env.VOICE_STT === 'whisper';

function origin(name: 'WHISPER_URL' | 'KOKORO_URL') {
  const value = process.env[name];
  if (!value || !/^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?\/?$/.test(value))
    throw voiceError(503, name === 'WHISPER_URL' ? 'WHISPER_CONFIG' : 'KOKORO_CONFIG', name === 'WHISPER_URL' ? 'Speech recognition is not configured. Type your message instead.' : 'Local speech synthesis is not configured. Use text chat.');
  return value.replace(/\/$/, '');
}

export function localVoice(language: string) {
  const code = language.split('-')[0]!.toLowerCase();
  if (code !== 'en' && code !== 'hi')
    throw voiceError(409, 'AUDIO_LANGUAGE', 'Kokoro preview supports English and Hindi only. Choose another speech provider for this language.');
  origin('KOKORO_URL');
  return { code, voice: code === 'hi' ? 'hf_alpha' : 'af_heart' };
}

export function wav(pcm: Buffer) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24);
  header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

async function send(service: 'WHISPER' | 'KOKORO', url: string, signal: AbortSignal, init: RequestInit) {
  const response = await fetch(url, { ...init, method: 'POST', redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) }).catch(() => null);
  signal.throwIfAborted();
  if (!response?.ok) throw service === 'WHISPER'
    ? voiceError(503, 'WHISPER_UNAVAILABLE', 'Speech recognition is unavailable. Type a message or try the microphone again.')
    : voiceError(503, 'KOKORO_UNAVAILABLE', 'Local speech synthesis is unavailable. You can continue in text chat.');
  return response;
}

export async function transcribe(pcm: Buffer, language: string, signal: AbortSignal) {
  if (pcm.length < 3200 || pcm.length > 960000)
    throw voiceError(400, 'MIC_LENGTH', 'Record between 0.1 and 30 seconds.');
  const body = new FormData();
  body.append('file', new Blob([new Uint8Array(wav(pcm))], { type: 'audio/wav' }), 'utterance.wav');
  body.append('model', process.env.WHISPER_MODEL || 'whisper-1');
  body.append('language', language.split('-')[0]!.toLowerCase());
  const response = await send('WHISPER', origin('WHISPER_URL') + '/v1/audio/transcriptions', signal, { body });
  const result = await response.json().catch(() => null) as { text?: unknown } | null;
  if (!result) throw voiceError(502, 'WHISPER_RESPONSE', 'Speech recognition returned an invalid result. Try recording again.');
  if (typeof result.text !== 'string' || !result.text.trim() || /^\[BLANK_AUDIO\]$/i.test(result.text.trim()))
    throw voiceError(422, 'MIC_EMPTY', 'No speech detected. Please try again.');
  return result.text.trim().slice(0, 2000);
}

export async function kokoro(text: string, language: string, signal: AbortSignal) {
  const response = await send('KOKORO', origin('KOKORO_URL') + '/v1/audio/speech', signal, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'kokoro', input: text, voice: localVoice(language).voice, response_format: 'mp3' }),
  });
  if (!response.headers.get('content-type')?.startsWith('audio/'))
    throw voiceError(502, 'TTS_FORMAT', 'Kokoro did not return audio.');
  return Buffer.from(await response.arrayBuffer());
}
