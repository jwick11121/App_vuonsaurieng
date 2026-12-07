import {Capacitor, type PermissionState} from '@capacitor/core';
import {LocalNotifications} from '@capacitor/local-notifications';
import type {
  CropResponse,
  InAppAlertBanner,
  NotificationSettings,
  OrchardStatusResponse,
} from '../types/orchard';

const SETTINGS_KEY = 'durian_notif_settings_v1';
const COOLDOWNS_KEY = 'durian_alert_cooldowns_v2';

export const CHANNEL_IRRIGATION = 'irrigation_advice_v2';
export const CHANNEL_SYSTEM = 'system_alerts_v2';
const LEGACY_CHANNELS = ['irrigation_advice', 'system_alerts'];
const ALERT_SOUND_FILE = 'alert_chime.wav';
const MORNING_NOTIFICATION_ID = 1001;
const TEST_NOTIFICATION_ID = 1002;

const FORTY_FIVE_MIN_MS = 45 * 60 * 1000;
const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export const DURIAN_WEATHER_THRESHOLDS = {
  FORECAST_HEAVY_RAIN_MM: 10,
  PROLONGED_RAIN_DAYS: 3,
  PROLONGED_RAIN_DAILY_MM: 5,
  PROLONGED_RAIN_3D_TOTAL_MM: 30,
  WIND_GUST_WARN_KMH: 35,
  WIND_GUST_DANGER_KMH: 50,
} as const;

const FORECAST_RAIN_THRESHOLD_MM = DURIAN_WEATHER_THRESHOLDS.FORECAST_HEAVY_RAIN_MM;

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  morningEnabled: false,
  morningTime: '06:00',
  foregroundAlertsEnabled: true,
  quietStart: '22:00',
  quietEnd: '05:00',
  ntfyTopic: '',
  ntfyEnabled: true,
  permissionAsked: false,
};

export function loadNotificationSettings(): NotificationSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<NotificationSettings>;
      return {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        ...parsed,
        ntfyTopic: typeof parsed.ntfyTopic === 'string' ? parsed.ntfyTopic : '',
        ntfyEnabled: typeof parsed.ntfyEnabled === 'boolean' ? parsed.ntfyEnabled : true,
      };
    }
  } catch {
    // ignore corrupted storage
  }
  return {...DEFAULT_NOTIFICATION_SETTINGS};
}

export function saveNotificationSettings(settings: NotificationSettings): NotificationSettings {
  const clean: NotificationSettings = {
    ...settings,
    ntfyTopic: settings.ntfyTopic.trim(),
    ntfyEnabled: typeof settings.ntfyEnabled === 'boolean' ? settings.ntfyEnabled : true,
    morningTime: /^\d{2}:\d{2}$/.test(settings.morningTime) ? settings.morningTime : '06:00',
    quietStart: /^\d{2}:\d{2}$/.test(settings.quietStart) ? settings.quietStart : '22:00',
    quietEnd: /^\d{2}:\d{2}$/.test(settings.quietEnd) ? settings.quietEnd : '05:00',
  };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(clean));
  return clean;
}

function loadCooldowns(): Record<string, number> {
  try {
    const raw = localStorage.getItem(COOLDOWNS_KEY);
    if (raw) return JSON.parse(raw) as Record<string, number>;
  } catch {
    // ignore
  }
  return {};
}

