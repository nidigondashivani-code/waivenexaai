#!/usr/bin/env node
/**
 * Generates reusable ElevenLabs demo voice samples for the GAVOX AI landing page.
 *
 * Usage (from repository root):
 *   node scripts/generate-voice-demos.mjs
 *   node scripts/generate-voice-demos.mjs --list-voices
 *
 * Reads ELEVENLABS_API_KEY from the environment, backend/.env.local, or backend/.env.
 * Never prints or writes the API key to any output file or frontend bundle.
 *
 * Optional explicit verified ElevenLabs voice ID overrides:
 *   ELEVENLABS_VOICE_OLIVIA=<voice_id>
 *   ELEVENLABS_VOICE_SOPHIA=<voice_id>
 *   ELEVENLABS_VOICE_JAMES=<voice_id>
 *   ELEVENLABS_VOICE_ARJUN=<voice_id>
 *
 * Outputs:
 *   frontend/public/audio/voice-demos/{olivia,sophia,james,arjun}.mp3
 *   frontend/public/audio/voice-demos/manifest.json
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const OUT_DIR = join(ROOT, "frontend", "public", "audio", "voice-demos");
const API_BASE = (process.env.ELEVENLABS_BASE_URL || "https://api.elevenlabs.io").replace(/\/+$/, "");
const MODEL_ID = process.env.ELEVENLABS_MODEL_ID || "eleven_multilingual_v2";
const OUTPUT_FORMAT = "mp3_44100_128";
const LIST_ONLY = process.argv.includes("--list-voices");

const DEMOS = [
  {
    id: "olivia",
    displayName: "Olivia",
    envKey: "ELEVENLABS_VOICE_OLIVIA",
    gender: "female",
    preferredAccents: ["american", "british", "australian", "neutral"],
    keywords: ["warm", "friendly", "natural", "conversational", "support", "calm", "pleasant"],
    useCase: "Customer Support",
    text: "Hello! Thank you for contacting our customer support team. I'm Olivia, your AI assistant. How can I help you today?",
    voiceSettings: { stability: 0.5, similarity_boost: 0.78, style: 0.25, use_speaker_boost: true },
  },
  {
    id: "sophia",
    displayName: "Sophia",
    envKey: "ELEVENLABS_VOICE_SOPHIA",
    gender: "female",
    preferredAccents: ["british", "american", "neutral"],
    keywords: ["professional", "confident", "pleasant", "clear", "crisp", "corporate", "polite"],
    useCase: "Receptionist and Appointment Booking",
    text: "Good morning! I'm Sophia, your virtual receptionist. I'd be happy to help you schedule an appointment at your preferred time.",
    voiceSettings: { stability: 0.58, similarity_boost: 0.8, style: 0.2, use_speaker_boost: true },
  },
  {
    id: "james",
    displayName: "James",
    envKey: "ELEVENLABS_VOICE_JAMES",
    gender: "male",
    preferredAccents: ["american", "british", "neutral"],
    keywords: ["deep", "confident", "clear", "authoritative", "sales", "trustworthy", "resonant"],
    useCase: "Sales and Lead Generation",
    text: "Hello! I'm James, your AI sales assistant. I'd love to understand your business requirements and help you find the right solution.",
    voiceSettings: { stability: 0.55, similarity_boost: 0.8, style: 0.22, use_speaker_boost: true },
  },
  {
    id: "arjun",
    displayName: "Arjun",
    envKey: "ELEVENLABS_VOICE_ARJUN",
    gender: "male",
    preferredAccents: ["indian"],
    keywords: ["indian", "calm", "professional", "natural", "support", "clear", "smooth"],
    useCase: "Customer Service and Business Automation",
    text: "Hello! I'm Arjun, your intelligent virtual assistant. I'm here to answer your questions and make your experience as smooth as possible.",
    voiceSettings: { stability: 0.56, similarity_boost: 0.78, style: 0.18, use_speaker_boost: true },
  },
];

async function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return;
  const content = await readFile(filePath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

function scoreVoice(voice, demo) {
  const labels = voice.labels || {};
  const gender = String(labels.gender || "").toLowerCase();
  const accent = String(labels.accent || "").toLowerCase();
  const blob = [voice.name, voice.description, labels.description, labels.use_case, labels.accent, labels.age]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (gender && gender !== demo.gender) return -1000;
  let score = gender === demo.gender ? 20 : 0;

  if (demo.id === "arjun") {
    if (accent.includes("indian") || blob.includes("indian")) score += 60;
    else score -= 40;
  } else {
    const accentIdx = demo.preferredAccents.findIndex((a) => accent.includes(a));
    if (accentIdx >= 0) score += 16 - accentIdx * 2;
  }

  for (const kw of demo.keywords) {
    if (blob.includes(kw)) score += 6;
  }
  if (voice.category === "premade" || voice.category === "professional") score += 4;
  return score;
}

async function fetchVoices(apiKey) {
  const res = await fetch(`${API_BASE}/v1/voices`, {
    headers: { "xi-api-key": apiKey, Accept: "application/json" },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`ElevenLabs /v1/voices failed (${res.status}): ${detail.slice(0, 240)}`);
  }
  const data = await res.json();
  return Array.isArray(data.voices) ? data.voices : [];
}

async function synthesize(apiKey, voiceId, text, voiceSettings) {
  const url = `${API_BASE}/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${OUTPUT_FORMAT}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "xi-api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
    },
    body: JSON.stringify({
      text,
      model_id: MODEL_ID,
      voice_settings: voiceSettings,
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`ElevenLabs TTS failed for voice ${voiceId} (${res.status}): ${detail.slice(0, 240)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  await loadEnvFile(join(ROOT, "backend", ".env.local"));
  await loadEnvFile(join(ROOT, "backend", ".env"));
  await loadEnvFile(join(ROOT, "backend", ".env.render"));
  await loadEnvFile(join(ROOT, ".env.local"));
  await loadEnvFile(join(ROOT, ".env"));

  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    console.error("ELEVENLABS_API_KEY is not configured.");
    console.error("Add ELEVENLABS_API_KEY to backend/.env.local (or set it in your shell) and re-run:");
    console.error("  node scripts/generate-voice-demos.mjs");
    process.exitCode = 1;
    return;
  }

  const url = new URL(API_BASE);
  if (url.protocol !== "https:" || !/^api(\.[a-z0-9-]+){0,2}\.elevenlabs\.io$/.test(url.hostname)) {
    throw new Error("ELEVENLABS_BASE_URL must be an https ElevenLabs API host.");
  }

  const voices = await fetchVoices(apiKey);
  if (LIST_ONLY) {
    for (const v of voices) {
      const l = v.labels || {};
      console.log(`${v.voice_id} | ${v.name} | ${l.gender || "?"} | ${l.accent || "?"} | ${l.use_case || ""} | ${v.category || ""}`);
    }
    return;
  }

  await mkdir(OUT_DIR, { recursive: true });
  const usedIds = new Set();
  const manifest = {
    provider: "elevenlabs",
    modelId: MODEL_ID,
    outputFormat: OUTPUT_FORMAT,
    generatedAt: new Date().toISOString(),
    voices: {},
  };

  for (const demo of DEMOS) {
    const explicitId = process.env[demo.envKey]?.trim();
    let chosen;
    if (explicitId) {
      chosen = voices.find((v) => v.voice_id === explicitId);
      if (!chosen) {
        throw new Error(`Configured ${demo.envKey} (${explicitId}) was not found in your ElevenLabs account.`);
      }
    } else {
      const candidates = voices
        .filter((v) => !usedIds.has(v.voice_id))
        .map((v) => ({ voice: v, score: scoreVoice(v, demo) }))
        .sort((a, b) => b.score - a.score);
      chosen = candidates[0]?.voice;
      if (!chosen || candidates[0].score < 0) {
        throw new Error(
          `Could not find a suitable verified ${demo.gender} ElevenLabs voice for ${demo.displayName}. ` +
            `Run with --list-voices and set ${demo.envKey}=<voice_id> explicitly.`,
        );
      }
    }

    usedIds.add(chosen.voice_id);
    console.log(`Generating ${demo.displayName} (${chosen.name} · ${chosen.voice_id})...`);
    const audio = await synthesize(apiKey, chosen.voice_id, demo.text, demo.voiceSettings);
    const fileName = `${demo.id}.mp3`;
    await writeFile(join(OUT_DIR, fileName), audio);

    manifest.voices[demo.id] = {
      id: demo.id,
      displayName: demo.displayName,
      elevenLabsVoiceId: chosen.voice_id,
      elevenLabsVoiceName: chosen.name,
      category: chosen.category || null,
      accent: chosen.labels?.accent || null,
      useCase: demo.useCase,
      audioUrl: `/audio/voice-demos/${fileName}`,
      sizeBytes: audio.length,
    };
  }

  await writeFile(join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log(`Saved 4 demo samples and manifest to ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
