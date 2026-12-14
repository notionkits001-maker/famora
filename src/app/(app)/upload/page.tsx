"use client";
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { uploadFile } from "@/lib/upload-client";
import { makeThumbnail, shrinkPhoto, shrinkVideo } from "@/lib/shrink";
import {
  MAX_PHOTO_MB,
  MAX_VIDEO_SECONDS,
  MAX_VIDEO_UPLOAD_MB,
  MOMENT_HOURS,
  PHOTO_TYPES,
  VIDEO_TYPES,
} from "@/lib/config";

function videoDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(v.src);
      resolve(v.duration || 0);
    };
    v.onerror = () => resolve(0);
    v.src = URL.createObjectURL(file);
  });
}

type Status = { videosPaused: boolean; photosPaused: boolean; limitReached: boolean };

export default function UploadPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [duration, setDuration] = useState(0);
  const [caption, setCaption] = useState("");
  const [stage, setStage] = useState<"" | "shrinking" | "uploading" | "finishing">("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<Status | null>(null);
  const [result, setResult] = useState<{ id: number; message: string } | null>(null);
  const busy = stage !== "";

  useEffect(() => {
    api<Status>("/api/posts").then(setStatus).catch(() => {});
  }, []);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const isVideo = file ? VIDEO_TYPES.includes(file.type) : false;
  const accept = [...(status?.photosPaused ? [] : PHOTO_TYPES), ...(status?.videosPaused ? [] : VIDEO_TYPES)];

  async function choose(e: React.ChangeEvent<HTMLInputElement>) {
    setError("");
    const f = e.target.files?.[0];
    if (!f) return;
    const photo = PHOTO_TYPES.includes(f.type);
    const video = VIDEO_TYPES.includes(f.type);
    if (!photo && !video) return setError("Choose a JPG, PNG, WEBP photo or an MP4, WEBM, MOV video.");
    if (video && status?.videosPaused) return setError("Video moments are paused for a few days. You can still share photos!");
    const maxMb = photo ? MAX_PHOTO_MB : MAX_VIDEO_UPLOAD_MB;
    if (f.size > maxMb * 1024 * 1024) return setError(`That file is too big. Max ${maxMb} MB.`);
    if (video) setDuration(await videoDuration(f));
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setError("");
    try {
      // 1. Shrink on the phone (free for Famora, faster upload for the user).
      setStage("shrinking");
      setProgress(0);
      let toSend = file;
      let shrunk = false;
      if (isVideo) {
        const r = await shrinkVideo(file, setProgress);
        toSend = r.file;
        shrunk = r.shrunk;
      } else {
        toSend = await shrinkPhoto(file);
      }
      const thumb = await makeThumbnail(toSend, isVideo);
      const sentDuration = isVideo ? Math.min(duration, shrunk ? MAX_VIDEO_SECONDS : duration) : 0;

      // 2. Upload straight to storage.
      setStage("uploading");
      setProgress(0);
      const up = await uploadFile(toSend, "moment", setProgress);

      // 3. Create the moment.
      setStage("finishing");
      const post = await api<{ id: number; message: string }>("/api/posts", {
        key: up.key,
        mediaType: up.mediaType,
        caption,
        durationSeconds: sentDuration,
        shrunk,
        thumb,
      });
      setResult(post);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStage("");
    }
  }

  if (result) {
    return (
      <div className="mx-auto max-w-md p-6 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full brand-gradient text-3xl text-white">✓</div>
        <h1 className="text-2xl font-bold">Moment shared!</h1>
        <p className="mt-2 text-gray-600">{result.message}</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href={`/p/${result.id}`} className="rounded-xl border px-5 py-2.5 font-semibold">View moment</Link>
          <button
            onClick={() => {
              setResult(null);
              setFile(null);
              setPreview("");
              setCaption("");
              setProgress(0);
            }}
            className="rounded-xl brand-gradient px-5 py-2.5 font-semibold text-white"
          >
            Share another
          </button>
        </div>
      </div>
    );
  }

  const stageText =
    stage === "shrinking"
      ? `Getting it ready… ${progress}%`
      : stage === "uploading"
        ? `Uploading ${progress}%…`
        : stage === "finishing"
          ? "Finishing…"
          : "Share moment";

  return (
    <div className="mx-auto max-w-md p-4 md:p-8">
      <h1 className="mb-1 text-2xl font-bold">New moment</h1>
      <p className="mb-6 text-sm text-gray-600">
        Moments are seen by everyone on Famora and disappear after {MOMENT_HOURS} hours.
      </p>

      {status?.limitReached && (
        <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          You&apos;ve shared the most moments allowed today. Come back tomorrow!
        </p>
      )}
      {status?.videosPaused && !status.photosPaused && (
        <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Video moments are paused for a few days while we make room. You can still share photos!
        </p>
      )}
      {status?.photosPaused && (
        <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          New moments are paused for a few days. You can still watch, like and comment!
        </p>
      )}

      <form onSubmit={submit} className="space-y-4">
        {!file ? (
          <label
            className={`flex aspect-[9/16] max-h-[60dvh] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50 text-gray-600 ${
              accept.length && !status?.limitReached ? "cursor-pointer hover:border-violet-400" : "opacity-50"
            }`}
          >
            <span className="text-4xl">📸</span>
            <span className="font-semibold">
              {status?.videosPaused ? "Choose a photo" : "Choose a photo or video"}
            </span>
            <span className="text-xs">Videos: first {MAX_VIDEO_SECONDS}s are kept</span>
            <input
              type="file"
              accept={accept.join(",")}
              onChange={choose}
              className="hidden"
              disabled={!accept.length || status?.limitReached}
            />
          </label>
        ) : (
          <div className="relative mx-auto aspect-[9/16] max-h-[60dvh] overflow-hidden rounded-2xl bg-black">
            {isVideo ? (
              <video src={preview} className="h-full w-full object-contain" controls playsInline />
            ) : (
              <img src={preview} alt="Preview" className="h-full w-full object-contain" />
            )}
            {!busy && (
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  setPreview("");
                }}
                className="absolute right-2 top-2 rounded-full bg-black/60 px-3 py-1 text-sm text-white"
              >
                Change
              </button>
            )}
          </div>
        )}

        {isVideo && duration > MAX_VIDEO_SECONDS + 0.5 && (
          <p className="rounded-lg bg-violet-50 p-3 text-sm text-violet-800">
            This video is {Math.round(duration)} seconds. We&apos;ll keep the first {MAX_VIDEO_SECONDS} seconds.
          </p>
        )}

        <textarea
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          maxLength={2200}
          rows={3}
          placeholder="Write a caption… #hashtags"
          className="w-full rounded-xl border border-gray-300 p-3 outline-none focus:border-violet-500"
        />

        <p className="text-xs text-gray-500">
          By sharing you confirm this follows the <Link href="/rules" className="underline">community rules</Link>. No nudity
          or sexual content — every upload is checked.
        </p>

        {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        {busy && (
          <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200">
            <div className="h-full brand-gradient transition-all" style={{ width: `${progress}%` }} />
          </div>
        )}

        <button
          disabled={!file || busy || status?.limitReached}
          className="w-full rounded-xl brand-gradient py-3 font-semibold text-white disabled:opacity-50"
        >
          {stageText}
        </button>
      </form>
    </div>
  );
}
