<script lang="ts">
  import { app, BLACK, BLUE_INK, type Tool } from '../lib/app.svelte';
  import { i18n, t, type StringKey } from '../lib/i18n.svelte';
  import tau from '../assets/images/tau.png';

  let formInput: HTMLInputElement;

  const tools: { id: Tool; label: StringKey; hint: StringKey; icon: string; key: string }[] = [
    { id: 'text', label: 'toolText', hint: 'toolTextHint', icon: 'T', key: 'T' },
    { id: 'number', label: 'toolNumber', hint: 'toolNumberHint', icon: '123', key: 'N' },
    { id: 'x', label: 'toolX', hint: 'toolXHint', icon: '✕', key: 'X' },
    { id: 'underline', label: 'toolUnderline', hint: 'toolUnderlineHint', icon: 'U̲', key: 'U' },
    { id: 'strike', label: 'toolStrike', hint: 'toolStrikeHint', icon: 'S̶', key: 'S' },
  ];

  const current = $derived(tools.find((x) => x.id === app.tool)!);
  const hasForm = $derived(!!app.formName);

  // Apply size / colour changes to the selected element too.
  function setFontSize(size: number) {
    app.fontSize = size;
    const o = app.find(app.selectedId);
    if (o?.kind === 'text') {
      o.fontSize = size;
      app.commit();
    }
  }

  function setColor(color: string) {
    app.color = color;
    const o = app.find(app.selectedId);
    if (o && o.kind !== 'signature') {
      o.color = color;
      app.commit();
    }
  }
</script>

<header>
  <div class="row">
    <strong class="title"><img src={tau} alt="" />{t('appTitle')}</strong>
    <button onclick={() => formInput.click()}>📄 {hasForm ? t('replaceForm') : t('openForm')}</button>
    <input
      bind:this={formInput}
      type="file"
      accept="application/pdf,.pdf"
      hidden
      onchange={(e) => {
        const f = e.currentTarget.files?.[0];
        if (f) void app.addFiles([f], 'form');
        e.currentTarget.value = '';
      }}
    />

    <span class="sep"></span>

    <div class="group" role="toolbar">
      {#each tools as tool (tool.id)}
        <button
          class:active={app.tool === tool.id}
          disabled={!hasForm}
          title="{t(tool.label)} ({tool.key})"
          onclick={() => (app.tool = tool.id)}
        >
          <span class="ico">{tool.icon}</span>{t(tool.label)}
        </button>
      {/each}
    </div>

    <label class="field" title={t('fontSize')}>
      {t('fontSize')}
      <select value={app.fontSize} disabled={!hasForm} onchange={(e) => setFontSize(Number(e.currentTarget.value))}>
        {#each [8, 9, 10, 11, 12, 13, 14, 16] as s (s)}
          <option value={s}>{s}</option>
        {/each}
      </select>
    </label>

    <div class="group colors" title={t('color')}>
      <button
        class="swatch"
        class:active={app.color === BLUE_INK}
        disabled={!hasForm}
        title={t('colorBlue')}
        aria-label={t('colorBlue')}
        onclick={() => setColor(BLUE_INK)}
      ><span style="background:{BLUE_INK}"></span></button>
      <button
        class="swatch"
        class:active={app.color === BLACK}
        disabled={!hasForm}
        title={t('colorBlack')}
        aria-label={t('colorBlack')}
        onclick={() => setColor(BLACK)}
      ><span style="background:{BLACK}"></span></button>
    </div>

    <button disabled={!hasForm} onclick={() => (app.signatureDialog = { file: null })}>✍ {t('addSignature')}</button>

    <span class="sep"></span>

    <button class="icon" disabled={!app.canUndo} title="{t('undo')} (Ctrl+Z)" onclick={() => app.undo()}>↶</button>
    <button class="icon" disabled={!app.canRedo} title="{t('redo')} (Ctrl+Y)" onclick={() => app.redo()}>↷</button>
    <button class="icon" disabled={!hasForm} title={t('zoomOut')} onclick={() => (app.zoom = Math.max(0.5, app.zoom - 0.15))}>−</button>
    <span class="zoom">{Math.round(app.zoom * 100)}%</span>
    <button class="icon" disabled={!hasForm} title={t('zoomIn')} onclick={() => (app.zoom = Math.min(3, app.zoom + 0.15))}>+</button>

    <span class="spacer"></span>

    <button class="icon lang" onclick={() => (i18n.lang = i18n.lang === 'hu' ? 'en' : 'hu')}>{t('language')}</button>
    <button class="primary" onclick={() => app.exportPdf()} disabled={!!app.busy}>⬇ {t('generate')}</button>
  </div>
  {#if hasForm}
    <div class="row sub">
      <span class="tip">{t(current.hint)}</span>
      {#if (app.tool === 'text' || app.tool === 'number') && app.hints.length}
        <label class="check"><input type="checkbox" bind:checked={app.showHints} /> {t('showHints')}</label>
      {/if}
    </div>
  {/if}
</header>

<style>
  header {
    grid-column: 1 / -1;
    background: var(--panel);
    border-bottom: 4px solid var(--taupe);
    padding: 8px 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    z-index: 10;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .title {
    margin-right: 6px;
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--accent);
    font-family: var(--title-font);
    font-weight: normal;
    font-size: 22px;
  }
  .title img {
    height: 28px;
    width: auto;
  }
  .sep {
    width: 1px;
    height: 24px;
    background: var(--border);
  }
  .spacer {
    flex: 1;
  }
  .group {
    display: flex;
    gap: 4px;
  }
  .ico {
    font-weight: 700;
    min-width: 12px;
    text-align: center;
  }
  .field {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
  }
  .swatch {
    padding: 5px;
  }
  .swatch span {
    display: block;
    width: 16px;
    height: 16px;
    border-radius: 50%;
  }
  .zoom {
    min-width: 42px;
    text-align: center;
    color: var(--muted);
  }
  .sub {
    color: var(--muted);
    font-size: 13px;
  }
  .tip {
    flex: 1;
  }
  .check {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .lang {
    font-size: 12px;
  }
</style>
