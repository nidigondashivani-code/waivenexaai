import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { transcribe, whisperInput, localAudio } from '#app/services/voice/local-audio.js';

describe('Whisper input independent of local synthesis', () => {
  afterEach(() => { jest.restoreAllMocks(); });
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
