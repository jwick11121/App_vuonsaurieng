import {Capacitor} from '@capacitor/core';
import type {
  AdviceLevel,
  AdvicePerNodeItem,
  CropConfigPayload,
  CropEvent,
  CropEventPayload,
  CropLineState,
  CropResponse,
  CropStageDefinition,
  HistoryPoint,
  OrchardHistoryResponse,
  OrchardStatusResponse,
  PiConnectionConfig,
  WeatherAlertItem,
} from '../types/orchard';

export const DEFAULT_GIST_RAW_URL =
  'https://gist.githubusercontent.com/jwick11121/f78c3a9372300b4b536d09043623888a/raw/tunnel.json';

export const IS_WEB_SAME_ORIGIN =
  import.meta.env.VITE_PI_WEB_EXPORT === 'true';

const STORAGE_KEYS = {
  PI_URL: 'pi_server_url',
  READ_KEY: 'pi_read_key',
  ADMIN_KEY: 'pi_admin_key',
  CONFIG: 'durian_pi_config_v1',
  CACHED_STATUS: 'durian_cached_status_v1',
  CACHED_CROP: 'durian_cached_crop_v1',
  CACHED_HISTORY: 'durian_cached_history_v1',
  CACHED_AT: 'durian_cached_at_v1',
};

export class PiRequestError extends Error {
  status?: number;
  retryGist: boolean;

  constructor(message: string, status?: number, retryGist = false) {
    super(message);
    this.name = 'PiRequestError';
    this.status = status;
    this.retryGist = retryGist;
  }
}

export function normalizeGistUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return DEFAULT_GIST_RAW_URL;
  return trimmed.replace(/\/raw\/[0-9a-f]{40}\//i, '/raw/');
}

export function isPlaceholderUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  return trimmed.toLowerCase().includes('placeholder');
}

function getStoredPiUrl(): string {
  const saved = localStorage.getItem(STORAGE_KEYS.PI_URL) || '';
  if (isPlaceholderUrl(saved)) {
    localStorage.removeItem(STORAGE_KEYS.PI_URL);
    return '';
  }
  return saved.trim().replace(/\/+$/, '');
}

function getQueryReadKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return new URLSearchParams(window.location.search).get('k')?.trim() || '';
  } catch {
    return '';
  }
}

export function loadPiConfig(): PiConnectionConfig {
  const queryKey = getQueryReadKey();
  const readKey = queryKey || localStorage.getItem(STORAGE_KEYS.READ_KEY) || '';
  const adminKey = localStorage.getItem(STORAGE_KEYS.ADMIN_KEY) || '';
  const storedPiUrl = getStoredPiUrl();
  const defaultMode = IS_WEB_SAME_ORIGIN ? 'same-origin' : 'auto';

  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CONFIG);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PiConnectionConfig>;
      const normalizedGist = normalizeGistUrl(parsed.gistUrl || DEFAULT_GIST_RAW_URL);
      const resolvedUrl = !isPlaceholderUrl(parsed.resolvedUrl)
        ? String(parsed.resolvedUrl).trim().replace(/\/+$/, '')
        : storedPiUrl;
      const mode =
        parsed.mode === 'same-origin' && !IS_WEB_SAME_ORIGIN
          ? 'auto'
          : (parsed.mode ?? defaultMode);

      return {
        mode,
        gistUrl: normalizedGist,
        customUrl: parsed.customUrl || '',
        resolvedUrl,
        readKey: readKey || parsed.readKey || '',
        adminKey: adminKey || parsed.adminKey || '',
        refreshIntervalSec: parsed.refreshIntervalSec || 30,
      };
    }
  } catch {
    // ignore corrupted storage
  }

  return {
    mode: defaultMode,
    gistUrl: DEFAULT_GIST_RAW_URL,
    customUrl: '',
    resolvedUrl: storedPiUrl,
    readKey,
    adminKey,
    refreshIntervalSec: 30,
  };
}

