import { Loader, TextureLoader, type Texture } from 'three';

import { unpackArt, type ArtPack } from './pack';

declare const __ART_PACKS__: ArtPack[];
const packs = typeof __ART_PACKS__ === 'undefined' ? [] : __ART_PACKS__;
const sources = new Map<string, ArtPack>();
const transfers = new Map<ArtPack, Promise<Map<string, ArrayBuffer>>>();
const base = import.meta.env?.BASE_URL ?? '/';
for (const p of packs) for (const [key] of p.members) sources.set(base + key, p);

let observer: ((ratio: number) => void) | undefined;
let total = 0,
  done = 0;

/** Only initial transfers feed the title loading bar. A change of quality
 * later in the session fetches just the missing group in the background. */
export function trackArt(fn?: (ratio: number) => void) {
  observer = fn;
}

async function transfer(pack: ArtPack) {
  total += pack.bytes;
  let high = 0;
  const progress = (received: number) => {
    // An interrupted request may start over. Count its bytes only once.
    if (received <= high) return;
    done += received - high;
    high = received;
    observer?.(done / total);
  };
  try {
    return await download(pack, progress, false);
  } catch (error) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw error;
    // A partial or stale response must not become a permanent cached miss.
    await new Promise<void>(resolve => setTimeout(resolve, 300));
    return download(pack, progress, true);
  }
}

async function download(pack: ArtPack, progress: (bytes: number) => void, retry: boolean) {
  // Time out a connection that stopped making progress. A long download
  // on a slow but active connection is allowed to finish.
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const watch = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), 25000);
  };
  watch();
  try {
    const res = await fetch(base + pack.file, { signal: controller.signal, cache: retry ? 'reload' : 'default' });
    if (!res.ok) throw Error('The artwork could not be downloaded');
    if (!res.body) {
      const bytes = new Uint8Array(await res.arrayBuffer());
      progress(bytes.length);
      return unpackArt(pack, bytes);
    }
    const stream = res.body.getReader();
    const data = new Uint8Array(pack.bytes);
    let at = 0;
    try {
      while (true) {
        const result = await stream.read();
        if (result.done) break;
        const part = result.value;
        if (at + part.length > data.length) throw Error('Archive length mismatch');
        data.set(part, at);
        at += part.length;
        progress(at);
        if (part.length) watch();
      }
    } finally {
      stream.releaseLock();
    }
    return unpackArt(pack, data.subarray(0, at));
  } finally {
    clearTimeout(timer!);
  }
}

export async function artBuffer(url: string): Promise<ArrayBuffer> {
  const pack = sources.get(url);
  if (!pack) {
    if (packs.length) throw Error('Missing artwork in the release manifest');
    const file = await fetch(url);
    if (!file.ok) throw Error('Could not load artwork');
    return file.arrayBuffer();
  }
  let task = transfers.get(pack);
  if (!task) {
    task = transfer(pack);
    transfers.set(pack, task);
    task.catch(() => transfers.delete(pack));
  }
  const group = await task;
  const bytes = group.get(url.slice(base.length));
  if (!bytes) throw Error('Missing scene member');
  return bytes;
}

const raw = new TextureLoader();

/** Send original WebPs through the same browser image decoder as the loose
 * files. Blob references live only for the duration of a single decode. */
export class ArtSampler extends Loader<Texture> {
  load(
    url: string,
    onLoad: (texture: Texture) => void,
    progress?: (e: ProgressEvent) => void,
    onError?: (e: unknown) => void
  ) {
    if (!packs.length) {
      raw.load(url, onLoad, progress, onError);
      return;
    }
    this.decode(url).then(onLoad, onError ?? (() => {}));
  }

  private async decode(url: string) {
    const data = await artBuffer(url);
    const uri = URL.createObjectURL(new Blob([data], { type: 'image/webp' }));
    try {
      return await raw.loadAsync(uri);
    } finally {
      URL.revokeObjectURL(uri);
    }
  }
}
