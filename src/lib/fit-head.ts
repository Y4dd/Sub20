import type { Attachment } from "svelte/attachments";

/** A row being fitted: its head and tail, the text the head holds when whole, and the name's room as last seen. */
interface Row {
  head: HTMLElement;
  tail: HTMLElement;
  text: string;
  room?: number;
}

// The rows, by the name element whose width they follow.
const rows = new Map<Element, Row>();

// Widths are measured on one hidden ruler, never on the rows, and the rows are written only once
// all are measured: a write then a read on each row laid the whole window out each time (1,000
// rows took about a second to fit, at every resize).
const ruler = document.createElement("span");
ruler.setAttribute("aria-hidden", "true");
Object.assign(ruler.style, { position: "fixed", left: "0", top: "0", visibility: "hidden", whiteSpace: "pre", pointerEvents: "none", contain: "layout style paint" });
// Longhands: the computed `font` shorthand is empty when one of them (tabular figures) can't be said in it.
const STYLE = [
  "fontFamily", "fontSize", "fontWeight", "fontStyle", "fontStretch", "fontVariantNumeric", "fontVariantLigatures", "fontVariantCaps",
  "fontFeatureSettings", "fontVariationSettings", "fontKerning", "fontOpticalSizing", "letterSpacing", "wordSpacing", "textTransform",
] as const;
let font = "";

/** How wide `text` is in `like`'s type, in fractions of a pixel: scrollWidth and clientWidth round,
 *  and a third of a pixel over is enough for text-overflow to cut a character more. */
function wide(like: HTMLElement, text: string): number {
  const style = getComputedStyle(like);
  const key = STYLE.map((name) => style[name]).join("|");
  if (key !== font) {
    for (const name of STYLE) ruler.style[name] = style[name];
    font = key;
  }
  if (!ruler.isConnected) document.body.append(ruler);
  ruler.textContent = text;
  return ruler.getBoundingClientRect().width;
}

/** What the head shows in `room` pixels beside its tail: the whole text, or as many characters as
 *  fit, by halves, ending in an ellipsis. */
function shown(row: Row, room: number): string {
  const width = room - wide(row.tail, row.tail.textContent ?? "");
  if (wide(row.head, row.text) <= width) return row.text;
  const chars = Array.from(row.text); // by character, as nameParts cuts
  let fits = 0;
  let over = chars.length;
  while (over - fits > 1) {
    const mid = (fits + over) >> 1;
    if (wide(row.head, `${chars.slice(0, mid).join("")}…`) <= width) fits = mid;
    else over = mid;
  }
  return `${chars.slice(0, fits).join("")}…`;
}

/** Measures every row given, then writes them all. */
function fit(list: Iterable<Row>) {
  const texts = [...list].filter((row) => row.room !== undefined).map((row) => [row, shown(row, row.room!)] as const);
  for (const [row, text] of texts) if (row.head.textContent !== text) row.head.textContent = text;
}

const watch = new ResizeObserver((entries) => {
  const changed: Row[] = [];
  for (const entry of entries) {
    const row = rows.get(entry.target);
    if (!row) continue;
    row.room = entry.contentRect.width;
    changed.push(row);
  }
  fit(changed);
});
// A font arriving changes the widths without changing a box. The faces load lazily, after the
// first rows may have been fitted, so every load that finishes counts, not just the first.
document.fonts?.addEventListener("loadingdone", () => fit(rows.values()));

/** Fills a cut name's head (`nameParts`) with as much of `text` as fits beside its tail, ending in
 *  an ellipsis. CSS's `text-overflow` cuts on a whole character too, but leaves the rest of the
 *  head's box empty, which showed as a gap before the tail ("harb…  ke3.mov"); cut here, the box
 *  ends at the ellipsis. It fits again whenever the name's room changes (the observer's first
 *  report, before the first paint, is the first fit). The CSS ellipsis stays as the fallback. `tail`
 *  is the text beside it: a new tail of the same length can be wider, so it refits then too. */
export function fitHead(text: string, tail: string): Attachment<HTMLElement> {
  void tail; // read only so a change to it runs the attachment again
  return (head) => {
    const name = head.parentElement!;
    head.textContent = text;
    rows.set(name, { head, tail: head.nextElementSibling as HTMLElement, text });
    watch.observe(name);
    return () => {
      watch.unobserve(name);
      rows.delete(name);
    };
  };
}
