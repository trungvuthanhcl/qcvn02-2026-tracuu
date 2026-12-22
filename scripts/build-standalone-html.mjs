import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { build } from 'vite';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const RELEASE_DIR = path.join(ROOT, 'release');
const TMP_DIST = path.join(ROOT, '.dist-single');

function gzipBase64(filePath) {
  const buf = fs.readFileSync(filePath);
  return zlib.gzipSync(buf, { level: 9 }).toString('base64');
}

function escapeInlineScript(code) {
  return code.replace(/<\/script/gi, '<\\/script');
}

async function main() {
  fs.mkdirSync(RELEASE_DIR, { recursive: true });
  fs.rmSync(TMP_DIST, { recursive: true, force: true });

  console.log('1. Building IIFE bundle with Vite...');
  await build({
    root: ROOT,
    configFile: false,
    publicDir: false,
    build: {
      outDir: TMP_DIST,
      emptyOutDir: true,
      assetsInlineLimit: 200000,
      cssCodeSplit: false,
      rollupOptions: {
        input: path.join(ROOT, 'src', 'main.js'),
        output: {
          format: 'iife',
          name: 'QCVN02App',
          inlineDynamicImports: true,
          entryFileNames: 'bundle.js',
          assetFileNames: 'bundle.[ext]',
        },
      },
    },
  });

  const jsCode = fs.readFileSync(path.join(TMP_DIST, 'bundle.js'), 'utf-8');
  const cssPath = path.join(TMP_DIST, 'bundle.css');
  const cssCode = fs.existsSync(cssPath) ? fs.readFileSync(cssPath, 'utf-8') : '';

  console.log('2. Compressing QCVN 02 data (34 provinces, 3,321 communes, 155 stations & Appendix B)...');
  const embedded = {
    provinces: gzipBase64(path.join(PUBLIC_DIR, 'data', 'provinces.json')),
    communes: gzipBase64(path.join(PUBLIC_DIR, 'data', 'communes.json')),
    stations: gzipBase64(path.join(PUBLIC_DIR, 'data', 'stations.json')),
    windRoses: gzipBase64(path.join(PUBLIC_DIR, 'data', 'wind_roses.json')),
    appendixB: gzipBase64(path.join(PUBLIC_DIR, 'data', 'appendix_b.json')),
    geoms: {},
    maps: {},
  };

  const geomsDir = path.join(PUBLIC_DIR, 'data', 'geoms');
  for (const fn of fs.readdirSync(geomsDir).sort()) {
    if (!fn.endsWith('.json')) continue;
    const key = fn.replace(/\.json$/, '');
    embedded.geoms[key] = gzipBase64(path.join(geomsDir, fn));
  }

  console.log('3. Embedding 11 official QCVN 02 zoning maps...');
  const mapsDir = path.join(PUBLIC_DIR, 'maps');
  for (const fn of fs.readdirSync(mapsDir).sort()) {
    if (!fn.endsWith('.jpg')) continue;
    const b64 = fs.readFileSync(path.join(mapsDir, fn)).toString('base64');
    embedded.maps[`/maps/${fn}`] = `data:image/jpeg;base64,${b64}`;
  }

  const faviconB64 = fs.readFileSync(path.join(PUBLIC_DIR, 'favicon.svg')).toString('base64');

  console.log('4. Assembling standalone single-file HTML...');
  let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');

  // Inline favicon
  html = html.replace(
    /<link rel="icon"[^>]*href="\.?\/favicon\.svg"[^>]*>/i,
    `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${faviconB64}" />`
  );

  // Inject CSS before </head>
  html = html.replace('</head>', `<style>\n${cssCode}\n</style>\n</head>`);

  // Replace module script with embedded data + IIFE classic script (works cleanly over file://)
  const payloadScript = `<script>window.__QCVN02_EMBEDDED__ = ${JSON.stringify(embedded)};</script>`;
  const appScript = `<script>\n${escapeInlineScript(jsCode)}\n</script>`;
  html = html.replace(
    /<script\s+type="module"\s+src="\/src\/main\.js"\s*><\/script>/i,
    `${payloadScript}\n${appScript}`
  );

  const outFile = path.join(RELEASE_DIR, 'QCVN02-2026-Standalone.html');
  fs.writeFileSync(outFile, html, 'utf-8');
  fs.rmSync(TMP_DIST, { recursive: true, force: true });

  const sizeMB = (fs.statSync(outFile).size / (1024 * 1024)).toFixed(2);
  console.log(`SUCCESS: Created ${outFile} (${sizeMB} MB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
