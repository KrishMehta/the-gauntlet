import { Loader, type Texture } from 'three';

import { ArtSampler } from './art';

/** Widths of prefiltered Low maps. tools/compact.mjs reads this same list. */
export const lowWidths: Record<string, number> = {
  'materials/cobble': 512,
  'materials/fault': 512,
  'materials/granite': 512,
  'materials/grass': 512,
  'materials/grit': 512,
  'materials/outcrop': 512,
  'materials/schist': 512,
  'materials/stone': 512,
  'materials/strata': 1024,
  'world/cirrus': 2048
};

function lowPath(url: string) {
  return url.replace(/((?:materials|world)\/\w+)(-n)?\.webp$/, (file, key, suffix) =>
    lowWidths[key] ? key + (suffix ?? '') + '-low.webp' : file
  );
}

type Entry = { texture: Texture; low: boolean; pending: boolean };

/** Keep texture identities stable across changes. Many meshes, uniforms and
 * cloned materials point to each of these textures. */
export class TieredTextures extends Loader<Texture> {
  private readonly sampler = new ArtSampler();
  private readonly requests = new Map<string, Promise<Texture>>();
  private readonly entries = new Map<string, Entry>();
  private low: boolean;

  constructor(
    quality: number,
    private readonly compact = lowPath,
    private readonly shareLow = false
  ) {
    super();
    this.low = quality === 0;
  }

  private async read(url: string, low: boolean) {
    const file = low ? this.compact(url) : url;
    // A cadet always uses the small leather atlas. On Low the hero shares
    // its image and GPU storage, but can later upgrade independently.
    if (this.shareLow && file !== url) return (await this.loadAsync(file)).clone();
    return this.sampler.loadAsync(file);
  }

  load(
    url: string,
    onLoad: (map: Texture) => void,
    _progress?: (e: ProgressEvent) => void,
    onError?: (e: unknown) => void
  ) {
    let request = this.requests.get(url);
    if (!request) {
      const low = this.low;
      request = this.read(url, low).then(texture => {
        if (this.compact(url) !== url) {
          const entry = { texture, low, pending: false };
          this.entries.set(url, entry);
          this.sync(entry, url);
        }
        return texture;
      });
      this.requests.set(url, request);
      request.catch(() => this.requests.delete(url));
    }
    request.then(onLoad, onError);
  }

  private sync(entry: Entry, url: string) {
    if (entry.low === this.low || entry.pending) return;
    const low = this.low;
    entry.pending = true;
    this.read(url, low).then(
      next => {
        entry.pending = false;
        // There are only two sizes. Ignore results for a superseded setting.
        if (low !== this.low || !this.entries.has(url)) return;
        entry.texture.dispose();
        entry.texture.source = next.source;
        entry.texture.needsUpdate = true;
        entry.low = low;
      },
      () => {
        // Keep the previous image if a connection drops during a live switch.
        entry.pending = false;
      }
    );
  }

  setQuality(quality: number) {
    this.low = quality === 0;
    this.entries.forEach((entry, url) => this.sync(entry, url));
  }

  dispose() {
    this.entries.clear();
    this.requests.clear();
  }
}
