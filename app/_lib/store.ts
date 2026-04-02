import { promises as fs } from "fs";
import path from "path";

export type Priority = "low" | "medium" | "high";

export type TaskStatus = "pending" | "done";

export type Task = {
  id: string;
  userEmail: string;
  title: string;
  description: string;
  dueDate: string; // ISO date
  priority: Priority;
  tags: string[];
  estimatedMinutes: number | null;
  links: string[];
  attachments: { id: string; name: string; url: string }[];
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
};

export type NotificationPreferences = {
  morningTime: string; // e.g. "08:30"
  afternoonTime: string; // e.g. "16:00"
};

type UserPreferences = {
  notification?: NotificationPreferences;
};

type DatabaseShape = {
  tasks: Task[];
  users: Record<string, UserPreferences>;
};

const DATA_DIR = path.join(process.cwd(), "var", "data");
const DATA_FILE = path.join(DATA_DIR, "db.json");

async function ensureFile(): Promise<void> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.access(DATA_FILE);
  } catch {
    const empty: DatabaseShape = { tasks: [], users: {} };
    await fs.writeFile(DATA_FILE, JSON.stringify(empty, null, 2), "utf8");
  }
}

async function readDb(): Promise<DatabaseShape> {
  await ensureFile();
  const raw = await fs.readFile(DATA_FILE, "utf8");
  try {
    const parsed = JSON.parse(raw) as DatabaseShape;
    if (!parsed.tasks || !parsed.users) {
      return { tasks: [], users: {} };
    }
    return parsed;
  } catch {
    return { tasks: [], users: {} };
  }
}

async function writeDb(db: DatabaseShape): Promise<void> {
  await fs.writeFile(DATA_FILE, JSON.stringify(db, null, 2), "utf8");
}

export async function listTasks(userEmail: string): Promise<Task[]> {
  const db = await readDb();
  return db.tasks.filter((t) => t.userEmail === userEmail);
}

export async function createTask(
  userEmail: string,
  input: Omit<
    Task,
    | "id"
    | "userEmail"
    | "status"
    | "createdAt"
    | "updatedAt"
  >,
): Promise<Task> {
  const db = await readDb();
  const now = new Date().toISOString();
  const task: Task = {
    ...input,
    id: crypto.randomUUID(),
    userEmail,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };
  db.tasks.push(task);
  await writeDb(db);
  return task;
}

export async function updateTask(
  userEmail: string,
  id: string,
  patch: Partial<Omit<Task, "id" | "userEmail" | "createdAt">>,
): Promise<Task | null> {
  const db = await readDb();
  const index = db.tasks.findIndex((t) => t.id === id && t.userEmail === userEmail);
  if (index === -1) return null;
  const existing = db.tasks[index];
  const updated: Task = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  db.tasks[index] = updated;
  await writeDb(db);
  return updated;
}

export async function deleteTask(userEmail: string, id: string): Promise<boolean> {
  const db = await readDb();
  const before = db.tasks.length;
  db.tasks = db.tasks.filter((t) => !(t.id === id && t.userEmail === userEmail));
  if (db.tasks.length === before) return false;
  await writeDb(db);
  return true;
}

export async function getUserPreferences(
  userEmail: string,
): Promise<UserPreferences | null> {
  const db = await readDb();
  return db.users[userEmail] ?? null;
}

export async function setUserNotificationPreferences(
  userEmail: string,
  prefs: NotificationPreferences,
): Promise<NotificationPreferences> {
  const db = await readDb();
  const existing = db.users[userEmail] ?? {};
  db.users[userEmail] = { ...existing, notification: prefs };
  await writeDb(db);
  return prefs;
}
