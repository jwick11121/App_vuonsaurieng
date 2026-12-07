import express from 'express';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_GIST_URL =
  'https://gist.githubusercontent.com/jwick11121/f78c3a9372300b4b536d09043623888a/raw/tunnel.json';

function normalizeGistUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/raw\/[0-9a-f]{40}\//i, '/raw/');
}

function parseGistUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(normalizeGistUrl(rawUrl));
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname.toLowerCase() !== 'gist.githubusercontent.com') return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseTunnelBaseUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim().replace(/\/+$/, ''));
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.hostname.toLowerCase().endsWith('.trycloudflare.com')) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isAllowedWriteEndpoint(method: 'POST' | 'DELETE', endpoint: string): boolean {
  if (method === 'POST') {
    return endpoint === '/api/crop/config' || endpoint === '/api/crop/event';
  }
  if (method === 'DELETE') {
    return /^\/api\/crop\/event\/\d+$/.test(endpoint);
  }
  return false;
}

async function createServer() {
  const app = express();
  app.use(express.json());
  const httpServer = http.createServer(app);

  app.get('/api/health', (_req, res) => {
    res.json({ok: true});
  });

  // Web preview fallback: resolve Cloudflare Tunnel URL from GitHub Gist
  app.get('/api/gist-url', async (req, res) => {
    const gistRaw =
      typeof req.query.gist === 'string' && req.query.gist.trim()
        ? req.query.gist.trim()
        : DEFAULT_GIST_URL;
    const parsed = parseGistUrl(gistRaw);
    if (!parsed) {
      res.status(400).json({error: 'URL Gist không hợp lệ'});
      return;
    }

    try {
      const separator = parsed.search ? '&' : '?';
      const response = await fetch(`${parsed.toString()}${separator}t=${Date.now()}`, {
        cache: 'no-store',
        headers: {'Cache-Control': 'no-cache'},
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        res.status(response.status).json({error: `Gist trả về mã ${response.status}`});
        return;
      }
      const data = await response.json();
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Không thể đọc dữ liệu từ Gist',
      });
    }
  });

  // Web preview fallback: proxy GET requests (/api/status, /api/history, /api/crop) to Raspberry Pi Cloudflare Tunnel
  app.get('/api/pi-proxy', async (req, res) => {
    const base = typeof req.query.base === 'string' ? req.query.base.trim().replace(/\/+$/, '') : '';
    const endpoint = typeof req.query.endpoint === 'string' ? req.query.endpoint.trim() : '';
    const readKey = typeof req.query.k === 'string' ? req.query.k.trim() : '';

    const allowedEndpoints = ['/api/status', '/api/history', '/api/crop'];
    if (!allowedEndpoints.includes(endpoint)) {
      res.status(400).json({error: 'Endpoint không được phép'});
      return;
    }

    const parsedBase = parseTunnelBaseUrl(base);
    if (!parsedBase) {
      res.status(400).json({error: 'Địa chỉ Raspberry Pi không hợp lệ (chỉ hỗ trợ https://*.trycloudflare.com)'});
      return;
    }

    try {
      const targetUrl = new URL(`${parsedBase.origin}${endpoint}`);
      if (readKey) {
        targetUrl.searchParams.set('k', readKey);
      }

      const response = await fetch(targetUrl.toString(), {
        cache: 'no-store',
        headers: {Accept: 'application/json'},
        signal: AbortSignal.timeout(9000),
      });
      const text = await response.text();
      if (!response.ok) {
        res.status(response.status).json({
          error: response.status === 401 ? 'Sai khóa truy cập' : `Pi trả về mã ${response.status}`,
          status: response.status,
          detail: text.slice(0, 200),
        });
        return;
      }
      res.setHeader('Content-Type', 'application/json');
      res.send(text);
    } catch (err) {
      const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      res.status(502).json({
        error: isTimeout ? 'Hết thời gian chờ kết nối Pi' : 'Không kết nối được tới Raspberry Pi',
      });
    }
  });

  // Web preview fallback: proxy crop config/event POST & DELETE mutations with X-Key header
  app.post('/api/pi-proxy', async (req, res) => {
    const base = typeof req.query.base === 'string' ? req.query.base.trim().replace(/\/+$/, '') : '';
    const endpoint = typeof req.query.endpoint === 'string' ? req.query.endpoint.trim() : '';
    const readKey = typeof req.query.k === 'string' ? req.query.k.trim() : '';
    const adminKey = req.header('x-key') || '';

    if (!isAllowedWriteEndpoint('POST', endpoint)) {
      res.status(400).json({error: 'Endpoint ghi không được phép'});
      return;
    }

    const parsedBase = parseTunnelBaseUrl(base);
    if (!parsedBase) {
      res.status(400).json({error: 'Địa chỉ Raspberry Pi không hợp lệ (chỉ hỗ trợ https://*.trycloudflare.com)'});
      return;
    }

    try {
      const targetUrl = new URL(`${parsedBase.origin}${endpoint}`);
      if (readKey) targetUrl.searchParams.set('k', readKey);

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (adminKey) headers['X-Key'] = adminKey;

      const response = await fetch(targetUrl.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify(req.body ?? {}),
        signal: AbortSignal.timeout(9000),
      });
      const text = await response.text();
      res.status(response.status).setHeader('Content-Type', 'application/json').send(text || '{}');
    } catch (err) {
      const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      res.status(502).json({
        error: isTimeout ? 'Hết thời gian chờ kết nối Pi' : 'Không kết nối được tới Raspberry Pi',
      });
    }
  });

  app.delete('/api/pi-proxy', async (req, res) => {
    const base = typeof req.query.base === 'string' ? req.query.base.trim().replace(/\/+$/, '') : '';
    const endpoint = typeof req.query.endpoint === 'string' ? req.query.endpoint.trim() : '';
    const readKey = typeof req.query.k === 'string' ? req.query.k.trim() : '';
    const adminKey = req.header('x-key') || '';

    if (!isAllowedWriteEndpoint('DELETE', endpoint)) {
      res.status(400).json({error: 'Endpoint xóa không được phép'});
      return;
    }

    const parsedBase = parseTunnelBaseUrl(base);
    if (!parsedBase) {
      res.status(400).json({error: 'Địa chỉ Raspberry Pi không hợp lệ (chỉ hỗ trợ https://*.trycloudflare.com)'});
      return;
    }

    try {
      const targetUrl = new URL(`${parsedBase.origin}${endpoint}`);
      if (readKey) targetUrl.searchParams.set('k', readKey);

      const headers: Record<string, string> = {Accept: 'application/json'};
      if (adminKey) headers['X-Key'] = adminKey;

      const response = await fetch(targetUrl.toString(), {
        method: 'DELETE',
        headers,
        signal: AbortSignal.timeout(9000),
      });
      const text = await response.text();
      res.status(response.status).setHeader('Content-Type', 'application/json').send(text || '{}');
    } catch (err) {
      const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      res.status(502).json({
        error: isTimeout ? 'Hết thời gian chờ kết nối Pi' : 'Không kết nối được tới Raspberry Pi',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const hmrEnabled = process.env.DISABLE_HMR !== 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrEnabled ? {server: httpServer} : false,
        ws: {server: httpServer},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

createServer();