function saveCooldowns(map: Record<string, number>): void {
  try {
    localStorage.setItem(COOLDOWNS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function clearAlertCooldown(prefixOrExact: string, isPrefix = false): void {
  const map = loadCooldowns();
  let changed = false;
  for (const key of Object.keys(map)) {
    if (isPrefix ? key.startsWith(prefixOrExact) : key === prefixOrExact) {
      delete map[key];
      changed = true;
    }
  }
  if (changed) saveCooldowns(map);
}

function parseMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return Math.max(0, Math.min(23, h)) * 60 + Math.max(0, Math.min(59, m));
}

export function isWithinQuietHours(
  date: Date,
  quietStart: string,
  quietEnd: string,
): boolean {
  const cur = date.getHours() * 60 + date.getMinutes();
  const start = parseMinutes(quietStart);
  const end = parseMinutes(quietEnd);
  if (start === end) return false;
  if (start < end) {
    return cur >= start && cur < end;
  }
  // Overnight wrap (e.g., 22:00 to 05:00)
  return cur >= start || cur < end;
}

export async function ensureNotificationChannels(): Promise<void> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
  try {
    for (const oldId of LEGACY_CHANNELS) {
      try {
        await LocalNotifications.deleteChannel({id: oldId});
      } catch {
        // ignore if legacy channel doesn't exist
      }
    }
    await LocalNotifications.createChannel({
      id: CHANNEL_IRRIGATION,
      name: 'Khuyến nghị tưới & thời tiết',
      description: 'Nhắc tưới sáng, cảnh báo mưa, độ ẩm đất và thời tiết vườn',
      importance: 4,
      visibility: 1,
      sound: ALERT_SOUND_FILE,
      vibration: true,
      lights: true,
    });
    await LocalNotifications.createChannel({
      id: CHANNEL_SYSTEM,
      name: 'Cảnh báo hệ thống & gió bão',
      description: 'Cảnh báo giông lốc, gió giật, cảm biến mất kết nối và giai đoạn cây',
      importance: 4,
      visibility: 1,
      sound: ALERT_SOUND_FILE,
      vibration: true,
      lights: true,
    });
  } catch {
    // channel creation failure is non-fatal
  }
}

export async function checkNotificationPermission(): Promise<PermissionState> {
  if (Capacitor.isNativePlatform()) {
    try {
      const status = await LocalNotifications.checkPermissions();
      return status.display;
    } catch {
      return 'prompt';
    }
  }
  if (typeof Notification === 'undefined') return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return 'prompt';
}

export async function requestNotificationPermission(): Promise<PermissionState> {
  if (Capacitor.isNativePlatform()) {
    try {
      await ensureNotificationChannels();
      const res = await LocalNotifications.requestPermissions();
      return res.display;
    } catch {
      return 'denied';
    }
  }
  if (typeof Notification === 'undefined') return 'denied';
  try {
    const res = await Notification.requestPermission();
    return res === 'granted' ? 'granted' : res === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'denied';
  }
}

export async function checkExactAlarmPermission(): Promise<PermissionState> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return 'granted';
  }
  try {
    const res = await LocalNotifications.checkExactNotificationSetting();
    return res.exact_alarm;
  } catch {
    return 'prompt';
  }
}

export async function openExactAlarmSettings(): Promise<PermissionState> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return 'granted';
  }
  try {
    const res = await LocalNotifications.changeExactNotificationSetting();
    return res.exact_alarm;
  } catch {
    return 'denied';
  }
}

export async function syncMorningReminderSchedule(
  settings: NotificationSettings,
): Promise<{scheduled: boolean; usedInexact: boolean}> {
  if (!Capacitor.isNativePlatform()) {
    return {scheduled: settings.morningEnabled, usedInexact: false};
  }

  try {
    await LocalNotifications.cancel({notifications: [{id: MORNING_NOTIFICATION_ID}]});
  } catch {
    // ignore if none pending
  }

  if (!settings.morningEnabled) {
    return {scheduled: false, usedInexact: false};
  }

  const perm = await checkNotificationPermission();
  if (perm !== 'granted') {
    return {scheduled: false, usedInexact: false};
  }

  await ensureNotificationChannels();
  const [hStr, mStr] = settings.morningTime.split(':');
  const hour = Math.max(0, Math.min(23, Number(hStr) || 6));
  const minute = Math.max(0, Math.min(59, Number(mStr) || 0));

  const exactStatus = await checkExactAlarmPermission();
  const isExactGranted = exactStatus === 'granted';

  try {
    const result = await LocalNotifications.schedule({
      notifications: [
        {
          id: MORNING_NOTIFICATION_ID,
          title: 'Vườn Sầu Riêng',
          body: 'Xem khuyến nghị tưới hôm nay',
          channelId: CHANNEL_IRRIGATION,
          sound: ALERT_SOUND_FILE,
          schedule: {
            on: {hour, minute},
            repeats: true,
            allowWhileIdle: true,
          },
          autoCancel: true,
          isExactNotification: isExactGranted,
          isExactMandatory: false,
          extra: {
            kind: 'morning',
          },
        },
      ],
    });

    const usedInexact = !isExactGranted || Boolean(result.warning);
    return {scheduled: true, usedInexact};
  } catch {
    return {scheduled: false, usedInexact: !isExactGranted};
  }
}

