<script lang="ts">
  // The list of videos on the bench.
  import { tick, untrack } from "svelte";
  import { app, type Clip } from "../app.svelte";
  import { clock, megabytes, nameParts, span } from "../format";
  import { fitHead } from "../fit-head";
  import Icon from "./Icon.svelte";

  // The size refusal is the common one; other refusals (no video, a bad
  // trim) are named in full on the stage and in the row's title.
  const refusal = (clip: Clip) => (/too small/.test(clip.planError ?? "") ? "Too long" : "Can't compress");

  function line(clip: Clip): string {
    // Refused for the size or the options: said before an earlier failure.
    if (clip.planError && (clip.status === "failed" || clip.status === "canceled")) return refusal(clip);
    switch (clip.status) {
      case "queued":
        return "Waiting";
      case "running":
        return `Compressing ${Math.floor(clip.percent)}%`;
      case "done":
        return clip.result ? megabytes(clip.result.sizeBytes) : "Done";
      case "failed":
        return "Did not work";
      default:
        // Short, so the row keeps one height while a handle moves (the stage says it in full).
        if (clip.planError) return refusal(clip);
        if (clip.leftOut) return "Left out";
        return clip.trimmed ? `${clock(clip.kept, false)} of ${clock(clip.duration, false)}` : span(clip.duration);
    }
  }

  // A clip shows its own name until its result is given one.
  function named(clip: Clip): string {
    const renamed = clip.outputName ?? (clip.result ? app.outputStem(clip) : null);
    return renamed && renamed !== app.defaultStem(clip) ? `${renamed}${app.extensionOf(clip)}` : clip.name;
  }

  // The line above the list ticks or clears every clip that can be compressed.
  const ticked = $derived(app.pending.length);
  const choosable = $derived(app.compressible.length);
  const all = $derived(ticked === choosable);
  // Clips the size refuses have no box; the count still says they are there.
  const refused = $derived(app.clips.filter((clip) => clip.planError && !clip.busy && clip.status !== "done"));
  // Short when every refusal is the size's, so the line keeps to one row.
  const cannot = $derived(
    !refused.length ? "" : `, ${refused.length} ${refused.every((clip) => refusal(clip) === "Too long") ? "too long" : "can't be compressed"}`,
  );
  const mixed = $derived(ticked > 0 && !all);

  // What the name field holds while renaming; filled when it opens.
  let draft = $state("");
  $effect(() => {
    const clip = app.renaming;
    if (clip) draft = untrack(() => app.outputStem(clip));
  });

  // The list is one Tab stop, the selected row (as `Segmented` is); the
  // arrow keys move the selection, and `App.svelte` calls this after a key
  // pressed in the list, so focus moves with it. Leave out, rename and
  // remove are S, F2 and Delete there, and still clickable.
  let rail: HTMLElement;
  export function follow() {
    if (app.renaming) return;
    rail?.querySelector<HTMLElement>("li.selected .pick")?.focus();
  }
</script>

