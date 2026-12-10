<script lang="ts">
  import { tick } from 'svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import FormPage from './FormPage.svelte';

  let input = $state<HTMLInputElement>();
  let pagesEl = $state<HTMLDivElement>();

  const clampZoom = (z: number) => Math.min(3, Math.max(0.5, z));

  function onWheel(e: WheelEvent) {
    if (!e.ctrlKey || !app.formName) return;
    e.preventDefault();
    app.zoom = clampZoom(app.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  }

  // Pinch with two fingers zooms the form (not the whole window), keeping the
  // point between the fingers in place. Touch events, because the listener has
  // to be able to stop the browser's own two-finger pan / zoom.
  $effect(() => {
    const el = pagesEl;
    const scroller = el?.parentElement; // <main>, the scrolling area
    if (!el || !scroller) return;
    type Pinch = { dist: number; zoom: number; px: number; py: number };
    let pinch: Pinch | null = null;
    const measure = (t: TouchList) => {
      const r = scroller.getBoundingClientRect();
      const [a, b] = [t[0], t[1]];
      return {
        dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
        // Midpoint relative to the visible part of the scrolling area.
        cx: (a.clientX + b.clientX) / 2 - r.left,
        cy: (a.clientY + b.clientY) / 2 - r.top,
      };
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const m = measure(e.touches);
      pinch = { dist: m.dist, zoom: app.zoom, px: scroller.scrollLeft + m.cx, py: scroller.scrollTop + m.cy };
    };
    const onMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const p = pinch;
      const m = measure(e.touches);
      const z = clampZoom(p.zoom * (m.dist / p.dist));
      if (Math.abs(z - app.zoom) < 0.004) return;
      app.zoom = z;
      const k = z / p.zoom;
      void tick().then(() => {
        scroller.scrollLeft = p.px * k - m.cx;
        scroller.scrollTop = p.py * k - m.cy;
      });
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = null;
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  });
</script>

{#if app.formName}
  <div class="pages" bind:this={pagesEl} onwheel={onWheel}>
    {#each app.formPages as _, i (i)}
      <FormPage index={i} />
    {/each}
  </div>
{:else}
  <div
    class="empty"
    role="button"
    tabindex="0"
    ondragover={(e) => e.preventDefault()}
    ondrop={(e) => {
      e.preventDefault();
      e.stopPropagation();
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length) void app.addFiles(files, 'auto');
    }}
    onclick={() => input?.click()}
    onkeydown={(e) => e.key === 'Enter' && input?.click()}
  >
    <div class="icon">📄</div>
    <h2>{t('dropFormTitle')}</h2>
    <p>{t('dropFormBody')}</p>
    <button class="primary">{t('dropFormButton')}</button>
    <input
      bind:this={input}
      type="file"
      accept="application/pdf,.pdf,.docx,.doc"
      hidden
      onchange={(e) => {
        const f = e.currentTarget.files?.[0];
        if (f) void app.addFiles([f], 'form');
        e.currentTarget.value = '';
      }}
    />
  </div>
{/if}

<style>
  .pages {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 24px;
    padding: 24px;
    min-width: max-content;
  }
  .empty {
    margin: 48px auto;
    width: min(520px, 90%);
    padding: 48px 32px;
    border: 2px dashed var(--tan);
    border-radius: 50px;
    background: var(--panel);
    text-align: center;
    cursor: pointer;
  }
  .empty:hover {
    border-color: var(--accent);
  }
  .icon {
    font-size: 48px;
  }
  h2 {
    margin: 12px 0 6px;
  }
  p {
    color: var(--muted);
    margin: 0 0 20px;
  }
</style>
