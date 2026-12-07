import {Capacitor, registerPlugin} from '@capacitor/core';

export interface NtfyPushStatus {
  topic: string;
  enabled: boolean;
  running: boolean;
  ignoringBattery: boolean;
  lastMessageAt: number;
  lastError: string;
  launched?: boolean;
}

interface NtfyPushPluginInterface {
  configure(options: {
    topic: string;
    enabled: boolean;
    serverUrl?: string;
  }): Promise<NtfyPushStatus>;
  getStatus(): Promise<NtfyPushStatus>;
  requestIgnoreBatteryOptimization(): Promise<NtfyPushStatus>;
}

const NtfyPush = registerPlugin<NtfyPushPluginInterface>('NtfyPush');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function sanitizeNtfyTopic(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9._-]/g, '');
}

export async function configureNativeNtfyPush(
  topic: string,
  enabled: boolean,
  serverUrl = 'https://ntfy.sh',
): Promise<NtfyPushStatus | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await NtfyPush.configure({
      topic: sanitizeNtfyTopic(topic),
      enabled: Boolean(enabled),
      serverUrl,
    });
  } catch {
    return null;
  }
}

export async function getNativeNtfyStatus(): Promise<NtfyPushStatus | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await NtfyPush.getStatus();
  } catch {
    return null;
  }
}

export async function requestIgnoreBatteryOptimization(): Promise<NtfyPushStatus | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await NtfyPush.requestIgnoreBatteryOptimization();
  } catch {
    return null;
  }
}

export async function sendDelayedNtfyTest(
  rawTopic: string,
  delaySeconds = 5,
): Promise<{ok: boolean; message: string}> {
  const topic = sanitizeNtfyTopic(rawTopic);
  if (!topic) {
    return {
      ok: false,
      message: 'Hãy nhập và lưu tên topic ntfy trước khi gửi thử.',
    };
  }

  try {
    const res = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
      method: 'POST',
      headers: {
        Title: 'Vuon Sau Rieng - Thu nghiem',
        Delay: `${Math.max(1, Math.round(delaySeconds))}s`,
        Priority: 'high',
      },
      body: `Kênh đẩy ntfy (${topic}) hoạt động tốt ngay cả khi bạn đã thoát ứng dụng.`,
    });

    if (!res.ok) {
      return {
        ok: false,
        message: `Máy chủ ntfy trả về mã ${res.status}. Kiểm tra lại tên topic hoặc mạng.`,
      };
    }

    return {
      ok: true,
      message: `Đã xếp lịch gửi thông báo sau ${delaySeconds} giây. Hãy vuốt tắt app ngay bây giờ để kiểm tra!`,
    };
  } catch {
    return {
      ok: false,
      message: 'Không kết nối được ntfy.sh. Kiểm tra lại mạng trên thiết bị.',
    };
  }
}
