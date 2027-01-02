/// <reference lib="dom.asynciterable" />
// Where Sub20 Lite keeps large results: the origin private file system, a
// folder of the browser's own on this device, invisible to the user. A
// 500 MB or 1 GB result held in memory can take a phone's tab down; written
// here it costs disk, and its `File` is read from disk when it is played,
// downloaded or shared. Small results stay in memory, where the MP4's index
// can go at the front for players that start before the file has arrived.

/** Results expected to be at least this large are written to disk. */
export const DISK_FROM_BYTES = 64 * 1024 * 1024;

/** Holds a folder for each visit, named by its id. */
const VISITS = "visits";
/** Where every visit's results went before, side by side (up to 0.9.8). */
const OLD_FOLDER = "results";

const lockOf = (id: string) => `sub20-visit-${id}`;

let visit: Promise<string> | undefined;

/** This visit's id, its Web Lock held until the page goes, however it goes. Fails where there are no Web Locks. */
const holdVisit = () => (visit ??= new Promise((held, refused) => {
  const id = crypto.randomUUID();
  navigator.locks.request(lockOf(id), () => {
    held(id);
    return new Promise(() => {});
  }).catch(refused);
}));

/**
 * This visit's results folder, or `null` where the browser can't write files
 * there (older Safari) or can't lock it against other tabs: results then stay in memory.
 */
export async function resultsFolder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    // Safari had the folder before it had `createWritable`, which the encoder needs.
    if (!("createWritable" in FileSystemFileHandle.prototype)) return null;
    const root = await navigator.storage.getDirectory();
    // Locked before the folder exists, so no tab ever finds it unlocked.
    const id = await holdVisit();
    const visits = await root.getDirectoryHandle(VISITS, { create: true });
    return await visits.getDirectoryHandle(id, { create: true });
  } catch {
    return null;
  }
}

/** A new file in the results folder, open for writing; `drop` deletes it. */
export async function newResult(folder: FileSystemDirectoryHandle) {
  const name = `${crypto.randomUUID()}.mp4`;
  const handle = await folder.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  return {
    writable,
    read: () => handle.getFile(),
    drop: () => folder.removeEntry(name).catch(() => {}),
  };
}

/**
 * Deletes what earlier visits left. Results live for one visit (the page keeps
 * them in a map, by made-up path), so once its page is gone they are out of
 * reach and only take space. A visit still open in another tab holds its lock,
 * and its folder stays; without Web Locks nobody can tell, so every visit's
 * does. Files in the old folder have no lock, so they always go.
 */
export async function clearResults(): Promise<void> {
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(OLD_FOLDER, { recursive: true }).catch(() => {});
    const visits = await root.getDirectoryHandle(VISITS);
    const ids: string[] = [];
    for await (const id of visits.keys()) ids.push(id);
    for (const id of ids) {
      await navigator.locks.request(lockOf(id), { ifAvailable: true }, async (lock) => {
        // One that won't go now waits for a later visit, and doesn't keep the rest.
        if (lock) await visits.removeEntry(id, { recursive: true }).catch(() => {});
      });
    }
  } catch {
    // Nothing there, no private file system or no Web Locks: nothing to clear.
  }
}
