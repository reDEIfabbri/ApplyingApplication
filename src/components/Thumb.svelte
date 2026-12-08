<script lang="ts">
  import type { PDFDocumentProxy } from '../lib/pdfjs';
  import { renderPage } from '../lib/pdfjs';

  let {
    pdf = null,
    pageIndex = 0,
    imageUrl = null,
    rotation = 0,
  }: { pdf?: PDFDocumentProxy | null; pageIndex?: number; imageUrl?: string | null; rotation?: number } = $props();

  const WIDTH = 72;
  let canvas = $state<HTMLCanvasElement>();

  $effect(() => {
    if (!pdf || !canvas) return;
    const c = canvas;
    const rot = rotation;
    let cancel = () => {};
    void pdf.getPage(pageIndex + 1).then((page) => {
      const vp = page.getViewport({ scale: 1, rotation: (page.rotate + rot) % 360 });
      const task = renderPage(page, c, WIDTH / vp.width, rot);
      cancel = task.cancel;
      task.promise.catch(() => {});
    });
    return () => cancel();
  });
</script>

<div class="thumb">
  {#if pdf}
    <canvas bind:this={canvas} style="width:{WIDTH}px"></canvas>
  {:else if imageUrl}
    <img src={imageUrl} alt="" style="transform:rotate({rotation}deg)" draggable="false" />
  {/if}
</div>

<style>
  .thumb {
    width: 76px;
    height: 76px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
    overflow: hidden;
  }
  canvas,
  img {
    max-width: 72px;
    max-height: 72px;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
    background: #fff;
  }
  img {
    object-fit: contain;
  }
</style>