export function savePiConfig(config: PiConnectionConfig): PiConnectionConfig {
  const normalized: PiConnectionConfig = {
    ...config,
    gistUrl: normalizeGistUrl(config.gistUrl || DEFAULT_GIST_RAW_URL),
    customUrl: config.customUrl.trim().replace(/\/+$/, ''),
    resolvedUrl: isPlaceholderUrl(config.resolvedUrl)
      ? ''
      : config.resolvedUrl.trim().replace(/\/+$/, ''),
    readKey: config.readKey.trim(),
    adminKey: config.adminKey.trim(),
  };

  localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(normalized));
  localStorage.setItem(STORAGE_KEYS.READ_KEY, normalized.readKey);
  localStorage.setItem(STORAGE_KEYS.ADMIN_KEY, normalized.adminKey);

  if (normalized.resolvedUrl && !isPlaceholderUrl(normalized.resolvedUrl)) {
    localStorage.setItem(STORAGE_KEYS.PI_URL, normalized.resolvedUrl);
  } else {
    localStorage.removeItem(STORAGE_KEYS.PI_URL);
  }

  return normalized;
}

export function saveCachedTelemetry(
  status: OrchardStatusResponse,
  history?: OrchardHistoryResponse,
  crop?: CropResponse,
): void {
  try {
    localStorage.setItem(STORAGE_KEYS.CACHED_STATUS, JSON.stringify(status));
    if (history) {
      localStorage.setItem(STORAGE_KEYS.CACHED_HISTORY, JSON.stringify(history));
    }
    if (crop) {
      localStorage.setItem(STORAGE_KEYS.CACHED_CROP, JSON.stringify(crop));
    }
    localStorage.setItem(STORAGE_KEYS.CACHED_AT, String(Date.now()));
  } catch {
    // ignore quota errors
  }
}

export function loadCachedTelemetry(): {
  status: OrchardStatusResponse | null;
  crop: CropResponse | null;
  history: OrchardHistoryResponse | null;
  cachedAt: number | null;
} {
  try {
    const s = localStorage.getItem(STORAGE_KEYS.CACHED_STATUS);
    const c = localStorage.getItem(STORAGE_KEYS.CACHED_CROP);
    const h = localStorage.getItem(STORAGE_KEYS.CACHED_HISTORY);
    const at = localStorage.getItem(STORAGE_KEYS.CACHED_AT);
    return {
      status: s ? adaptPiStatus(JSON.parse(s)) : null,
      crop: c ? adaptPiCrop(JSON.parse(c)) : null,
      history: h ? adaptPiHistory(JSON.parse(h)) : null,
      cachedAt: at ? Number(at) : null,
    };
  } catch {
    return {status: null, crop: null, history: null, cachedAt: null};
  }
}

function parseLevel(val: unknown): AdviceLevel {
  const s = String(val || 'info');
  return s === 'ok' || s === 'warn' || s === 'info' ? s : 'info';
}

function adaptWeatherAlerts(raw: unknown): WeatherAlertItem[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).alert)) {
    list = (raw as Record<string, unknown>).alert as unknown[];
  }
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => {
      const event = String(item.event ?? item.title ?? 'Cảnh báo thời tiết').trim();
      const headline = String(item.headline ?? item.msgtype ?? event).trim();
      const effective = typeof item.effective === 'string' ? item.effective : undefined;
      return {
        id: typeof item.id === 'string' && item.id ? item.id : `${event}-${effective || idx}`,
        event,
        headline,
        severity: String(item.severity ?? item.level ?? ''),
        urgency: typeof item.urgency === 'string' ? item.urgency : undefined,
        areas: typeof item.areas === 'string' ? item.areas : undefined,
        effective,
        expires: typeof item.expires === 'string' ? item.expires : undefined,
        desc: typeof item.desc === 'string' ? item.desc : undefined,
        instruction: typeof item.instruction === 'string' ? item.instruction : undefined,
        source: typeof item.source === 'string' ? item.source : 'WeatherAPI.com',
      };
    });
}

