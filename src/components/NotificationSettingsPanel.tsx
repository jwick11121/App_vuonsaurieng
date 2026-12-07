import React, {useCallback, useEffect, useState} from 'react';
import {Capacitor, type PermissionState} from '@capacitor/core';
import {
  AlertTriangle,
  BatteryCharging,
  Bell,
  BellRing,
  Check,
  Clock,
  Copy,
  MoonStar,
  Radio,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  checkExactAlarmPermission,
  checkNotificationPermission,
  openExactAlarmSettings,
  requestNotificationPermission,
  sendTestNotification,
  syncMorningReminderSchedule,
} from '../services/notifications';
import {
  configureNativeNtfyPush,
  getNativeNtfyStatus,
  requestIgnoreBatteryOptimization,
  sanitizeNtfyTopic,
  sendDelayedNtfyTest,
  type NtfyPushStatus,
} from '../services/ntfyPush';
import type {NotificationSettings} from '../types/orchard';

interface NotificationSettingsPanelProps {
  settings: NotificationSettings;
  onUpdateSettings: (next: NotificationSettings) => void;
}

export const NotificationSettingsPanel: React.FC<NotificationSettingsPanelProps> = ({
  settings,
  onUpdateSettings,
}) => {
  const [permStatus, setPermStatus] = useState<PermissionState>('prompt');
  const [exactStatus, setExactStatus] = useState<PermissionState>('granted');
  const [usedInexactFallback, setUsedInexactFallback] = useState(false);

  const [showRationaleModal, setShowRationaleModal] = useState(false);
  const [pendingToggleAction, setPendingToggleAction] = useState<
    'morning' | 'foreground' | 'ntfy' | null
  >(null);

  const [testFeedback, setTestFeedback] = useState<{ok: boolean; text: string} | null>(null);
  const [topicDraft, setTopicDraft] = useState(settings.ntfyTopic);
  const [topicSaved, setTopicSaved] = useState(false);
  const [topicCopied, setTopicCopied] = useState(false);
  const [ntfyStatus, setNtfyStatus] = useState<NtfyPushStatus | null>(null);
  const [ntfyTestFeedback, setNtfyTestFeedback] = useState<{ok: boolean; text: string} | null>(null);
  const [ntfyTesting, setNtfyTesting] = useState(false);

  const refreshPermissions = useCallback(async () => {
    const [perm, exact, nativeNtfy] = await Promise.all([
      checkNotificationPermission(),
      checkExactAlarmPermission(),
      getNativeNtfyStatus(),
    ]);
    setPermStatus(perm);
    setExactStatus(exact);
    setNtfyStatus(nativeNtfy);
  }, []);

  useEffect(() => {
    refreshPermissions();
  }, [refreshPermissions]);

  useEffect(() => {
    setTopicDraft(settings.ntfyTopic);
  }, [settings.ntfyTopic]);

  const applyToggle = async (target: 'morning' | 'foreground', enabled: boolean) => {
    const next: NotificationSettings =
      target === 'morning'
        ? {...settings, morningEnabled: enabled}
        : {...settings, foregroundAlertsEnabled: enabled};

    onUpdateSettings(next);

    if (target === 'morning') {
      const res = await syncMorningReminderSchedule(next);
      setUsedInexactFallback(res.usedInexact);
    }
  };

  const handleToggleRequest = async (target: 'morning' | 'foreground') => {
    const currentlyEnabled =
      target === 'morning' ? settings.morningEnabled : settings.foregroundAlertsEnabled;

    if (currentlyEnabled) {
      await applyToggle(target, false);
      return;
    }

    const currentPerm = await checkNotificationPermission();
    setPermStatus(currentPerm);

    if (currentPerm === 'denied') {
      // Save toggle off until user grants permission in Android Settings, do not throw error
      return;
    }

    if (currentPerm !== 'granted' && !settings.permissionAsked) {
      setPendingToggleAction(target);
      setShowRationaleModal(true);
      return;
    }

    if (currentPerm !== 'granted') {
      const granted = await requestNotificationPermission();
      setPermStatus(granted);
      onUpdateSettings({...settings, permissionAsked: true});
      if (granted !== 'granted') return;
    }

    await applyToggle(target, true);
  };

  const handleConfirmRationale = async () => {
    setShowRationaleModal(false);
    const granted = await requestNotificationPermission();
    setPermStatus(granted);

    const baseSettings: NotificationSettings = {...settings, permissionAsked: true};
    if (granted !== 'granted') {
      onUpdateSettings(baseSettings);
      setPendingToggleAction(null);
      return;
    }

    if (pendingToggleAction === 'morning') {
      const next = {...baseSettings, morningEnabled: true};
      onUpdateSettings(next);
      const res = await syncMorningReminderSchedule(next);
      setUsedInexactFallback(res.usedInexact);
    } else if (pendingToggleAction === 'foreground') {
      onUpdateSettings({...baseSettings, foregroundAlertsEnabled: true});
    } else if (pendingToggleAction === 'ntfy') {
      const cleaned = sanitizeNtfyTopic(topicDraft || settings.ntfyTopic);
      const next = {...baseSettings, ntfyTopic: cleaned, ntfyEnabled: true};
      onUpdateSettings(next);
      await configureNativeNtfyPush(cleaned, true);
    } else {
      onUpdateSettings(baseSettings);
    }
    setPendingToggleAction(null);
    window.setTimeout(() => {
      void refreshPermissions();
    }, 450);
  };

  const handleMorningTimeChange = async (value: string) => {
    const next = {...settings, morningTime: value || '06:00'};
    onUpdateSettings(next);
    if (next.morningEnabled) {
      const res = await syncMorningReminderSchedule(next);
      setUsedInexactFallback(res.usedInexact);
    }
  };

  const handleOpenExactSettings = async () => {
    const nextExact = await openExactAlarmSettings();
    setExactStatus(nextExact);
    if (settings.morningEnabled) {
      const res = await syncMorningReminderSchedule(settings);
      setUsedInexactFallback(res.usedInexact);
    }
  };

  const handleSendTest = async () => {
    setTestFeedback(null);
    if (permStatus === 'prompt' && !settings.permissionAsked) {
      setPendingToggleAction(null);
      setShowRationaleModal(true);
      return;
    }
    const res = await sendTestNotification();
    setTestFeedback({ok: res.ok, text: res.message});
  };

  const handleToggleNtfyPush = async () => {
    const nextEnabled = !settings.ntfyEnabled;
    if (nextEnabled) {
      const currentPerm = await checkNotificationPermission();
      setPermStatus(currentPerm);
      if (currentPerm === 'denied') {
        return;
      }
      if (currentPerm !== 'granted' && !settings.permissionAsked) {
        setPendingToggleAction('ntfy');
        setShowRationaleModal(true);
        return;
      }
      if (currentPerm !== 'granted') {
        const granted = await requestNotificationPermission();
        setPermStatus(granted);
        onUpdateSettings({...settings, permissionAsked: true});
        if (granted !== 'granted') return;
      }
    }

    const cleaned = sanitizeNtfyTopic(topicDraft || settings.ntfyTopic);
    const next: NotificationSettings = {
      ...settings,
      ntfyTopic: cleaned,
      ntfyEnabled: nextEnabled,
    };
    onUpdateSettings(next);
    const status = await configureNativeNtfyPush(cleaned, nextEnabled);
    if (status) setNtfyStatus(status);
    window.setTimeout(() => {
      void refreshPermissions();
    }, 450);
  };

  const handleSaveTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeNtfyTopic(topicDraft);
    setTopicDraft(cleaned);

    const nextEnabled = cleaned ? true : false;
    if (cleaned && permStatus === 'prompt' && !settings.permissionAsked) {
      onUpdateSettings({...settings, ntfyTopic: cleaned, ntfyEnabled: true});
      setPendingToggleAction('ntfy');
      setShowRationaleModal(true);
      return;
    }

    onUpdateSettings({...settings, ntfyTopic: cleaned, ntfyEnabled: nextEnabled});
    const status = await configureNativeNtfyPush(cleaned, nextEnabled);
    if (status) setNtfyStatus(status);
    setTopicSaved(true);
    window.setTimeout(() => setTopicSaved(false), 2000);
    window.setTimeout(() => {
      void refreshPermissions();
    }, 450);
  };

  const handleDelayedNtfyTest = async () => {
    const targetTopic = sanitizeNtfyTopic(topicDraft || settings.ntfyTopic);
    if (!targetTopic) {
      setNtfyTestFeedback({
        ok: false,
        text: 'Hãy nhập và lưu tên topic ntfy trước khi gửi thử.',
      });
      return;
    }
    setNtfyTesting(true);
    setNtfyTestFeedback(null);

    if (settings.ntfyEnabled && targetTopic !== settings.ntfyTopic) {
      onUpdateSettings({...settings, ntfyTopic: targetTopic, ntfyEnabled: true});
      await configureNativeNtfyPush(targetTopic, true);
    }

    const res = await sendDelayedNtfyTest(targetTopic, 5);
    setNtfyTestFeedback({ok: res.ok, text: res.message});
    setNtfyTesting(false);
    window.setTimeout(() => {
      void refreshPermissions();
    }, 600);
  };

  const handleIgnoreBattery = async () => {
    const status = await requestIgnoreBatteryOptimization();
    if (status) setNtfyStatus(status);
    window.setTimeout(() => {
      void refreshPermissions();
    }, 1000);
  };

  const handleCopyTopic = async () => {
    const val = sanitizeNtfyTopic(topicDraft);
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setTopicCopied(true);
      window.setTimeout(() => setTopicCopied(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const isAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  const isInexactNoteVisible =
    settings.morningEnabled && (exactStatus !== 'granted' || usedInexactFallback);

  return (
    <div className="space-y-5">
      <h2 className="text-lg sm:text-xl font-bold text-[#18241C] dark:text-[#E9EFEA]">
        Thông báo &amp; Cảnh báo
      </h2>

      {/* Denied Permission Guide (no error thrown) */}
      {permStatus === 'denied' && (
        <div className="rounded-2xl border border-[#F0CBB6] dark:border-[#593422] bg-[#FDF3ED] dark:bg-[#2A1D16] p-4 space-y-2">
          <div className="flex items-start gap-2.5 text-sm font-semibold text-[#B4531F] dark:text-[#EB8B56]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Quyền thông báo đang bị tắt trên thiết bị</span>
          </div>
          <p className="text-xs text-[#5A685E] dark:text-[#D5C3B8] leading-relaxed">
            Mở <strong>Cài đặt</strong> &rarr; <strong>Ứng dụng</strong> &rarr; <strong>Vườn Sầu Riêng</strong> &rarr; bật <strong>Thông báo</strong>, rồi nhấn nút bên dưới.
          </p>
          <button
            type="button"
            onClick={refreshPermissions}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#B4531F] dark:bg-[#EB8B56] text-white dark:text-[#1D120C] text-xs font-semibold"
          >
            Kiểm tra lại quyền
          </button>
        </div>
      )}

      {/* Local Notifications Controls */}
      <section className="rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-[#235337] dark:text-[#68B684]" />
          <h3 className="text-sm font-bold text-[#18241C] dark:text-[#E9EFEA]">
            Thông báo cục bộ
          </h3>
        </div>

        {/* 1. Morning Reminder */}
        <div className="space-y-3 pt-1 border-t border-[#ECEFE8] dark:border-[#233027]">
          <div className="flex items-center justify-between gap-4 pt-3">
            <div className="text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]">
              Nhắc xem khuyến nghị tưới mỗi sáng
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.morningEnabled}
              aria-label="Bật nhắc xem khuyến nghị tưới mỗi sáng"
              onClick={() => handleToggleRequest('morning')}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                settings.morningEnabled
                  ? 'bg-[#235337] dark:bg-[#68B684]'
                  : 'bg-[#DCE2D6] dark:bg-[#2F4035]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white dark:bg-[#0F1812] transition-transform ${
                  settings.morningEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-[#5A685E] dark:text-[#8FA195]">
              <Clock className="w-3.5 h-3.5" />
              <span>Giờ nhắc:</span>
              <input
                type="time"
                value={settings.morningTime}
                onChange={(e) => handleMorningTimeChange(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
              />
            </label>

            {isInexactNoteVisible && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#B4531F] dark:text-[#EB8B56]">
                <span>Chưa bật quyền báo thức chính xác</span>
                {isAndroid && (
                  <button
                    type="button"
                    onClick={handleOpenExactSettings}
                    className="font-semibold underline underline-offset-2"
                  >
                    Cấp quyền
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 2. Foreground / Open App Alerts */}
        <div className="pt-4 border-t border-[#ECEFE8] dark:border-[#233027] flex items-center justify-between gap-4">
          <div className="text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]">
            Cảnh báo khi đang mở ứng dụng
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.foregroundAlertsEnabled}
            aria-label="Bật cảnh báo khi đang mở ứng dụng"
            onClick={() => handleToggleRequest('foreground')}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
              settings.foregroundAlertsEnabled
                ? 'bg-[#235337] dark:bg-[#68B684]'
                : 'bg-[#DCE2D6] dark:bg-[#2F4035]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white dark:bg-[#0F1812] transition-transform ${
                settings.foregroundAlertsEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* 3. Quiet Hours */}
        <div className="pt-4 border-t border-[#ECEFE8] dark:border-[#233027] space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]">
            <MoonStar className="w-4 h-4 text-[#C2A227] dark:text-[#E2C856]" />
            <span>Giờ yên lặng</span>
          </div>
          <div className="grid grid-cols-2 gap-3 max-w-sm">
            <label className="block space-y-1 text-xs">
              <span className="text-[#5A685E] dark:text-[#8FA195]">Bắt đầu</span>
              <input
                type="time"
                value={settings.quietStart}
                onChange={(e) =>
                  onUpdateSettings({...settings, quietStart: e.target.value || '22:00'})
                }
                className="w-full min-h-[42px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-[#5A685E] dark:text-[#8FA195]">Kết thúc</span>
              <input
                type="time"
                value={settings.quietEnd}
                onChange={(e) =>
                  onUpdateSettings({...settings, quietEnd: e.target.value || '05:00'})
                }
                className="w-full min-h-[42px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
              />
            </label>
          </div>
        </div>

        {/* 4. Test Notification Button */}
        <div className="pt-4 border-t border-[#ECEFE8] dark:border-[#233027] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleSendTest}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-sm font-semibold"
          >
            <BellRing className="w-4 h-4" />
            <span>Gửi thông báo thử</span>
          </button>

          {testFeedback && (
            <span
              className={`text-xs font-medium ${
                testFeedback.ok
                  ? 'text-[#235337] dark:text-[#68B684]'
                  : 'text-[#B4531F] dark:text-[#EB8B56]'
              }`}
            >
              {testFeedback.text}
            </span>
          )}
        </div>
      </section>

      {/* Reliable Built-in Push via ntfy */}
      <section className="rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#235337] dark:text-[#68B684]" />
            <h3 className="text-sm font-bold text-[#18241C] dark:text-[#E9EFEA]">
              Thông báo đẩy nền (ntfy)
            </h3>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.ntfyEnabled}
            aria-label="Bật nhận thông báo đẩy ntfy trong ứng dụng"
            onClick={handleToggleNtfyPush}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
              settings.ntfyEnabled
                ? 'bg-[#235337] dark:bg-[#68B684]'
                : 'bg-[#DCE2D6] dark:bg-[#2F4035]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white dark:bg-[#0F1812] transition-transform ${
                settings.ntfyEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Live Native Push Status */}
        <div className="rounded-xl bg-[#EEF5F0] dark:bg-[#17281E] border border-[#C6DFCD] dark:border-[#2B4B37] px-3.5 py-2.5 text-xs text-[#18241C] dark:text-[#E9EFEA] space-y-1">
          {isAndroid ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#235337] dark:text-[#68B684]">
                  {ntfyStatus?.running
                    ? 'Đang chạy nền'
                    : settings.ntfyEnabled && sanitizeNtfyTopic(settings.ntfyTopic)
                    ? 'Đang kết nối...'
                    : 'Đang tắt'}
                </span>
                {ntfyStatus?.lastMessageAt ? (
                  <span className="text-[11px] font-mono-num text-[#5A685E] dark:text-[#8FA195]">
                    {new Date(ntfyStatus.lastMessageAt).toLocaleTimeString('vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                ) : null}
              </div>
              {ntfyStatus?.lastError ? (
                <p className="text-[11px] text-[#B4531F] dark:text-[#EB8B56]">
                  {ntfyStatus.lastError}
                </p>
              ) : null}
            </>
          ) : (
            <span className="text-[#5A685E] dark:text-[#8FA195]">
              Chỉ chạy nền trên APK Android
            </span>
          )}
        </div>

        {/* Topic Input + Save + Copy */}
        <form onSubmit={handleSaveTopic} className="space-y-2">
          <label className="block space-y-1.5 text-xs">
            <span className="font-semibold text-[#5A685E] dark:text-[#8FA195]">
              Topic ntfy
            </span>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={topicDraft}
                onChange={(e) => setTopicDraft(e.target.value)}
                placeholder="Nhập topic ntfy..."
                autoComplete="off"
                className="flex-1 min-w-[200px] min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-xs sm:text-sm font-semibold"
              >
                {topicSaved ? 'Đã lưu' : 'Lưu & bật'}
              </button>
              <button
                type="button"
                onClick={handleCopyTopic}
                disabled={!sanitizeNtfyTopic(topicDraft)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[#DCE2D6] dark:border-[#26352B] text-xs sm:text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA] disabled:opacity-45"
              >
                {topicCopied ? (
                  <Check className="w-4 h-4 text-[#235337] dark:text-[#68B684]" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{topicCopied ? 'Đã chép' : 'Sao chép'}</span>
              </button>
            </div>
          </label>
        </form>

        {/* Delayed Push Test + One-Tap Battery Whitelist */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={ntfyTesting || !sanitizeNtfyTopic(topicDraft || settings.ntfyTopic)}
            onClick={handleDelayedNtfyTest}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-[#235337] dark:border-[#68B684] text-[#235337] dark:text-[#68B684] text-xs sm:text-sm font-semibold disabled:opacity-45"
          >
            <Send className="w-4 h-4" />
            <span>{ntfyTesting ? 'Đang xếp lịch...' : 'Gửi thử (trễ 5 giây)'}</span>
          </button>

          {isAndroid && (
            <button
              type="button"
              onClick={handleIgnoreBattery}
              className={`inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold ${
                ntfyStatus?.ignoringBattery
                  ? 'bg-[#EEF5F0] dark:bg-[#17281E] text-[#235337] dark:text-[#68B684] border border-[#C6DFCD] dark:border-[#2B4B37]'
                  : 'bg-[#FDF3ED] dark:bg-[#2A1D16] text-[#B4531F] dark:text-[#EB8B56] border border-[#F0CBB6] dark:border-[#593422]'
              }`}
            >
              <BatteryCharging className="w-4 h-4" />
              <span>
                {ntfyStatus?.ignoringBattery
                  ? 'Đã tắt tối ưu pin'
                  : 'Tắt tối ưu pin'}
              </span>
            </button>
          )}
        </div>

        {ntfyTestFeedback && (
          <p
            className={`text-xs font-medium ${
              ntfyTestFeedback.ok
                ? 'text-[#235337] dark:text-[#68B684]'
                : 'text-[#B4531F] dark:text-[#EB8B56]'
            }`}
          >
            {ntfyTestFeedback.text}
          </p>
        )}
      </section>

      {/* Android 13+ Pre-Permission Explanation Modal */}
      {showRationaleModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Giải thích quyền thông báo"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#EEF5F0] dark:bg-[#17281E] flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5 text-[#235337] dark:text-[#68B684]" />
                </div>
                <h3 className="text-base font-bold text-[#18241C] dark:text-[#E9EFEA]">
                  Cho phép thông báo Vườn Sầu Riêng
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowRationaleModal(false);
                  setPendingToggleAction(null);
                }}
                aria-label="Đóng"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#5A685E] dark:text-[#8FA195]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-[#5A685E] dark:text-[#8FA195] leading-relaxed">
              Ứng dụng cần quyền hiển thị thông báo trên thanh trạng thái Android để:
            </p>
            <ul className="text-xs sm:text-sm text-[#18241C] dark:text-[#E9EFEA] space-y-1.5 list-disc pl-5">
              <li>Nhắc xem khuyến nghị tưới mỗi sáng đúng giờ bạn chọn.</li>
              <li>Báo ngay khi đất dưới ngưỡng tưới, cảm biến mất sóng hoặc cần xác nhận giai đoạn cây.</li>
            </ul>

            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowRationaleModal(false);
                  setPendingToggleAction(null);
                }}
                className="min-h-[44px] px-4 rounded-xl border border-[#DCE2D6] dark:border-[#26352B] text-sm font-semibold text-[#5A685E] dark:text-[#8FA195]"
              >
                Để sau
              </button>
              <button
                type="button"
                onClick={handleConfirmRationale}
                className="flex-1 min-h-[44px] rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-sm font-semibold"
              >
                Tiếp tục cấp quyền
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
