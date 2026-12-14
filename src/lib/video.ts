import "server-only";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MAX_VIDEO_SECONDS } from "./config";
import { deleteStored, downloadToFile, newMediaKey, uploadFromFile } from "./storage";

/**
 * Cuts long videos down to the first MAX_VIDEO_SECONDS.
 * Uses the ffmpeg that comes with the project (ffmpeg-static), or FFMPEG_PATH if you set one.
 * The cut is a fast copy (no re-encoding), so it takes about a second.
 */

function ffmpegBin(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const p = require("ffmpeg-static") as string | null;
    if (p && fs.existsSync(p)) return p;
  } catch {
    /* fall through */
  }
  return "ffmpeg";
}

function run(args: string[]): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve) => {
    execFile(ffmpegBin(), args, { timeout: 120_000, maxBuffer: 10 * 1024 * 1024 }, (err, _stdout, stderr) => {
      const code = err ? (typeof (err as { code?: unknown }).code === "number" ? (err as { code: number }).code : 1) : 0;
      resolve({ code, stderr: String(stderr) });
    });
  });
}

/** Video length in seconds (0 if it can't be read). */
export async function videoSeconds(file: string): Promise<number> {
  const { stderr } = await run(["-hide_banner", "-i", file]);
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

/**
 * Check an uploaded video and cut it to 30 seconds if it's longer.
 * Returns the storage key to use for the post. If anything goes wrong, the original is kept
 * (the player still stops at 30 seconds).
 */
export async function prepareVideo(
  key: string,
  userId: number,
): Promise<{ key: string; trimmed: boolean; seconds: number }> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "famora-"));
  const ext = path.extname(key) || ".mp4";
  const input = path.join(tmp, `in${ext}`);
  try {
    await downloadToFile(key, input);
    const seconds = await videoSeconds(input);
    if (!seconds || seconds <= MAX_VIDEO_SECONDS + 0.5) return { key, trimmed: false, seconds };

    const webm = ext === ".webm";
    const output = path.join(tmp, webm ? "out.webm" : "out.mp4");
    const { code, stderr } = await run([
      "-hide_banner", "-y", "-i", input,
      "-t", String(MAX_VIDEO_SECONDS),
      "-map", "0:v:0", "-map", "0:a:0?",
      "-c", "copy",
      ...(webm ? [] : ["-movflags", "+faststart"]),
      output,
    ]);
    if (code !== 0 || !fs.existsSync(output) || fs.statSync(output).size === 0) {
      console.error("[famora] could not cut video, keeping original:", stderr.split("\n").slice(-3).join(" "));
      return { key, trimmed: false, seconds };
    }

    const contentType = webm ? "video/webm" : "video/mp4";
    const newKey = newMediaKey(userId, contentType);
    await uploadFromFile(newKey, output, contentType);
    await deleteStored(key); // don't pay to store the long original
    return { key: newKey, trimmed: true, seconds };
  } catch (err) {
    console.error("[famora] video check failed, keeping original:", (err as Error).message);
    return { key, trimmed: false, seconds: 0 };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
