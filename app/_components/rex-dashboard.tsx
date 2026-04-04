"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Priority = "low" | "medium" | "high";
type TaskStatus = "pending" | "done";

type Task = {
  id: string;
  userEmail: string;
  title: string;
  description: string;
  dueDate: string;
  priority: Priority;
  tags: string[];
  estimatedMinutes: number | null;
  links: string[];
  attachments: { id: string; name: string; url: string }[];
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
};

type NotificationSettings = {
  morningTime: string;
  afternoonTime: string;
};

type SortMode = "dueDate" | "priority" | "tags";

type DraftTask = {
  title: string;
  description: string;
  dueDate: string;
  priority: Priority;
  tagsCsv: string;
  estimatedMinutes: string;
  linksCsv: string;
  attachmentsCsv: string;
};

const priorityValue: Record<Priority, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function parseCsv(input: string): string[] {
  return input
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseAttachments(input: string): { id: string; name: string; url: string }[] {
  return input
    .split(",")
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((item) => {
      const [name, url] = item.split("|").map((v) => v.trim());
      return {
        id: crypto.randomUUID(),
        name: name || "Attachment",
        url: url || "https://example.com",
      };
    });
}

function normalizeCommand(raw: string): string {
  const cleaned = raw.toLowerCase().trim();
  return cleaned
    .replace(/^hey\s+rex[, ]*/, "")
    .replace(/^rex[, ]*/, "")
    .trim();
}

function findTaskByApproxTitle(tasks: Task[], phrase: string): Task | undefined {
  const target = phrase.trim().toLowerCase();
  if (!target) return undefined;

  return tasks.find((task) => task.title.toLowerCase().includes(target));
}

const defaultDraft = (): DraftTask => ({
  title: "",
  description: "",
  dueDate: "",
  priority: "medium",
  tagsCsv: "",
  estimatedMinutes: "",
  linksCsv: "",
  attachmentsCsv: "",
});

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognition;
    webkitSpeechRecognition?: new () => SpeechRecognition;
  }
}

