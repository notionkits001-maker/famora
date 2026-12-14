import { applyAvatarDecision, verifyAvatarToken, type AiDecision } from "@/lib/moderation";
import { fail, ok, readJson } from "@/lib/http";

/**
 * Grok Bot calls this after checking a new profile photo.
 * Body: { "userId": 12, "photoId": "...", "callbackToken": "...", "decision": "SAFE" | "UNSAFE" | "UNSURE", "reason": "..." }
 */
export async function POST(req: Request) {
  const body = await readJson<{
    userId?: number | string;
    photoId?: string;
    callbackToken?: string;
    decision?: string;
    reason?: string;
  }>(req);

  const userId = Number(body.userId);
  const photoId = String(body.photoId || "");
  if (!Number.isInteger(userId) || userId <= 0 || !photoId) return fail("Missing userId or photoId.");
  if (!verifyAvatarToken(userId, photoId, body.callbackToken || "")) return fail("Invalid token.", 403);

  const raw = String(body.decision || "").toUpperCase();
  const decision: AiDecision = raw === "SAFE" || raw === "UNSAFE" ? raw : "UNSURE";
  const reason = String(body.reason || "").slice(0, 300) || "no reason given";

  await applyAvatarDecision(userId, photoId, decision, reason);
  return ok({ ok: true, applied: decision });
}