export function adaptPiStatus(raw: unknown): OrchardStatusResponse {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawAdvice = (data.advice && typeof data.advice === 'object'
    ? data.advice
    : {}) as Record<string, unknown>;
  const rawStage = (data.stage && typeof data.stage === 'object'
    ? data.stage
    : {}) as Record<string, unknown>;
  const rawLatest = (data.latest && typeof data.latest === 'object'
    ? data.latest
    : {}) as Record<string, unknown>;
  const rawNodes = (rawLatest.nodes && typeof rawLatest.nodes === 'object'
    ? rawLatest.nodes
    : {}) as Record<string, unknown>;
  const rawAir = (rawLatest.air && typeof rawLatest.air === 'object'
    ? rawLatest.air
    : {}) as Record<string, unknown>;

  const stages = Array.isArray(data.stages) ? data.stages.map((s) => String(s)) : [];

  const nodes: OrchardStatusResponse['latest']['nodes'] = {};
  for (const key of Object.keys(rawNodes)) {
    const entry = rawNodes[key];
    if (entry && typeof entry === 'object') {
      const n = entry as Record<string, unknown>;
      nodes[key] = {
        s15: typeof n.s15 === 'number' ? n.s15 : null,
        s30: typeof n.s30 === 'number' ? n.s30 : null,
        age: typeof n.age === 'number' ? n.age : 0,
      };
    } else {
      nodes[key] = null;
    }
  }

  const perNode: AdvicePerNodeItem[] = Array.isArray(rawAdvice.per_node)
    ? rawAdvice.per_node
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          node: String(item.node ?? ''),
          line: String(item.line ?? ''),
          stage: String(item.stage ?? ''),
          action: String(item.action ?? ''),
          detail: String(item.detail ?? ''),
          level: parseLevel(item.level),
          soil: typeof item.soil === 'number' ? item.soil : null,
          rain6: typeof item.rain6 === 'number' ? item.rain6 : null,
          rain20: typeof item.rain20 === 'number' ? item.rain20 : null,
        }))
    : [];

  const forecast = Array.isArray(data.forecast)
    ? data.forecast
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
        .map((f) => {
          const rawGust =
            f.gust_max ?? f.gust ?? f.wind_gust_max ?? f.wind_gusts_10m_max;
          return {
            d: typeof f.d === 'string' ? f.d : '',
            code: typeof f.code === 'number' ? f.code : 0,
            max: typeof f.max === 'number' ? f.max : 0,
            min: typeof f.min === 'number' ? f.min : 0,
            rain: typeof f.rain === 'number' ? f.rain : 0,
            gust_max: typeof rawGust === 'number' ? rawGust : null,
          };
        })
    : [];

  const weatherAlerts = adaptWeatherAlerts(data.weather_alerts ?? data.alerts);
  const rawWind = rawAir.wind ?? rawAir.w;
  const rawGust = rawAir.gust ?? rawAir.g ?? rawAir.wind_gust;

  return {
    advice: {
      level: parseLevel(rawAdvice.level),
      action: typeof rawAdvice.action === 'string' ? rawAdvice.action : 'Đang chờ dữ liệu',
      detail: typeof rawAdvice.detail === 'string' ? rawAdvice.detail : '',
      window: typeof rawAdvice.window === 'string' ? rawAdvice.window : undefined,
      soil: typeof rawAdvice.soil === 'number' ? rawAdvice.soil : null,
      rain12: typeof rawAdvice.rain12 === 'number' ? rawAdvice.rain12 : null,
      rain6: typeof rawAdvice.rain6 === 'number' ? rawAdvice.rain6 : null,
      rain20: typeof rawAdvice.rain20 === 'number' ? rawAdvice.rain20 : null,
      per_node: perNode.length > 0 ? perNode : undefined,
    },
    stage: {
      name: typeof rawStage.name === 'string' ? rawStage.name : 'Chưa xác định',
      day: typeof rawStage.day === 'number' ? rawStage.day : 0,
      idx: typeof rawStage.idx === 'number' ? rawStage.idx : 0,
      low: typeof rawStage.low === 'number' ? rawStage.low : null,
      high: typeof rawStage.high === 'number' ? rawStage.high : null,
    },
    stages,
    latest: {
      nodes,
      air: {
        at: typeof rawAir.at === 'number' ? rawAir.at : null,
        ah: typeof rawAir.ah === 'number' ? rawAir.ah : null,
        wind: typeof rawWind === 'number' ? rawWind : null,
        gust: typeof rawGust === 'number' ? rawGust : null,
      },
      rain24: typeof rawLatest.rain24 === 'number' ? rawLatest.rain24 : 0,
      rain6: typeof rawLatest.rain6 === 'number' ? rawLatest.rain6 : null,
      rain20: typeof rawLatest.rain20 === 'number' ? rawLatest.rain20 : null,
    },
    forecast,
    weather_alerts: weatherAlerts.length > 0 ? weatherAlerts : undefined,
  };
}

