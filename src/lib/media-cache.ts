"use client";

/**
 * Phone-side copy of every moment a person has watched.
 *
 * The first time a moment is watched it is downloaded once and kept on the phone (browser Cache Storage).
 * Watching it again — scrolling back, reopening the app, opening it from a profile — plays the copy on the
 * phone, so it does NOT use Famora's free data transfer again.
 * Copies are deleted after ~26 hours (the moment has ended by then), and the phone never keeps more than
 * MAX_ITEMS / MAX_BYTES, oldest first.
 *
 * If anything fails (old browser, private mode, storage full), it simply plays from the internet as before.
 */

const CACHE = "famora-moments-v1";
const INDEX_KEY = "famora-moments-index";
const KEEP_MS = 26 * 3600 * 1000;
const MAX_ITEMS = 80;
const MAX_BYTES = 400 * 1024 * 1024;

type Entry = { at: number; size: number };
type Index = Record<string, Entry>;

const inFlight = new Map<string, Promise<string>>();
const objectUrls = new Map<string, { url: string; users: number }>();

function readIndex(): Index {
  try {
    return JSON.parse(localStorage.getItem(INDEX_KEY) || "{}") as Index;
  } catch {
    return {};
  }
}

function writeIndex(index: Index) {
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(index));
  } catch {
    /* storage full or blocked: ignore */
  }
}

function supported() {
  return typeof window !== "undefined" && "caches" in window && window.isSecureContext;
}

/** Remove old copies and keep the total under the limits. */
async function tidy(cache: Cache, index: Index) {
  const now = Date.now();
  const urls = Object.keys(index).sort((a, b) => index[a].at - index[b].at); // oldest first
  let total = urls.reduce((n, u) => n + index[u].size, 0);
  let count = urls.length;
  for (const u of urls) {
    const tooOld = now - index[u].at > KEEP_MS;
    if (!tooOld && count <= MAX_ITEMS && total <= MAX_BYTES) continue;
    if (objectUrls.has(u)) continue; // playing right now
    await cache.delete(u).catch(() => {});
    total -= index[u].size;
    count -= 1;
    delete index[u];
  }
  writeIndex(index);
}

let tidied = false;

async function load(url: string): Promise<string> {
  if (!supported()) return url;
  try {
    const cache = await caches.open(CACHE);
    const index = readIndex();
    if (!tidied) {
      tidied = true;
      await tidy(cache, index);
    }

    let res = await cache.match(url);
    if (!res) {
      // First watch: download the whole file once and keep it.
      const net = await fetch(url, { mode: "cors", credentials: "same-origin" });
      if (!net.ok) return url;
      await cache.put(url, net.clone());
      const size = Number(net.headers.get("content-length") || 0);
      index[url] = { at: Date.now(), size };
      writeIndex(index);
      tidy(cache, index).catch(() => {});
      res = net;
    }
    const blob = await res.blob();
    if (!index[url]?.size && blob.size) {
      index[url] = { at: index[url]?.at || Date.now(), size: blob.size };
      writeIndex(index);
    }
    return URL.createObjectURL(blob);
  } catch {
    return url; // fall back to the normal internet address
  }
}

/** Get a playable address for a moment's file: a copy on the phone when possible. */
export async function getMomentFile(url: string): Promise<string> {
  const held = objectUrls.get(url);
  if (held) {
    held.users += 1;
    return held.url;
  }
  let p = inFlight.get(url);
  if (!p) {
    p = load(url);
    inFlight.set(url, p);
  }
  const result = await p;
  inFlight.delete(url);
  if (result === url) return url;
  const again = objectUrls.get(url);
  if (again) {
    URL.revokeObjectURL(result);
    again.users += 1;
    return again.url;
  }
  objectUrls.set(url, { url: result, users: 1 });
  return result;
}

/** Free the memory when the moment scrolls far away (the copy stays on the phone). */
export function releaseMomentFile(url: string) {
  const held = objectUrls.get(url);
  if (!held) return;
  held.users -= 1;
  if (held.users <= 0) {
    URL.revokeObjectURL(held.url);
    objectUrls.delete(url);
  }
}
