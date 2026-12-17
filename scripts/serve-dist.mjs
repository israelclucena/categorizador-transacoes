// Serve estático de dist/categorizador-transacoes/browser (gerado por
// `npm run build`) numa porta efêmera, sem backend/framework extra -- só
// para provar que o build funciona fora do `ng serve` (file/servidor
// simples, ver <base href="./"> em angular.json). Reusado por:
//   - `npm run demo`: serve até Ctrl+C (uso manual).
//   - scripts/smoke-demo.mjs: serve em-processo, fecha ao final (zero-serving).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const distDir = path.join(root, 'dist', 'categorizador-transacoes', 'browser');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

export function startServer(port = 0, rootDir = distDir) {
  if (!existsSync(path.join(rootDir, 'index.html'))) {
    const dica =
      rootDir === distDir ? ' -- rode "npm run build" antes de "npm run demo".' : ' -- confira o diretório servido.';
    return Promise.reject(new Error(`"index.html" não encontrado em ${rootDir}${dica}`));
  }
  const server = createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      let filePath = path.join(rootDir, urlPath === '/' ? 'index.html' : `.${urlPath}`);
      if (!filePath.startsWith(rootDir)) {
        res.writeHead(403).end('forbidden');
        return;
      }
      let info;
      try {
        info = await stat(filePath);
      } catch {
        filePath = path.join(rootDir, 'index.html'); // fallback: app de uma página só
        info = await stat(filePath);
      }
      if (info.isDirectory()) filePath = path.join(filePath, 'index.html');
      const body = await readFile(filePath);
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
      res.end(body);
    } catch (erro) {
      res.writeHead(500).end(String(erro));
    }
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const portaPedida = Number(process.env.DEMO_PORT ?? 0);
  const { port } = await startServer(portaPedida);
  console.log(`Demo estático (dist/) em http://localhost:${port} -- Ctrl+C para encerrar.`);
}
