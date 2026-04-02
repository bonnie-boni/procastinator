import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { z } from "zod";
import {
  getUserPreferences,
  setUserNotificationPreferences,
} from "@/app/_lib/store";

const PrefsSchema = z.object({
  morningTime: z.string(),
  afternoonTime: z.string(),
});

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const prefs = await getUserPreferences(session.user.email);
  return NextResponse.json({ preferences: prefs ?? null });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const json = await req.json();
  const parsed = PrefsSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const prefs = await setUserNotificationPreferences(
    session.user.email,
    parsed.data,
  );
  return NextResponse.json({ preferences: { notification: prefs } });
}
