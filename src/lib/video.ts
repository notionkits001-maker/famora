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
): Promise<{ key: string; trimmed: boolean; seconds: number; size?: number }> {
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
    const stored = await uploadFromFile(newMediaKey(userId, contentType), output, contentType);
    await deleteStored(key); // don't pay to store the long original
    return { key: stored, trimmed: true, seconds, size: fs.statSync(output).size };
  } catch (err) {
    console.error("[famora] video check failed, keeping original:", (err as Error).message);
    return { key, trimmed: false, seconds: 0 };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Small JPG frames for the AI safety check.
 * Photo -> 1 image. Video -> 5 frames spread across the clip.
 * Images are resized to at most 1024px wide to keep the check cheap.
 */
export async function framesForCheck(key: string, mediaType: "photo" | "video"): Promise<Buffer[]> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "famora-check-"));
  const input = path.join(tmp, `in${path.extname(key) || ".bin"}`);
  try {
    await downloadToFile(key, input);
    const scale = "scale='min(1024,iw)':-2";
    const times: number[] = [];
    if (mediaType === "video") {
      const seconds = Math.min((await videoSeconds(input)) || 1, MAX_VIDEO_SECONDS);
      for (let i = 0; i < 5; i++) times.push((seconds * (i + 0.5)) / 5);
    }
    const frames: Buffer[] = [];
    const jobs = mediaType === "video" ? times : [null];
    for (let i = 0; i < jobs.length; i++) {
      const out = path.join(tmp, `f${i}.jpg`);
      const t = jobs[i];
      await run([
        "-hide_banner", "-y",
        ...(t !== null ? ["-ss", t.toFixed(2)] : []),
        "-i", input, "-frames:v", "1", "-vf", scale, "-q:v", "4", out,
      ]);
      if (fs.existsSync(out) && fs.statSync(out).size > 0) frames.push(fs.readFileSync(out));
    }
    return frames;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
