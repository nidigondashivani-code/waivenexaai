/** Turns on ELEVENLABS_MOCK for one e2e file. Import it before anything that loads the app module. */
delete process.env.ELEVENLABS_API_KEY;
process.env.ELEVENLABS_MOCK = 'true';
process.env.ELEVENLABS_MOCK_LATENCY_MS = '0';
