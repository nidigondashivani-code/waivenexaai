import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { kokoro, transcribe, whisperInput, localAudio } from '#app/services/voice/local-audio.js';

describe('Whisper input independent of local synthesis', () => {
  afterEach(() => { jest.restoreAllMocks(); });
  it('does not require Whisper for a typed message using Kokoro', async () => {
    jest.replaceProperty(process, 'env', { ...process.env, WHISPER_URL: '', KOKORO_URL: 'http://127.0.0.1:8880' });
    const send = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('audio', { headers: { 'content-type': 'audio/mpeg' } }));
    await expect(kokoro('Hello', 'en', new AbortController().signal)).resolves.toEqual(Buffer.from('audio'));
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('distinguishes failed transcription and synthesis without replaying either request', async () => {
    jest.replaceProperty(process, 'env', { ...process.env, WHISPER_URL: 'http://127.0.0.1:8178', KOKORO_URL: 'http://127.0.0.1:8880' });
    const send = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const signal = new AbortController().signal;
    await expect(transcribe(Buffer.alloc(3200), 'en', signal)).rejects.toThrow('Speech recognition is unavailable');
    await expect(kokoro('Hello', 'en', signal)).rejects.toThrow('Local speech synthesis is unavailable');
    expect(send).toHaveBeenCalledTimes(2);
  });
  it('accepts English speech without Kokoro and sends the base language', async () => {
    jest.replaceProperty(process, 'env', { ...process.env, VOICE_STT: 'whisper', VOICE_LOCAL_AUDIO: 'false', WHISPER_URL: 'http://127.0.0.1:8178' });
    const send = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ text: ' Hello. ' }));
    expect(whisperInput()).toBe(true);
    expect(localAudio()).toBe(false);
    await expect(transcribe(Buffer.alloc(3200), 'en-US', new AbortController().signal)).resolves.toBe('Hello.');
    expect((send.mock.calls[0]?.[1]?.body as FormData).get('language')).toBe('en');
  });
  it('rejects the silence marker before sending it to an agent', async () => {
    jest.replaceProperty(process, 'env', { ...process.env, WHISPER_URL: 'http://127.0.0.1:8178' });
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ text: ' [BLANK_AUDIO]\n' }));
    await expect(transcribe(Buffer.alloc(3200), 'en', new AbortController().signal)).rejects.toThrow('No speech detected');
  });
});
