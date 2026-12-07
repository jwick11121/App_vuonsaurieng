process.env.NODE_ENV = 'production';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

function inlineSingleFileWebPlugin(): Plugin {
  return {
    name: 'inline-single-file-web',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const htmlEntry = Object.values(bundle).find(
        (item) => item.type === 'asset' && item.fileName === 'index.html',
      );
      if (!htmlEntry || htmlEntry.type !== 'asset') return;

      let html =
        typeof htmlEntry.source === 'string'
          ? htmlEntry.source
          : Buffer.from(htmlEntry.source).toString('utf8');

      // Inline SVG favicon and drop external PNG icon links so single file works standalone with 0 404s
      const svgPath = path.resolve(import.meta.dirname, 'public/icon.svg');
      if (fs.existsSync(svgPath)) {
        const svgRaw = fs.readFileSync(svgPath, 'utf8').trim();
        const svgDataUri = `data:image/svg+xml,${encodeURIComponent(svgRaw)}`;
        html = html.replace(
          /<link\s+rel="icon"[^>]*href="[^"]*"[^>]*>/i,
          () => `<link rel="icon" type="image/svg+xml" href="${svgDataUri}" />`,
        );
      }
      html = html.replace(/<link\s+rel="apple-touch-icon"[^>]*>\s*/gi, '');

      // Collect and remove all CSS assets from bundle
      const cssParts: string[] = [];
      for (const [fileName, asset] of Object.entries(bundle)) {
        if (asset.type === 'asset' && fileName.endsWith('.css')) {
          const css =
            typeof asset.source === 'string'
              ? asset.source
              : Buffer.from(asset.source).toString('utf8');
          cssParts.push(css);
          delete bundle[fileName];
          const escapedName = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          html = html.replace(
            new RegExp(`<link\\s+rel="stylesheet"[^>]*href="[^"]*${escapedName}"[^>]*>\\s*`, 'gi'),
            '',
          );
        }
      }

      if (cssParts.length > 0) {
        const combinedCss = cssParts.join('\n');
        html = html.replace('</head>', () => `<style>\n${combinedCss}\n</style>\n</head>`);
      }

      // Collect and remove all JS chunks from bundle
      const jsParts: string[] = [];
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (chunk.type === 'chunk') {
          jsParts.push(chunk.code);
          delete bundle[fileName];
          const escapedName = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          html = html.replace(
            new RegExp(`<script[^>]*src="[^"]*${escapedName}"[^>]*></script>\\s*`, 'gi'),
            '',
          );
          html = html.replace(
            new RegExp(`<link\\s+rel="modulepreload"[^>]*href="[^"]*${escapedName}"[^>]*>\\s*`, 'gi'),
            '',
          );
        }
      }

      if (jsParts.length > 0) {
        const safeJs = jsParts.join('\n').replace(/<\/script/gi, '<\\/script');
        html = html.replace(
          '</body>',
          () => `<script type="module">\n${safeJs}\n</script>\n</body>`,
        );
      }

      htmlEntry.source = html;
    },
  };
}

export default defineConfig(() => {
  return {
    mode: 'production',
    base: './',
    define: {
      'import.meta.env.VITE_PI_WEB_EXPORT': JSON.stringify('true'),
    },
    plugins: [react(), tailwindcss(), inlineSingleFileWebPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      outDir: 'web',
      emptyOutDir: true,
      copyPublicDir: false,
      assetsInlineLimit: 100_000_000,
      cssCodeSplit: false,
      rolldownOptions: {
        output: {
          codeSplitting: false,
        },
      },
    },
  };
});
