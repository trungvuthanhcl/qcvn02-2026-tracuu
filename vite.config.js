import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

export default defineConfig({
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    cors: true,
    fs: {
      strict: false,
    },
  },
  plugins: [
    {
      name: 'qcvn02-static-logger',
      configureServer(server) {
        const publicDir = path.resolve(process.cwd(), 'public');
        server.middlewares.use((req, res, next) => {
          const urlPath = (req.url || '').split('?')[0];
          if (urlPath.startsWith('/data/') || urlPath.startsWith('/maps/')) {
            const safeRel = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
            const fullPath = path.join(publicDir, safeRel);
            if (fullPath.startsWith(publicDir) && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
              const ext = path.extname(fullPath).toLowerCase();
              const mime =
                ext === '.json'
                  ? 'application/json; charset=utf-8'
                  : ext === '.jpg' || ext === '.jpeg'
                    ? 'image/jpeg'
                    : ext === '.png'
                      ? 'image/png'
                      : 'application/octet-stream';
              console.log(`[STATIC 200] ${urlPath} (${fs.statSync(fullPath).size} bytes)`);
              res.statusCode = 200;
              res.setHeader('Content-Type', mime);
              res.setHeader('Cache-Control', 'no-cache');
              fs.createReadStream(fullPath).pipe(res);
              return;
            }
            console.log(`[STATIC MISS] ${urlPath} -> ${fullPath}`);
          }
          next();
        });
      },
    },
  ],
});
