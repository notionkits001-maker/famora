import "server-only";
import { NextResponse } from "next/server";
import { getCurrentUser, type User } from "./auth";

export function ok(data: unknown = { ok: true }, status = 200) {
  return NextResponse.json(data, { status });
}

export function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** Use in API routes: returns the user, or a 401 response to send back. */
export async function requireUser(): Promise<User | NextResponse> {
  const user = await getCurrentUser();
  if (!user) return fail("Please log in first.", 401);
  return user;
}

export async function requireAdmin(): Promise<User | NextResponse> {
  const user = await getCurrentUser();
  if (!user) return fail("Please log in first.", 401);
  if (!user.is_admin) return fail("Admins only.", 403);
  return user;
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

export function toId(value: string | undefined): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}
