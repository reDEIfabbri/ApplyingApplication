/// <reference types="vitest/config" />
import { defineConfig, searchForWorkspaceRoot, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import fs from 'node:fs';
import path from 'node:path';

// pdf.js loads some resources at runtime (wasm image decoders, standard fonts,
// colour profiles, CJK character maps). They are served/bundled under /pdfjs/.
const PDFJS_ASSET_DIRS = ['wasm', 'standard_fonts', 'cmaps', 'iccs'];

function pdfjsAssets(): Plugin {
  const pdfjsRoot = fs.realpathSync(path.resolve('node_modules/pdfjs-dist'));
  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, '');
        const file = path.join(pdfjsRoot, rel);
        const top = rel.split('/')[0];
        if (!PDFJS_ASSET_DIRS.includes(top) || !file.startsWith(pdfjsRoot) || !fs.existsSync(file)) {
          return next();
        }
        if (file.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
        fs.createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const dir of PDFJS_ASSET_DIRS) {
        const abs = path.join(pdfjsRoot, dir);
        if (!fs.existsSync(abs)) continue;
        for (const name of fs.readdirSync(abs)) {
          const file = path.join(abs, name);
          if (!fs.statSync(file).isFile()) continue;
          this.emitFile({ type: 'asset', fileName: `pdfjs/${dir}/${name}`, source: fs.readFileSync(file) });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [svelte(), pdfjsAssets()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    fs: {
      // node_modules may be a symlink to another disk (see README); allow its real path.
      allow: [searchForWorkspaceRoot(process.cwd()), fs.realpathSync(path.resolve('node_modules'))],
    },
    watch: { ignored: ['**/src-tauri/**'] },
  },
  build: {
    // Oldest WebViews we target: Safari/WKWebView 16, WebView2 (Chromium), WebKitGTK 2.4x.
    target: ['es2022', 'safari16'],
    chunkSizeWarningLimit: 4000,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
