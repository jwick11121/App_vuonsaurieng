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

  // Server-side proxy for WeatherAPI.com storm/cyclone alerts & wind gusts (never exposes key to client)
  let weatherAlertCache: {
    key: string;
    at: number;
    payload: {
      configured: boolean;
      alerts: Array<Record<string, unknown>>;
      current_gust_kmh: number | null;
      forecast_gusts: Array<{d: string; gust_max: number | null}>;
    };
  } | null = null;

  app.get('/api/weather-alerts', async (req, res) => {
    const apiKey = (process.env.WEATHERAPI_KEY || '').trim();
    if (!apiKey) {
      res.json({configured: false, alerts: [], current_gust_kmh: null, forecast_gusts: []});
      return;
    }

    const latRaw = typeof req.query.lat === 'string' ? req.query.lat.trim() : '';
    const lonRaw = typeof req.query.lon === 'string' ? req.query.lon.trim() : '';
    const lat = latRaw || (process.env.ORCHARD_LAT || '').trim();
    const lon = lonRaw || (process.env.ORCHARD_LON || '').trim();
    if (!lat || !lon || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) {
      res.json({configured: true, alerts: [], current_gust_kmh: null, forecast_gusts: []});
      return;
    }

    const cacheKey = `${lat},${lon}`;
    if (weatherAlertCache && weatherAlertCache.key === cacheKey && Date.now() - weatherAlertCache.at < 15 * 60 * 1000) {
      res.json(weatherAlertCache.payload);
      return;
    }

    try {
      const url = new URL('https://api.weatherapi.com/v1/forecast.json');
      url.searchParams.set('key', apiKey);
      url.searchParams.set('q', `${lat},${lon}`);
      url.searchParams.set('days', '6');
      url.searchParams.set('alerts', 'yes');
      url.searchParams.set('aqi', 'no');
      url.searchParams.set('lang', 'vi');

      const response = await fetch(url.toString(), {
        headers: {Accept: 'application/json'},
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        res.status(response.status).json({
          configured: true,
          error: `WeatherAPI trả về mã ${response.status}`,
          alerts: [],
          current_gust_kmh: null,
          forecast_gusts: [],
        });
        return;
      }

      const raw = (await response.json()) as {
        current?: {gust_kph?: number};
        forecast?: {forecastday?: Array<{date?: string; day?: {maxwind_kph?: number}; hour?: Array<{gust_kph?: number}>}>};
        alerts?: {alert?: Array<Record<string, unknown>>};
      };

      const alerts = Array.isArray(raw.alerts?.alert)
        ? raw.alerts!.alert.map((a, idx) => ({
            id: `${a.event || 'alert'}-${a.effective || idx}`,
            event: String(a.event || 'Cảnh báo thời tiết'),
            headline: String(a.headline || a.event || ''),
            severity: String(a.severity || ''),
            urgency: typeof a.urgency === 'string' ? a.urgency : '',
            areas: typeof a.areas === 'string' ? a.areas : '',
            effective: typeof a.effective === 'string' ? a.effective : '',
            expires: typeof a.expires === 'string' ? a.expires : '',
            desc: typeof a.desc === 'string' ? a.desc : '',
            instruction: typeof a.instruction === 'string' ? a.instruction : '',
            source: 'WeatherAPI.com',
          }))
        : [];

      const forecastGusts = Array.isArray(raw.forecast?.forecastday)
        ? raw.forecast!.forecastday.map((day) => {
            const hourGusts = Array.isArray(day.hour)
              ? day.hour.map((h) => Number(h.gust_kph)).filter((n) => Number.isFinite(n))
              : [];
            const peak = hourGusts.length > 0 ? Math.max(...hourGusts) : Number(day.day?.maxwind_kph);
            return {
              d: typeof day.date === 'string' ? day.date : '',
              gust_max: Number.isFinite(peak) ? Math.round(peak * 10) / 10 : null,
            };
          })
        : [];

      const payload = {
        configured: true,
        alerts,
        current_gust_kmh:
          typeof raw.current?.gust_kph === 'number' ? raw.current.gust_kph : null,
        forecast_gusts: forecastGusts,
      };
      weatherAlertCache = {key: cacheKey, at: Date.now(), payload};
      res.json(payload);
    } catch {
      res.status(502).json({
        configured: true,
        error: 'Không kết nối được WeatherAPI.com',
        alerts: [],
        current_gust_kmh: null,
        forecast_gusts: [],
      });
    }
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
