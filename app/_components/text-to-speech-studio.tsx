"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type VoiceOption = {
  name: string;
  lang: string;
  voiceURI: string;
  localService: boolean;
  default: boolean;
};

const EXAMPLE_TEXT = `
Rex text-to-speech studio.

This page lets you paste text or load a text document and convert it into speech.
You can change language, speaking rate, pitch, and volume before playing.
`;

function countWords(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

export function TextToSpeechStudio() {
  const [text, setText] = useState(EXAMPLE_TEXT.trim());
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [voiceURI, setVoiceURI] = useState<string>("");
  const [rate, setRate] = useState(1);
  const [pitch, setPitch] = useState(1);
  const [volume, setVolume] = useState(1);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [status, setStatus] = useState(
    typeof window !== "undefined" && "speechSynthesis" in window
      ? "Ready"
      : "Speech synthesis is not supported in this browser.",
  );

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    const loadVoices = () => {
      const available = window.speechSynthesis.getVoices();
      const mapped = available.map((voice) => ({
        name: voice.name,
        lang: voice.lang,
        voiceURI: voice.voiceURI,
        localService: voice.localService,
        default: voice.default,
      }));

      setVoices(mapped);
      if (!voiceURI && mapped.length > 0) {
        const preferred =
          mapped.find((v) => v.lang.toLowerCase().startsWith("en-ke")) ??
          mapped.find((v) => v.lang.toLowerCase().startsWith("sw")) ??
          mapped[0];
        setVoiceURI(preferred.voiceURI);
      }
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;

    return () => {
      window.speechSynthesis.onvoiceschanged = null;
      window.speechSynthesis.cancel();
    };
  }, [voiceURI]);

  const selectedVoice = useMemo(
    () => voices.find((voice) => voice.voiceURI === voiceURI),
    [voiceURI, voices],
  );

  const speak = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setStatus("Speech synthesis is not available.");
      return;
    }

    if (!text.trim()) {
      setStatus("Please add text before playing audio.");
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = rate;
    utterance.pitch = pitch;
    utterance.volume = volume;

    const browserVoice = window
      .speechSynthesis
      .getVoices()
      .find((voice) => voice.voiceURI === voiceURI);

    if (browserVoice) {
      utterance.voice = browserVoice;
      utterance.lang = browserVoice.lang;
    }

    utterance.onstart = () => {
      setIsSpeaking(true);
      setStatus("Speaking...");
    };

    utterance.onend = () => {
      setIsSpeaking(false);
      setStatus("Playback completed.");
    };

    utterance.onerror = () => {
      setIsSpeaking(false);
      setStatus("Playback failed. Try a different voice.");
    };

    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  const pause = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.pause();
    setStatus("Paused");
  };

  const resume = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.resume();
    setStatus("Resumed");
  };

  const stop = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
    setStatus("Stopped");
  };

  const readFileToText = async (file: File) => {
    const lower = file.name.toLowerCase();
    const allowed = [
      ".pdf",
      ".doc",
      ".docx",
      ".txt",
      ".md",
      ".csv",
      ".json",
      ".log",
    ];
    const valid = allowed.some((ext) => lower.endsWith(ext));

    if (!valid) {
      setStatus("Upload: .pdf, .doc, .docx, .txt, .md, .csv, .json, or .log");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    setStatus(`Processing ${file.name}...`);

    const response = await fetch("/api/extract-text", {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      const payload = (await response.json().catch(() => ({ error: "Upload failed" }))) as {
        error?: string;
      };
      setStatus(payload.error ?? "Could not process file.");
      return;
    }

    const payload = (await response.json()) as { text: string };
    setText(payload.text);
    setStatus(`Loaded ${file.name}`);
  };

  return (
    <main className="rex-bg min-h-screen px-3 pb-12 pt-6 text-slate-100 sm:px-8 sm:pt-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="rex-glass rounded-3xl p-5 sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Rex Audio Lab</p>
              <h1 className="mt-2 text-3xl font-bold leading-tight sm:text-4xl">
                Text to Speech
              </h1>
              <p className="mt-2 text-slate-300">
                Convert typed notes or uploaded text documents into natural speech.
              </p>
            </div>
            <Link
              href="/"
              className="inline-flex h-fit items-center rounded-full border border-slate-500/60 bg-slate-900/70 px-4 py-2 font-semibold hover:bg-slate-800/80"
            >
              Back to Rex Tasks
            </Link>
          </div>
        </header>

        <section className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
          <article className="rex-glass rounded-3xl p-5 sm:p-6">
            <h2 className="text-xl font-semibold">Document Input</h2>
            <p className="mt-1 text-sm text-slate-300">
              Paste text or upload a plain text document, then click Play.
            </p>

            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              className="rex-input mt-4 min-h-72 resize-y"
              placeholder="Paste document content here..."
            />

            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-500/60 bg-slate-900/70 px-4 py-2 text-sm font-semibold hover:bg-slate-800/80">
                Load Document
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.txt,.md,.csv,.json,.log,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    void readFileToText(file);
                    event.target.value = "";
                  }}
                />
              </label>

              <p className="text-sm text-slate-300">
                {countWords(text)} words | {text.length} characters
              </p>
            </div>
          </article>

          <aside className="rex-glass rounded-3xl p-5 sm:p-6">
            <h2 className="text-xl font-semibold">Speech Controls</h2>

            <div className="mt-4 grid gap-3">
              <label className="text-sm text-slate-300">
                Voice model
                <select
                  value={voiceURI}
                  onChange={(event) => setVoiceURI(event.target.value)}
                  className="rex-input mt-1"
                >
                  {voices.length === 0 && <option value="">No voices found</option>}
                  {voices.map((voice) => (
                    <option key={voice.voiceURI} value={voice.voiceURI}>
                      {voice.name} ({voice.lang})
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-sm text-slate-300">
                Rate: {rate.toFixed(1)}x
                <input
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.1}
                  value={rate}
                  onChange={(event) => setRate(Number(event.target.value))}
                  className="mt-2 w-full"
                />
              </label>

              <label className="text-sm text-slate-300">
                Pitch: {pitch.toFixed(1)}
                <input
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.1}
                  value={pitch}
                  onChange={(event) => setPitch(Number(event.target.value))}
                  className="mt-2 w-full"
                />
              </label>

              <label className="text-sm text-slate-300">
                Volume: {volume.toFixed(1)}
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={volume}
                  onChange={(event) => setVolume(Number(event.target.value))}
                  className="mt-2 w-full"
                />
              </label>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={speak}
                className="rounded-full bg-slate-300 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100"
              >
                Play
              </button>
              <button
                type="button"
                onClick={pause}
                className="rounded-full border border-slate-500/60 bg-slate-900/70 px-4 py-2 text-sm font-semibold"
              >
                Pause
              </button>
              <button
                type="button"
                onClick={resume}
                className="rounded-full border border-slate-500/60 bg-slate-900/70 px-4 py-2 text-sm font-semibold"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={stop}
                className="rounded-full border border-slate-500/60 bg-slate-900/70 px-4 py-2 text-sm font-semibold"
              >
                Stop
              </button>
            </div>

            <div className="mt-5 rounded-2xl border border-slate-500/40 bg-slate-950/65 p-4 text-sm text-slate-300">
              <p>Status: {status}</p>
              <p className="mt-1">
                Selected: {selectedVoice ? `${selectedVoice.name} (${selectedVoice.lang})` : "None"}
              </p>
              <p className="mt-1">Speaking: {isSpeaking ? "Yes" : "No"}</p>
            </div>
          </aside>
        </section>
      </div>
    </main>
  );
}
