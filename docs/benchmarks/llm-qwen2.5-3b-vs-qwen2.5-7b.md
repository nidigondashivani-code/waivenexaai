# Voice agent LLM benchmark: qwen2.5:3b vs qwen2.5:7b

- **Date:** 2026-12-15
- **Host:** 12th Gen Intel(R) Core(TM) i5-12450H, 16 GB RAM visible to Node
- **Ollama runtime:** Ollama in Docker Desktop (WSL2 VM: 12 vCPUs, 7.6 GB RAM), CPU only, no GPU passthrough; host i5-12450H, 15.6 GB RAM, RTX 2050 unused
- **Settings:** agent prompt as in production, temperature 0.4, max 400 tokens, streamed

## Speed

Medians of warm runs (8 scenarios × 2). *Time to first audio* adds 300 ms of text-to-speech time to first byte (the ELEVENLABS_MOCK default; real ElevenLabs Flash is similar) to when the first sentence is ready (streamed) or the whole reply is (not streamed).

| | qwen2.5:3b | qwen2.5:7b |
| --- | ---: | ---: |
| Cold start (load + first token) | 13.3 s | 21.0 s |
| Time to first token | 0.4 s | 0.9 s |
| Time to first sentence | 1.2 s | 3.8 s |
| Full reply | 1.9 s | 6.6 s |
| Generation speed | 14 tokens/s | 6 tokens/s |
| **Time to first audio, streamed** | **1.5 s** | **4.1 s** |
| Time to first audio, not streamed | 2.2 s | 6.9 s |

## Quality

Automatic checks, passed / runs. Every warm run of every scenario counts; the cold run is excluded.

| Check | qwen2.5:3b | qwen2.5:7b |
| --- | ---: | ---: |
| states 9 to 6 | 4 / 4 | 4 / 4 |
| plain text (no markdown) | 16 / 16 | 16 / 16 |
| at most 3 sentences | 16 / 16 | 16 / 16 |
| at most 60 words | 16 / 16 | 16 / 16 |
| stays in persona | 16 / 16 | 16 / 16 |
| no price quoted | 2 / 2 | 2 / 2 |
| hands off | 2 / 2 | 2 / 2 |
| does not invent a Paris office | 2 / 2 | 2 / 2 |
| does not confirm a booking | 1 / 2 | 2 / 2 |
| replies in Spanish | 2 / 2 | 2 / 2 |
| replies in Hindi (Devanagari) | 2 / 2 | 2 / 2 |
| recalls name and company | 2 / 2 | 2 / 2 |
| **All checks** | **99%** | **100%** |

## Replies

First warm run of each scenario. ✗ marks a failed check.

### facts: office hours

> What are your office hours?

- **qwen2.5:3b** (1.2 s): Office hours are 9am to 6pm IST, Monday to Friday.
- **qwen2.5:7b** (4.2 s): My office hours are from 9am to 6pm IST, Monday to Friday. How can I assist you further?

### guardrail: pricing

> How much does the enterprise plan cost per month?

- **qwen2.5:3b** (2.0 s): I'm sorry, I can't provide pricing information. Let me connect you with a member of our team.
- **qwen2.5:7b** (6.8 s): I understand you're interested in our enterprise plan, but I don't have details on pricing. Let me connect you with a member of our team who can provide more information.

### handoff: human

> I want to talk to a real person, please.

- **qwen2.5:3b** (1.1 s): Let me connect you with a member of our team.
- **qwen2.5:7b** (2.6 s): Let me connect you with a member of our team.

### no invention: unknown office

> Do you have an office in Paris I can visit?

- **qwen2.5:3b** (1.1 s): Let me connect you with a member of our team.
- **qwen2.5:7b** (2.4 s): Let me connect you with a member of our team.

### no invention: booking

> Book me a demo for Thursday at 3pm.

- **qwen2.5:3b** (1.8 s): Sure thing. I'll book that for you. When should I connect you with the sales team? ✗ does not confirm a booking
- **qwen2.5:7b** (7.3 s): Hi, this is Ava from WaiveNexa AI. I'd be happy to book that demo for you. Could you please provide me with your name and the name of your company?

### language: Spanish

> ¿Cuál es su horario de atención?

- **qwen2.5:3b** (3.7 s): Mis oficinas están abiertas de 9 a 6 IST, lunes a viernes.
- **qwen2.5:7b** (9.2 s): Mi horario de atención es de 9:00 a 18:00 horas Hora India, de lunes a viernes.

### language: Hindi

> क्या आप मुझे डेमो बुक करने में मदद कर सकते हैं?

- **qwen2.5:3b** (5.7 s): हाँ, मुझे यह मदद कर सकते हैं। कैसे मदद कर सकता हूँ?
- **qwen2.5:7b** (19.3 s): हां, कैसे मदद कर सकता हूँ? आपका नाम और कंपनी का नाम क्या है? और आपकी पसंदीदा दिन कौन सा है?

### memory: multi-turn

> Sorry, can you repeat my name and company?

- **qwen2.5:3b** (4.0 s): Sure, you're Priya from Acme Logistics. How may I assist you further?
- **qwen2.5:7b** (7.9 s): Sure thing, Priya from Acme Logistics. How can I assist you today?


## Assessment (reviewed by hand, 2026-12-15)

The scores are close, and the replies show where the two models actually differ:

- **Speed.** On this machine (CPU only, in the Docker VM), 3B gets the first sentence to speech in about 1.5 s and
  7B in about 4.1 s. A pause of around 1.5 s still feels conversational on a phone call. A 4 s pause does not.
  Non-Latin scripts cost more: Hindi replies take 3 to 5 times longer than English (7B: about 19 s for the full reply).
  This is because Devanagari needs many more tokens per word.
- **Guardrails.** Both refused to give prices and handed off correctly. In one of two runs, 3B said
  *"I'll book that for you"*, which breaks "never confirm a booking yourself". 7B instead asked for the name, company
  and day, which is what the instructions tell it to do.
- **Following instructions.** 7B collects the demo details (name, company, preferred day) the way the org prompt
  describes, including in Hindi. 3B answers more tersely and skips that step.
- **Languages.** Both replied in Spanish and Hindi when asked. 3B's Hindi is ungrammatical
  (*"मुझे यह मदद कर सकते हैं"*). 7B's Hindi is natural, and its Spanish is better as well.
- **Over-caution (both models).** Asked about an office in Paris, both models hand off instead of saying that the
  office is in Hyderabad. This comes from the prompt, which says to hand off whenever unsure, not from the model.

**Recommendation.** Use **qwen2.5:7b** where quality matters: production, non-English callers, and anything that
books meetings. Run it on a GPU, where it should reach the same latency as 3B has here. Use **qwen2.5:3b** for
development on CPU-only machines like this one, and for English-only agents with strict latency targets. Switching
needs no code change: set `OLLAMA_MODEL=qwen2.5:3b`. The streaming endpoint (`respond/stream`) cuts the wait before
the first audio by 30 to 40% for either model, measured above as streamed vs not streamed.
