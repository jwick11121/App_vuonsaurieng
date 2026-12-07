import React, {useMemo, useState} from 'react';
import {AlertTriangle, Calendar, History, Sprout} from 'lucide-react';
import {CROP_STAGE_DEFS} from '../data/mockOrchard';
import type {
  AdvicePerNodeItem,
  CropLineState,
  CropResponse,
  StageData,
} from '../types/orchard';
import {type CropSheetType, formatViDate} from './CropModals';

const LINE_ORDER = ['ALL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8'];

interface CropStageCardProps {
  crop: CropResponse | null;
  fallbackStage: StageData;
  fallbackStages: string[];
  perNode?: AdvicePerNodeItem[];
  selectedLine: string;
  onSelectLine: (line: string) => void;
  onOpenSheet: (sheet: CropSheetType, preselectLines?: string[]) => void;
  cardRef?: React.RefObject<HTMLElement | null>;
}

export const CropStageCard: React.FC<CropStageCardProps> = ({
  crop,
  fallbackStage,
  fallbackStages,
  perNode = [],
  selectedLine,
  onSelectLine,
  onOpenSheet,
  cardRef,
}) => {
  const [hoveredStageIdx, setHoveredStageIdx] = useState<number | null>(null);

  const stageDefs = useMemo(() => {
    if (crop?.stages?.length) return crop.stages;
    if (fallbackStages.length === CROP_STAGE_DEFS.length) {
      return CROP_STAGE_DEFS.map((d, i) => ({...d, name: fallbackStages[i] || d.name}));
    }
    return CROP_STAGE_DEFS;
  }, [crop, fallbackStages]);

  const nodeLineMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const item of perNode) {
      if (!item.line) continue;
      const list = map.get(item.line) ?? [];
      list.push(item.node);
      map.set(item.line, list);
    }
    if (map.size === 0) {
      map.set('H1', ['1']);
      map.set('H3', ['2']);
      map.set('H5', ['3']);
    }
    return map;
  }, [perNode]);

  const activeLineState: CropLineState = useMemo(() => {
    if (crop) {
      if (selectedLine === 'ALL') return crop.default;
      if (crop.lines[selectedLine]) return crop.lines[selectedLine];
      return crop.default;
    }
    return {
      line: selectedLine,
      source: 'default',
      young: false,
      age: null,
      variety: null,
      idx: fallbackStage.idx,
      name: fallbackStage.name,
      low: fallbackStage.low ?? null,
      high: fallbackStage.high ?? null,
      day: fallbackStage.day,
      in_stage: fallbackStage.day,
      next_in: null,
      next_name: null,
      anchor: null,
      needs_confirm: false,
    };
  }, [crop, selectedLine, fallbackStage]);

  const inspectedIdx = hoveredStageIdx ?? activeLineState.idx ?? 0;
  const inspectedStage = stageDefs[inspectedIdx] ?? stageDefs[0];
  const nextStageAfterInspected = stageDefs[inspectedIdx + 1] ?? null;

  const expectedDaysForStage = (idx: number) => {
    const cur = stageDefs[idx];
    const nxt = stageDefs[idx + 1];
    if (!cur) return null;
    if (!nxt) return 'Cuối chu kỳ';
    const diff = Math.max(1, nxt.start_day - cur.start_day);
    return `~${diff} ngày (từ ngày ${cur.start_day})`;
  };

  const sourceLabel = (() => {
    if (activeLineState.young) return 'Cây non';
    if (activeLineState.source === 'confirmed' && activeLineState.anchor) {
      return `Đã xác nhận ${formatViDate(activeLineState.anchor.date)}`;
    }
    if (activeLineState.source === 'age') return 'Ước tính theo tuổi cây';
    return 'Chưa xác nhận, đang dùng ngày mặc định';
  })();

  const targetLinesForSheet =
    selectedLine === 'ALL' ? ['ALL'] : [selectedLine];

  return (
    <section
      ref={cardRef}
      className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-5 sm:p-6 flex flex-col justify-between gap-4"
    >
      <div className="space-y-3">
        {/* Card Header + Quick Sheet Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[#5A685E] dark:text-[#8FA195]">
            Giai đoạn phát triển cây
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenSheet('age', targetLinesForSheet)}
              className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[#F2F4EE] dark:bg-[#223027] text-[11px] font-semibold text-[#18241C] dark:text-[#E9EFEA] hover:bg-[#E4E9DF] dark:hover:bg-[#2B3D31] transition"
            >
              <Sprout className="w-3.5 h-3.5 text-[#235337] dark:text-[#68B684]" />
              <span>Tuổi cây</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenSheet('event', selectedLine === 'ALL' ? ['H1'] : [selectedLine])
              }
              className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[#F2F4EE] dark:bg-[#223027] text-[11px] font-semibold text-[#18241C] dark:text-[#E9EFEA] hover:bg-[#E4E9DF] dark:hover:bg-[#2B3D31] transition"
            >
              <Calendar className="w-3.5 h-3.5 text-[#235337] dark:text-[#68B684]" />
              <span>Ghi mốc</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenSheet('history')}
              aria-label="Lịch sử mốc giai đoạn"
              className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[#F2F4EE] dark:bg-[#223027] text-[11px] font-semibold text-[#18241C] dark:text-[#E9EFEA] hover:bg-[#E4E9DF] dark:hover:bg-[#2B3D31] transition"
            >
              <History className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Lịch sử</span>
            </button>
          </div>
        </div>

        {/* Line Selector Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
          {LINE_ORDER.map((line) => {
            const active = selectedLine === line;
            const hasNode = nodeLineMap.has(line);
            return (
              <button
                key={line}
                type="button"
                onClick={() => {
                  setHoveredStageIdx(null);
                  onSelectLine(line);
                }}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition inline-flex items-center gap-1 ${
                  active
                    ? 'bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812]'
                    : 'bg-[#F2F4EE] dark:bg-[#223027] text-[#5A685E] dark:text-[#8FA195] hover:text-[#18241C] dark:hover:text-[#E9EFEA]'
                }`}
              >
                <span className={line !== 'ALL' ? 'font-mono-num' : ''}>
                  {line === 'ALL' ? 'Cả vườn' : line}
                </span>
                {hasNode && (
                  <span
                    className={`text-[10px] font-mono-num ${
                      active
                        ? 'text-white/85 dark:text-[#0F1812]/80'
                        : 'text-[#235337] dark:text-[#68B684]'
                    }`}
                  >
                    ·N{nodeLineMap.get(line)!.join(',')}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tree Age Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A685E] dark:text-[#8FA195]">
          {activeLineState.age ? (
            <span>
              <strong className="font-semibold text-[#18241C] dark:text-[#E9EFEA]">
                {activeLineState.age.years} năm {activeLineState.age.months} tháng
              </strong>
              {' · '}trồng {formatViDate(activeLineState.age.planted)}
              {activeLineState.variety && ` · giống ${activeLineState.variety}`}
            </span>
          ) : (
            <div className="flex items-center gap-2">
              <span>Chưa nhập tuổi cây</span>
              <button
                type="button"
                onClick={() => onOpenSheet('age', targetLinesForSheet)}
                className="font-semibold text-[#235337] dark:text-[#68B684] underline underline-offset-2"
              >
                Nhập
              </button>
            </div>
          )}
        </div>

        {/* Stage Name + Subline + Threshold */}
        <div>
          <div className="text-xl sm:text-2xl font-bold text-[#18241C] dark:text-[#E9EFEA] text-balance">
            {activeLineState.name}
          </div>

          {!activeLineState.young && (
            <p className="mt-1 text-xs sm:text-sm text-[#5A685E] dark:text-[#8FA195]">
              Ngày{' '}
              <span className="font-mono-num font-semibold text-[#18241C] dark:text-[#E9EFEA]">
                {activeLineState.in_stage ?? activeLineState.day ?? 0}
              </span>{' '}
              của giai đoạn
              {activeLineState.next_in != null && activeLineState.next_name && (
                <>
                  {' · '}còn khoảng{' '}
                  <span className="font-mono-num font-semibold text-[#18241C] dark:text-[#E9EFEA]">
                    {activeLineState.next_in}
                  </span>{' '}
                  ngày đến {activeLineState.next_name}
                </>
              )}
            </p>
          )}

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5A685E] dark:text-[#8FA195]">
            <span>
              Ngưỡng đất:{' '}
              <strong className="font-mono-num font-semibold text-[#18241C] dark:text-[#E9EFEA]">
                {activeLineState.low != null && activeLineState.high != null
                  ? `${activeLineState.low}–${activeLineState.high}%`
                  : 'Không tưới theo kế hoạch'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>{sourceLabel}</span>
          </div>
        </div>

        {/* Needs Confirm Warning Strip */}
        {activeLineState.needs_confirm && (
          <div className="rounded-xl border border-[#F0CBB6] dark:border-[#593422] bg-[#FDF3ED] dark:bg-[#2A1D16] px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[#B4531F] dark:text-[#EB8B56] font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Hãy xác nhận giai đoạn thực tế của hàng này</span>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenSheet('event', selectedLine === 'ALL' ? ['H1'] : [selectedLine])
              }
              className="min-h-[34px] px-3 rounded-lg bg-[#B4531F] dark:bg-[#EB8B56] text-white dark:text-[#1D120C] text-xs font-semibold shrink-0"
            >
              Ghi mốc
            </button>
          </div>
        )}
      </div>

      {/* 8-Stage Progress Bar (hidden for young trees) */}
      {activeLineState.young ? (
        <div className="pt-2 border-t border-[#ECEFE8] dark:border-[#233027] text-xs text-[#5A685E] dark:text-[#8FA195]">
          Chưa áp dụng chu kỳ ra hoa (cây dưới {crop?.young_years ?? 3} năm tuổi).
        </div>
      ) : (
        <div className="space-y-2.5 pt-1">
          <div
            className="relative flex items-center justify-between px-1"
            aria-label="Thanh tiến trình 8 giai đoạn"
          >
            <div className="absolute left-3 right-3 top-1/2 -translate-y-1/2 h-0.5 bg-[#DCE2D6] dark:bg-[#26352B]" />
            {stageDefs.map((st) => {
              const curIdx = activeLineState.idx ?? 0;
              const isPast = st.idx < curIdx;
              const isCurrent = st.idx === curIdx;
              const isInspected = hoveredStageIdx === st.idx;

              return (
                <button
                  key={st.idx}
                  type="button"
                  onMouseEnter={() => setHoveredStageIdx(st.idx)}
                  onMouseLeave={() => setHoveredStageIdx(null)}
                  onClick={() =>
                    setHoveredStageIdx(hoveredStageIdx === st.idx ? null : st.idx)
                  }
                  title={`${st.name} (${expectedDaysForStage(st.idx)})`}
                  aria-label={`Giai đoạn ${st.name}`}
                  className="relative z-10 min-w-[30px] min-h-[36px] flex items-center justify-center"
                >
                  <span
                    className={`w-3 h-3 rounded-full transition-transform ${
                      isCurrent
                        ? 'bg-[#C2A227] dark:bg-[#E2C856] ring-3 ring-[#235337] dark:ring-[#68B684] ring-offset-2 ring-offset-white dark:ring-offset-[#18221B] scale-110'
                        : isPast
                        ? 'bg-[#235337] dark:bg-[#68B684]'
                        : 'bg-[#DCE2D6] dark:bg-[#2F4035]'
                    } ${isInspected && !isCurrent ? 'scale-125 ring-2 ring-[#8A5A3B]' : ''}`}
                  />
                </button>
              );
            })}
          </div>

          {inspectedStage && (
            <div className="pt-2 border-t border-[#ECEFE8] dark:border-[#233027] text-xs text-[#5A685E] dark:text-[#8FA195] flex flex-wrap items-center justify-between gap-1">
              <span>
                <strong className="font-semibold text-[#18241C] dark:text-[#E9EFEA]">
                  {inspectedStage.idx + 1}. {inspectedStage.name}
                </strong>
                {nextStageAfterInspected
                  ? ` · dự kiến ${Math.max(1, nextStageAfterInspected.start_day - inspectedStage.start_day)} ngày`
                  : ' · giai đoạn cuối chu kỳ'}
              </span>
              <span className="font-mono-num">
                {inspectedStage.low != null && inspectedStage.high != null
                  ? `${inspectedStage.low}–${inspectedStage.high}%`
                  : 'Không tưới'}
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
