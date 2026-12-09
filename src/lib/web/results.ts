// Sub20 Lite's finished videos for this visit, by made-up path
// (`result-ID/name.mp4`): the file in memory or on disk (`store.ts`), the
// object URL the stage plays it from, and how to delete it from disk.
// `forget` lets one go once the window no longer shows it, so compressing a
// clip again and again doesn't pile copies up until the tab closes.

export class Results {
  #blobs = new Map<string, Blob>();
  #drops = new Map<string, () => Promise<void>>();
  #urls = new Map<string, string>();

  /** Keeps a result; `drop` deletes its file from disk, if it is there. */
  keep(path: string, blob: Blob, drop: () => Promise<void>) {
    this.#blobs.set(path, blob);
    this.#drops.set(path, drop);
  }

  has(path: string): boolean {
    return this.#blobs.has(path);
  }

  blob(path: string): Blob | undefined {
    return this.#blobs.get(path);
  }

  /** The object URL for a kept result, made once and reused. */
  url(path: string): string {
    let url = this.#urls.get(path);
    if (!url) {
      const blob = this.#blobs.get(path);
      if (!blob) throw new Error("That video isn't open any more. Compress it again.");
      url = URL.createObjectURL(blob);
      this.#urls.set(path, url);
    }
    return url;
  }

  /** Moves a result to a new path, keeping its file and URL. */
  rename(path: string, to: string) {
    if (to === path) return; // "clip.mp4" typed for clip.mp4: moving it onto itself would drop its URL and file.
    const blob = this.#blobs.get(path);
    if (!blob) throw new Error("That video isn't open any more. Compress it again.");
    this.#blobs.delete(path);
    this.#blobs.set(to, blob);
    for (const map of [this.#drops, this.#urls] as Map<string, unknown>[]) {
      if (map.has(path)) {
        map.set(to, map.get(path));
        map.delete(path);
      }
    }
  }

  /** Lets a result go: out of memory, its URL revoked, its file deleted from disk. */
  async forget(path: string) {
    const url = this.#urls.get(path);
    if (url) URL.revokeObjectURL(url);
    const drop = this.#drops.get(path);
    this.#blobs.delete(path);
    this.#drops.delete(path);
    this.#urls.delete(path);
    await drop?.();
  }
}
