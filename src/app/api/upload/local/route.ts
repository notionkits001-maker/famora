import fs from "node:fs";
import path from "node:path";
import { LOCAL_DIR, isSafeKey, usingR2 } from "@/lib/storage";
import { MAX_VIDEO_UPLOAD_MB } from "@/lib/config";
import { fail, ok, requireUser } from "@/lib/http";

// Local testing only: receives the file when Cloudflare R2 isn't configured.
export async function PUT(req: Request) {
  if (usingR2()) return fail("Local uploads are off when R2 is configured.", 404);
  const user = await requireUser();
  if (user instanceof Response) return user;

  const key = new URL(req.url).searchParams.get("key") || "";
  if (!isSafeKey(key) || !key.startsWith(`u${user.id}/`)) return fail("Bad upload key.");

  const data = Buffer.from(await req.arrayBuffer());
  if (data.length === 0) return fail("Empty file.");
  if (data.length > MAX_VIDEO_UPLOAD_MB * 1024 * 1024) return fail("File too large.");

  const file = path.join(LOCAL_DIR, key);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  return ok();
}