function stableNotificationId(key: string): number {
  let hash = 2000;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) % 2000000000;
  }
  return Math.max(2000, Math.abs(hash));
}

export async function sendTestNotification(): Promise<{
  ok: boolean;
  mode: 'native' | 'web' | 'inapp';
  message: string;
}> {
  if (Capacitor.isNativePlatform()) {
    const perm = await checkNotificationPermission();
    if (perm !== 'granted') {
      return {
        ok: false,
        mode: 'native',
        message: 'Chưa cấp quyền thông báo. Hãy bật quyền trong Cài đặt ứng dụng.',
      };
    }
    await ensureNotificationChannels();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_NOTIFICATION_ID,
          title: 'Kiểm tra thông báo · Vườn Sầu Riêng',
          body: 'Thông báo trên thanh trạng thái và âm chuông đang hoạt động bình thường.',
          channelId: CHANNEL_IRRIGATION,
          sound: ALERT_SOUND_FILE,
          autoCancel: true,
          foreground: true,
          extra: {kind: 'test'},
        },
      ],
    });
    return {
      ok: true,
      mode: 'native',
      message: 'Đã gửi thông báo thử lên thanh trạng thái Android.',
    };
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    new Notification('Kiểm tra thông báo · Vườn Sầu Riêng', {
      body: 'Thông báo trình duyệt đang hoạt động bình thường.',
      icon: '/pwa-192x192.png',
    });
    return {
      ok: true,
      mode: 'web',
      message: 'Đã gửi thông báo thử qua trình duyệt.',
    };
  }

  return {
    ok: true,
    mode: 'inapp',
    message: 'Đang ở bản web preview: đã mô phỏng thông báo thử trong ứng dụng.',
  };
}

export interface AlertEvaluationInput {
  settings: NotificationSettings;
  status: OrchardStatusResponse | null;
  crop: CropResponse | null;
  consecutivePiFailures: number;
  activeTab: 'overview' | 'logs' | 'server';
}

export interface AlertEvaluationResult {
  banners: InAppAlertBanner[];
}