<!-- A checkbox drawn to match the app; the real input stays for keyboards and
     screen readers. -->
{#snippet box(checked: boolean, dash: boolean)}
  <span class="box" class:checked={checked || dash} aria-hidden="true">
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      {#if dash}<path d="M3 6h6" />{:else if checked}<path d="M2.5 6.2l2.3 2.3 4.7-5" />{/if}
    </svg>
  </span>
{/snippet}

<aside aria-label="Videos" class:choosing={app.choosing} bind:this={rail}>
  {#if app.choosing}
    <label class="all" title={all ? "Leave every video out" : "Compress every video"}>
      <input
        type="checkbox"
        aria-label="Compress every video, {ticked} of {choosable} chosen{cannot}"
        checked={all}
        {@attach (node: HTMLInputElement) => {
          node.indeterminate = mixed;
        }}
        onchange={() => app.includeAll(!all)}
      />
      {@render box(all, mixed)}
      <span class="count">{ticked} of {choosable} to compress{cannot}</span>
    </label>
  {/if}
  <ul>
    {#each app.clips as clip (clip.key)}
      {@const selected = app.selected === clip}
      {@const stop = clip === (app.selected ?? app.clips[0]) ? 0 : -1}
      <li class:selected class:left-out={clip.leftOut && clip.compressible} class={clip.status}>
        {#if app.choosing && clip.compressible}
          <label class="include" title={clip.leftOut ? "Include in Compress (S)" : "Leave out of Compress (S)"}>
            <input
              type="checkbox"
              tabindex={-1}
              checked={!clip.leftOut}
              onchange={() => app.toggleLeftOut(clip)}
              aria-label="Compress {clip.name}"
            />
            {@render box(!clip.leftOut, false)}
          </label>
        {/if}
        <button
          type="button"
          class="pick"
          tabindex={stop}
          aria-keyshortcuts={stop === 0 ? "ArrowUp ArrowDown F2 Delete S" : undefined}
          onclick={() => app.select(clip)}
          ondblclick={() => !clip.busy && (app.renaming = clip)}
          aria-current={selected ? "true" : undefined}
        >
          <span class="thumb">
            {#if clip.thumbs[Math.floor(clip.thumbs.length / 2)]}
              <img src={clip.thumbs[Math.floor(clip.thumbs.length / 2)]} alt="" draggable="false" />
            {/if}
            {#if clip.status === "running"}
              <span class="meter" style:transform="scaleX({clip.percent / 100})"></span>
            {/if}
          </span>
          <span class="words">
            {#if app.renaming !== clip}
              {@const [head, tail] = nameParts(named(clip))}
              <!-- Cut in the middle, so the date at the end still shows. -->
              <span class="name" title="{clip.name}, double-click to rename the result"
                ><span class="whole">{named(clip)}</span><span class="head" aria-hidden="true" {@attach fitHead(head, tail)}></span><span class="tail" aria-hidden="true"
                  >{tail}</span
                ></span
              >
            {/if}
            <span
              class="line"
              class:warn={clip.status === "failed" || (clip.planError && !clip.busy && clip.status !== "done")}
              title={clip.planError && clip.status !== "done" ? clip.planError : undefined}
            >
              {#if clip.status === "done"}<Icon name="check" size={14} />{/if}
              <span class="said">{line(clip)}</span>
            </span>
          </span>
        </button>
        {#if app.renaming === clip}
          <!-- Sits over the name; the extension stays as it is. -->
          <form
            class="rename"
            onsubmit={async (event) => {
              event.preventDefault();
              await app.rename(clip, draft);
              // Back to the row it was opened from, not to the page.
              await tick();
              follow();
            }}
          >
            <!-- Focused even from the row or the pencil: `autofocus` only acts when nothing has focus. -->
            <input
              aria-label="Name of the result"
              bind:value={draft}
              {@attach (node: HTMLInputElement) =>
                // After bind:value has filled it, or the selection is lost.
                queueMicrotask(() => {
                  node.focus();
                  node.select();
                })}
              onblur={() => app.renaming === clip && void app.rename(clip, draft)}
              onkeydown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  app.renaming = null;
                  void tick().then(follow);
                }
              }}
            />
            <span class="extension">{app.extensionOf(clip)}</span>
          </form>
        {:else}
          <div class="actions">
            {#if !clip.busy}
              <button type="button" tabindex={-1} onclick={() => (app.renaming = clip)} aria-label="Rename the result of {clip.name}" title="Rename (F2)">
                <Icon name="pencil" size={14} />
              </button>
            {/if}
            <button type="button" tabindex={-1} onclick={() => app.remove(clip)} aria-label="Remove {clip.name}" title="Remove (Delete)">
              <Icon name="close" size={14} />
            </button>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
  <button type="button" class="add" onclick={() => app.choose()}>
    <Icon name="plus" size={16} />
    <span>Add videos</span>
  </button>
</aside>

<style>
  aside {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: 4px 8px 8px 4px;
  }

  ul {
    margin: 0;
    /* Room on the left for the marker of the selected clip. */
    padding: 0 0 0 8px;
    list-style: none;
    overflow-y: auto;
    min-height: 0;
  }

  li {
    position: relative;
    border-radius: 8px;
  }

  li.selected {
    background: var(--surface);
    box-shadow: inset 0 0 0 1px var(--line);
  }

  /* The trim color marks the clip you are working on. */
  li.selected::before {
    content: "";
    position: absolute;
    left: -7px;
    top: 13px;
    bottom: 13px;
    width: 3px;
    border-radius: 999px; /* Bar: half the thickness */
    background: var(--trim-mark);
  }

  .pick {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 8px;
    border-radius: 8px;
    text-align: left;
  }

  li:not(.selected) .pick:hover {
    background: color-mix(in srgb, var(--surface) 60%, transparent);
  }

  .thumb {
    position: relative;
    flex: none;
    width: 60px;
    height: 40px;
    overflow: hidden;
    border-radius: 4px;
    background: var(--well);
  }

  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .meter {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 100%;
    height: 3px;
    /* A thin mark: amber in light, where yellow is 1.35:1. */
    background: var(--trim-mark);
    /* Scaled, not resized: progress costs no layout. */
    transform-origin: left;
    transition: transform 300ms linear;
  }

  /* The words fill the row, so the name's room is the row's, not its own
     width: fitHead cuts the name to that room, and watches it. */
  .words {
    flex: 1;
    display: grid;
    min-width: 0;
    padding-right: 8px;
  }

  .name {
    display: flex;
    min-width: 0;
    white-space: nowrap;
    font-weight: 550;
  }

  /* The head gives way, down to its ellipsis in the narrow selected row
     (the stage names the clip in full), and the tail always shows whole. */
  .head {
    min-width: 1.2em;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tail {
    flex: none;
  }

  /* The name in one piece for screen readers, which would read the two
     parts above as two words. */
  .whole {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* One line, always: the row keeps its height while a handle moves. */
  .line {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    color: var(--muted);
    font-size: var(--step--1);
    white-space: nowrap;
  }

  .said {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .done .line {
    color: var(--ok);
  }

  /* Left out of Compress: the picture fades, the words stay readable. */
  .left-out .thumb {
    opacity: 0.4;
  }

  .left-out .name {
    color: var(--muted);
  }

  .line.warn {
    color: var(--bad);
  }

  /* Checkboxes, with more than one video: ticked goes in the next Compress.
     Each row's box sits in a strip of its own at the left, which the rows
     without one (finished, compressing) keep too, so the pictures line up. */
  .choosing .pick {
    padding-left: 36px;
  }

  .include {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 1;
    display: grid;
    place-items: center;
    width: 36px;
    cursor: pointer;
  }

  .all {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 2px 8px;
    padding: 6px 8px 6px 10px;
    border-radius: 6px;
    color: var(--muted);
    font-size: var(--step--1);
    cursor: pointer;
  }

  .all:hover {
    color: var(--text);
  }

  .include input,
  .all input {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    opacity: 0;
    pointer-events: none;
  }

  .box {
    display: grid;
    place-items: center;
    flex: none;
    width: 16px;
    height: 16px;
    /* Muted, not a line colour: a control's edge needs 3:1 to be seen. */
    border: 1.5px solid var(--muted);
    border-radius: 4px;
    background: var(--bench);
    color: var(--trim-ink);
    transition: background-color 120ms var(--ease), border-color 120ms var(--ease);
  }

  /* Yellow means switched on; in light, its amber edge keeps it visible. */
  .box.checked {
    border-color: var(--trim-edge);
    background: var(--trim);
  }

  .include:hover .box:not(.checked),
  .all:hover .box:not(.checked) {
    border-color: var(--text);
  }

  input:focus-visible + .box {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .actions {
    position: absolute;
    top: 6px;
    right: 6px;
    display: flex;
    gap: 2px;
    opacity: 0;
  }

  /* The selected clip keeps room for its buttons; other rows show them on
     hover over their own background, so names are not cut short for them. */
  li.selected .words {
    padding-right: 62px;
  }

  /* Queued or compressing: only Remove, so the progress fits on one line. */
  li.selected.queued .words,
  li.selected.running .words {
    padding-right: 34px;
  }

  li:not(.selected) .actions {
    border-radius: 6px;
    background: color-mix(in srgb, var(--surface) 60%, var(--bench));
  }

  /* Shown on hover, on focus, and always on the clip you are working on. */
  li:hover .actions,
  li.selected .actions,
  .actions:focus-within {
    opacity: 1;
  }

  .actions button {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 6px;
    color: var(--muted);
  }

  .actions button:hover {
    background: var(--raised);
    color: var(--text);
  }

  /* The name field, laid over the name line. */
  .rename {
    position: absolute;
    top: 6px;
    left: 78px;
    right: 6px;
    display: flex;
    align-items: center;
    height: 28px;
    padding: 0 8px 0 6px;
    border: 1px solid var(--trim-mark);
    border-radius: 6px;
    background: var(--bench);
  }

  .rename input {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    outline: none;
    background: none;
    font-weight: 550;
  }

  .choosing .rename {
    left: 106px;
  }

  .extension {
    color: var(--muted);
  }

  .add {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 6px 0 0 8px;
    padding: 10px 12px;
    border-radius: 8px;
    color: var(--muted);
    text-align: left;
  }

  .add:hover {
    background: var(--surface);
    color: var(--text);
  }

  /* Narrow: one row of clips that scrolls sideways, Add at its end. */
  @media (max-width: 720px) {
    aside {
      flex-direction: row;
      align-items: center;
      gap: 4px;
      padding: 2px 12px 6px;
    }

    ul {
      display: flex;
      gap: 6px;
      padding: 0 0 4px;
      overflow-x: auto;
      overflow-y: hidden;
      overscroll-behavior-x: contain;
      scroll-snap-type: x proximity;
      scrollbar-width: none;
    }

    li {
      flex: none;
      width: 210px;
      scroll-snap-align: start;
    }

    .pick {
      padding: 6px;
      gap: 8px;
    }

    .thumb {
      width: 48px;
      height: 32px;
    }

    /* The marker moves under the selected clip. */
    li.selected::before {
      left: 12px;
      right: 12px;
      top: auto;
      bottom: -4px;
      width: auto;
      height: 3px;
    }

    .rename {
      left: 60px;
    }

    .choosing .pick {
      padding-left: 30px;
    }

    .include {
      width: 30px;
    }

    .choosing .rename {
      left: 84px;
    }

    /* The box alone before the strip; its words stay for screen readers. */
    .all {
      flex: none;
      margin: 0 0 4px;
      padding: 10px 8px;
    }

    .count {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .add {
      flex: none;
      margin: 0 0 4px;
      padding: 10px;
    }

    .add span {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
</style>
