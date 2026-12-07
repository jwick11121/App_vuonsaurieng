import React, {useEffect, useState} from 'react';
import {
  Bell,
  Eye,
  EyeOff,
  KeyRound,
  Moon,
  Server,
  Shield,
  Sun,
} from 'lucide-react';
import {
  DEFAULT_GIST_RAW_URL,
  IS_WEB_SAME_ORIGIN,
  normalizeGistUrl,
} from '../services/piClient';
import type {
  ConnectionMode,
  NotificationSettings,
  PiConnectionConfig,
} from '../types/orchard';
import {NotificationSettingsPanel} from './NotificationSettingsPanel';

export type ServerSettingsSection = 'connection' | 'notifications';

interface ServerSettingsTabProps {
  config: PiConnectionConfig;
  resolvedUrl: string;
  connectionStatus: 'connected' | 'cached' | 'error' | 'demo';
  connectionMessage: string;
  theme: 'light' | 'dark';
  activeSection: ServerSettingsSection;
  notifSettings: NotificationSettings;
  onChangeSection: (section: ServerSettingsSection) => void;
  onUpdateNotifSettings: (next: NotificationSettings) => void;
  onToggleTheme: (next: 'light' | 'dark') => void;
  onSaveConfig: (next: PiConnectionConfig) => void;
  onTestConnection: () => void;
}

