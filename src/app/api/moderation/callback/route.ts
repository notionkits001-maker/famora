import { applyAiDecision, verifyCallbackToken, type AiDecision } from "@/lib/moderation";
import { fail, ok, readJson } from "@/lib/http";

/**
 * Grok Bot calls this after checking an upload.
 * Body: { "postId": 123, "callbackToken": "...", "decision": "SAFE" | "UNSAFE" | "UNSURE", "reason": "..." }
 */
export async function POST(req: Request) {
  const body = await readJson<{
    postId?: number | string;
    callbackToken?: string;
    decision?: string;
    reason?: string;
  }>(req);

  const postId = Number(body.postId);
  if (!Number.isInteger(postId) || postId <= 0) return fail("Missing postId.");
  if (!verifyCallbackToken(postId, body.callbackToken || "")) return fail("Invalid token.", 403);

  const raw = String(body.decision || "").toUpperCase();
  // Anything unexpected is treated as UNSURE, so a human looks at it.
  const decision: AiDecision = raw === "SAFE" || raw === "UNSAFE" ? raw : "UNSURE";
  const reason = String(body.reason || "").slice(0, 300) || "no reason given";

  await applyAiDecision(postId, decision, reason);
  return ok({ ok: true, applied: decision });
}
