<script lang="ts">
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { loadSignatureCanvas } from '../lib/images';

  let input: HTMLInputElement;
  let removeBackground = $state(true);
  let previewUrl = $state<string | null>(null);
  let error = $state(false);

  const dialog = $derived(app.signatureDialog);

  // Live preview of the (optionally background-removed) signature.
  $effect(() => {
    const file = dialog?.file;
    const remove = removeBackground;
    if (!file) return;
    let url: string | null = null;
    let cancelled = false;
    error = false;
    loadSignatureCanvas(file, remove)
      .then((c) => new Promise<Blob | null>((r) => c.toBlob(r, 'image/png')))
      .then((blob) => {
        if (cancelled || !blob) return;
        url = URL.createObjectURL(blob);
        previewUrl = url;
      })
      .catch(() => (error = true));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  });

  async function place() {
    if (!dialog?.file) return;
    const { file, at } = dialog;
    app.signatureDialog = null;
    await app.placeSignature(file, removeBackground, at);
  }

  function asProof() {
    const file = dialog?.file;
    app.signatureDialog = null;
    if (file instanceof File) void app.addFiles([file], 'proof');
  }
</script>

<div class="modal-backdrop">
  <div class="modal" role="dialog" aria-modal="true" aria-labelledby="sig-title">
    <h3 id="sig-title">{t('signatureTitle')}</h3>
    <p>{t('signatureHelp')}</p>

    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div
      class="preview"
      class:checker={removeBackground}
      onclick={() => input.click()}
      ondragover={(e) => e.preventDefault()}
      ondrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const f = e.dataTransfer?.files?.[0];
        if (f && app.signatureDialog) app.signatureDialog = { ...app.signatureDialog, file: f };
      }}
    >
      {#if dialog?.file && previewUrl && !error}
        <img src={previewUrl} alt="" />
      {:else if error}
        <span class="err">{t('brokenFile', { name: (dialog?.file as File)?.name ?? '' })}</span>
      {:else}
        <button>{t('signatureChoose')}</button>
      {/if}
    </div>
    <input
      bind:this={input}
      type="file"
      accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
      hidden
      onchange={(e) => {
        const f = e.currentTarget.files?.[0];
        if (f && app.signatureDialog) app.signatureDialog = { ...app.signatureDialog, file: f };
        e.currentTarget.value = '';
      }}
    />

    <label class="check"><input type="checkbox" bind:checked={removeBackground} /> {t('removeBackground')}</label>

    <div class="actions">
      {#if dialog?.at && dialog.file}
        <button class="link" onclick={asProof}>{t('addProofs')}</button>
      {/if}
      <span class="spacer"></span>
      <button onclick={() => (app.signatureDialog = null)}>{t('cancel')}</button>
      <button class="primary" disabled={!dialog?.file || error} onclick={place}>{t('place_it')}</button>
    </div>
  </div>
</div>

<style>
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
    width: min(520px, 94vw);
    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.25);
  }
  h3 {
    margin: 0 0 8px;
  }
  p {
    margin: 0 0 14px;
    color: var(--muted);
    line-height: 1.45;
  }
  .preview {
    height: 170px;
    border: 1px dashed var(--border);
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    overflow: hidden;
    background: #fff;
  }
  .preview.checker {
    background-color: #fff;
    background-image: linear-gradient(45deg, #efe4d2 25%, transparent 25%), linear-gradient(-45deg, #efe4d2 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #efe4d2 75%), linear-gradient(-45deg, transparent 75%, #efe4d2 75%);
    background-size: 16px 16px;
    background-position: 0 0, 0 8px, 8px -8px, -8px 0;
  }
  .preview img {
    max-width: 100%;
    max-height: 100%;
  }
  .err {
    color: var(--danger);
    padding: 12px;
  }
  .check {
    display: flex;
    gap: 6px;
    align-items: center;
    margin: 12px 0 16px;
  }
  .actions {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .spacer {
    flex: 1;
  }
  .link {
    border: none;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    padding: 0;
  }
</style>
