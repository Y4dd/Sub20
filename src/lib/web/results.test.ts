// Lite's results for a visit (`results.ts`): kept, renamed and let go,
// with the object URL revoked and the file on disk deleted.
import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
import { describe, it } from "node:test";
import { Results } from "./results.ts";

const result = () => new Blob([new Uint8Array(1024)], { type: "video/mp4" });

describe("Lite's results", () => {
  it("forget revokes the URL, deletes the file on disk and lets the blob go", async () => {
    const results = new Results();
    let dropped = 0;
    results.keep("result-1/clip-20mb.mp4", result(), async () => void dropped++);
    const url = results.url("result-1/clip-20mb.mp4");
    assert.ok(resolveObjectURL(url), "the URL plays while the result is kept");
    await results.forget("result-1/clip-20mb.mp4");
    assert.equal(results.has("result-1/clip-20mb.mp4"), false);
    assert.equal(resolveObjectURL(url), undefined, "the URL is revoked");
    assert.equal(dropped, 1);
    assert.throws(() => results.url("result-1/clip-20mb.mp4"), /isn't open any more/);
  });

  it("forgetting one result leaves the others readable", async () => {
    const results = new Results();
    results.keep("result-1/a.mp4", result(), async () => {});
    results.keep("result-2/b.mp4", result(), async () => {});
    const shown = results.url("result-2/b.mp4");
    await results.forget("result-1/a.mp4");
    assert.ok(results.has("result-2/b.mp4"));
    assert.equal(results.url("result-2/b.mp4"), shown);
    assert.ok(resolveObjectURL(shown));
  });

  it("a renamed result keeps its URL and is forgotten by its new path", async () => {
    const results = new Results();
    let dropped = 0;
    results.keep("result-1/clip.mp4", result(), async () => void dropped++);
    const url = results.url("result-1/clip.mp4");
    results.rename("result-1/clip.mp4", "result-1/final.mp4");
    assert.equal(results.has("result-1/clip.mp4"), false);
    assert.equal(results.url("result-1/final.mp4"), url);
    await results.forget("result-1/clip.mp4");
    assert.equal(dropped, 0, "the old path is gone, so nothing is deleted");
    await results.forget("result-1/final.mp4");
    assert.equal(dropped, 1);
    assert.equal(resolveObjectURL(url), undefined);
  });

  it("renaming a result to its own path keeps its URL and its file to delete", async () => {
    const results = new Results();
    let dropped = 0;
    results.keep("result-1/clip.mp4", result(), async () => void dropped++);
    const url = results.url("result-1/clip.mp4");
    results.rename("result-1/clip.mp4", "result-1/clip.mp4");
    assert.equal(results.url("result-1/clip.mp4"), url);
    await results.forget("result-1/clip.mp4");
    assert.equal(dropped, 1);
  });

  it("forgetting a path it doesn't hold does nothing", async () => {
    await new Results().forget("result-9/nothing.mp4");
  });
});
