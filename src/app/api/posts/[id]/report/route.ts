import { reportPost } from "@/lib/feed";
import { fail, ok, readJson, requireUser, toId } from "@/lib/http";

const REASONS = ["Sexual content", "Nudity", "Violence", "Hate or harassment", "Spam or scam", "Someone under 18", "Other"];

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const id = toId((await ctx.params).id);
  if (!id) return fail("Bad post id.");
  const { reason } = await readJson<{ reason?: string }>(req);
  if (!reason || !REASONS.includes(reason)) return fail("Choose a reason.");
  const result = await reportPost(id, user.id, reason);
  return ok(result);
}
