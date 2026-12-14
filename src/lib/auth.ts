import "server-only";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { query, queryOne } from "./db";
import { MIN_AGE, SESSION_DAYS } from "./config";

export const SESSION_COOKIE = "famora_session";

export interface User {
  id: number;
  username: string;
  email: string;
  display_name: string;
  bio: string;
  website: string;
  avatar_url: string;
  city: string;
  is_admin: boolean;
  trust_level: "new" | "trusted" | "verified";
  approved_count: number;
  strikes: number;
  banned: boolean;
}

const USER_COLUMNS = `id::int, username, email, display_name, bio, website, avatar_url, city,
  is_admin, trust_level, approved_count, strikes, banned`;

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export function ageFromDob(dob: string): number {
  const birth = new Date(dob + "T00:00:00Z");
  if (Number.isNaN(birth.getTime())) return -1;
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const m = now.getUTCMonth() - birth.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < birth.getUTCDate())) age--;
  return age;
}

export function isOldEnough(dob: string) {
  return ageFromDob(dob) >= MIN_AGE;
}

export function isAdminEmail(email: string) {
  return (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());
}

export async function createSession(userId: number) {
  const token = crypto.randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await query(`INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3)`, [
    token,
    userId,
    expires.toISOString(),
  ]);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await query(`DELETE FROM sessions WHERE token = $1`, [token]);
  store.delete(SESSION_COOKIE);
}

/** The logged-in user, or null. Banned users are treated as logged out. */
export async function getCurrentUser(): Promise<User | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const user = await queryOne<User>(
    `SELECT u.id::int AS id, u.username, u.email, u.display_name, u.bio, u.website, u.avatar_url,
            u.city, u.is_admin, u.trust_level, u.approved_count, u.strikes, u.banned
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = $1 AND s.expires_at > NOW()`,
    [token],
  );
  if (!user || user.banned) return null;
  return user;
}

export async function getUserById(id: number) {
  return queryOne<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
}
