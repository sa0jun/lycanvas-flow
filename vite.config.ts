import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const sharedProjectsPath = path.resolve(__dirname, '.lycanvas-shared-projects.json');

function readRequestBody(request: import('node:http').IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

function sharedProjectsPlugin(): Plugin {
  return {
    name: 'lycanvas-shared-projects',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const url = request.url?.split('?')[0];
        if (url !== '/api/projects') {
          next();
          return;
        }

        response.setHeader('Content-Type', 'application/json; charset=utf-8');

        if (request.method === 'GET') {
          try {
            const content = await readFile(sharedProjectsPath, 'utf8');
            response.end(content);
          } catch {
            response.end('[]');
          }
          return;
        }

        if (request.method === 'PUT') {
          try {
            const body = await readRequestBody(request);
            const parsed = JSON.parse(body);
            if (!Array.isArray(parsed)) {
              response.statusCode = 400;
              response.end(JSON.stringify({ error: 'projects must be an array' }));
              return;
            }
            await mkdir(path.dirname(sharedProjectsPath), { recursive: true });
            await writeFile(sharedProjectsPath, JSON.stringify(parsed), 'utf8');
            response.end(JSON.stringify({ ok: true }));
          } catch (error) {
            response.statusCode = 500;
            response.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
          }
          return;
        }

        response.statusCode = 405;
        response.end(JSON.stringify({ error: 'method not allowed' }));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), sharedProjectsPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
});
