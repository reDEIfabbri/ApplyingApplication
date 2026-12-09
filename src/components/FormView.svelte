<script lang="ts">
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import FormPage from './FormPage.svelte';

  let input: HTMLInputElement;

  function onWheel(e: WheelEvent) {
    if (!e.ctrlKey || !app.formName) return;
    e.preventDefault();
    app.zoom = Math.min(3, Math.max(0.5, app.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
  }
</script>

{#if app.formName}
  <div class="pages" onwheel={onWheel}>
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
    onclick={() => input.click()}
    onkeydown={(e) => e.key === 'Enter' && input.click()}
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