export const ServerSettingsTab: React.FC<ServerSettingsTabProps> = ({
  config,
  resolvedUrl,
  connectionStatus,
  connectionMessage,
  theme,
  activeSection,
  notifSettings,
  onChangeSection,
  onUpdateNotifSettings,
  onToggleTheme,
  onSaveConfig,
  onTestConnection,
}) => {
  const [draft, setDraft] = useState<PiConnectionConfig>(config);
  const [showKey, setShowKey] = useState(false);
  const [showAdminKey, setShowAdminKey] = useState(false);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const handleModeChange = (mode: ConnectionMode) => {
    const next = {...draft, mode};
    setDraft(next);
    onSaveConfig(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = {...draft, gistUrl: normalizeGistUrl(draft.gistUrl)};
    setDraft(cleaned);
    onSaveConfig(cleaned);
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation inside Settings */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B]">
        <button
          type="button"
          onClick={() => onChangeSection('connection')}
          className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition ${
            activeSection === 'connection'
              ? 'bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812]'
              : 'text-[#5A685E] dark:text-[#8FA195] hover:text-[#18241C] dark:hover:text-[#E9EFEA]'
          }`}
        >
          <Server className="w-4 h-4" />
          <span>Cấu hình Pi</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeSection('notifications')}
          className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition ${
            activeSection === 'notifications'
              ? 'bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812]'
              : 'text-[#5A685E] dark:text-[#8FA195] hover:text-[#18241C] dark:hover:text-[#E9EFEA]'
          }`}
        >
          <Bell className="w-4 h-4" />
          <span>Thông báo</span>
        </button>
      </div>

      {activeSection === 'notifications' ? (
        <NotificationSettingsPanel
          settings={notifSettings}
          onUpdateSettings={onUpdateNotifSettings}
        />
      ) : (
        <>
          <h2 className="text-lg sm:text-xl font-bold text-[#18241C] dark:text-[#E9EFEA]">
            Kết nối Raspberry Pi 4
          </h2>

          {/* Server Config Form */}
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-[#235337] dark:text-[#68B684]" />
                <h3 className="text-sm font-bold text-[#18241C] dark:text-[#E9EFEA]">
                  Nguồn dữ liệu máy chủ
                </h3>
              </div>
              <span
                className={`text-xs font-semibold ${
                  connectionStatus === 'connected'
                    ? 'text-[#235337] dark:text-[#68B684]'
                    : connectionStatus === 'demo'
                    ? 'text-[#246380] dark:text-[#65B4D4]'
                    : 'text-[#B4531F] dark:text-[#EB8B56]'
                }`}
              >
                {connectionMessage}
              </span>
            </div>

            {/* Mode Segmented Buttons */}
            <div
              className={`grid grid-cols-1 gap-2 ${
                IS_WEB_SAME_ORIGIN ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
              }`}
            >
              {[
                ...(IS_WEB_SAME_ORIGIN
                  ? [{id: 'same-origin', label: 'Trực tiếp từ Web Pi'}]
                  : []),
                {id: 'auto', label: 'Tự động qua Gist Tunnel'},
                {id: 'custom', label: 'URL / IP LAN thủ công'},
                {id: 'demo', label: 'Dữ liệu mô phỏng'},
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleModeChange(item.id as ConnectionMode)}
                  className={`min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-semibold transition ${
                    draft.mode === item.id
                      ? 'bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812]'
                      : 'bg-[#F2F4EE] dark:bg-[#223027] text-[#18241C] dark:text-[#E9EFEA]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {draft.mode === 'same-origin' && (
              <div className="rounded-xl bg-[#EEF5F0] dark:bg-[#17281E] border border-[#C6DFCD] dark:border-[#2B4B37] px-3.5 py-2.5 text-xs text-[#235337] dark:text-[#68B684]">
                <span className="font-mono-num font-semibold">
                  {typeof window !== 'undefined' ? window.location.origin : ''}
                </span>
              </div>
            )}

            {draft.mode === 'auto' && (
              <div className="space-y-3">
                <label className="block space-y-1.5 text-xs">
                  <span className="text-[#5A685E] dark:text-[#8FA195] font-medium">
                    Link Gist Raw
                  </span>
                  <input
                    type="url"
                    value={draft.gistUrl}
                    onChange={(e) => setDraft({...draft, gistUrl: e.target.value})}
                    placeholder={DEFAULT_GIST_RAW_URL}
                    className="w-full min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-xs font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
                  />
                </label>
                <div className="text-xs text-[#5A685E] dark:text-[#8FA195]">
                  URL Pi hiện tại:{' '}
                  <span className="font-mono-num font-semibold text-[#18241C] dark:text-[#E9EFEA] break-all">
                    {resolvedUrl || 'Chưa có'}
                  </span>
                </div>
              </div>
            )}

            {draft.mode === 'custom' && (
              <label className="block space-y-1.5 text-xs">
                <span className="text-[#5A685E] dark:text-[#8FA195] font-medium">
                  Địa chỉ Raspberry Pi 4
                </span>
                <input
                  type="url"
                  value={draft.customUrl}
                  onChange={(e) => setDraft({...draft, customUrl: e.target.value})}
                  placeholder="http://192.168.1.50:5000"
                  className="w-full min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
                />
              </label>
            )}

            {/* Read Key & Admin Key */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1.5 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[#5A685E] dark:text-[#8FA195] font-medium">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Khóa truy cập (tùy chọn)</span>
                </span>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={draft.readKey}
                    onChange={(e) => setDraft({...draft, readKey: e.target.value})}
                    placeholder="Nhập READ_KEY..."
                    autoComplete="off"
                    className="w-full min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] pl-3 pr-11 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'Ẩn khóa truy cập' : 'Hiện khóa truy cập'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#5A685E] dark:text-[#8FA195] hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <label className="block space-y-1.5 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[#5A685E] dark:text-[#8FA195] font-medium">
                  <Shield className="w-3.5 h-3.5" />
                  <span>Khóa quản trị (tùy chọn)</span>
                </span>
                <div className="relative">
                  <input
                    type={showAdminKey ? 'text' : 'password'}
                    value={draft.adminKey}
                    onChange={(e) => setDraft({...draft, adminKey: e.target.value})}
                    placeholder="Nhập ADMIN_KEY..."
                    autoComplete="off"
                    className="w-full min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] pl-3 pr-11 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminKey((v) => !v)}
                    aria-label={showAdminKey ? 'Ẩn khóa quản trị' : 'Hiện khóa quản trị'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#5A685E] dark:text-[#8FA195] hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    {showAdminKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <label className="block space-y-1.5 text-xs">
                <span className="text-[#5A685E] dark:text-[#8FA195] font-medium">
                  Chu kỳ làm mới cảm biến
                </span>
                <select
                  value={draft.refreshIntervalSec}
                  onChange={(e) =>
                    setDraft({...draft, refreshIntervalSec: Number(e.target.value) || 30})
                  }
                  className="w-full min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm text-[#18241C] dark:text-[#E9EFEA]"
                >
                  <option value={15}>15 giây</option>
                  <option value={30}>30 giây (Khuyên dùng)</option>
                  <option value={60}>60 giây</option>
                </select>
              </label>

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-sm font-semibold"
                >
                  Lưu cấu hình
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cleaned = {...draft, gistUrl: normalizeGistUrl(draft.gistUrl)};
                    setDraft(cleaned);
                    onSaveConfig(cleaned);
                    onTestConnection();
                  }}
                  className="min-h-[44px] px-4 rounded-xl border border-[#DCE2D6] dark:border-[#26352B] text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]"
                >
                  Kiểm tra
                </button>
              </div>
            </div>
          </form>

          {/* Theme */}
          <section className="rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-5 space-y-3">
            <div className="flex items-center gap-2">
              {theme === 'dark' ? (
                <Moon className="w-4 h-4 text-[#E2C856]" />
              ) : (
                <Sun className="w-4 h-4 text-[#C2A227]" />
              )}
              <h3 className="text-sm font-bold text-[#18241C] dark:text-[#E9EFEA]">
                Giao diện
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onToggleTheme('light')}
                className={`min-h-[44px] rounded-xl text-sm font-semibold ${
                  theme === 'light'
                    ? 'bg-[#235337] text-white'
                    : 'bg-[#F2F4EE] dark:bg-[#223027] text-[#18241C] dark:text-[#E9EFEA]'
                }`}
              >
                Nền sáng
              </button>
              <button
                type="button"
                onClick={() => onToggleTheme('dark')}
                className={`min-h-[44px] rounded-xl text-sm font-semibold ${
                  theme === 'dark'
                    ? 'bg-[#68B684] text-[#0F1812]'
                    : 'bg-[#F2F4EE] dark:bg-[#223027] text-[#18241C] dark:text-[#E9EFEA]'
                }`}
              >
                Nền tối
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
