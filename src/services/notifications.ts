import {Capacitor, type PermissionState} from '@capacitor/core';
import {LocalNotifications} from '@capacitor/local-notifications';
import type {
  CropResponse,
  InAppAlertBanner,
  NotificationSettings,
  OrchardStatusResponse,
} from '../types/orchard';

const SETTINGS_KEY = 'durian_notif_settings_v1';
const COOLDOWNS_KEY = 'durian_alert_cooldowns_v1';

export const CHANNEL_IRRIGATION = 'irrigation_advice';
export const CHANNEL_SYSTEM = 'system_alerts';
const MORNING_NOTIFICATION_ID = 1001;
const TEST_NOTIFICATION_ID = 1002;

const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  morningEnabled: false,
  morningTime: '06:00',
  foregroundAlertsEnabled: false,
  quietStart: '22:00',
  quietEnd: '05:00',
  ntfyTopic: '',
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
    await LocalNotifications.createChannel({
      id: CHANNEL_IRRIGATION,
      name: 'Khuyến nghị tưới',
      description: 'Nhắc tưới sáng và cảnh báo độ ẩm đất dưới ngưỡng',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    await LocalNotifications.createChannel({
      id: CHANNEL_SYSTEM,
      name: 'Cảnh báo hệ thống',
      description: 'Cảnh báo mất kết nối cảm biến, Raspberry Pi và nhắc xác nhận giai đoạn',
      importance: 4,
      visibility: 1,
      vibration: true,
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
          body: 'Thông báo trên thanh trạng thái đang hoạt động bình thường.',
          channelId: CHANNEL_IRRIGATION,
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

  const inQuietHours = isWithinQuietHours(new Date(now), settings.quietStart, settings.quietEnd);
  if (inQuietHours) {
    if (cooldownChanged) saveCooldowns(cooldowns);
    return {banners};
  }

  const isAppVisible = typeof document !== 'undefined' && document.visibilityState === 'visible';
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

    // Anti-duplication when app is in foreground: show in-app banner instead of status bar popup
    if (isAppVisible) {
      banners.push({
        id: `${item.alertKey}-${now}`,
        alertKey: item.alertKey,
        title: item.title,
        body: item.body,
        kind: item.kind,
        targetLine: item.targetLine,
        createdAt: now,
      });
    } else if (Capacitor.isNativePlatform() && perm === 'granted') {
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
          autoCancel: true,
        })),
      });
    } catch {
      // ignore native schedule failure
    }
  }

  return {banners};
}
