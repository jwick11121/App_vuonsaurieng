import {useCallback, useEffect, useRef, useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {LocalNotifications} from '@capacitor/local-notifications';
import {ClipboardList, LayoutDashboard, Settings} from 'lucide-react';
import {CropModals, type CropSheetType} from './components/CropModals';
import {LogsTab} from './components/LogsTab';
import {OfflineIndicator} from './components/OfflineIndicator';
import {OverviewTab} from './components/OverviewTab';
import {
  ServerSettingsTab,
  type ServerSettingsSection,
} from './components/ServerSettingsTab';
import {
  createDemoCrop,
  createDemoHistory,
  createDemoStatus,
  INITIAL_LOGS,
} from './data/mockOrchard';
import {
  ensureNotificationChannels,
  evaluateOrchardAlerts,
  loadNotificationSettings,
  saveNotificationSettings,
  syncMorningReminderSchedule,
} from './services/notifications';
import {configureNativeNtfyPush} from './services/ntfyPush';
import {
  fetchPiTelemetryWithRetry,
  loadCachedTelemetry,
  loadPiConfig,
  saveCachedTelemetry,
  savePiConfig,
} from './services/piClient';
import type {
  CropResponse,
  InAppAlertBanner,
  IrrigationLogEntry,
  NotificationSettings,
  OrchardHistoryResponse,
  OrchardStatusResponse,
  PiConnectionConfig,
} from './types/orchard';

type TabId = 'overview' | 'logs' | 'server';

const NAV_ITEMS: Array<{id: TabId; label: string; Icon: typeof LayoutDashboard}> = [
  {id: 'overview', label: 'Tổng quan', Icon: LayoutDashboard},
  {id: 'logs', label: 'Nhật ký', Icon: ClipboardList},
  {id: 'server', label: 'Server Pi', Icon: Settings},
];

const PREFERRED_NODE_LINES = ['H1', 'H3', 'H5'];

function pickDefaultLine(st: OrchardStatusResponse | null): string {
  const perNode = st?.advice?.per_node;
  if (!perNode?.length) return 'H1';
  for (const preferred of PREFERRED_NODE_LINES) {
    if (perNode.some((item) => item.line === preferred)) {
      return preferred;
    }
  }
  return perNode[0].line || 'ALL';
}

function loadInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem('durian_theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function normalizeLegacyLogs(entries: IrrigationLogEntry[]): IrrigationLogEntry[] {
  return entries.map((entry) => {
    const z = entry.zoneName || '';
    if (z.includes('Khu A') || z.includes('Vườn Ri6')) {
      return {...entry, zoneName: 'H1 · Node 1'};
    }
    if (z.includes('Khu B') || z.includes('Vườn Monthong')) {
      return {...entry, zoneName: 'H3 · Node 2'};
    }
    return entry;
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [settingsSection, setSettingsSection] = useState<ServerSettingsSection>('connection');
  const [theme, setTheme] = useState<'light' | 'dark'>(loadInitialTheme);
  const [config, setConfig] = useState<PiConnectionConfig>(loadPiConfig);
  const [resolvedUrl, setResolvedUrl] = useState<string>(config.resolvedUrl);

  const [status, setStatus] = useState<OrchardStatusResponse | null>(null);
  const [crop, setCrop] = useState<CropResponse | null>(null);
  const [history, setHistory] = useState<OrchardHistoryResponse | null>(null);
  const [selectedLine, setSelectedLine] = useState<string>('H1');
  const hasAutoSelectedLine = useRef(false);

  const [activeCropSheet, setActiveCropSheet] = useState<CropSheetType>(null);
  const [cropSheetLines, setCropSheetLines] = useState<string[]>(['H1']);

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<'live' | 'cached' | 'demo'>('live');
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  const [notifSettings, setNotifSettings] = useState<NotificationSettings>(
    loadNotificationSettings,
  );
  const [alertBanners, setAlertBanners] = useState<InAppAlertBanner[]>([]);

  const [logs, setLogs] = useState<IrrigationLogEntry[]>(() =>
    normalizeLegacyLogs(loadStoredJson('durian_logs_v1', INITIAL_LOGS)),
  );

  const isMounted = useRef(true);
  const consecutiveFailuresRef = useRef(0);
  const stageCardRef = useRef<HTMLElement | null>(null);
  const forecastSectionRef = useRef<HTMLElement | null>(null);
  const dismissedBannerKeysRef = useRef<Set<string>>(new Set());

  const notifSettingsRef = useRef(notifSettings);
  notifSettingsRef.current = notifSettings;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const cropRef = useRef(crop);
  cropRef.current = crop;
  const historyRef = useRef(history);
  historyRef.current = history;

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('durian_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('durian_logs_v1', JSON.stringify(logs));
  }, [logs]);

  const syncAlertBanners = useCallback((incoming: InAppAlertBanner[]) => {
    const activeKeys = new Set(incoming.map((b) => b.alertKey));
    for (const dismissedKey of Array.from(dismissedBannerKeysRef.current)) {
      if (!activeKeys.has(dismissedKey)) {
        dismissedBannerKeysRef.current.delete(dismissedKey);
      }
    }
    setAlertBanners(
      incoming
        .filter((b) => !dismissedBannerKeysRef.current.has(b.alertKey))
        .slice(0, 5),
    );
  }, []);

  const handleDismissBanner = useCallback((id: string) => {
    setAlertBanners((prev) => {
      const target = prev.find((b) => b.id === id);
      if (target) {
        dismissedBannerKeysRef.current.add(target.alertKey);
      }
      return prev.filter((b) => b.id !== id);
    });
  }, []);

  const loadTelemetry = useCallback(
    async (includeHistory = true) => {
      setLoading(true);
      if (config.mode === 'demo') {
        const demoStatus = createDemoStatus();
        const demoCrop = cropRef.current ?? createDemoCrop();
        if (!hasAutoSelectedLine.current) {
          setSelectedLine(pickDefaultLine(demoStatus));
          hasAutoSelectedLine.current = true;
        }
        consecutiveFailuresRef.current = 0;
        setStatus(demoStatus);
        setCrop(demoCrop);
        if (includeHistory || !historyRef.current) setHistory(createDemoHistory());
        setDataSource('demo');
        setError(null);
        setLastUpdated(Date.now());
        setLoading(false);

        const evalRes = await evaluateOrchardAlerts({
          settings: notifSettingsRef.current,
          status: demoStatus,
          crop: demoCrop,
          consecutivePiFailures: 0,
          activeTab: activeTabRef.current,
        });
        if (isMounted.current) syncAlertBanners(evalRes.banners);
        return;
      }

      try {
        const result = await fetchPiTelemetryWithRetry(
          config,
          includeHistory || !historyRef.current,
        );
        if (!isMounted.current) return;

        consecutiveFailuresRef.current = 0;
        setResolvedUrl(result.resolvedUrl);
        if (result.resolvedUrl && result.resolvedUrl !== config.resolvedUrl) {
          const updated = savePiConfig({...config, resolvedUrl: result.resolvedUrl});
          setConfig(updated);
        }

        const nextHistory = result.history ?? historyRef.current;
        const nextCrop = result.crop ?? cropRef.current;

        if (!hasAutoSelectedLine.current) {
          setSelectedLine(pickDefaultLine(result.status));
          hasAutoSelectedLine.current = true;
        }

        setStatus(result.status);
        if (nextCrop) setCrop(nextCrop);
        if (nextHistory) setHistory(nextHistory);
        setDataSource('live');
        setError(null);
        setLastUpdated(Date.now());
        saveCachedTelemetry(
          result.status,
          nextHistory ?? undefined,
          nextCrop ?? undefined,
        );

        const evalRes = await evaluateOrchardAlerts({
          settings: notifSettingsRef.current,
          status: result.status,
          crop: nextCrop ?? null,
          consecutivePiFailures: 0,
          activeTab: activeTabRef.current,
        });
        if (isMounted.current) syncAlertBanners(evalRes.banners);
      } catch (err) {
        if (!isMounted.current) return;
        consecutiveFailuresRef.current += 1;
        const message =
          err instanceof Error ? err.message : 'Không kết nối được Pi';
        const cached = loadCachedTelemetry();
        if (cached.status) {
          if (!hasAutoSelectedLine.current) {
            setSelectedLine(pickDefaultLine(cached.status));
            hasAutoSelectedLine.current = true;
          }
          setStatus(cached.status);
          if (cached.crop) setCrop(cached.crop);
          if (cached.history) setHistory(cached.history);
          setDataSource('cached');
          setLastUpdated(cached.cachedAt);
          const timeLabel = cached.cachedAt
            ? new Date(cached.cachedAt).toLocaleTimeString('vi-VN', {
                hour: '2-digit',
                minute: '2-digit',
              })
            : '--:--';
          setError(`${message} · Dữ liệu cũ, cập nhật lúc ${timeLabel}.`);
        } else {
          const demoStatus = createDemoStatus();
          const demoCrop = createDemoCrop();
          if (!hasAutoSelectedLine.current) {
            setSelectedLine(pickDefaultLine(demoStatus));
            hasAutoSelectedLine.current = true;
          }
          setStatus(demoStatus);
          setCrop(demoCrop);
          setHistory(createDemoHistory());
          setDataSource('demo');
          setLastUpdated(Date.now());
          setError(`${message} · Chưa có dữ liệu lưu cục bộ, đang hiển thị dữ liệu mô phỏng.`);
        }

        const evalRes = await evaluateOrchardAlerts({
          settings: notifSettingsRef.current,
          status: null,
          crop: null,
          consecutivePiFailures: consecutiveFailuresRef.current,
          activeTab: activeTabRef.current,
        });
        if (isMounted.current) syncAlertBanners(evalRes.banners);
      } finally {
        if (isMounted.current) setLoading(false);
      }
    },
    [config, syncAlertBanners],
  );

  // Keep a ref to loadTelemetry for native notification tap handler
  const loadTelemetryRef = useRef(loadTelemetry);
  loadTelemetryRef.current = loadTelemetry;

  // Restore dismissed in-app banners whenever the user switches back / reopens the app
  useEffect(() => {
    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        dismissedBannerKeysRef.current.clear();
        void loadTelemetryRef.current(false);
      }
    };
    document.addEventListener('visibilitychange', handleResume);
    return () => {
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, []);

  useEffect(() => {
    loadTelemetry(true);
    const statusTimer = window.setInterval(
      () => loadTelemetry(false),
      Math.max(15, config.refreshIntervalSec) * 1000,
    );
    const historyTimer = window.setInterval(() => loadTelemetry(true), 300000);
    return () => {
      window.clearInterval(statusTimer);
      window.clearInterval(historyTimer);
    };
  }, [
    config.mode,
    config.gistUrl,
    config.customUrl,
    config.readKey,
    config.refreshIntervalSec,
    loadTelemetry,
  ]);

  // Initialize notification channels, daily schedule & tap listener
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let cancelled = false;
    let listenerHandle: {remove: () => Promise<void>} | null = null;

    (async () => {
      await ensureNotificationChannels();
      if (notifSettingsRef.current.morningEnabled) {
        await syncMorningReminderSchedule(notifSettingsRef.current);
      }
      await configureNativeNtfyPush(
        notifSettingsRef.current.ntfyTopic,
        notifSettingsRef.current.ntfyEnabled,
      );

      const handle = await LocalNotifications.addListener(
        'localNotificationActionPerformed',
        (event) => {
          if (cancelled) return;
          const extra = (event.notification?.extra ?? {}) as {
            kind?: string;
            targetLine?: string;
          };

          setActiveTab('overview');
          if (extra.kind === 'stage') {
            if (extra.targetLine) {
              setSelectedLine(extra.targetLine);
            }
            window.setTimeout(() => {
              stageCardRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
            }, 150);
          } else {
            loadTelemetryRef.current(true);
          }
        },
      );

      if (cancelled) {
        await handle.remove();
      } else {
        listenerHandle = handle;
      }
    })();

    return () => {
      cancelled = true;
      listenerHandle?.remove();
    };
  }, []);

  const handleAddManualLog = (
    entry: Omit<IrrigationLogEntry, 'id' | 'timestamp'>,
  ) => {
    setLogs((prev) => [
      {
        ...entry,
        id: `log-${Date.now()}`,
        timestamp: Date.now(),
      },
      ...prev,
    ]);
  };

  const handleSaveConfig = (next: PiConnectionConfig) => {
    const saved = savePiConfig(next);
    setConfig(saved);
  };

  const handleUpdateNotifSettings = (next: NotificationSettings) => {
    const saved = saveNotificationSettings(next);
    setNotifSettings(saved);
    void configureNativeNtfyPush(saved.ntfyTopic, saved.ntfyEnabled);
  };

  const handleOpenCropSheet = (sheet: CropSheetType, preselectLines?: string[]) => {
    if (preselectLines && preselectLines.length > 0) {
      setCropSheetLines(preselectLines);
    } else {
      setCropSheetLines(selectedLine ? [selectedLine] : ['H1']);
    }
    setActiveCropSheet(sheet);
  };

  const handleBannerAction = (banner: InAppAlertBanner) => {
    setActiveTab('overview');
    if (banner.kind === 'pi') {
      setSettingsSection('connection');
      setActiveTab('server');
      return;
    }
    if (
      banner.kind === 'forecast_rain' ||
      banner.kind === 'prolonged_rain' ||
      banner.kind === 'wind_gust' ||
      banner.kind === 'storm'
    ) {
      window.setTimeout(() => {
        forecastSectionRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
      }, 100);
      return;
    }
    if (banner.targetLine) {
      setSelectedLine(banner.targetLine);
      window.setTimeout(() => {
        stageCardRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
      }, 100);
    }
  };

  const effectiveBaseUrl =
    config.mode === 'same-origin'
      ? typeof window !== 'undefined'
        ? window.location.origin
        : ''
      : config.mode === 'custom'
      ? config.customUrl.trim().replace(/\/+$/, '')
      : resolvedUrl || config.resolvedUrl;

  const connectionStatus: 'connected' | 'cached' | 'error' | 'demo' =
    config.mode === 'demo'
      ? 'demo'
      : dataSource === 'live'
      ? 'connected'
      : dataSource === 'cached'
      ? 'cached'
      : error
      ? 'error'
      : 'demo';

  const connectionMessage =
    config.mode === 'demo'
      ? 'Dữ liệu mô phỏng'
      : dataSource === 'live'
      ? 'Đã kết nối Pi'
      : dataSource === 'cached'
      ? 'Đang dùng dữ liệu cũ'
      : error || 'Lỗi kết nối Pi';

  return (
    <div className="min-h-screen bg-[#F2F4EE] dark:bg-[#101712] text-[#18241C] dark:text-[#E9EFEA] pb-24 md:pb-10">
      {/* Top Bar: Clean 3-zone contract */}
      <header className="border-b border-[#DCE2D6] dark:border-[#26352B] bg-white/90 dark:bg-[#151E18]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('overview');
            }}
            className="text-lg font-bold tracking-tight text-[#18241C] dark:text-[#E9EFEA] whitespace-nowrap shrink-0"
          >
            Vườn Sầu Riêng
          </a>

          <nav
            aria-label="Điều hướng chính"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#5A685E] dark:text-[#8FA195]"
          >
            {NAV_ITEMS.map(({id, label}) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'text-[#235337] dark:text-[#68B684] border-[#235337] dark:border-[#68B684] font-semibold'
                      : 'border-transparent hover:text-[#18241C] dark:hover:text-[#E9EFEA]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-6">
        {activeTab !== 'overview' && alertBanners.length > 0 && (
          <div className="mb-4 space-y-2">
            {alertBanners.map((banner) => {
              const isRainBanner =
                banner.kind === 'rain' ||
                banner.kind === 'forecast_rain' ||
                banner.kind === 'prolonged_rain';
              const isStormOrWindBanner =
                banner.kind === 'storm' || banner.kind === 'wind_gust';
              const cardColors = isStormOrWindBanner
                ? 'border-[#E6A39B]/70 dark:border-[#7B332C]/60 bg-[#FDF1F0] dark:bg-[#2A1716]'
                : isRainBanner
                ? 'border-[#86C5DC]/60 dark:border-[#3A728A]/60 bg-[#EDF6FA] dark:bg-[#14232B]'
                : 'border-[#E2C856]/60 dark:border-[#C2A227]/40 bg-[#FBF8EA] dark:bg-[#262316]';
              return (
                <div
                  key={banner.id}
                  className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 text-xs ${cardColors}`}
                >
                  <button
                    type="button"
                    onClick={() => handleBannerAction(banner)}
                    className="text-left flex-1 min-w-0"
                  >
                    <div className="font-semibold text-[#18241C] dark:text-[#E9EFEA]">
                      {banner.title}
                    </div>
                    <div className="text-[#5A685E] dark:text-[#C8C3AF] break-words">
                      {banner.body}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissBanner(banner.id)}
                    className="text-xs font-semibold text-[#5A685E] dark:text-[#8FA195] px-2 py-1"
                  >
                    Đóng
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'overview' && (
          <OverviewTab
            status={status}
            crop={crop}
            history={history}
            selectedLine={selectedLine}
            loading={loading}
            error={error}
            dataSource={dataSource}
            lastUpdated={lastUpdated}
            alertBanners={alertBanners}
            stageCardRef={stageCardRef}
            forecastSectionRef={forecastSectionRef}
            onSelectLine={setSelectedLine}
            onOpenCropSheet={handleOpenCropSheet}
            onDismissBanner={handleDismissBanner}
            onBannerAction={handleBannerAction}
            onRefresh={() => loadTelemetry(true)}
            onGoToServer={() => {
              setSettingsSection('connection');
              setActiveTab('server');
            }}
          />
        )}

        {activeTab === 'logs' && (
          <LogsTab logs={logs} onAddManualLog={handleAddManualLog} />
        )}

        {activeTab === 'server' && (
          <ServerSettingsTab
            config={config}
            resolvedUrl={resolvedUrl}
            connectionStatus={connectionStatus}
            connectionMessage={connectionMessage}
            theme={theme}
            activeSection={settingsSection}
            notifSettings={notifSettings}
            onChangeSection={setSettingsSection}
            onUpdateNotifSettings={handleUpdateNotifSettings}
            onToggleTheme={setTheme}
            onSaveConfig={handleSaveConfig}
            onTestConnection={() => loadTelemetry(true)}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav
        aria-label="Thanh điều hướng di động"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#151E18]/95 backdrop-blur-md border-t border-[#DCE2D6] dark:border-[#26352B]"
      >
        <div className="grid grid-cols-3 h-16">
          {NAV_ITEMS.map(({id, label, Icon}) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  active
                    ? 'text-[#235337] dark:text-[#68B684] font-semibold'
                    : 'text-[#5A685E] dark:text-[#8FA195]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] leading-none whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Crop Age & Stage Milestone Bottom Sheets */}
      <CropModals
        activeSheet={activeCropSheet}
        initialLines={cropSheetLines}
        crop={crop}
        baseUrl={effectiveBaseUrl}
        readKey={config.readKey}
        adminKey={config.adminKey}
        isDemo={config.mode === 'demo' || dataSource === 'demo'}
        onClose={() => setActiveCropSheet(null)}
        onMutated={async () => {
          await loadTelemetry(true);
        }}
        onDemoUpdate={(updater) => {
          setCrop((prev) => updater(prev ?? createDemoCrop()));
        }}
        onGoToServerKey={() => {
          setSettingsSection('connection');
          setActiveTab('server');
        }}
      />

      <OfflineIndicator />
    </div>
  );
}