function adaptCropLineState(raw: unknown, fallbackLine = 'ALL'): CropLineState {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawAge = s.age && typeof s.age === 'object' ? (s.age as Record<string, unknown>) : null;
  const rawAnchor =
    s.anchor && typeof s.anchor === 'object' ? (s.anchor as Record<string, unknown>) : null;
  const src = s.source === 'confirmed' || s.source === 'age' ? s.source : 'default';

  return {
    line: typeof s.line === 'string' ? s.line : fallbackLine,
    source: src,
    young: Boolean(s.young),
    age: rawAge
      ? {
          planted: String(rawAge.planted ?? ''),
          years: typeof rawAge.years === 'number' ? rawAge.years : 0,
          months: typeof rawAge.months === 'number' ? rawAge.months : 0,
          total_months: typeof rawAge.total_months === 'number' ? rawAge.total_months : 0,
        }
      : null,
    variety: typeof s.variety === 'string' ? s.variety : null,
    idx: typeof s.idx === 'number' ? s.idx : null,
    name: typeof s.name === 'string' ? s.name : 'Chưa xác định',
    low: typeof s.low === 'number' ? s.low : null,
    high: typeof s.high === 'number' ? s.high : null,
    day: typeof s.day === 'number' ? s.day : null,
    in_stage: typeof s.in_stage === 'number' ? s.in_stage : null,
    next_in: typeof s.next_in === 'number' ? s.next_in : null,
    next_name: typeof s.next_name === 'string' ? s.next_name : null,
    anchor: rawAnchor
      ? {
          stage: typeof rawAnchor.stage === 'number' ? rawAnchor.stage : 0,
          name: String(rawAnchor.name ?? ''),
          date: String(rawAnchor.date ?? ''),
          days_ago: typeof rawAnchor.days_ago === 'number' ? rawAnchor.days_ago : 0,
        }
      : null,
    needs_confirm: Boolean(s.needs_confirm),
  };
}

export function adaptPiCrop(raw: unknown): CropResponse {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawLines = (data.lines && typeof data.lines === 'object'
    ? data.lines
    : {}) as Record<string, unknown>;

  const lines: Record<string, CropLineState> = {};
  for (const key of Object.keys(rawLines)) {
    lines[key] = adaptCropLineState(rawLines[key], key);
  }

  const stages: CropStageDefinition[] = Array.isArray(data.stages)
    ? data.stages
        .filter((st): st is Record<string, unknown> => Boolean(st && typeof st === 'object'))
        .map((st, i) => ({
          idx: typeof st.idx === 'number' ? st.idx : i,
          name: String(st.name ?? ''),
          start_day: typeof st.start_day === 'number' ? st.start_day : 0,
          low: typeof st.low === 'number' ? st.low : null,
          high: typeof st.high === 'number' ? st.high : null,
        }))
    : [];

  const events: CropEvent[] = Array.isArray(data.events)
    ? data.events
        .filter((ev): ev is Record<string, unknown> => Boolean(ev && typeof ev === 'object'))
        .map((ev) => ({
          id: typeof ev.id === 'number' ? ev.id : 0,
          line: String(ev.line ?? ''),
          stage: typeof ev.stage === 'number' ? ev.stage : 0,
          date: String(ev.date ?? ''),
          note: typeof ev.note === 'string' ? ev.note : '',
          created: typeof ev.created === 'number' ? ev.created : 0,
        }))
    : [];

  return {
    lines,
    default: adaptCropLineState(data.default, 'ALL'),
    young_years: typeof data.young_years === 'number' ? data.young_years : 3,
    stages,
    events,
  };
}

export function adaptPiHistory(raw: unknown): OrchardHistoryResponse {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const result: OrchardHistoryResponse = {};
  for (const key of Object.keys(data)) {
    const arr = data[key];
    if (Array.isArray(arr)) {
      result[key] = arr.filter(
        (pt): pt is HistoryPoint =>
          Array.isArray(pt) &&
          pt.length >= 2 &&
          typeof pt[0] === 'number' &&
          typeof pt[1] === 'number',
      );
    }
  }
  return result;
}