export async function evaluateOrchardAlerts(
  input: AlertEvaluationInput,
): Promise<AlertEvaluationResult> {
  const {settings, status, crop, consecutivePiFailures} = input;
  const now = Date.now();
  const cooldowns = loadCooldowns();
  let cooldownChanged = false;

  const candidates: Array<{
    alertKey: string;
    cooldownMs: number;
    channelId: string;
    title: string;
    body: string;
    kind: InAppAlertBanner['kind'];
    targetLine?: string;
  }> = [];

  // 1. Pi disconnected (3 consecutive failures)
  if (consecutivePiFailures >= 3) {
    candidates.push({
      alertKey: 'pi_disconnected',
      cooldownMs: THREE_HOURS_MS,
      channelId: CHANNEL_SYSTEM,
      title: 'Mất kết nối máy chủ Pi',
      body: 'Không kết nối được máy chủ Raspberry Pi',
      kind: 'pi',
    });
  } else if (consecutivePiFailures === 0 && cooldowns['pi_disconnected']) {
    delete cooldowns['pi_disconnected'];
    cooldownChanged = true;
  }

  if (status) {
    // 2. Node disconnected (age > 3600)
    const activeNodeIds = Object.keys(status.latest.nodes);
    for (const nodeId of activeNodeIds) {
      const reading = status.latest.nodes[nodeId];
      const key = `node_offline_${nodeId}`;
      if (reading && reading.age > 3600) {
        const hours = Math.max(1, Math.round(reading.age / 3600));
        candidates.push({
          alertKey: key,
          cooldownMs: THREE_HOURS_MS,
          channelId: CHANNEL_SYSTEM,
          title: `Cảm biến Node ${nodeId}`,
          body: `Node ${nodeId} mất kết nối ${hours} giờ`,
          kind: 'node',
        });
      } else if (reading && reading.age <= 3600 && cooldowns[key]) {
        delete cooldowns[key];
        cooldownChanged = true;
      }
    }

    // 3. Soil below threshold from advice.per_node
    const perNode = status.advice.per_node ?? [];
    const activeSoilWarnKeys = new Set<string>();
    for (const item of perNode) {
      const key = `soil_warn_${item.node}`;
      if (item.action === 'Tưới' && item.level === 'warn') {
        activeSoilWarnKeys.add(key);
        candidates.push({
          alertKey: key,
          cooldownMs: THREE_HOURS_MS,
          channelId: CHANNEL_IRRIGATION,
          title: `Khuyến nghị tưới · Node ${item.node}`,
          body: item.detail,
          kind: 'soil',
          targetLine: item.line,
        });
      }
    }
    for (const existingKey of Object.keys(cooldowns)) {
      if (existingKey.startsWith('soil_warn_') && !activeSoilWarnKeys.has(existingKey)) {
        delete cooldowns[existingKey];
        cooldownChanged = true;
      }
    }

    // 3b. Rain detected at orchard (matches Pi app.py RAIN_NOW_MM = 1.0 mm in 20 minutes, 45m cooldown)
    const rain20 = status.latest.rain20 ?? status.advice.rain20 ?? 0;
    const isRainingNow =
      rain20 >= 1.0 ||
      status.advice.action.toLowerCase().includes('đang mưa') ||
      perNode.some((item) => item.action.toLowerCase().includes('đang mưa'));

    if (isRainingNow) {
      const body =
        rain20 >= 1.0
          ? `Gàu mưa ghi ${rain20} mm trong 20 phút qua (24 giờ: ${status.latest.rain24} mm). Nên hoãn tưới hoặc kiểm tra tắt van.`
          : status.advice.detail || 'Phát hiện đang có mưa tại vườn, nên hoãn tưới.';
      candidates.push({
        alertKey: 'rain_now',
        cooldownMs: FORTY_FIVE_MIN_MS,
        channelId: CHANNEL_IRRIGATION,
        title: 'Đang mưa tại vườn',
        body,
        kind: 'rain',
      });
    } else if (cooldowns['rain_now']) {
      delete cooldowns['rain_now'];
      cooldownChanged = true;
    }

    // 3c. Heavy rain in weather forecast (> 10mm)
    const heavyRainDays = (status.forecast ?? []).filter(
      (day) => Number.isFinite(day.rain) && day.rain > FORECAST_RAIN_THRESHOLD_MM,
    );
    if (heavyRainDays.length > 0) {
      const peakDay = heavyRainDays.reduce((max, cur) =>
        cur.rain > max.rain ? cur : max,
      );
      const dayLabel =
        peakDay.d && peakDay.d.length >= 10
          ? `${peakDay.d.slice(8, 10)}/${peakDay.d.slice(5, 7)}`
          : peakDay.d;
      const body =
        heavyRainDays.length === 1
          ? `Ngày ${dayLabel} dự báo mưa ${peakDay.rain.toFixed(1)} mm (vượt ngưỡng ${FORECAST_RAIN_THRESHOLD_MM} mm). Cân nhắc giảm lượng tưới và kiểm tra thoát nước.`
          : `Có ${heavyRainDays.length} ngày dự báo mưa lớn, cao nhất ${peakDay.rain.toFixed(1)} mm vào ${dayLabel}. Cân nhắc giảm tưới và khơi rãnh thoát nước.`;
      candidates.push({
        alertKey: 'forecast_heavy_rain',
        cooldownMs: SIX_HOURS_MS,
        channelId: CHANNEL_IRRIGATION,
        title: 'Dự báo sắp có mưa lớn',
        body,
        kind: 'forecast_rain',
      });
    } else if (cooldowns['forecast_heavy_rain']) {
      delete cooldowns['forecast_heavy_rain'];
      cooldownChanged = true;
    }

    // 3d. Prolonged multi-day rain (Mưa dầm kéo dài nhiều ngày: >= 3 ngày mưa >= 5mm/ngày hoặc tổng 3 ngày >= 30mm với mỗi ngày >= 3mm)
    const fcDays = status.forecast ?? [];
    let bestProlongedStreak: typeof fcDays = [];
    let currentStreak: typeof fcDays = [];
    for (const day of fcDays) {
      if (Number.isFinite(day.rain) && day.rain >= DURIAN_WEATHER_THRESHOLDS.PROLONGED_RAIN_DAILY_MM) {
        currentStreak.push(day);
        if (currentStreak.length > bestProlongedStreak.length) {
          bestProlongedStreak = [...currentStreak];
        }
      } else {
        currentStreak = [];
      }
    }
    if (bestProlongedStreak.length < DURIAN_WEATHER_THRESHOLDS.PROLONGED_RAIN_DAYS && fcDays.length >= 3) {
      for (let i = 0; i <= fcDays.length - 3; i++) {
        const win = fcDays.slice(i, i + 3);
        const allRainy = win.every((d) => Number.isFinite(d.rain) && d.rain >= 3);
        const total = win.reduce((sum, d) => sum + d.rain, 0);
        if (allRainy && total >= DURIAN_WEATHER_THRESHOLDS.PROLONGED_RAIN_3D_TOTAL_MM) {
          bestProlongedStreak = win;
          break;
        }
      }
    }

    if (bestProlongedStreak.length >= DURIAN_WEATHER_THRESHOLDS.PROLONGED_RAIN_DAYS) {
      const totalRain = bestProlongedStreak.reduce((sum, d) => sum + d.rain, 0);
      const fmtDay = (iso: string) =>
        iso && iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : iso;
      const rangeLabel = `${fmtDay(bestProlongedStreak[0].d)}–${fmtDay(
        bestProlongedStreak[bestProlongedStreak.length - 1].d,
      )}`;
      candidates.push({
        alertKey: 'prolonged_rain',
        cooldownMs: SIX_HOURS_MS,
        channelId: CHANNEL_IRRIGATION,
        title: `Cảnh báo mưa dầm ${bestProlongedStreak.length} ngày (${rangeLabel})`,
        body: `Dự báo mưa liên tục ${bestProlongedStreak.length} ngày (tổng ~${totalRain.toFixed(
          1,
        )} mm). Nguy cơ úng rễ & nấm Phytophthora: ngừng tưới, khơi rãnh thoát nước ngay.`,
        kind: 'prolonged_rain',
      });
    } else if (cooldowns['prolonged_rain']) {
      delete cooldowns['prolonged_rain'];
      cooldownChanged = true;
    }

    // 3e. Wind gust alerts (Gió giật mạnh nguy hại cành/bông/trái sầu riêng)
    const currentGust =
      typeof status.latest.air.gust === 'number' && Number.isFinite(status.latest.air.gust)
        ? status.latest.air.gust
        : null;
    const forecastGustDays = fcDays.filter(
      (day) =>
        typeof day.gust_max === 'number' &&
        Number.isFinite(day.gust_max) &&
        day.gust_max >= DURIAN_WEATHER_THRESHOLDS.WIND_GUST_WARN_KMH,
    );
    const maxForecastGustDay =
      forecastGustDays.length > 0
        ? forecastGustDays.reduce((max, cur) =>
            (cur.gust_max ?? 0) > (max.gust_max ?? 0) ? cur : max,
          )
        : null;
    const peakGust = Math.max(currentGust ?? 0, maxForecastGustDay?.gust_max ?? 0);

    if (peakGust >= DURIAN_WEATHER_THRESHOLDS.WIND_GUST_WARN_KMH) {
      const isDanger = peakGust >= DURIAN_WEATHER_THRESHOLDS.WIND_GUST_DANGER_KMH;
      const dayLabel = maxForecastGustDay?.d
        ? maxForecastGustDay.d.length >= 10
          ? `ngày ${maxForecastGustDay.d.slice(8, 10)}/${maxForecastGustDay.d.slice(5, 7)}`
          : maxForecastGustDay.d
        : 'hiện tại';
      candidates.push({
        alertKey: 'wind_gust',
        cooldownMs: THREE_HOURS_MS,
        channelId: CHANNEL_SYSTEM,
        title: isDanger
          ? `Gió giật nguy hiểm ~${Math.round(peakGust)} km/h`
          : `Cảnh báo gió giật mạnh ~${Math.round(peakGust)} km/h`,
        body: isDanger
          ? `Gió giật ${dayLabel} vượt ${DURIAN_WEATHER_THRESHOLDS.WIND_GUST_DANGER_KMH} km/h (cấp 6–7): nguy cơ gãy cành mang trái, bật gốc. Chằng chống cây và ngừng phun thuốc ngay.`
          : `Gió giật ${dayLabel} từ ${DURIAN_WEATHER_THRESHOLDS.WIND_GUST_WARN_KMH} km/h trở lên: dễ rụng bông, trầy trái non. Kiểm tra dây neo cành và tỉa thoáng tán.`,
        kind: 'wind_gust',
      });
    } else if (cooldowns['wind_gust']) {
      delete cooldowns['wind_gust'];
      cooldownChanged = true;
    }

    // 3f. Thunderstorm, squall & cyclone alerts (WeatherAPI.com alerts + WMO fallback codes 95/96/99)
    const weatherAlerts = status.weather_alerts ?? [];
    if (weatherAlerts.length > 0) {
      const topAlert = weatherAlerts[0];
      const alertTitle = topAlert.event || 'Cảnh báo giông lốc / bão (WeatherAPI)';
      const areaNote = topAlert.areas ? ` (${topAlert.areas})` : '';
      const detailText = topAlert.headline || topAlert.desc || topAlert.instruction || '';
      candidates.push({
        alertKey: 'storm_weatherapi',
        cooldownMs: THREE_HOURS_MS,
        channelId: CHANNEL_SYSTEM,
        title: `${alertTitle}${areaNote}`,
        body: detailText
          ? `${detailText.slice(0, 180)} — Kiểm tra chằng cành sầu riêng và hệ thống thoát nước.`
          : 'WeatherAPI.com phát cảnh báo thời tiết nguy hiểm tại khu vực vườn. Hạn chế ra vườn khi có dông sét.',
        kind: 'storm',
      });
      if (cooldowns['storm_wmo_forecast']) {
        delete cooldowns['storm_wmo_forecast'];
        cooldownChanged = true;
      }
    } else {
      if (cooldowns['storm_weatherapi']) {
        delete cooldowns['storm_weatherapi'];
        cooldownChanged = true;
      }
      const stormDays = fcDays
        .slice(0, 2)
        .filter((d) => d.code === 95 || d.code === 96 || d.code === 99);
      if (stormDays.length > 0) {
        const firstStorm = stormDays[0];
        const dLabel =
          firstStorm.d && firstStorm.d.length >= 10
            ? `${firstStorm.d.slice(8, 10)}/${firstStorm.d.slice(5, 7)}`
            : firstStorm.d;
        const hasHail = firstStorm.code === 96 || firstStorm.code === 99;
        candidates.push({
          alertKey: 'storm_wmo_forecast',
          cooldownMs: THREE_HOURS_MS,
          channelId: CHANNEL_SYSTEM,
          title: hasHail ? `Cảnh báo giông kèm mưa đá (${dLabel})` : `Cảnh báo có giông lốc (${dLabel})`,
          body: `Dự báo ${dLabel} xuất hiện ${
            hasHail ? 'giông mạnh kèm mưa đá' : 'mưa giông, gió giật'
          }. Kiểm tra dây chằng cành mang trái, ngắt điện bơm nếu có sấm sét.`,
          kind: 'storm',
        });
      } else if (cooldowns['storm_wmo_forecast']) {
        delete cooldowns['storm_wmo_forecast'];
        cooldownChanged = true;
      }
    }
  }

  // 4. Stage confirmation reminder (at most once per 7 days)
  if (crop) {
    const activeConfirmKeys = new Set<string>();
    const perNodeLines = new Set((status?.advice.per_node ?? []).map((p) => p.line));
    const entries = Object.values(crop.lines);

    for (const lineState of entries) {
      const key = `stage_confirm_${lineState.line}`;
      if (lineState.needs_confirm) {
        activeConfirmKeys.add(key);
        // Prioritize lines that have sensor nodes or fire for first needing confirmation
        if (perNodeLines.size === 0 || perNodeLines.has(lineState.line)) {
          candidates.push({
            alertKey: key,
            cooldownMs: SEVEN_DAYS_MS,
            channelId: CHANNEL_SYSTEM,
            title: `Xác nhận giai đoạn · Hàng ${lineState.line}`,
            body: `Hàng ${lineState.line}: Hãy xác nhận giai đoạn phát triển thực tế`,
            kind: 'stage',
            targetLine: lineState.line,
          });
        }
      }
    }

    for (const existingKey of Object.keys(cooldowns)) {
      if (existingKey.startsWith('stage_confirm_') && !activeConfirmKeys.has(existingKey)) {
        delete cooldowns[existingKey];
        cooldownChanged = true;
      }
    }
  }

  const banners: InAppAlertBanner[] = [];

  if (!settings.foregroundAlertsEnabled) {
    if (cooldownChanged) saveCooldowns(cooldowns);
    return {banners};
  }

  const isAppVisible = typeof document !== 'undefined' && document.visibilityState === 'visible';
  if (isAppVisible) {
    for (const item of candidates) {
      banners.push({
        id: `${item.alertKey}`,
        alertKey: item.alertKey,
        title: item.title,
        body: item.body,
        kind: item.kind,
        targetLine: item.targetLine,
        createdAt: now,
      });
    }
  }

  const inQuietHours = isWithinQuietHours(new Date(now), settings.quietStart, settings.quietEnd);
  if (inQuietHours) {
    if (cooldownChanged) saveCooldowns(cooldowns);
    return {banners};
  }

  const perm = await checkNotificationPermission();
  const toNotifyNative: Array<{
    id: number;
    title: string;
    body: string;
    channelId: string;
    extra: {kind: string; targetLine?: string};
  }> = [];

  for (const item of candidates) {
    const lastSentAt = cooldowns[item.alertKey] ?? 0;
    if (now - lastSentAt < item.cooldownMs) {
      continue;
    }

    cooldowns[item.alertKey] = now;
    cooldownChanged = true;

    if (Capacitor.isNativePlatform() && perm === 'granted') {
      toNotifyNative.push({
        id: stableNotificationId(item.alertKey),
        title: item.title,
        body: item.body,
        channelId: item.channelId,
        extra: {kind: item.kind, targetLine: item.targetLine},
      });
    } else if (!isAppVisible && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(item.title, {body: item.body, icon: '/pwa-192x192.png'});
    }
  }

  if (cooldownChanged) {
    saveCooldowns(cooldowns);
  }

  if (toNotifyNative.length > 0) {
    try {
      await ensureNotificationChannels();
      await LocalNotifications.schedule({
        notifications: toNotifyNative.map((n) => ({
          ...n,
          sound: ALERT_SOUND_FILE,
          foreground: true,
          autoCancel: true,
        })),
      });
    } catch {
      // ignore native schedule failure
    }
  }

  return {banners};
}
