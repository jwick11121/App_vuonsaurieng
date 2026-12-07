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
    'morning' | 'foreground' | null
  >(null);

  const [testFeedback, setTestFeedback] = useState<{ok: boolean; text: string} | null>(null);
  const [topicDraft, setTopicDraft] = useState(settings.ntfyTopic);
  const [topicSaved, setTopicSaved] = useState(false);
  const [topicCopied, setTopicCopied] = useState(false);

  const refreshPermissions = useCallback(async () => {
    const [perm, exact] = await Promise.all([
      checkNotificationPermission(),
      checkExactAlarmPermission(),
    ]);
    setPermStatus(perm);
    setExactStatus(exact);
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
    } else {
      onUpdateSettings(baseSettings);
    }
    setPendingToggleAction(null);
    await refreshPermissions();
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

  const handleSaveTopic = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = topicDraft.trim();
    onUpdateSettings({...settings, ntfyTopic: cleaned});
    setTopicSaved(true);
    window.setTimeout(() => setTopicSaved(false), 2000);
  };

  const handleCopyTopic = async () => {
    const val = topicDraft.trim();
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
      <div>
        <h2 className="text-lg sm:text-xl font-bold text-[#18241C] dark:text-[#E9EFEA]">
          Thông báo & Cảnh báo vườn
        </h2>
        <p className="text-xs sm:text-sm text-[#5A685E] dark:text-[#8FA195]">
          Cài đặt nhắc tưới buổi sáng, cảnh báo cảm biến khi mở ứng dụng và kênh đẩy ntfy từ Raspberry Pi
        </p>
      </div>

      {/* Denied Permission Guide (no error thrown) */}
      {permStatus === 'denied' && (
        <div className="rounded-2xl border border-[#F0CBB6] dark:border-[#593422] bg-[#FDF3ED] dark:bg-[#2A1D16] p-4 space-y-2">
          <div className="flex items-start gap-2.5 text-sm font-semibold text-[#B4531F] dark:text-[#EB8B56]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Quyền thông báo đang bị tắt trên thiết bị</span>
          </div>
          <p className="text-xs text-[#5A685E] dark:text-[#D5C3B8] leading-relaxed">
            Để nhận nhắc tưới sáng và cảnh báo trên thanh trạng thái, hãy mở phần cài đặt ứng dụng trên điện thoại:
          </p>
          <ol className="text-xs text-[#18241C] dark:text-[#E9EFEA] list-decimal pl-5 space-y-1">
            <li>
              Mở <strong>Cài đặt</strong> điện thoại &rarr; <strong>Ứng dụng</strong> &rarr;{' '}
              <strong>Vườn Sầu Riêng</strong>
            </li>
            <li>
              Chọn mục <strong>Thông báo</strong> &rarr; bật <strong>Cho phép thông báo</strong>
            </li>
            <li>Quay lại ứng dụng và nhấn nút kiểm tra quyền bên dưới</li>
          </ol>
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
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#235337] dark:text-[#68B684]" />
            <h3 className="text-sm font-bold text-[#18241C] dark:text-[#E9EFEA]">
              Thông báo cục bộ trên Android
            </h3>
          </div>
          <span className="text-[11px] font-medium text-[#5A685E] dark:text-[#8FA195]">
            2 kênh ưu tiên cao
          </span>
        </div>

        {/* 1. Morning Reminder */}
        <div className="space-y-3 pt-1 border-t border-[#ECEFE8] dark:border-[#233027]">
          <div className="flex items-start justify-between gap-4 pt-3">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]">
                Nhắc xem khuyến nghị tưới mỗi sáng
              </div>
              <p className="text-xs text-[#5A685E] dark:text-[#8FA195]">
                Lịch lặp hằng ngày với nội dung: &ldquo;Xem khuyến nghị tưới hôm nay&rdquo;. Chạm vào sẽ mở Tổng quan và tải số liệu mới nhất.
              </p>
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
              <span>Giờ nhắc hằng ngày:</span>
              <input
                type="time"
                value={settings.morningTime}
                onChange={(e) => handleMorningTimeChange(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
              />
            </label>

            {isInexactNoteVisible && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#B4531F] dark:text-[#EB8B56]">
                <span>Chưa bật quyền báo thức chính xác — giờ nhắc có thể lệch vài phút.</span>
                {isAndroid && (
                  <button
                    type="button"
                    onClick={handleOpenExactSettings}
                    className="font-semibold underline underline-offset-2"
                  >
                    Cấp quyền báo thức
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 2. Foreground / Open App Alerts */}
        <div className="pt-4 border-t border-[#ECEFE8] dark:border-[#233027] flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]">
              Cảnh báo khi đang dùng ứng dụng
            </div>
            <p className="text-xs text-[#5A685E] dark:text-[#8FA195] leading-relaxed">
              Kiểm tra mỗi lần tải dữ liệu (30 giây/lần): cảm biến mất kết nối &gt; 1 giờ, đất dưới ngưỡng cần tưới, mất kết nối Raspberry Pi (3 lần liên tiếp), nhắc xác nhận giai đoạn cây (tối đa 1 lần/7 ngày). Chống lặp trong 3 giờ.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.foregroundAlertsEnabled}
            aria-label="Bật cảnh báo khi đang dùng ứng dụng"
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
          <p className="text-xs text-[#5A685E] dark:text-[#8FA195]">
            Không hiện cảnh báo trong khoảng thời gian này (mặc định 22:00–05:00), trừ nhắc buổi sáng nếu bạn đặt trong giờ cho phép.
          </p>
          <div className="grid grid-cols-2 gap-3 max-w-sm">
            <label className="block space-y-1 text-xs">
              <span className="text-[#5A685E] dark:text-[#8FA195]">Bắt đầu yên lặng</span>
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
              <span className="text-[#5A685E] dark:text-[#8FA195]">Kết thúc yên lặng</span>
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

      {/* Reliable Notifications via ntfy */}
      <section className="rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-[#235337] dark:text-[#68B684]" />
          <h3 className="text-sm font-bold text-[#18241C] dark:text-[#E9EFEA]">
            Nhận thông báo ổn định (qua ntfy từ Raspberry Pi)
          </h3>
        </div>

        <div className="rounded-xl bg-[#EEF5F0] dark:bg-[#17281E] border border-[#C6DFCD] dark:border-[#2B4B37] p-3.5 text-xs text-[#18241C] dark:text-[#E9EFEA] leading-relaxed space-y-1.5">
          <p className="font-semibold text-[#235337] dark:text-[#68B684]">
            Lưu ý quan trọng về báo cáo 6 giờ sáng:
          </p>
          <p>
            Báo cáo 6h sáng kèm số liệu thật từ vườn là do <strong>Raspberry Pi chủ động gửi qua ntfy</strong> (kể cả khi bạn tắt app). Thông báo cục bộ trong app chỉ đóng vai trò nhắc mở app và cảnh báo bổ sung khi app đang chạy.
          </p>
          <p className="text-[#5A685E] dark:text-[#8FA195]">
            Android giới hạn tác vụ nền định kỳ tối thiểu 15 phút và các hãng điện thoại thường siết pin chặt, nên không đảm bảo kiểm tra Pi liên tục khi app bị đóng — vì vậy nên dùng kèm ứng dụng <strong>ntfy</strong>.
          </p>
        </div>

        {/* Topic Input + Save + Copy */}
        <form onSubmit={handleSaveTopic} className="space-y-2">
          <label className="block space-y-1.5 text-xs">
            <span className="font-semibold text-[#5A685E] dark:text-[#8FA195]">
              Tên topic ntfy (khớp với cấu hình trên Pi của bạn)
            </span>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={topicDraft}
                onChange={(e) => setTopicDraft(e.target.value)}
                placeholder="Nhập tên topic bí mật của vườn..."
                autoComplete="off"
                className="flex-1 min-w-[200px] min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-xs sm:text-sm font-semibold"
              >
                {topicSaved ? 'Đã lưu' : 'Lưu topic'}
              </button>
              <button
                type="button"
                onClick={handleCopyTopic}
                disabled={!topicDraft.trim()}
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

        {/* Step-by-step ntfy setup */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <div className="rounded-xl bg-[#F6F8F3] dark:bg-[#1E2A22] p-4 space-y-2">
            <div className="text-xs font-bold text-[#18241C] dark:text-[#E9EFEA]">
              Cách cài ntfy trên điện thoại Android
            </div>
            <ol className="text-xs text-[#5A685E] dark:text-[#8FA195] list-decimal pl-4 space-y-1.5 leading-relaxed">
              <li>Cài ứng dụng <strong>ntfy</strong> từ Google Play hoặc F-Droid.</li>
              <li>Mở ntfy và nhấn nút dấu <strong>+</strong> (Subscribe to topic).</li>
              <li>Dán đúng <strong>tên topic ntfy</strong> bạn đã lưu ở trên và bấm Subscribe.</li>
              <li>Cấp quyền hiển thị thông báo cho ứng dụng ntfy khi được hỏi.</li>
            </ol>
          </div>

          <div className="rounded-xl bg-[#F6F8F3] dark:bg-[#1E2A22] p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#18241C] dark:text-[#E9EFEA]">
              <BatteryCharging className="w-4 h-4 text-[#235337] dark:text-[#68B684]" />
              <span>Tắt tối ưu pin để thông báo không bị trễ</span>
            </div>
            <ol className="text-xs text-[#5A685E] dark:text-[#8FA195] list-decimal pl-4 space-y-1.5 leading-relaxed">
              <li>
                Mở <strong>Cài đặt</strong> &rarr; <strong>Ứng dụng</strong>.
              </li>
              <li>
                Tìm lần lượt <strong>Vườn Sầu Riêng</strong> và <strong>ntfy</strong>.
              </li>
              <li>
                Vào mục <strong>Pin / Mức sử dụng pin</strong> &rarr; chọn{' '}
                <strong>Không hạn chế</strong> (hoặc tắt <em>Tối ưu hóa pin</em>).
              </li>
            </ol>
          </div>
        </div>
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
