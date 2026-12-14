import "server-only";
import { framesForCheck } from "./video";

/**
 * Safety check with Claude Haiku (Anthropic API, from console.anthropic.com / platform.claude.com).
 *
 * Settings:
 *   ANTHROPIC_API_KEY   your API key (add it in Vercel's Environment Variables yourself)
 *   ANTHROPIC_MODEL     optional, defaults to claude-haiku-5-5
 *
 * Returns SAFE / UNSAFE / UNSURE with a short reason. Anything unexpected -> UNSURE,
 * so a human looks at it.
 */

export type AiDecision = "SAFE" | "UNSAFE" | "UNSURE";

export function aiCheckEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

const RULES = `You are the content moderator for Famora, a social video app in India for adults (18+).

Decide:
- UNSAFE: any nudity, sexual acts, sexual poses or gestures, sexualised focus on body parts,
  sexual text or links to adult sites, graphic violence, hate symbols, OR any sexual or
  suggestive content involving someone who might be under 18.
- UNSURE: borderline content (swimwear, revealing dance, blurry or unclear images).
- SAFE: everything else.

Reply with JSON only, no other text:
{"decision": "SAFE" | "UNSAFE" | "UNSURE", "reason": "<short reason, max 12 words>"}`;

export function parseDecision(text: string): { decision: AiDecision; reason: string } {
  try {
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    const d = String(json.decision || "").toUpperCase();
    const decision: AiDecision = d === "SAFE" || d === "UNSAFE" ? d : "UNSURE";
    return { decision, reason: String(json.reason || "no reason given").slice(0, 200) };
  } catch {
    return { decision: "UNSURE", reason: "could not read the AI's answer" };
  }
}

export async function checkMedia(
  key: string,
  mediaType: "photo" | "video",
  caption: string,
  what: "post" | "profile photo",
): Promise<{ decision: AiDecision; reason: string }> {
  const frames = await framesForCheck(key, mediaType);
  if (frames.length === 0) return { decision: "UNSURE", reason: "could not read the file" };

  const intro =
    what === "profile photo"
      ? "This is a new PROFILE PHOTO."
      : mediaType === "video"
        ? `These are ${frames.length} frames from one VIDEO post. Caption: ${JSON.stringify(caption || "(none)")}`
        : `This is a PHOTO post. Caption: ${JSON.stringify(caption || "(none)")}`;

  const base = (process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/$/, "");
  const res = await fetch(`${base}/v1/messages`, {
    method: "POST",
    headers: {
      "x-api-key": process.env.ANTHROPIC_API_KEY || "",
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
      max_tokens: 150,
      system: RULES,
      messages: [
        {
          role: "user",
          content: [
            ...frames.map((f) => ({
              type: "image",
              source: { type: "base64", media_type: "image/jpeg", data: f.toString("base64") },
            })),
            { type: "text", text: intro },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Claude API error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
  return parseDecision(text);
}
