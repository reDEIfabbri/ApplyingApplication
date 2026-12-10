<script lang="ts">
  import { onDestroy } from 'svelte';
  import { app, newId, X_SIZE } from '../lib/app.svelte';
  import { drag, onTap } from '../lib/drag';
  import { viewportSize } from '../lib/geometry';
  import { t } from '../lib/i18n.svelte';
  import { renderPage } from '../lib/pdfjs';
  import type { Overlay, SignatureOverlay } from '../lib/types';
  import TextBox from './TextBox.svelte';

  let { index }: { index: number } = $props();

  let canvas: HTMLCanvasElement;
  let layer: HTMLDivElement;

  const size = $derived(viewportSize(app.formPages[index]));
  const zoom = $derived(app.zoom);
  const mine = $derived(app.overlays.filter((o) => o.page === index));
  const typing = $derived(app.tool === 'text' || app.tool === 'number');
  const hints = $derived(typing && app.showHints ? app.freeHints(index) : []);

  // ---------- rendering (debounced while zooming) ----------
  let renderTask: { cancel(): void } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const pdf = app.formPdf;
    const z = zoom;
    if (!pdf) return;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      renderTask?.cancel();
      const page = await pdf.getPage(index + 1);
      // Render into an offscreen canvas, then swap, to avoid flicker.
      const off = document.createElement('canvas');
      try {
        const task = renderPage(page, off, z);
        renderTask = task;
        await task.promise;
        canvas.width = off.width;
        canvas.height = off.height;
        canvas.getContext('2d')!.drawImage(off, 0, 0);
      } catch {
        // cancelled
      }
    }, 80);
  });
  onDestroy(() => clearTimeout(timer));

  // ---------- creating marks ----------
  function point(e: { clientX: number; clientY: number }) {
    const r = layer.getBoundingClientRect();
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
  }

  let draft = $state<{ x1: number; x2: number; y: number } | null>(null);

  function onLayerPointerDown(e: PointerEvent) {
    if (e.button !== 0 || e.target !== layer) return;
    const p = point(e);
    app.selectedId = null;
    if (app.tool === 'text' || app.tool === 'number') {
      if (e.pointerType === 'mouse') e.preventDefault(); // keep focus handling ours; touch must still scroll
      onTap(e, () => {
        (document.activeElement as HTMLElement | null)?.blur();
        app.addTextAt(index, p.x, p.y);
      });
    } else if (app.tool === 'x') {
      onTap(e, () => app.add({ id: newId('x'), kind: 'x', page: index, x: p.x, y: p.y, size: X_SIZE, color: app.color }));
    } else if (app.tool === 'underline' || app.tool === 'strike') {
      const strike = app.tool === 'strike';
      e.preventDefault();
      draft = { x1: p.x, x2: p.x, y: p.y };
      drag(
        e,
        (_dx, _dy, ev) => {
          if (draft) draft.x2 = point(ev).x;
        },
        (_moved, cancelled) => {
          const d = draft;
          draft = null;
          // Cancelled: the browser started scrolling, or a second finger came down (pinch).
          if (!d || cancelled || Math.abs(d.x2 - d.x1) < 4) return;
          const x1 = Math.max(0, Math.min(d.x1, d.x2));
          const x2 = Math.min(size.width, Math.max(d.x1, d.x2));
          const y = app.underlineY(index, x1, x2, d.y, strike);
          app.add({ id: newId('u'), kind: 'underline', page: index, x1, x2, y, color: app.color, ...(strike ? { strike } : {}) });
        },
      );
    }
  }

  // ---------- moving / deleting existing marks ----------
  function startMove(e: PointerEvent, o: Overlay) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    (document.activeElement as HTMLElement | null)?.blur();
    const start = $state.snapshot(o) as Overlay;
    app.selectedId = o.id;
    drag(
      e,
      (dx, dy) => {
        const mx = dx / zoom;
        const my = dy / zoom;
        if (o.kind === 'underline' && start.kind === 'underline') {
          o.x1 = start.x1 + mx;
          o.x2 = start.x2 + mx;
          o.y = start.y + my;
        } else if ((o.kind === 'x' || o.kind === 'signature') && (start.kind === 'x' || start.kind === 'signature')) {
          o.x = start.x + mx;
          o.y = start.y + my;
        }
      },
      (moved, cancelled) => {
        if (moved) app.commit();
        else if (!cancelled && o.kind === 'x' && app.tool === 'x') app.remove(o.id);
      },
    );
  }

  function startResize(e: PointerEvent, o: SignatureOverlay) {
    e.preventDefault();
    e.stopPropagation();
    const w0 = o.w;
    const ratio = o.h / o.w;
    drag(
      e,
      (dx) => {
        o.w = Math.max(15, w0 + dx / zoom);
        o.h = o.w * ratio;
      },
      (moved) => moved && app.commit(),
    );
  }

  // ---------- dropping a signature image onto the page ----------
  function onDrop(e: DragEvent) {
    const files = [...(e.dataTransfer?.files ?? [])];
    const image = files.find((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name));
    if (!image || files.length !== 1) return; // let the window handle PDFs / multiple files
    e.preventDefault();
    e.stopPropagation();
    app.signatureDialog = { file: image, at: { page: index, ...point(e) } };
  }
