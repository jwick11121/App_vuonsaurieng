import React from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  CloudRain,
  Info,
  RefreshCw,
  Thermometer,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import type {
  CropResponse,
  InAppAlertBanner,
  OrchardHistoryResponse,
  OrchardStatusResponse,
} from '../types/orchard';
import type {CropSheetType} from './CropModals';
import {CropStageCard} from './CropStageCard';
import {SoilMoistureChart} from './SoilMoistureChart';
import {getWeatherInfo} from './WeatherIcon';

interface OverviewTabProps {
  status: OrchardStatusResponse | null;
  crop: CropResponse | null;
  history: OrchardHistoryResponse | null;
  selectedLine: string;
  loading: boolean;
  error: string | null;
  dataSource: 'live' | 'cached' | 'demo';
  lastUpdated: number | null;
  alertBanners: InAppAlertBanner[];
  stageCardRef: React.RefObject<HTMLElement | null>;
  forecastSectionRef: React.RefObject<HTMLElement | null>;
  onSelectLine: (line: string) => void;
  onOpenCropSheet: (sheet: CropSheetType, preselectLines?: string[]) => void;
  onDismissBanner: (id: string) => void;
  onBannerAction: (banner: InAppAlertBanner) => void;
  onRefresh: () => void;
  onGoToServer: () => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  status,
  crop,
  history,
  selectedLine,
  loading,
  error,
  dataSource,
  lastUpdated,
  alertBanners,
  stageCardRef,
  forecastSectionRef,
  onSelectLine,
  onOpenCropSheet,
  onDismissBanner,
  onBannerAction,
  onRefresh,
  onGoToServer,
}) => {
  if (!status && loading) {
    return (
      <div className="space-y-4">
        <div className="h-44 rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-5 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-36 rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] animate-pulse" />
          <div className="h-36 rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] animate-pulse" />
        </div>
      </div>
    );
  }

  if (!status) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-6 text-center space-y-4">
        <AlertTriangle className="w-8 h-8 text-[#B4531F] dark:text-[#EB8B56] mx-auto" />
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-[#18241C] dark:text-[#E9EFEA]">
            Chưa kết nối được máy chủ Raspberry Pi 4
          </h2>
          <p className="text-sm text-[#5A685E] dark:text-[#8FA195] max-w-md mx-auto">
            {error || 'Kiểm tra lại đường truyền tunnel Gist hoặc khóa truy cập của Raspberry Pi.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onRefresh}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-sm font-semibold"
          >
            Thử kết nối lại
          </button>
          <button
            type="button"
            onClick={onGoToServer}
            className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#DCE2D6] dark:border-[#26352B] text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]"
          >
            Cấu hình Server Pi
          </button>
        </div>
      </div>
    );
  }

  const {advice, stage, stages, latest, forecast} = status;

  const adviceStyles = {
    ok: {
      surface: 'bg-[#EEF5F0] dark:bg-[#17281E]',
      border: 'border-[#C6DFCD] dark:border-[#2B4B37]',
      accent: 'text-[#235337] dark:text-[#68B684]',
      label: 'Đủ ẩm tối ưu',
      Icon: CheckCircle2,
    },
    warn: {
      surface: 'bg-[#FDF3ED] dark:bg-[#2A1D16]',
      border: 'border-[#F0CBB6] dark:border-[#593422]',
      accent: 'text-[#B4531F] dark:text-[#EB8B56]',
      label: 'Cần bổ sung nước',
      Icon: AlertTriangle,
    },
    info: {
      surface: 'bg-[#EDF5F9] dark:bg-[#16252D]',
      border: 'border-[#C4DFEC] dark:border-[#2A495A]',
      accent: 'text-[#246380] dark:text-[#65B4D4]',
      label: 'Theo dõi thời tiết',
      Icon: Info,
    },
  }[advice.level] ?? {
    surface: 'bg-[#EEF5F0] dark:bg-[#17281E]',
    border: 'border-[#C6DFCD] dark:border-[#2B4B37]',
    accent: 'text-[#235337] dark:text-[#68B684]',
    label: 'Khuyến nghị',
    Icon: CheckCircle2,
  };

  const AdviceIcon = adviceStyles.Icon;

  const formattedTime = lastUpdated
    ? new Date(lastUpdated).toLocaleTimeString('vi-VN', {hour: '2-digit', minute: '2-digit'})
    : null;

  const statusText =
    dataSource === 'live'
      ? 'Đã kết nối Pi'
      : dataSource === 'cached'
      ? 'Đang dùng dữ liệu cũ'
      : 'Dữ liệu mô phỏng';

  const renderThresholdBar = (value: number | null | undefined, deep = false) => {
    const clamped = Math.max(0, Math.min(100, value ?? 0));
    const low = stage.low ?? null;
    const high = stage.high ?? null;

    return (
      <div className="relative h-2.5 w-full rounded-full bg-[#E4E9DF] dark:bg-[#243229] overflow-hidden">
        {low != null && high != null && (
          <div
            className="absolute top-0 bottom-0 bg-[#235337]/15 dark:bg-[#68B684]/20"
            style={{left: `${low}%`, width: `${Math.max(2, high - low)}%`}}
          />
        )}
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            deep
              ? 'bg-[#8A5A3B] dark:bg-[#C9906B]'
              : 'bg-[#235337] dark:bg-[#68B684]'
          }`}
          style={{width: `${clamped}%`}}
        />
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Quiet Status Meta Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A685E] dark:text-[#8FA195]">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`font-semibold ${
              dataSource === 'live'
                ? 'text-[#235337] dark:text-[#68B684]'
                : dataSource === 'cached'
                ? 'text-[#B4531F] dark:text-[#EB8B56]'
                : 'text-[#246380] dark:text-[#65B4D4]'
            }`}
          >
            {statusText}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {dataSource === 'cached' && formattedTime
              ? `Dữ liệu cũ, cập nhật lúc ${formattedTime}`
              : formattedTime
              ? `Cập nhật lúc ${formattedTime}`
              : 'Đang đồng bộ dữ liệu'}
          </span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-[#18241C] dark:text-[#E9EFEA] hover:bg-black/5 dark:hover:bg-white/5 transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#F0CBB6] dark:border-[#593422] bg-[#FDF3ED] dark:bg-[#2A1D16] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#B4531F] dark:text-[#EB8B56]">
          <span>{error}</span>
          <button
            type="button"
            onClick={onGoToServer}
            className="font-semibold underline underline-offset-2 shrink-0 min-h-[32px]"
          >
            Kiểm tra kết nối
          </button>
        </div>
      )}

      {/* Foreground In-App Alert Banners (anti-duplication when app is open) */}
      {alertBanners.length > 0 && (
        <div className="space-y-2">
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
                  onClick={() => onBannerAction(banner)}
                  className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                >
                  {banner.kind === 'storm' ? (
                    <Zap className="w-4 h-4 text-[#B83227] dark:text-[#F07D73] shrink-0 mt-0.5" />
                  ) : banner.kind === 'wind_gust' ? (
                    <Wind className="w-4 h-4 text-[#B4531F] dark:text-[#EB8B56] shrink-0 mt-0.5" />
                  ) : isRainBanner ? (
                    <CloudRain className="w-4 h-4 text-[#246380] dark:text-[#65B4D4] shrink-0 mt-0.5" />
                  ) : (
                    <Bell className="w-4 h-4 text-[#B4531F] dark:text-[#EB8B56] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-[#18241C] dark:text-[#E9EFEA]">
                      {banner.title}
                    </div>
                    <div className="text-[#5A685E] dark:text-[#C8C3AF] break-words">
                      {banner.body}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDismissBanner(banner.id)}
                  aria-label="Đóng thông báo"
                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#5A685E] dark:text-[#8FA195] hover:bg-black/5 dark:hover:bg-white/5 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Top Desktop 2-Column Split: Hero Advisory + Growth Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Hero Recommendation Card */}
        <section
          className={`lg:col-span-7 rounded-2xl border p-5 sm:p-6 flex flex-col justify-between gap-4 ${adviceStyles.surface} ${adviceStyles.border}`}
        >
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[#5A685E] dark:text-[#8FA195]">
                Khuyến nghị tưới hôm nay
              </span>
              <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${adviceStyles.accent}`}>
                <AdviceIcon className="w-4 h-4 shrink-0" />
                <span>{adviceStyles.label}</span>
              </span>
            </div>

            <h2
              className={`text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-balance ${adviceStyles.accent}`}
            >
              {advice.action}
            </h2>

            {advice.detail && (
              <p className="text-sm sm:text-[15px] text-[#18241C] dark:text-[#E9EFEA] leading-relaxed">
                {advice.detail}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-black/8 dark:border-white/10 text-xs sm:text-sm text-[#5A685E] dark:text-[#8FA195]">
            <span>{advice.window || 'Theo dõi độ ẩm đất và thời tiết tại vườn.'}</span>
            {advice.soil != null && (
              <span className="font-mono-num font-semibold text-[#18241C] dark:text-[#E9EFEA]">
                Đất TB: {advice.soil.toFixed(1)}%
              </span>
            )}
          </div>
        </section>

        {/* Redesigned Growth Stage Card with Line Selector & Crop Milestones */}
        <CropStageCard
          crop={crop}
          fallbackStage={stage}
          fallbackStages={stages}
          perNode={advice.per_node}
          selectedLine={selectedLine}
          onSelectLine={onSelectLine}
          onOpenSheet={onOpenCropSheet}
          cardRef={stageCardRef}
        />
      </div>

      {/* Per-Node Recommendations (advice.per_node) */}
      {advice.per_node && advice.per_node.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]">
              Khuyến nghị theo từng khu vực (Node)
            </h3>
            <span className="text-xs text-[#5A685E] dark:text-[#8FA195]">
              Chạm vào hàng để xem giai đoạn tương ứng
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[...advice.per_node]
              .sort((a, b) => Number(a.node) - Number(b.node))
              .map((item) => {
                const isSelected = selectedLine === item.line;
                const badgeTone =
                  item.level === 'warn'
                    ? 'bg-[#FDF3ED] dark:bg-[#2A1D16] text-[#B4531F] dark:text-[#EB8B56] border-[#F0CBB6] dark:border-[#593422]'
                    : item.level === 'ok'
                    ? 'bg-[#EEF5F0] dark:bg-[#17281E] text-[#235337] dark:text-[#68B684] border-[#C6DFCD] dark:border-[#2B4B37]'
                    : 'bg-[#EDF5F9] dark:bg-[#16252D] text-[#246380] dark:text-[#65B4D4] border-[#C4DFEC] dark:border-[#2A495A]';

                return (
                  <button
                    key={`${item.node}-${item.line}`}
                    type="button"
                    onClick={() => {
                      if (item.line) onSelectLine(item.line);
                    }}
                    className={`text-left rounded-xl border p-3.5 transition space-y-1.5 ${
                      isSelected
                        ? 'border-[#235337] dark:border-[#68B684] bg-[#F6F8F3] dark:bg-[#1E2A22]'
                        : 'border-[#ECEFE8] dark:border-[#233027] hover:border-[#DCE2D6] dark:hover:border-[#34483A]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs sm:text-sm font-bold text-[#18241C] dark:text-[#E9EFEA]">
                        Node <span className="font-mono-num">{item.node}</span>
                        {item.line ? ` · Hàng ${item.line}` : ''}
                        {item.stage ? ` (${item.stage})` : ''}
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold shrink-0 ${badgeTone}`}
                      >
                        {item.action}
                      </span>
                    </div>
                    <p className="text-xs text-[#5A685E] dark:text-[#8FA195] leading-relaxed">
                      {item.detail}
                    </p>
                  </button>
                );
              })}
          </div>
        </section>
      )}

      {/* Soil Nodes & Environmental Telemetry */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from(new Set(['1', '2', '3', ...Object.keys(latest.nodes)]))
          .sort((a, b) => Number(a) - Number(b))
          .map((nodeId) => {
            const reading = latest.nodes[nodeId];
            const isStale = reading ? reading.age > 3600 : false;
            const staleHours = reading ? Math.max(1, Math.round(reading.age / 3600)) : 0;
            const nodeAdvice = advice.per_node?.find((p) => String(p.node) === nodeId);
            const areaLabel = nodeAdvice?.line
              ? `Hàng ${nodeAdvice.line}`
              : nodeId === '1'
              ? 'Hàng H1'
              : nodeId === '2'
              ? 'Hàng H3'
              : nodeId === '3'
              ? 'Hàng H5'
              : `Node ${nodeId}`;

          return (
            <section
              key={nodeId}
              className="rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-4 sm:p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]">
                  Độ ẩm đất · Node {nodeId}
                </h3>
                <span className="text-xs text-[#5A685E] dark:text-[#8FA195]">
                  {areaLabel}
                </span>
              </div>

              {!reading ? (
                <div className="py-5 text-sm text-[#B4531F] dark:text-[#EB8B56]">
                  Chưa có dữ liệu cảm biến
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="text-[#5A685E] dark:text-[#8FA195]">Tầng mặt 15 cm</span>
                      <span className="font-mono-num text-base font-bold text-[#18241C] dark:text-[#E9EFEA]">
                        {reading.s15 != null ? `${reading.s15.toFixed(1)}%` : '--'}
                      </span>
                    </div>
                    {renderThresholdBar(reading.s15, false)}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="text-[#5A685E] dark:text-[#8FA195]">Tầng rễ 30 cm</span>
                      <span className="font-mono-num text-base font-bold text-[#18241C] dark:text-[#E9EFEA]">
                        {reading.s30 != null ? `${reading.s30.toFixed(1)}%` : '--'}
                      </span>
                    </div>
                    {renderThresholdBar(reading.s30, true)}
                  </div>

                  {isStale ? (
                    <p className="text-xs font-medium text-[#B4531F] dark:text-[#EB8B56]">
                      Mất kết nối ({staleHours} giờ trước)
                    </p>
                  ) : (
                    <p className="text-xs text-[#5A685E] dark:text-[#8FA195]">
                      Cập nhật {Math.max(1, Math.round(reading.age / 60))} phút trước
                    </p>
                  )}
                </div>
              )}
            </section>
          );
        })}

        {/* Air Telemetry */}
        <section className="rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]">
              Không khí vườn
            </h3>
            <Thermometer className="w-4 h-4 text-[#5A685E] dark:text-[#8FA195]" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="font-mono-num text-2xl sm:text-[26px] font-bold text-[#18241C] dark:text-[#E9EFEA]">
                {latest.air.at != null ? `${latest.air.at.toFixed(1)}°` : '--'}
              </div>
              <div className="text-xs text-[#5A685E] dark:text-[#8FA195] mt-0.5">Nhiệt độ (°C)</div>
            </div>
            <div>
              <div className="font-mono-num text-2xl sm:text-[26px] font-bold text-[#18241C] dark:text-[#E9EFEA]">
                {latest.air.ah != null ? `${Math.round(latest.air.ah)}%` : '--'}
              </div>
              <div className="text-xs text-[#5A685E] dark:text-[#8FA195] mt-0.5">Độ ẩm không khí</div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#ECEFE8] dark:border-[#233027] flex items-center gap-1.5 text-xs text-[#5A685E] dark:text-[#8FA195]">
            <Wind className="w-3.5 h-3.5 shrink-0" />
            <span>
              {latest.air.at == null
                ? 'Chưa có dữ liệu cảm biến không khí'
                : latest.air.at > 34
                ? 'Nắng gắt, chú ý thoát hơi nước qua lá'
                : 'Vi khí hậu vườn ổn định'}
            </span>
          </div>
        </section>

        {/* Rain Card */}
        <section className="rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]">
              Lượng mưa đo được
            </h3>
            {(latest.rain20 ?? advice.rain20 ?? 0) >= 1 ? (
              <span className="text-[11px] font-semibold text-[#246380] dark:text-[#65B4D4]">
                Đang mưa ({latest.rain20 ?? advice.rain20} mm/20p)
              </span>
            ) : (
              <CloudRain className="w-4 h-4 text-[#246380] dark:text-[#65B4D4]" />
            )}
          </div>

          <div>
            <div className="font-mono-num text-2xl sm:text-[26px] font-bold text-[#18241C] dark:text-[#E9EFEA]">
              {latest.rain24} <span className="text-base font-medium text-[#5A685E] dark:text-[#8FA195]">mm</span>
            </div>
            <div className="text-xs text-[#5A685E] dark:text-[#8FA195] mt-0.5">
              24 giờ qua
              {latest.rain6 != null && (
                <>
                  {' · '}6 giờ qua:{' '}
                  <span className="font-mono-num font-semibold text-[#18241C] dark:text-[#E9EFEA]">
                    {latest.rain6} mm
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-[#ECEFE8] dark:border-[#233027] text-xs text-[#5A685E] dark:text-[#8FA195]">
            Dự báo 12 giờ tới:{' '}
            <span className="font-mono-num font-semibold text-[#246380] dark:text-[#65B4D4]">
              {advice.rain12 != null ? `${advice.rain12} mm` : '--'}
            </span>
          </div>
        </section>
      </div>

      {/* Bottom Desktop Split: 24h Chart + 6-Day Forecast */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-5">
          <h3 className="text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA] mb-3">
            Biến thiên độ ẩm đất 15 cm trong 24 giờ
          </h3>
          <SoilMoistureChart
            node1={history?.['1'] || []}
            node2={history?.['2'] || []}
            node3={history?.['3'] || []}
            lowThreshold={stage.low}
            highThreshold={stage.high}
          />
        </section>

        <section
          ref={forecastSectionRef}
          className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-5 flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]">
              Dự báo thời tiết 6 ngày
            </h3>
            <span className="text-xs text-[#5A685E] dark:text-[#8FA195]">Tại vườn</span>
          </div>

          {status.weather_alerts && status.weather_alerts.length > 0 && (
            <div className="rounded-xl border border-[#E6A39B]/70 dark:border-[#7B332C]/60 bg-[#FDF1F0] dark:bg-[#2A1716] px-3 py-2.5 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-[#B83227] dark:text-[#F07D73]">
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {status.weather_alerts[0].event}
                  {status.weather_alerts[0].source ? ` (${status.weather_alerts[0].source})` : ''}
                </span>
              </div>
              {(status.weather_alerts[0].headline || status.weather_alerts[0].desc) && (
                <p className="text-[11px] text-[#5A685E] dark:text-[#D5C3B8] line-clamp-2">
                  {status.weather_alerts[0].headline || status.weather_alerts[0].desc}
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 gap-2.5">
            {forecast.map((day) => {
              const {Icon, label, tone} = getWeatherInfo(day.code);
              const dateLabel = `${day.d.slice(8)}/${day.d.slice(5, 7)}`;
              const highGust = typeof day.gust_max === 'number' && day.gust_max >= 35;
              return (
                <div
                  key={day.d}
                  className="rounded-xl bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 py-2.5 text-center space-y-1"
                >
                  <div className="text-xs font-semibold text-[#5A685E] dark:text-[#8FA195] font-mono-num">
                    {dateLabel}
                  </div>
                  <div className="flex justify-center py-0.5" title={label}>
                    <Icon className={`w-6 h-6 ${tone}`} />
                  </div>
                  <div className="font-mono-num text-sm font-bold text-[#18241C] dark:text-[#E9EFEA]">
                    {Math.round(day.max)}°
                    <span className="font-normal text-[#5A685E] dark:text-[#8FA195]">
                      /{Math.round(day.min)}°
                    </span>
                  </div>
                  <div className="font-mono-num text-[11px] text-[#246380] dark:text-[#65B4D4]">
                    {day.rain} mm
                  </div>
                  {typeof day.gust_max === 'number' && day.gust_max > 0 && (
                    <div
                      className={`font-mono-num text-[10px] ${
                        highGust
                          ? 'font-semibold text-[#B4531F] dark:text-[#EB8B56]'
                          : 'text-[#5A685E] dark:text-[#8FA195]'
                      }`}
                    >
                      Giật {Math.round(day.gust_max)} km/h
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
