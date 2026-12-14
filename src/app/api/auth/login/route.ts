import { queryOne } from "@/lib/db";
import { createSession, verifyPassword } from "@/lib/auth";
import { fail, ok, readJson } from "@/lib/http";

export async function POST(req: Request) {
  const body = await readJson<{ login?: string; password?: string }>(req);
  const login = (body.login || "").trim().toLowerCase();
  const password = body.password || "";
  if (!login || !password) return fail("Enter your username or email and password.");

  const user = await queryOne<{ id: number; password_hash: string; banned: boolean }>(
    `SELECT id::int, password_hash, banned FROM users WHERE username = $1 OR email = $1`,
    [login],
  );
  // Same message for wrong user or wrong password, so nobody can guess accounts.
  if (!user || !(await verifyPassword(password, user.password_hash)))
    return fail("Wrong username/email or password.", 401);
  if (user.banned) return fail("This account has been banned for breaking the community rules.", 403);

  await createSession(user.id);
  return ok();
}
