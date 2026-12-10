<script lang="ts">
  import { tick } from 'svelte';
  import { app } from '../lib/app.svelte';
  import { datePartText, formatHungarianDate, todayIso } from '../lib/dates';
  import { drag, onTap } from '../lib/drag';
  import { FORM_FONT_FAMILY } from '../lib/font';
  import { NUMBER_CHARS, sanitizeNumber } from '../lib/formData';
  import { t } from '../lib/i18n.svelte';
  import { layoutText, PAD_X, PAD_Y, singleLineBoxHeight, LINE_HEIGHT } from '../lib/textLayout';
  import type { TextOverlay } from '../lib/types';

  let { id, zoom }: { id: string; zoom: number } = $props();

  // Looked up from the app state (instead of a prop) so edits go straight to the shared state.
  const o = $derived(app.overlays.find((x): x is TextOverlay => x.id === id && x.kind === 'text')!);

  let root: HTMLDivElement;
  let textarea = $state<HTMLTextAreaElement>();
  let editing = $state(false);
  let datePicker = $state(false);
  let dateValue = $state(todayIso());
  // Birth dates and split dates ("……év……hónap……nap") have no place prefix.
  const withPlace = $derived(!o.noPlace && !o.dateGroup);
  const datePreview = $derived(
    o.dateGroup
      ? (['year', 'month', 'day'] as const).map((p) => datePartText(dateValue, p)).join(' · ')
      : formatHungarianDate(dateValue, withPlace ? app.place : ''),
  );

  const layout = $derived(app.metrics ? layoutText(o.text, o.w, o.h, o.fontSize, app.metrics) : null);
  const selected = $derived(app.selectedId === o.id);

  // Focus requests from the app (new box, Tab navigation).
  $effect(() => {
    if (app.focusId === o.id) {
      app.focusId = null;
      void startEditing();
    }
  });

  async function startEditing() {
    editing = true;
    app.selectedId = o.id;
    if (o.date && !o.text) {
      if (o.isoDate) dateValue = o.isoDate;
      datePicker = true;
    }
    await tick();
    textarea?.focus();
    textarea?.setSelectionRange(o.text.length, o.text.length);
  }

  function inside(el: EventTarget | null) {
    return el instanceof Node && root?.contains(el);
  }

  function onBlur(e: FocusEvent) {
    if (inside(e.relatedTarget)) return; // e.g. moving into the date picker
    if (o.numeric) o.text = sanitizeNumber(o.text).trim();
    editing = false;
    datePicker = false;
    app.finishText(o.id);
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Tab') {
      e.preventDefault();
      app.focusNextField(o.id, e.shiftKey);
      textarea?.blur();
    } else if (e.key === 'Enter' && !e.shiftKey && o.h <= singleLineBoxHeight(o.fontSize) + 0.5) {
      // One-line field: Enter jumps to the next field (e.g. the next dotted line).
      e.preventDefault();
      if (app.focusNextField(o.id)) textarea?.blur();
    } else if (e.key === 'Enter' && e.shiftKey) {
      // New line inside the box: make room for it.
      const lines = (o.text.match(/\n/g)?.length ?? 0) + 2;
      const needed = lines * o.fontSize * LINE_HEIGHT + 2 * PAD_Y;
      if (needed > o.h) o.h = needed;
    } else if (e.key === 'Escape') {
      textarea?.blur();
    }
  }

  function startMove(e: PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    const x0 = o.x;
    const y0 = o.y;
    app.selectedId = o.id;
    drag(
      e,
      (dx, dy) => {
        o.x = x0 + dx / zoom;
        o.y = y0 + dy / zoom;
      },
      (moved, cancelled) => {
        if (moved) app.commit();
        else if (!cancelled) void startEditing();
      },
    );
  }

  function startResize(e: PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    const w0 = o.w;
    const h0 = o.h;
    drag(
      e,
      (dx, dy) => {
        o.w = Math.max(20, w0 + dx / zoom);
        o.h = Math.max(singleLineBoxHeight(5), h0 + dy / zoom);
      },
      (moved) => {
        if (moved) app.commit();
        textarea?.focus();
      },
    );
  }

  // ----- number fields: only digits and number punctuation can be entered -----
  function onBeforeInput(e: InputEvent) {
    if (o.numeric && e.data && [...e.data].some((ch) => !NUMBER_CHARS.test(ch))) e.preventDefault();
  }

  function onPaste(e: ClipboardEvent) {
    if (!o.numeric || !textarea) return;
    e.preventDefault();
    const clean = sanitizeNumber(e.clipboardData?.getData('text/plain') ?? '');
    textarea.setRangeText(clean, textarea.selectionStart, textarea.selectionEnd, 'end');
    o.text = textarea.value;
  }

  function toggleNumeric() {
    o.numeric = !o.numeric;
    if (o.numeric) o.text = sanitizeNumber(o.text);
    app.commit();
    textarea?.focus();
  }

  function insertDate() {
    if (o.dateGroup) app.fillDateGroup(o.dateGroup, dateValue);
    else {
      o.text = formatHungarianDate(dateValue, withPlace ? app.place : '');
      o.isoDate = dateValue;
    }
    datePicker = false;
    textarea?.focus();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  bind:this={root}
  class="tbox"
  class:selected
  class:editing
  class:empty={!o.text}
  class:numeric={o.numeric}
  style="left:{o.x * zoom}px;top:{o.y * zoom}px;width:{o.w * zoom}px;height:{o.h * zoom}px;color:{o.color};font-family:{FORM_FONT_FAMILY}"
  onpointerdown={(e) => {
    e.stopPropagation();
    if (!editing) {
      // Mouse: edit at once. Touch: only on a tap, so a finger can scroll across filled boxes.
      if (e.pointerType === 'mouse') e.preventDefault();
      onTap(e, () => void startEditing());
    }
  }}
>
  {#if layout}
    {#if editing}
      <textarea
        bind:this={textarea}
        bind:value={o.text}
        spellcheck="false"
        inputmode={o.numeric ? 'decimal' : undefined}
        onbeforeinput={onBeforeInput}
        onpaste={onPaste}
        style="font-size:{layout.fontSize * zoom}px;line-height:{layout.lineHeight * zoom}px;padding:{PAD_Y * zoom}px {PAD_X * zoom}px"
        onblur={onBlur}
        onkeydown={onKeydown}
      ></textarea>
    {:else}
      {#each layout.lines as line, i (i)}
        <div
          class="line"
          style="top:{layout.lineTops[i] * zoom}px;left:{PAD_X * zoom}px;font-size:{layout.fontSize * zoom}px;line-height:{layout.lineHeight * zoom}px;height:{layout.lineHeight * zoom}px"
>{line}</div>
      {/each}
    {/if}
  {/if}

  {#if selected || editing}
    <span class="grip" title={t('move')} onpointerdown={startMove}>⠿</span>
    <span class="resize" title={t('resize')} onpointerdown={startResize}></span>
    <button
      class="del"
      title={t('delete')}
      tabindex="-1"
      onpointerdown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onclick={() => app.remove(o.id)}>✕</button
    >
    <button
      class="typebtn"
      class:on={o.numeric}
      style="--slot:{o.date ? 2 : 1}"
      title={o.numeric ? t('toText') : t('toNumber')}
      tabindex="-1"
      onpointerdown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onclick={toggleNumeric}>{o.numeric ? '123' : 'Abc'}</button
    >
    {#if o.date}
      <button
        class="datebtn"
        title={t('insertDate')}
        tabindex="-1"
        onpointerdown={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onclick={() => (datePicker = !datePicker)}>📅</button
      >
    {/if}
  {/if}

  {#if datePicker}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="datepop" onpointerdown={(e) => e.stopPropagation()}>
      <input type="date" bind:value={dateValue} onblur={onBlur} />
      {#if withPlace}
        <input type="text" placeholder={t('place')} bind:value={app.place} onblur={onBlur} />
      {/if}
      <span class="preview">{datePreview}</span>
      <button class="primary" onclick={insertDate} onblur={onBlur}>{t('insert')}</button>
    </div>
  {/if}
</div>

<style>
  .tbox {
    position: absolute;
    border-radius: 2px;
    cursor: text;
  }
  .tbox:hover,
  .tbox.empty {
    outline: 1px dashed rgba(194, 62, 29, 0.45);
  }
  .tbox.selected,
  .tbox.editing {
    outline: 1px solid var(--accent);
    background: rgba(248, 225, 212, 0.35);
  }
  .line {
    position: absolute;
    white-space: pre;
    font-kerning: none;
    pointer-events: none;
  }
  textarea {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    border: none;
    outline: none;
    resize: none;
    overflow: hidden;
    background: transparent;
    color: inherit;
    font-family: inherit;
    font-kerning: none;
    white-space: pre-wrap;
    overflow-wrap: break-word;
  }
  .grip,
  .resize {
    touch-action: none; /* dragging moves / resizes instead of scrolling */
  }
  .grip {
    position: absolute;
    left: -18px;
    top: 50%;
    transform: translateY(-50%);
    width: 16px;
    height: 20px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 14px;
    color: var(--accent);
    background: #fff;
    border: 1px solid var(--accent);
    border-radius: 3px;
    cursor: move;
    font-family: system-ui, sans-serif;
  }
  .resize {
    position: absolute;
    right: -5px;
    bottom: -5px;
    width: 10px;
    height: 10px;
    background: #fff;
    border: 2px solid var(--accent);
    border-radius: 2px;
    cursor: nwse-resize;
  }
  .tbox {
    --btn: 20px;
    --btn-font: 11px;
  }
  .del,
  .datebtn,
  .typebtn {
    position: absolute;
    top: calc(-1 * var(--btn) - 4px);
    padding: 0;
    width: var(--btn);
    height: var(--btn);
    justify-content: center;
    font-size: var(--btn-font);
    font-family: system-ui, sans-serif;
  }
  .del {
    right: -2px;
    color: var(--danger);
    border-color: var(--danger);
  }
  .datebtn {
    right: calc(var(--btn) + 2px);
  }
  .typebtn {
    right: calc(var(--slot, 1) * (var(--btn) + 3px));
    width: auto;
    padding: 0 4px;
    font-size: calc(var(--btn-font) - 1px);
    font-weight: 700;
  }
  /* Touch screens: finger-sized handles and buttons. */
  @media (pointer: coarse) {
    .tbox {
      --btn: 34px;
      --btn-font: 15px;
    }
    .grip {
      left: -38px;
      width: 32px;
      height: 40px;
      font-size: 22px;
      border-radius: 6px;
    }
    .resize {
      right: -15px;
      bottom: -15px;
      width: 30px;
      height: 30px;
      border-radius: 50%;
    }
    .typebtn {
      padding: 0 8px;
    }
  }
  .typebtn.on {
    color: #b06000;
    border-color: #d08700;
  }
  .tbox.numeric:hover,
  .tbox.numeric.empty {
    outline-color: rgba(208, 135, 0, 0.7);
  }
  .tbox.numeric.selected,
  .tbox.numeric.editing {
    outline-color: #d08700;
    background: rgba(255, 236, 200, 0.35);
  }
  .datepop {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    width: 220px;
    background: #fff;
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
    font-family: system-ui, sans-serif;
    color: var(--text);
    cursor: default;
  }
  .datepop input {
    padding: 4px 6px;
    border: 1px solid var(--border);
    border-radius: 4px;
  }
  .preview {
    color: var(--muted);
    font-size: 12px;
  }
</style>
