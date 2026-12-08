import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { adapters } from "@/adapters";
import { hookSecretOk } from "@/adapters/zapier/verify";
import { HOOKS, receiveHook, type Hook } from "@/lib/zapierHooks";

// Zaps post here (see docs/ZAPS.md and src/lib/zapierHooks.ts).
export async function POST(req: Request, { params }: { params: Promise<{ hook: string }> }) {
  const { hook } = await params;
  if (!(HOOKS as readonly string[]).includes(hook)) return NextResponse.json({ ok: false, error: "Unknown hook." }, { status: 404 });
  if (!hookSecretOk(req.headers.get("x-hook-secret"))) return NextResponse.json({ ok: false, error: "Bad secret." }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "Send JSON." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ ok: false, error: "Send a JSON object." }, { status: 400 });
  const r = await receiveHook(await getDb(), adapters(), hook as Hook, body);
  const { status, ...out } = r;
  return NextResponse.json(out, { status });
}