export async function resolvePiServerUrl(config: PiConnectionConfig): Promise<string> {
  if (config.mode === 'same-origin') {
    return typeof window !== 'undefined' ? window.location.origin : '';
  }

  if (config.mode === 'custom') {
    const custom = config.customUrl.trim().replace(/\/+$/, '');
    if (isPlaceholderUrl(custom)) return '';
    return custom;
  }

  const gistUrl = normalizeGistUrl(config.gistUrl || DEFAULT_GIST_RAW_URL);
  const separator = gistUrl.includes('?') ? '&' : '?';
  const isNative = Capacitor.isNativePlatform();

  try {
    const res = await fetch(`${gistUrl}${separator}t=${Date.now()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      const data = (await res.json()) as {url?: string};
      if (data && typeof data.url === 'string' && !isPlaceholderUrl(data.url)) {
        const clean = data.url.trim().replace(/\/+$/, '');
        localStorage.setItem(STORAGE_KEYS.PI_URL, clean);
        return clean;
      }
      if (data && typeof data.url === 'string' && isPlaceholderUrl(data.url)) {
        localStorage.removeItem(STORAGE_KEYS.PI_URL);
        return '';
      }
    }
  } catch {
    if (isNative) {
      return getStoredPiUrl();
    }
  }

  if (!isNative) {
    try {
      const proxyRes = await fetch(`/api/gist-url?gist=${encodeURIComponent(gistUrl)}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      });
      if (proxyRes.ok) {
        const data = (await proxyRes.json()) as {url?: string};
        if (data && typeof data.url === 'string' && !isPlaceholderUrl(data.url)) {
          const clean = data.url.trim().replace(/\/+$/, '');
          localStorage.setItem(STORAGE_KEYS.PI_URL, clean);
          return clean;
        }
        if (data && typeof data.url === 'string' && isPlaceholderUrl(data.url)) {
          localStorage.removeItem(STORAGE_KEYS.PI_URL);
          return '';
        }
      }
    } catch {
      // ignore web preview fallback error
    }
  }

  return getStoredPiUrl();
}

function buildPiUrl(baseUrl: string, endpoint: string, readKey?: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const trimmedKey = readKey?.trim() || '';
  if (!trimmedKey) return `${cleanBase}${endpoint}`;
  const sep = endpoint.includes('?') ? '&' : '?';
  return `${cleanBase}${endpoint}${sep}k=${encodeURIComponent(trimmedKey)}`;
}

async function fetchPiGet<T>(baseUrl: string, endpoint: '/api/status' | '/api/history' | '/api/crop', readKey?: string): Promise<T> {
  if (!baseUrl || isPlaceholderUrl(baseUrl)) {
    throw new PiRequestError(
      'Chưa có địa chỉ Pi hợp lệ (tunnel đang tắt hoặc Gist vẫn là placeholder)',
      undefined,
      true,
    );
  }

  const isNative = Capacitor.isNativePlatform();
  const targetUrl = buildPiUrl(baseUrl, endpoint, readKey);

  let directNetworkError: unknown = null;
  try {
    const directRes = await fetch(targetUrl, {
      cache: 'no-store',
      headers: {Accept: 'application/json'},
      signal: AbortSignal.timeout(8000),
    });

    if (directRes.status === 401) {
      throw new PiRequestError('Sai khóa truy cập', 401, false);
    }

    if (!directRes.ok) {
      const shouldRetry = [502, 503, 530].includes(directRes.status);
      throw new PiRequestError(`Pi trả về mã ${directRes.status}`, directRes.status, shouldRetry);
    }

    return (await directRes.json()) as T;
  } catch (err) {
    if (err instanceof PiRequestError) {
      throw err;
    }
    directNetworkError = err;
  }

  const isSameOrigin =
    typeof window !== 'undefined' &&
    baseUrl.trim().replace(/\/+$/, '') === window.location.origin;

  if (isNative || IS_WEB_SAME_ORIGIN || isSameOrigin) {
    const isTimeout =
      directNetworkError instanceof Error &&
      (directNetworkError.name === 'TimeoutError' || directNetworkError.name === 'AbortError');
    throw new PiRequestError(
      isTimeout ? 'Hết thời gian chờ' : 'Không kết nối được Pi',
      undefined,
      !isSameOrigin && !IS_WEB_SAME_ORIGIN,
    );
  }

  // Web preview fallback via Express proxy
  try {
    const proxyUrl = new URL('/api/pi-proxy', window.location.origin);
    proxyUrl.searchParams.set('base', baseUrl.trim().replace(/\/+$/, ''));
    proxyUrl.searchParams.set('endpoint', endpoint);
    if (readKey?.trim()) {
      proxyUrl.searchParams.set('k', readKey.trim());
    }

    const proxyRes = await fetch(proxyUrl.toString(), {
      cache: 'no-store',
      signal: AbortSignal.timeout(9500),
    });

    if (proxyRes.status === 401) {
      throw new PiRequestError('Sai khóa truy cập', 401, false);
    }

    if (!proxyRes.ok) {
      let msg = `Pi trả về mã ${proxyRes.status}`;
      try {
        const errBody = (await proxyRes.json()) as {error?: string};
        if (errBody.error) msg = errBody.error;
      } catch {
        // ignore
      }
      const shouldRetry = [502, 503, 530].includes(proxyRes.status);
      throw new PiRequestError(msg, proxyRes.status, shouldRetry);
    }

    return (await proxyRes.json()) as T;
  } catch (err) {
    if (err instanceof PiRequestError) {
      throw err;
    }
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    throw new PiRequestError(
      isTimeout ? 'Hết thời gian chờ' : 'Không kết nối được Pi',
      undefined,
      true,
    );
  }
}

