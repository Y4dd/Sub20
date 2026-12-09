// The hero's demo: the window's own story (a clip too large, the handles, Compress, the result, the
// chat), a silent loop drawn over the screenshot it starts from. The screenshot stays the page's
// picture and its largest paint; the video is added only after the page has loaded and the hero has
// come in, fades in once it plays, and is never added where motion is reduced or data is saved. A
// phone gets the narrow cut, as it gets the narrow screenshot (Shot's 639px). The kit's pause button
// (system.css's .loop-pause) stops it, as every loop over 5 s must (WCAG 2.2.2); it also stops while
// the hero is off the screen. Under `astro dev`, ?demo=2 or ?demo=3 plays another candidate from
// public/demo-candidates/ (git-ignored, written by scripts/demo/cut.mts).
const piece = document.querySelector<HTMLElement>(".hero__window [data-demo]");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

const PAUSE = '<svg viewBox="0 0 14 14" aria-hidden="true"><rect x="2.5" y="2" width="3" height="10" rx="1"/><rect x="8.5" y="2" width="3" height="10" rx="1"/></svg>';
const PLAY = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 2.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L4.4 1.7a.6.6 0 0 0-.9.5Z"/></svg>';

const narrow = matchMedia("(max-width: 639px)");

function source(piece: HTMLElement): string {
  const layout = narrow.matches ? "narrow" : "wide";
  if (import.meta.env.DEV) {
    const n = new URLSearchParams(location.search).get("demo");
    if (n && n !== "1") return `${import.meta.env.BASE_URL.replace(/\/?$/, "/")}demo-candidates/demo-${n}-${layout}.mp4`;
  }
  return layout === "narrow" ? piece.dataset.demoNarrow! : piece.dataset.demo!;
}

function play(piece: HTMLElement) {
  const video = document.createElement("video");
  video.className = "hero__demo";
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "auto";
  video.disablePictureInPicture = true;
  video.setAttribute("aria-hidden", "true");
  video.src = source(piece);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "loop-pause hero__pause";
  button.setAttribute("aria-label", "Pause the demo");
  button.setAttribute("aria-pressed", "false");
  button.innerHTML = PAUSE;

  let held = false;
  let seen = true;
  const run = () => (!held && seen ? video.play().catch(() => {}) : video.pause());
  button.addEventListener("click", () => {
    held = !held;
    button.setAttribute("aria-pressed", String(held));
    button.innerHTML = held ? PLAY : PAUSE;
    run();
  });
  // The button joins once the video plays, so there is never an invisible one to tab to.
  video.addEventListener("playing", () => {
    if (!button.isConnected) piece.append(button);
    piece.classList.add("is-playing");
  });
  // Across 639px (a phone turned, a window resized) the screenshot changes shape, so the cut does too:
  // the screenshot shows until the other cut plays.
  narrow.addEventListener("change", () => {
    if (!video.isConnected) return;
    // Paused, the other cut's first frame is the screenshot, so the button stays where it was.
    if (!held) piece.classList.remove("is-playing");
    video.src = source(piece);
    run();
  });
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    run();
  }).observe(piece);
  still.addEventListener("change", () => {
    if (!still.matches) return;
    video.pause();
    video.remove();
    button.remove();
    piece.classList.remove("is-playing");
  }, { once: true });
  piece.append(video);
  run();
}

if (piece && !still.matches && !saving) {
  // After the load and the hero's entrance (Base.astro's m-enter, 700 ms), so nothing it does is in the
  // page's first paints.
  const later = () => setTimeout(() => !still.matches && play(piece), 700);
  if (document.readyState === "complete") later();
  else addEventListener("load", later, { once: true });
}
