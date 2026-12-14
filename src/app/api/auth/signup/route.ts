import { query, queryOne } from "@/lib/db";
import { createSession, hashPassword, isAdminEmail, isOldEnough } from "@/lib/auth";
import { CITIES } from "@/lib/config";
import { fail, ok, readJson } from "@/lib/http";

const USERNAME_RE = /^[a-z0-9._]{3,24}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  const body = await readJson<{
    username?: string;
    email?: string;
    password?: string;
    dateOfBirth?: string;
    city?: string;
    agree?: boolean;
  }>(req);

  const username = (body.username || "").trim().toLowerCase();
  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  const dob = (body.dateOfBirth || "").trim();
  const city = (body.city || "").trim();

  if (!USERNAME_RE.test(username))
    return fail("Username must be 3–24 characters: letters, numbers, dots or underscores.");
  if (!EMAIL_RE.test(email)) return fail("Enter a valid email address.");
  if (password.length < 8) return fail("Password must be at least 8 characters.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return fail("Enter your date of birth.");
  if (!isOldEnough(dob)) return fail("You must be 18 or older to use Famora.");
  if (!CITIES.includes(city)) return fail("Choose your city.");
  if (!body.agree) return fail("Please accept the community rules.");

  const taken = await queryOne(`SELECT 1 FROM users WHERE username = $1 OR email = $2`, [
    username,
    email,
  ]);
  if (taken) return fail("That username or email is already in use.");

  const hash = await hashPassword(password);
  const user = await queryOne<{ id: number }>(
    `INSERT INTO users (username, email, password_hash, display_name, city, date_of_birth, is_admin)
     VALUES ($1, $2, $3, $1, $4, $5, $6) RETURNING id::int`,
    [username, email, hash, city, dob, isAdminEmail(email)],
  );
  if (!user) return fail("Could not create account.", 500);

  await query(
    `INSERT INTO notifications (user_id, kind, message) VALUES ($1, 'system', $2)`,
    [user.id, "Welcome to Famora! Post your first video. Every post gets a fair chance to be seen."],
  );
  await createSession(user.id);
  return ok({ ok: true });
}