async function mutatePiEndpoint<T>(
  baseUrl: string,
  method: 'POST' | 'DELETE',
  endpoint: string,
  adminKey: string,
  readKey?: string,
  body?: unknown,
): Promise<T> {
  if (!baseUrl || isPlaceholderUrl(baseUrl)) {
    throw new PiRequestError('Chưa kết nối được máy chủ Raspberry Pi', undefined, false);
  }

  const isNative = Capacitor.isNativePlatform();
  const targetUrl = buildPiUrl(baseUrl, endpoint, readKey);
  const headers: Record<string, string> = {Accept: 'application/json'};
  if (method === 'POST') headers['Content-Type'] = 'application/json';
  if (adminKey.trim()) headers['X-Key'] = adminKey.trim();

  const handleResponse = async (res: Response): Promise<T> => {
    if (res.status === 401) {
      throw new PiRequestError('Sai khóa quản trị', 401, false);
    }
    let jsonBody: Record<string, unknown> | null = null;
    try {
      jsonBody = (await res.json()) as Record<string, unknown>;
    } catch {
      jsonBody = null;
    }
    if (!res.ok) {
      const apiErr =
        jsonBody && typeof jsonBody.error === 'string' && jsonBody.error.trim()
          ? jsonBody.error
          : `Pi trả về mã ${res.status}`;
      throw new PiRequestError(apiErr, res.status, false);
    }
    return (jsonBody ?? {}) as T;
  };

  try {
    const directRes = await fetch(targetUrl, {
      method,
      headers,
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
      signal: AbortSignal.timeout(9000),
    });
    return await handleResponse(directRes);
  } catch (err) {
    if (err instanceof PiRequestError) {
      throw err;
    }
    const isSameOrigin =
      typeof window !== 'undefined' &&
      baseUrl.trim().replace(/\/+$/, '') === window.location.origin;
    if (isNative || IS_WEB_SAME_ORIGIN || isSameOrigin) {
      const isTimeout =
        err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      throw new PiRequestError(
        isTimeout ? 'Hết thời gian chờ' : 'Không kết nối được Pi',
        undefined,
        false,
      );
    }
  }

  // Web preview fallback via Express proxy
  const proxyUrl = new URL('/api/pi-proxy', window.location.origin);
  proxyUrl.searchParams.set('base', baseUrl.trim().replace(/\/+$/, ''));
  proxyUrl.searchParams.set('endpoint', endpoint);
  if (readKey?.trim()) proxyUrl.searchParams.set('k', readKey.trim());

  const proxyRes = await fetch(proxyUrl.toString(), {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
    signal: AbortSignal.timeout(9500),
  });
  return handleResponse(proxyRes);
}

let cachedProxyWeather: {
  at: number;
  data: {
    configured?: boolean;
    alerts?: unknown;
    current_gust_kmh?: number | null;
    forecast_gusts?: Array<{d: string; gust_max: number | null}>;
  } | null;
} | null = null;

