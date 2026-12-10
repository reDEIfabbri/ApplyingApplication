<script lang="ts">
  import { app } from './lib/app.svelte';
  import { t } from './lib/i18n.svelte';
  import Toolbar from './components/Toolbar.svelte';
  import FormView from './components/FormView.svelte';
  import PageTray from './components/PageTray.svelte';
  import SignatureDialog from './components/SignatureDialog.svelte';

  let dragging = $state(false);

  function onKeydown(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    const typing = el.closest('textarea, input, select, [contenteditable]');
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') {
      if (app.signatureDialog) app.signatureDialog = null;
      else if (app.confirmText) app.answerConfirm(false);
      else {
        app.selectedId = null;
        (document.activeElement as HTMLElement | null)?.blur();
      }
      return;
    }
    if (typing) return;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) app.redo();
      else app.undo();
    } else if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      app.redo();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && app.selectedId) {
      e.preventDefault();
      app.remove(app.selectedId);
    } else if (!mod && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 't') app.tool = 'text';
      else if (k === 'n') app.tool = 'number';
      else if (k === 'x') app.tool = 'x';
      else if (k === 'u') app.tool = 'underline';
      else if (k === 's') app.tool = 'strike';
      else if (k === '+' || k === '=') app.zoom = Math.min(3, app.zoom + 0.15);
      else if (k === '-') app.zoom = Math.max(0.5, app.zoom - 0.15);
    }
  }

  function hasFiles(e: DragEvent) {
    return [...(e.dataTransfer?.types ?? [])].includes('Files');
  }

  // Files dropped anywhere that no specific drop zone handled (those stop propagation).
  function onDrop(e: DragEvent) {
    dragging = false;
    if (!hasFiles(e)) return;
    e.preventDefault();
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length) void app.addFiles(files);
  }
</script>

<svelte:window
  onkeydown={onKeydown}
  ondragover={(e) => {
    if (hasFiles(e)) {
      e.preventDefault();
      dragging = true;
    }
  }}
  ondragleave={(e) => {
    if (!e.relatedTarget) dragging = false;
  }}
  ondrop={onDrop}
  oncontextmenu={(e) => {
    // The WebView's own menu (also opened by a long press on touch screens) offers
    // "Reload", which would throw away the filled form. Text fields keep it for copy/paste.
    const el = e.target as HTMLElement | null;
    if (!el?.closest('textarea, input')) e.preventDefault();
  }}
/>

<div class="layout" class:dragging>
  <Toolbar />
  <main>
    <FormView />
  </main>
  <PageTray />
</div>

{#if app.notice}
  <div class="notice {app.notice.kind}" role="status">
    <span>{app.notice.text}</span>
    <button class="icon" title={t('close')} onclick={() => (app.notice = null)}>✕</button>
  </div>
{/if}

{#if app.busy}
  <div class="busy"><div class="spinner"></div>{app.busy}</div>
{/if}

{#if app.confirmText}
  <div class="modal-backdrop">
    <div class="modal" role="dialog" aria-modal="true">
      <p>{app.confirmText}</p>
      <div class="actions">
        <button onclick={() => app.answerConfirm(false)}>{t('cancel')}</button>
        <button class="primary" onclick={() => app.answerConfirm(true)}>{t('ok')}</button>
      </div>
    </div>
  </div>
{/if}

{#if app.signatureDialog}
  <SignatureDialog />
{/if}

<style>
  .layout {
    display: grid;
    grid-template-columns: 1fr 300px;
    grid-template-rows: auto 1fr;
    height: 100%;
  }
  main {
    overflow: auto;
    position: relative;
  }
  .dragging main {
    outline: 3px dashed var(--accent);
    outline-offset: -6px;
  }
  .notice {
    position: fixed;
    left: 50%;
    bottom: 18px;
    transform: translateX(-50%);
    max-width: min(760px, calc(100% - 340px));
    display: flex;
    gap: 12px;
    align-items: flex-start;
    padding: 10px 12px 10px 16px;
    border-radius: 10px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-left: 5px solid var(--accent);
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.15);
    z-index: 50;
    line-height: 1.4;
  }
  .notice.error {
    border-left-color: var(--danger);
  }
  .notice.warning {
    border-left-color: #d08700;
  }
  .notice span {
    flex: 1;
  }
  .busy {
    position: fixed;
    inset: 0;
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: center;
    background: rgba(246, 239, 225, 0.7);
    z-index: 60;
    font-size: 16px;
    font-weight: 600;
  }
  .spinner {
    width: 22px;
    height: 22px;
    border: 3px solid var(--accent-soft);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(46, 35, 29, 0.4);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 70;
  }
  .modal {
    background: var(--panel);
    border-radius: var(--radius);
    padding: 20px;
    width: min(440px, 92vw);
    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.25);
  }
  .modal p {
    margin: 0 0 18px;
    line-height: 1.45;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
