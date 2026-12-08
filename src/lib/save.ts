import { isTauri } from '@tauri-apps/api/core';

/**
 * Lets the user pick where to save and writes the file.
 * Returns the chosen file name, or null if the user cancelled.
 */
export async function saveFile(bytes: Uint8Array, suggestedName: string): Promise<string | null> {
  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeFile } = await import('@tauri-apps/plugin-fs');
    const path = await save({
      defaultPath: suggestedName,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (!path) return null;
    const finalPath = /\.pdf$/i.test(path) ? path : `${path}.pdf`;
    await writeFile(finalPath, bytes);
    return finalPath.split(/[\\/]/).pop() ?? finalPath;
  }
  // Plain browser (development): download.
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = suggestedName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return suggestedName;
}