export function RexDashboard() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [draft, setDraft] = useState<DraftTask>(defaultDraft());
  const [searchQuery, setSearchQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("dueDate");
  const [commandInput, setCommandInput] = useState("");
  const [assistantLine, setAssistantLine] = useState(
    "Hi there, Bonnie. Say: 'Hey Rex, add this task ...'",
  );

  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognition | null>(null);

  const [preferences, setPreferences] = useState<NotificationSettings | null>(null);
  const [onboardingMorning, setOnboardingMorning] = useState("08:00");
  const [onboardingAfternoon, setOnboardingAfternoon] = useState("16:30");

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(null);

    const res = await fetch("/api/tasks", { method: "GET" });
    if (res.status === 401) {
      setAuthRequired(true);
      setLoading(false);
      return;
    }

    if (!res.ok) {
      setError("Could not load tasks.");
      setLoading(false);
      return;
    }

    const data = (await res.json()) as { tasks: Task[] };
    setTasks(data.tasks);
    setAuthRequired(false);
    setLoading(false);
  }, []);

  const loadPreferences = useCallback(async () => {
    const res = await fetch("/api/preferences", { method: "GET" });
    if (!res.ok) return;

    const data = (await res.json()) as {
      preferences: { notification?: NotificationSettings } | null;
    };
    setPreferences(data.preferences?.notification ?? null);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTasks();
    void loadPreferences();
  }, [loadPreferences, loadTasks]);

  const submitTask = useCallback(async () => {
    const dueDate = draft.dueDate ? new Date(draft.dueDate).toISOString() : new Date().toISOString();

    if (!draft.title.trim()) {
      setAssistantLine("Task title is required.");
      return;
    }

    const payload = {
      title: draft.title.trim(),
      description: draft.description.trim(),
      dueDate,
      priority: draft.priority,
      tags: parseCsv(draft.tagsCsv),
      estimatedMinutes: draft.estimatedMinutes
        ? Number.parseInt(draft.estimatedMinutes, 10)
        : null,
      links: parseCsv(draft.linksCsv).filter((link) => link.startsWith("http")),
      attachments: parseAttachments(draft.attachmentsCsv).filter((a) => a.url.startsWith("http")),
    };

    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      setAssistantLine("I could not save that task. Check links and attachments URLs.");
      return;
    }

    setAssistantLine("Task added to your Undone lane.");
    setDraft(defaultDraft());
    await loadTasks();
  }, [draft, loadTasks]);

  const patchTask = useCallback(
    async (id: string, patch: Partial<Task>) => {
      await fetch("/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...patch }),
      });
      await loadTasks();
    },
    [loadTasks],
  );

  const removeTask = useCallback(
    async (id: string) => {
      await fetch(`/api/tasks?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      await loadTasks();
    },
    [loadTasks],
  );

  const runCommand = useCallback(
    async (raw: string) => {
      const command = normalizeCommand(raw);
      if (!command) {
        setAssistantLine("Say command after Hey Rex.");
        return;
      }

      if (command.startsWith("add this task") || command.startsWith("add task")) {
        const title = command
          .replace("add this task", "")
          .replace("add task", "")
          .replace(/^[:,\-\s]+/, "")
          .trim();

        if (!title) {
          setAssistantLine("Tell me the task title after 'add task'.");
          return;
        }

        setDraft((prev) => ({ ...prev, title }));
        setAssistantLine(`Draft prepared: ${title}. Click Add Task to save details.`);
        return;
      }

      if (command.startsWith("mark") && command.includes("done")) {
        const phrase = command
          .replace("mark", "")
          .replace("as done", "")
          .replace("done", "")
          .trim();
        const task = findTaskByApproxTitle(tasks, phrase);
        if (!task) {
          setAssistantLine("I could not find that task to mark done.");
          return;
        }
        await patchTask(task.id, { status: "done" });
        setAssistantLine(`Marked '${task.title}' as done.`);
        return;
      }

      if (command.startsWith("mark") && command.includes("undone")) {
        const phrase = command
          .replace("mark", "")
          .replace("as undone", "")
          .replace("undone", "")
          .trim();
        const task = findTaskByApproxTitle(tasks, phrase);
        if (!task) {
          setAssistantLine("I could not find that task to move back.");
          return;
        }
        await patchTask(task.id, { status: "pending" });
        setAssistantLine(`Moved '${task.title}' back to undone.`);
        return;
      }

      if (command.startsWith("delete task")) {
        const phrase = command.replace("delete task", "").trim();
        const task = findTaskByApproxTitle(tasks, phrase);
        if (!task) {
          setAssistantLine("No matching task found to delete.");
          return;
        }
        await removeTask(task.id);
        setAssistantLine(`Deleted '${task.title}'.`);
        return;
      }

      if (command.startsWith("search") || command.startsWith("find")) {
        const phrase = command
          .replace("search for", "")
          .replace("search", "")
          .replace("find", "")
          .trim();
        setSearchQuery(phrase);
        setAssistantLine(`Searching for '${phrase}'.`);
        return;
      }

      if (command.includes("sort by")) {
        if (command.includes("due") || command.includes("date")) {
          setSortMode("dueDate");
          setAssistantLine("Sorted by due date.");
          return;
        }
        if (command.includes("priority")) {
          setSortMode("priority");
          setAssistantLine("Sorted by priority.");
          return;
        }
        if (command.includes("tag")) {
          setSortMode("tags");
          setAssistantLine("Sorted by tags.");
          return;
        }
      }

      const editTitle = command.match(/^edit task (.+) to (.+)$/);
      if (editTitle) {
        const oldPhrase = editTitle[1].trim();
        const newTitle = editTitle[2].trim();
        const task = findTaskByApproxTitle(tasks, oldPhrase);
        if (!task) {
          setAssistantLine("I could not find a task to edit.");
          return;
        }
        await patchTask(task.id, { title: newTitle });
        setAssistantLine(`Renamed task to '${newTitle}'.`);
        return;
      }

      setAssistantLine(
        "Try: add task, mark ... done, delete task ..., search ..., sort by due date/tags/priority.",
      );
    },
    [patchTask, removeTask, tasks],
  );

  const startListening = useCallback(() => {
    const SpeechRecognitionCtor =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setAssistantLine("Speech recognition is not supported by this browser.");
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = "en-KE";
    recognition.interimResults = false;
    recognition.maxAlternatives = 2;

    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      setCommandInput(transcript);
      void runCommand(transcript);
    };

    recognition.onerror = () => {
      setAssistantLine("Voice capture failed. Please try again.");
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
    setAssistantLine("Listening... say Hey Rex then your command.");
  }, [runCommand]);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
  }, []);

  const filteredAndSortedTasks = useMemo(() => {
    const filtered = tasks.filter((task) => {
      const q = searchQuery.toLowerCase();
      if (!q) return true;

      return (
        task.title.toLowerCase().includes(q) ||
        task.description.toLowerCase().includes(q) ||
        task.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortMode === "priority") {
        return priorityValue[b.priority] - priorityValue[a.priority];
      }
      if (sortMode === "tags") {
        return (a.tags[0] ?? "zz").localeCompare(b.tags[0] ?? "zz");
      }
      return +new Date(a.dueDate) - +new Date(b.dueDate);
    });

    return sorted;
  }, [searchQuery, sortMode, tasks]);

  const undoneTasks = filteredAndSortedTasks.filter((task) => task.status === "pending");
  const doneTasks = filteredAndSortedTasks.filter((task) => task.status === "done");

  const saveOnboarding = useCallback(async () => {
    const res = await fetch("/api/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        morningTime: onboardingMorning,
        afternoonTime: onboardingAfternoon,
      }),
    });

    if (!res.ok) {
      setAssistantLine("Could not save notification time preferences.");
      return;
    }

    setPreferences({
      morningTime: onboardingMorning,
      afternoonTime: onboardingAfternoon,
    });
    setAssistantLine("Onboarding complete. Notifications schedule saved.");
  }, [onboardingAfternoon, onboardingMorning]);

  if (authRequired) {
    return (
      <main className="rex-bg min-h-screen px-4 py-10 text-slate-100 sm:px-8">
        <section className="mx-auto max-w-4xl rounded-3xl border border-slate-600/35 bg-slate-950/60 p-8 shadow-2xl backdrop-blur-xl">
          <h1 className="text-3xl font-bold tracking-tight">Rex Task OS</h1>
          <p className="mt-3 text-slate-300">
            Sign in with Google to sync tasks across devices and enable email reminders.
          </p>
          <Link
            href="/api/auth/signin/google"
            className="mt-7 inline-flex items-center rounded-full bg-slate-300 px-6 py-3 font-semibold text-slate-900 transition hover:bg-slate-100"
          >
            Continue with Google
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="rex-bg min-h-screen px-3 pb-12 pt-4 text-slate-100 sm:px-8 sm:pt-8">
      <div className="mx-auto max-w-7xl">
        <header className="rex-glass mb-6 rounded-3xl px-5 py-5 sm:px-7">
          <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Today</p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h1 className="text-2xl font-bold leading-tight sm:text-4xl">Hi there, Bonnie! Rex is online.</h1>
            <div className="flex items-center gap-3">
              <Link
                href="/text-to-speech"
                className="rounded-full border border-slate-500/70 bg-slate-900/75 px-4 py-2 text-sm font-semibold hover:bg-slate-800/80"
              >
                Text to Speech
              </Link>
              <button
                type="button"
                onClick={startListening}
                className="rounded-full border border-slate-500/70 bg-slate-800/80 px-4 py-2 text-sm font-semibold hover:bg-slate-700/80"
              >
                {listening ? "Listening..." : "Push to Talk"}
              </button>
              <button
                type="button"
                onClick={stopListening}
                className="rounded-full border border-slate-500/70 bg-slate-900/70 px-4 py-2 text-sm font-semibold hover:bg-slate-800/70"
              >
                Stop
              </button>
            </div>
          </div>
          <p className="mt-3 text-slate-300">{assistantLine}</p>

          <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto]">
            <input
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  void runCommand(commandInput);
                }
              }}
              placeholder="Type command: Hey Rex, add task finish proposal"
              className="w-full rounded-2xl border border-slate-500/55 bg-slate-900/65 px-4 py-3 outline-none ring-0 placeholder:text-slate-400 focus:border-slate-300"
            />
            <button
              type="button"
              onClick={() => {
                void runCommand(commandInput);
              }}
              className="rounded-2xl bg-slate-300 px-5 py-3 font-semibold text-slate-900 hover:bg-slate-100"
            >
              Run
            </button>
          </div>
        </header>

        {!preferences && (
          <section className="rex-glass mb-6 rounded-3xl p-5 sm:p-6">
            <h2 className="text-xl font-semibold">Onboarding: Email Reminder Times</h2>
            <p className="mt-1 text-sm text-slate-300">
              Choose your morning and afternoon reminder windows for undone tasks.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-2 text-sm text-slate-200">
                Morning reminder
                <input
                  type="time"
                  value={onboardingMorning}
                  onChange={(e) => setOnboardingMorning(e.target.value)}
                  className="rounded-xl border border-slate-500/60 bg-slate-900/70 px-3 py-2"
                />
              </label>
              <label className="flex flex-col gap-2 text-sm text-slate-200">
                Afternoon reminder
                <input
                  type="time"
                  value={onboardingAfternoon}
                  onChange={(e) => setOnboardingAfternoon(e.target.value)}
                  className="rounded-xl border border-slate-500/60 bg-slate-900/70 px-3 py-2"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={saveOnboarding}
              className="mt-4 rounded-full bg-slate-300 px-5 py-2.5 font-semibold text-slate-900 hover:bg-slate-100"
            >
              Save Schedule
            </button>
          </section>
        )}

        <section className="mb-6 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <form
            className="rex-glass rounded-3xl p-5 sm:p-6"
            onSubmit={(e) => {
              e.preventDefault();
              void submitTask();
            }}
          >
            <h2 className="text-xl font-semibold">Create or Edit a Task</h2>
            <p className="mt-1 text-sm text-slate-300">
              Mandatory: title, description, due date, priority, tags, estimated time, links, attachments.
            </p>

            <div className="mt-4 grid gap-3">
              <input
                required
                value={draft.title}
                onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Task title"
                className="rex-input"
              />
              <textarea
                required
                value={draft.description}
                onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Task description"
                className="rex-input min-h-24 resize-y"
              />

              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  required
                  type="datetime-local"
                  value={draft.dueDate}
                  onChange={(e) => setDraft((prev) => ({ ...prev, dueDate: e.target.value }))}
                  className="rex-input"
                />
                <select
                  value={draft.priority}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, priority: e.target.value as Priority }))
                  }
                  className="rex-input"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
                <input
                  required
                  value={draft.estimatedMinutes}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, estimatedMinutes: e.target.value }))
                  }
                  placeholder="Estimated mins"
                  type="number"
                  min={1}
                  className="rex-input"
                />
              </div>

              <input
                required
                value={draft.tagsCsv}
                onChange={(e) => setDraft((prev) => ({ ...prev, tagsCsv: e.target.value }))}
                placeholder="Tags comma-separated e.g. work,urgent"
                className="rex-input"
              />
              <input
                required
                value={draft.linksCsv}
                onChange={(e) => setDraft((prev) => ({ ...prev, linksCsv: e.target.value }))}
                placeholder="Links comma-separated URLs"
                className="rex-input"
              />
              <input
                required
                value={draft.attachmentsCsv}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, attachmentsCsv: e.target.value }))
                }
                placeholder="Attachments as name|url, name|url"
                className="rex-input"
              />

              <div className="flex flex-wrap gap-3">
                <button
                  type="submit"
                  className="rounded-full bg-slate-300 px-5 py-2.5 font-semibold text-slate-900 hover:bg-slate-100"
                >
                  Add Task
                </button>
                <button
                  type="button"
                  onClick={() => setDraft(defaultDraft())}
                  className="rounded-full border border-slate-500/70 bg-slate-900/70 px-5 py-2.5 font-semibold"
                >
                  Clear
                </button>
              </div>
            </div>
          </form>

          <aside className="rex-glass rounded-3xl p-5 sm:p-6">
            <h2 className="text-xl font-semibold">Search and Sort</h2>
            <div className="mt-4 grid gap-3">
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, description, or tags"
                className="rex-input"
              />
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="rex-input"
              >
                <option value="dueDate">Sort by due date</option>
                <option value="priority">Sort by priority</option>
                <option value="tags">Sort by tags</option>
              </select>
            </div>

            <div className="mt-6 space-y-2 text-sm text-slate-300">
              <p className="font-semibold text-slate-100">Voice examples:</p>
              <p>Hey Rex, add task submit design update</p>
              <p>Rex mark submit design done</p>
              <p>Hey Rex sort by due date</p>
              <p>Rex search for finance</p>
              <p>Hey Rex delete task old invoice draft</p>
              <p>Hey Rex edit task old title to new title</p>
            </div>
          </aside>
        </section>

        <section className="grid gap-4 lg:grid-cols-2">
          <div className="rex-glass rounded-3xl p-5 sm:p-6">
            <h2 className="text-xl font-semibold">Undone Tasks ({undoneTasks.length})</h2>
            <div className="mt-4 space-y-3">
              {loading && <p className="text-slate-300">Loading tasks...</p>}
              {error && <p className="text-rose-300">{error}</p>}
              {!loading && undoneTasks.length === 0 && (
                <p className="text-slate-300">No undone tasks. Add one with voice or typing.</p>
              )}
              {undoneTasks.map((task) => (
                <article key={task.id} className="rounded-2xl border border-slate-500/40 bg-slate-950/65 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold">{task.title}</h3>
                    <span className="rounded-full bg-slate-800 px-3 py-1 text-xs uppercase text-slate-300">
                      {task.priority}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-slate-300">{task.description}</p>
                  <p className="mt-2 text-xs text-slate-400">
                    Due {new Date(task.dueDate).toLocaleString()} | Est {task.estimatedMinutes ?? "?"}m
                  </p>
                  <p className="mt-1 text-xs text-slate-400">Tags: {task.tags.join(", ") || "none"}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void patchTask(task.id, { status: "done" });
                      }}
                      className="rounded-full bg-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-900"
                    >
                      Mark Done
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void removeTask(task.id);
                      }}
                      className="rounded-full border border-slate-500/60 px-3 py-1.5 text-xs font-semibold"
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>

          <div className="rex-glass rounded-3xl p-5 sm:p-6">
            <h2 className="text-xl font-semibold">Done Tasks ({doneTasks.length})</h2>
            <div className="mt-4 space-y-3">
              {!loading && doneTasks.length === 0 && (
                <p className="text-slate-300">No done tasks yet. Crush your list.</p>
              )}
              {doneTasks.map((task) => (
                <article
                  key={task.id}
                  className="rounded-2xl border border-slate-500/40 bg-slate-950/65 p-4 opacity-90"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold line-through decoration-slate-400">
                      {task.title}
                    </h3>
                    <span className="rounded-full bg-slate-700 px-3 py-1 text-xs uppercase text-slate-200">
                      done
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-slate-300">{task.description}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void patchTask(task.id, { status: "pending" });
                      }}
                      className="rounded-full bg-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-900"
                    >
                      Move to Undone
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
