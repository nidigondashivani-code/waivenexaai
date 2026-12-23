import { useState } from "react";
import { BookOpen } from "lucide-react";

const READING_SCRIPTS = [
  {
    id: "support",
    label: "Customer Support",
    text: "Hello! Thank you for calling GAVOX AI support. I'd be happy to check your account status and help you get everything set up smoothly today. Could you please confirm your registered email address?",
  },
  {
    id: "sales",
    label: "Sales Intro",
    text: "Hi there! I'm calling from GAVOX AI to share how our voice agents help teams automate customer calls around the clock while keeping every conversation natural and responsive. Do you have two minutes?",
  },
  {
    id: "conversational",
    label: "Conversational",
    text: "Good morning! The weather outside is bright and clear, and I'm recording a quick sample so my voice profile sounds warm, steady, and natural across different questions and speaking speeds.",
  },
] as const;

export function VoiceReadingScript({ compact = false }: { compact?: boolean }) {
  const [selectedId, setSelectedId] = useState<(typeof READING_SCRIPTS)[number]["id"]>("support");
  const script = READING_SCRIPTS.find((item) => item.id === selectedId) ?? READING_SCRIPTS[0];

  return (
    <div className="rounded-lg border border-border bg-muted/40 p-3 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
          <BookOpen className="size-3.5 text-primary" aria-hidden />
          Read this aloud while recording
        </span>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Sample reading scripts">
          {READING_SCRIPTS.map((item) => {
            const active = item.id === script.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedId(item.id)}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-background text-muted-foreground hover:text-foreground border border-border"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
      <p className={`mt-2 leading-relaxed text-foreground ${compact ? "text-xs" : "text-sm"}`}>
        &ldquo;{script.text}&rdquo;
      </p>
    </div>
  );
}
