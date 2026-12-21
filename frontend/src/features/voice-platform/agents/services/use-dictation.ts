import * as React from "react";

/** The part of the Web Speech API used here (not in TypeScript's DOM library). */
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
  stop(): void;
}

const constructorOf = (): (new () => Recognition) | undefined => {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

const MESSAGES: Record<string, string> = {
  "not-allowed": "Allow microphone access in the browser to speak to the agent.",
  "service-not-allowed": "Allow microphone access in the browser to speak to the agent.",
  "audio-capture": "No microphone was found.",
  network: "Speech recognition needs an internet connection.",
  "no-speech": "Nothing was heard. Try again.",
};

/** One spoken sentence from the microphone, turned into text by the browser. */
export function useDictation({ language, onText }: { language: string; onText: (text: string) => void }) {
  const supported = !!constructorOf();
  const active = React.useRef<Recognition | null>(null);
  const deliver = React.useRef(onText);
  deliver.current = onText;
  const [listening, setListening] = React.useState(false);
  const [partial, setPartial] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const cancel = React.useCallback(() => {
    const r = active.current;
    active.current = null;
    if (r) {
      r.onresult = r.onerror = r.onend = null;
      r.abort();
    }
    setListening(false);
    setPartial("");
  }, []);
  React.useEffect(() => cancel, [cancel]);

  const start = () => {
    const Recognizer = constructorOf();
    if (!Recognizer) return;
    cancel();
    setError(null);
    const r = new Recognizer();
    r.lang = language;
    r.interimResults = true;
    let heard = "";
    r.onresult = (e) => {
      heard = Array.from(e.results, (x) => x[0]?.transcript ?? "").join(" ").trim();
      setPartial(heard);
    };
    r.onerror = (e) => setError(MESSAGES[e.error] ?? "Speech recognition failed. Try again or type your question.");
    r.onend = () => {
      active.current = null;
      setListening(false);
      setPartial("");
      if (heard) deliver.current(heard);
    };
    active.current = r;
    setListening(true);
    try {
      r.start();
    } catch {
      cancel();
      setError("The microphone could not be started.");
    }
  };

  /** Ends the recording and delivers what was heard. */
  const stop = () => active.current?.stop();
  return { supported, listening, partial, error, start, stop, cancel };
}