async function fetchProxyWeatherEnrichment() {
  if (Capacitor.isNativePlatform() || IS_WEB_SAME_ORIGIN) return null;
  if (cachedProxyWeather && Date.now() - cachedProxyWeather.at < 10 * 60 * 1000) {
    return cachedProxyWeather.data;
  }
  try {
    const res = await fetch('/api/weather-alerts', {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      configured?: boolean;
      alerts?: unknown;
      current_gust_kmh?: number | null;
      forecast_gusts?: Array<{d: string; gust_max: number | null}>;
    };
    cachedProxyWeather = {at: Date.now(), data: data.configured ? data : null};
    return cachedProxyWeather.data;
  } catch {
    return null;
  }
}

export async function fetchOrchardStatus(
  baseUrl: string,
  readKey?: string,
): Promise<OrchardStatusResponse> {
  const raw = await fetchPiGet<unknown>(baseUrl, '/api/status', readKey);
  const adapted = adaptPiStatus(raw);

  // If running under web preview Express server and Pi didn't supply WeatherAPI alerts yet, enrich optionally
  if (!adapted.weather_alerts?.length) {
    const extra = await fetchProxyWeatherEnrichment();
    if (extra) {
      const extraAlerts = adaptWeatherAlerts(extra.alerts);
      if (extraAlerts.length > 0) {
        adapted.weather_alerts = extraAlerts;
      }
      if (adapted.latest.air.gust == null && typeof extra.current_gust_kmh === 'number') {
        adapted.latest.air.gust = extra.current_gust_kmh;
      }
      if (Array.isArray(extra.forecast_gusts) && extra.forecast_gusts.length > 0) {
        const byDate = new Map(extra.forecast_gusts.map((g) => [g.d, g.gust_max]));
        adapted.forecast = adapted.forecast.map((day) => ({
          ...day,
          gust_max: day.gust_max ?? byDate.get(day.d) ?? null,
        }));
      }
    }
  }

  return adapted;
}

export async function fetchOrchardCrop(
  baseUrl: string,
  readKey?: string,
): Promise<CropResponse> {
  const raw = await fetchPiGet<unknown>(baseUrl, '/api/crop', readKey);
  return adaptPiCrop(raw);
}

export async function fetchOrchardHistory(
  baseUrl: string,
  readKey?: string,
): Promise<OrchardHistoryResponse> {
  const raw = await fetchPiGet<unknown>(baseUrl, '/api/history', readKey);
  return adaptPiHistory(raw);
}

export async function saveCropConfig(
  baseUrl: string,
  payload: CropConfigPayload,
  adminKey: string,
  readKey?: string,
): Promise<unknown> {
  return mutatePiEndpoint(baseUrl, 'POST', '/api/crop/config', adminKey, readKey, payload);
}

export async function createCropEvent(
  baseUrl: string,
  payload: CropEventPayload,
  adminKey: string,
  readKey?: string,
): Promise<unknown> {
  return mutatePiEndpoint(baseUrl, 'POST', '/api/crop/event', adminKey, readKey, payload);
}

export async function deleteCropEvent(
  baseUrl: string,
  eventId: number,
  adminKey: string,
  readKey?: string,
): Promise<unknown> {
  return mutatePiEndpoint(baseUrl, 'DELETE', `/api/crop/event/${eventId}`, adminKey, readKey);
}

export async function fetchPiTelemetryWithRetry(
  config: PiConnectionConfig,
  includeHistory: boolean,
): Promise<{
  resolvedUrl: string;
  status: OrchardStatusResponse;
  crop?: CropResponse;
  history?: OrchardHistoryResponse;
}> {
  let targetUrl = await resolvePiServerUrl(config);

  const attempt = async (url: string) => {
    const status = await fetchOrchardStatus(url, config.readKey);

    let crop: CropResponse | undefined;
    try {
      crop = await fetchOrchardCrop(url, config.readKey);
    } catch (err) {
      if (err instanceof PiRequestError && err.status === 401) {
        throw err;
      }
    }

    let history: OrchardHistoryResponse | undefined;
    if (includeHistory) {
      try {
        history = await fetchOrchardHistory(url, config.readKey);
      } catch (err) {
        if (err instanceof PiRequestError && err.status === 401) {
          throw err;
        }
      }
    }
    return {resolvedUrl: url, status, crop, history};
  };

  try {
    return await attempt(targetUrl);
  } catch (err) {
    const canRetryGist =
      config.mode === 'auto' && err instanceof PiRequestError && err.retryGist;
    if (!canRetryGist) {
      throw err;
    }

    const freshUrl = await resolvePiServerUrl(config);
    targetUrl = freshUrl || targetUrl;
    return await attempt(targetUrl);
  }
}
