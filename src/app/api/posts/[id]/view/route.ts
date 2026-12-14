import { recordView } from "@/lib/feed";
import { fail, ok, readJson, requireUser, toId } from "@/lib/http";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const id = toId((await ctx.params).id);
  if (!id) return fail("Bad post id.");
  const { completed } = await readJson<{ completed?: boolean }>(req);
  await recordView(id, user.id, Boolean(completed));
  return ok();
}