</script>

<div class="page" style="width:{size.width * zoom}px;height:{size.height * zoom}px">
  <canvas bind:this={canvas} style="width:{size.width * zoom}px;height:{size.height * zoom}px"></canvas>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    bind:this={layer}
    class="layer tool-{app.tool}"
    onpointerdown={onLayerPointerDown}
    ondragover={(e) => e.preventDefault()}
    ondrop={onDrop}
  >
    {#each hints as h (`${h.x},${h.y}`)}
      <button
        class="hint"
        class:date={h.date}
        class:numeric={h.numeric || app.tool === 'number'}
        tabindex="-1"
        class:cell={!!h.box}
        style={h.box
          ? `left:${h.box.x * zoom}px;top:${h.box.y * zoom}px;width:${h.box.w * zoom}px;height:${h.box.h * zoom}px`
          : `left:${h.x * zoom}px;top:${(h.y - h.fontSize * 0.9) * zoom}px;width:${h.w * zoom}px;height:${h.fontSize * 1.1 * zoom}px`}
        onpointerdown={(e) => {
          if (e.pointerType === 'mouse') e.preventDefault();
          e.stopPropagation();
          onTap(e, () => {
            (document.activeElement as HTMLElement | null)?.blur();
            app.addTextFromHint(h);
          });
        }}
        aria-label={t('toolText')}
      ></button>
    {/each}

    {#each mine as o (o.id)}
      {#if o.kind === 'text'}
        <TextBox id={o.id} {zoom} />
      {:else if o.kind === 'x'}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="mark xmark"
          class:selected={app.selectedId === o.id}
          style="left:{(o.x - o.size / 2) * zoom}px;top:{(o.y - o.size / 2) * zoom}px;width:{o.size * zoom}px;height:{o.size * zoom}px"
          onpointerdown={(e) => startMove(e, o)}
        >
          <svg viewBox="0 0 10 10" width="100%" height="100%" aria-hidden="true">
            <path d="M0.6 0.6 L9.4 9.4 M0.6 9.4 L9.4 0.6" stroke={o.color} stroke-width="1.2" stroke-linecap="round" />
          </svg>
        </div>
      {:else if o.kind === 'underline'}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="mark uline"
          class:selected={app.selectedId === o.id}
          style="left:{o.x1 * zoom}px;top:{(o.y - 4) * zoom}px;width:{(o.x2 - o.x1) * zoom}px;height:{8 * zoom}px"
          onpointerdown={(e) => startMove(e, o)}
        >
          <span style="background:{o.color};height:{Math.max(1, zoom)}px"></span>
        </div>
      {:else if o.kind === 'signature'}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="mark sig"
          class:selected={app.selectedId === o.id}
          style="left:{o.x * zoom}px;top:{o.y * zoom}px;width:{o.w * zoom}px;height:{o.h * zoom}px"
          onpointerdown={(e) => startMove(e, o)}
        >
          <img src={app.signatures.get(o.assetId)?.url} alt="" draggable="false" />
          {#if app.selectedId === o.id}
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <span class="resize" title={t('resize')} onpointerdown={(e) => startResize(e, o)}></span>
          {/if}
        </div>
      {/if}
      {#if app.selectedId === o.id && o.kind !== 'text'}
        {@const right = o.kind === 'underline' ? o.x2 : o.kind === 'x' ? o.x + o.size / 2 : o.x + o.w}
        {@const top = o.kind === 'underline' ? o.y - 4 : o.kind === 'x' ? o.y - o.size / 2 : o.y}
        <button
          class="del"
          title={t('delete')}
          style="left:{right * zoom + 4}px;top:{top * zoom - 22}px"
          onpointerdown={(e) => e.stopPropagation()}
          onclick={() => app.remove(o.id)}>✕</button
        >
      {/if}
    {/each}

    {#if draft}
      <div
        class="draft"
        style="left:{Math.min(draft.x1, draft.x2) * zoom}px;top:{draft.y * zoom}px;width:{Math.abs(draft.x2 - draft.x1) * zoom}px;background:{app.color}"
      ></div>
    {/if}
  </div>
</div>

<style>
  .page {
    position: relative;
    background: #fff;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18);
    flex: none;
  }
  canvas {
    position: absolute;
    inset: 0;
  }
  .layer {
    position: absolute;
    inset: 0;
  }
  .layer.tool-text,
  .layer.tool-number {
    cursor: text;
  }
  .layer.tool-x,
  .layer.tool-underline,
  .layer.tool-strike {
    cursor: crosshair;
  }
  /* Touch: a horizontal drag draws the line, a vertical one still scrolls the page. */
  .layer.tool-underline,
  .layer.tool-strike {
    touch-action: pan-y;
  }
  .hint {
    position: absolute;
    padding: 0;
    border: none;
    border-radius: 2px;
    background: var(--hint);
    cursor: text;
  }
  .hint:hover {
    background: var(--hint-hover);
  }
  .hint.date {
    background: rgba(46, 155, 95, 0.18);
  }
  .hint.numeric {
    background: rgba(230, 140, 20, 0.2);
  }
  .hint.numeric:hover {
    background: rgba(230, 140, 20, 0.38);
  }
  .mark {
    position: absolute;
    cursor: move;
    touch-action: none; /* dragging a mark moves it instead of scrolling */
  }
  .mark.selected {
    outline: 1px dashed var(--accent);
    outline-offset: 2px;
  }
  .tool-x .xmark {
    cursor: pointer;
  }
  .uline {
    display: flex;
    align-items: center;
  }
  .uline span {
    width: 100%;
    border-radius: 1px;
  }
  .sig img {
    width: 100%;
    height: 100%;
    display: block;
    pointer-events: none;
    user-select: none;
  }
  .resize {
    position: absolute;
    right: -6px;
    bottom: -6px;
    width: 12px;
    height: 12px;
    background: #fff;
    border: 2px solid var(--accent);
    border-radius: 2px;
    cursor: nwse-resize;
  }
  .resize {
    touch-action: none;
  }
  .del {
    position: absolute;
    padding: 0;
    width: 20px;
    height: 20px;
    justify-content: center;
    font-size: 11px;
    color: var(--danger);
    border-color: var(--danger);
    z-index: 5;
  }
  /* Touch screens: finger-sized handles and hit areas. */
  @media (pointer: coarse) {
    .mark::before {
      content: '';
      position: absolute;
      inset: -12px;
    }
    .resize {
      right: -16px;
      bottom: -16px;
      width: 32px;
      height: 32px;
      border-radius: 50%;
    }
    .del {
      width: 36px;
      height: 36px;
      font-size: 16px;
      margin-top: -14px;
    }
  }
  .draft {
    position: absolute;
    height: 1.5px;
    pointer-events: none;
  }
</style>
