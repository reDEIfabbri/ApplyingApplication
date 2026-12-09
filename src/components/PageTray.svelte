<script lang="ts">
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import Thumb from './Thumb.svelte';

  let input: HTMLInputElement;
  let dragFrom = $state<number | null>(null);
  let dropAt = $state<number | null>(null);
  let fileOver = $state(false);

  const isFileDrag = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');

  function onFilesDrop(e: DragEvent) {
    fileOver = false;
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length) void app.addFiles(files, app.formName ? 'proof' : 'auto');
  }

  // Reordering pages by dragging them inside the list.
  function onItemDragStart(e: DragEvent, i: number) {
    dragFrom = i;
    e.dataTransfer!.effectAllowed = 'move';
    e.dataTransfer!.setData('text/plain', String(i));
  }

  function onItemDragOver(e: DragEvent, i: number) {
    if (dragFrom === null) return;
    e.preventDefault();
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    dropAt = e.clientY < r.top + r.height / 2 ? i : i + 1;
  }

  function onItemDrop(e: DragEvent) {
    if (dragFrom === null || dropAt === null) return;
    e.preventDefault();
    e.stopPropagation();
    const to = dropAt > dragFrom ? dropAt - 1 : dropAt;
    app.moveProof(dragFrom, to);
    dragFrom = null;
    dropAt = null;
  }
</script>

<aside
  class:fileOver
  ondragover={(e) => {
    if (isFileDrag(e)) {
      e.preventDefault();
      e.stopPropagation();
      fileOver = true;
    }
  }}
  ondragleave={(e) => {
    if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) fileOver = false;
  }}
  ondrop={onFilesDrop}
>
  <h3>{t('pagesTitle')}</h3>
  <ol>
    {#each app.formPages as _, i (i)}
      <li class="form">
        <Thumb pdf={app.formPdf} pageIndex={i} />
        <div class="meta">
          <span class="name">{t('formPage', { n: i + 1 })}</span>
          <span class="sub">{app.formName}</span>
        </div>
      </li>
    {/each}

    {#each app.proofs as p, i (p.id)}
      {@const rt = app.sources.get(p.sourceId)}
      <li
        draggable="true"
        class:dragging={dragFrom === i}
        class:dropBefore={dropAt === i && dragFrom !== null}
        class:dropAfter={dropAt === i + 1 && i === app.proofs.length - 1 && dragFrom !== null}
        ondragstart={(e) => onItemDragStart(e, i)}
        ondragover={(e) => onItemDragOver(e, i)}
        ondrop={onItemDrop}
        ondragend={() => {
          dragFrom = null;
          dropAt = null;
        }}
      >
        <Thumb pdf={rt?.pdf ?? null} pageIndex={p.index} imageUrl={rt?.source.url ?? null} rotation={p.rotation} />
        <div class="meta">
          <span class="name" title={rt?.source.name}>{rt?.source.name}</span>
          {#if (rt?.source.pageCount ?? 1) > 1}
            <span class="sub">{t('pageOf', { n: p.index + 1, total: rt?.source.pageCount ?? 1 })}</span>
          {/if}
          <div class="btns">
            <button class="icon" title={t('rotate')} onclick={() => app.rotateProof(p.id)}>⟳</button>
            <button class="icon" title={t('moveUp')} disabled={i === 0} onclick={() => app.moveProof(i, i - 1)}>↑</button>
            <button
              class="icon"
              title={t('moveDown')}
              disabled={i === app.proofs.length - 1}
              onclick={() => app.moveProof(i, i + 1)}>↓</button
            >
            <button class="icon danger" title={t('remove')} onclick={() => app.removeProof(p.id)}>🗑</button>
          </div>
        </div>
      </li>
    {/each}
  </ol>

  <button class="add" onclick={() => input.click()}>＋ {t('addProofs')}</button>
  <p class="drophint">{t('dropProofs')}</p>
  <input
    bind:this={input}
    type="file"
    multiple
    accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
    hidden
    onchange={(e) => {
      const files = [...(e.currentTarget.files ?? [])];
      if (files.length) void app.addFiles(files, app.formName ? 'proof' : 'auto');
      e.currentTarget.value = '';
    }}
  />
</aside>

<style>
  aside {
    background: var(--panel);
    border-left: 1px solid var(--border);
    overflow-y: auto;
    padding: 12px;
    display: flex;
    flex-direction: column;
  }
  aside.fileOver {
    background: var(--accent-soft);
    outline: 3px dashed var(--accent);
    outline-offset: -6px;
  }
  h3 {
    margin: 2px 0 10px;
    font-size: 16px;
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  li {
    display: flex;
    gap: 8px;
    padding: 6px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: #fff;
    cursor: grab;
    position: relative;
  }
  li.form {
    background: #f3e7d6;
    cursor: default;
  }
  li.dragging {
    opacity: 0.4;
  }
  li.dropBefore::before,
  li.dropAfter::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    height: 3px;
    background: var(--accent);
    border-radius: 2px;
  }
  li.dropBefore::before {
    top: -5px;
  }
  li.dropAfter::after {
    bottom: -5px;
  }
  .meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }
  .name {
    font-weight: 600;
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sub {
    color: var(--muted);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .btns {
    display: flex;
    gap: 3px;
    margin-top: auto;
  }
  .btns button {
    font-size: 12px;
    padding: 2px 6px;
  }
  .danger:hover {
    border-color: var(--danger) !important;
  }
  .add {
    margin-top: 12px;
    justify-content: center;
  }
  .drophint {
    color: var(--muted);
    font-size: 12px;
    text-align: center;
    margin: 6px 0 0;
  }
</style>
