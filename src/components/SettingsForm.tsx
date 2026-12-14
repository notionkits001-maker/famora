"use client";
/* eslint-disable @next/next/no-img-element */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, uploadWithProgress } from "@/lib/client";
import { MAX_PHOTO_MB, PHOTO_TYPES } from "@/lib/config";
import Avatar from "./Avatar";

const input = "w-full rounded-xl border border-gray-300 px-4 py-2.5 outline-none focus:border-violet-500";

export default function SettingsForm(props: {
  username: string;
  avatarUrl: string;
  avatarPending: boolean;
  displayName: string;
  bio: string;
  website: string;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(props.displayName);
  const [bio, setBio] = useState(props.bio);
  const [website, setWebsite] = useState(props.website);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function choose(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!PHOTO_TYPES.includes(f.type)) return setError("Choose a JPG, PNG or WEBP photo.");
    if (f.size > MAX_PHOTO_MB * 1024 * 1024) return setError(`Max ${MAX_PHOTO_MB} MB.`);
    setError("");
    setPhoto(f);
    setPreview(URL.createObjectURL(f));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMsg("");
    try {
      let avatarKey: string | undefined;
      if (photo) {
        const start = await api<{ key: string; upload: { url: string; headers: Record<string, string> } }>(
          "/api/upload/start",
          { contentType: photo.type, size: photo.size },
        );
        await uploadWithProgress(start.upload.url, photo, start.upload.headers, () => {});
        avatarKey = start.key;
      }
      const r = await api<{ avatarPending: boolean }>("/api/profile", { displayName, bio, website, avatarKey });
      setMsg(r.avatarPending ? "Saved! Your new photo will appear once it passes the safety check." : "Saved!");
      setPhoto(null);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="flex items-center gap-4">
        {preview ? (
          <img src={preview} alt="New photo" className="h-20 w-20 rounded-full object-cover" />
        ) : (
          <Avatar url={props.avatarUrl} name={props.username} size={80} />
        )}
        <div>
          <p className="font-semibold">{props.username}</p>
          <label className="cursor-pointer text-sm font-semibold text-violet-600">
            Change photo
            <input type="file" accept={PHOTO_TYPES.join(",")} onChange={choose} className="hidden" />
          </label>
          {props.avatarPending && !photo && <p className="text-xs text-amber-700">Your new photo is being checked.</p>}
        </div>
      </div>

      <label className="block text-sm font-semibold">
        Name
        <input className={`${input} mt-1 font-normal`} value={displayName} maxLength={50} onChange={(e) => setDisplayName(e.target.value)} />
      </label>
      <label className="block text-sm font-semibold">
        Bio
        <textarea className={`${input} mt-1 font-normal`} rows={3} value={bio} maxLength={150} onChange={(e) => setBio(e.target.value)} />
        <span className="text-xs font-normal text-gray-400">{bio.length}/150</span>
      </label>
      <label className="block text-sm font-semibold">
        Website
        <input className={`${input} mt-1 font-normal`} value={website} placeholder="yourlink.com" onChange={(e) => setWebsite(e.target.value)} />
      </label>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {msg && <p className="text-sm text-green-700">{msg}</p>}
      <button disabled={busy} className="w-full rounded-xl brand-gradient py-3 font-semibold text-white disabled:opacity-60">
        {busy ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
