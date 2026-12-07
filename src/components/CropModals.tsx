import React, {useEffect, useMemo, useState} from 'react';
import {AlertCircle, Calendar, History, Sprout, Trash2, X} from 'lucide-react';
import {CROP_STAGE_DEFS} from '../data/mockOrchard';
import {
  createCropEvent,
  deleteCropEvent,
  saveCropConfig,
} from '../services/piClient';
import type {CropResponse} from '../types/orchard';

export type CropSheetType = 'age' | 'event' | 'history' | null;

const ALL_LINES = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8'];
const VARIETIES = ['Ri6', 'Monthong', 'Khác'];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatViDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

interface CropModalsProps {
  activeSheet: CropSheetType;
  initialLines: string[];
  crop: CropResponse | null;
  baseUrl: string;
  readKey: string;
  adminKey: string;
  isDemo: boolean;
  onClose: () => void;
  onMutated: () => Promise<void>;
  onDemoUpdate?: (updater: (prev: CropResponse) => CropResponse) => void;
  onGoToServerKey: () => void;
}

export const CropModals: React.FC<CropModalsProps> = ({
  activeSheet,
  initialLines,
  crop,
  baseUrl,
  readKey,
  adminKey,
  isDemo,
  onClose,
  onMutated,
  onDemoUpdate,
  onGoToServerKey,
}) => {
  const todayIso = getTodayIso();
  const stages = crop?.stages?.length ? crop.stages : CROP_STAGE_DEFS;

  // Shared line selection state
  const [selectedLines, setSelectedLines] = useState<string[]>(['H5']);
  const [allOrchard, setAllOrchard] = useState(false);

  // Age sheet state
  const [ageInputMode, setAgeInputMode] = useState<'planted' | 'age'>('planted');
  const [plantedDate, setPlantedDate] = useState('2022-06-03');
  const [ageYears, setAgeYears] = useState<number>(4);
  const [ageMonths, setAgeMonths] = useState<number>(0);
  const [variety, setVariety] = useState<string>('Ri6');

  // Event sheet state
  const [eventStage, setEventStage] = useState<number>(1);
  const [eventDate, setEventDate] = useState<string>(todayIso);
  const [eventNote, setEventNote] = useState<string>('');

  // History delete confirm state
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeSheet) return;
    setFormError(null);
    setConfirmDeleteId(null);

    const validInitial = initialLines.filter((l) => ALL_LINES.includes(l));
    if (initialLines.includes('ALL')) {
      setAllOrchard(true);
      setSelectedLines(['H5']);
    } else if (validInitial.length > 0) {
      setAllOrchard(false);
      setSelectedLines(validInitial);
    } else {
      setAllOrchard(false);
      setSelectedLines(['H5']);
    }

    if (activeSheet === 'age') {
      const targetKey = validInitial[0];
      const existing = targetKey ? crop?.lines[targetKey] : crop?.default;
      if (existing?.age) {
        setPlantedDate(existing.age.planted || '2022-06-03');
        setAgeYears(existing.age.years ?? 4);
        setAgeMonths(existing.age.months ?? 0);
      }
      if (existing?.variety) {
        setVariety(VARIETIES.includes(existing.variety) ? existing.variety : 'Khác');
      }
    }

    if (activeSheet === 'event') {
      const targetKey = validInitial[0];
      const existing = targetKey ? crop?.lines[targetKey] : crop?.default;
      setEventStage(existing?.idx != null ? existing.idx : 0);
      setEventDate(getTodayIso());
      setEventNote('');
    }
  }, [activeSheet, initialLines, crop]);

  const stageNameMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const s of stages) map.set(s.idx, s.name);
    return map;
  }, [stages]);

  if (!activeSheet) return null;

  const toggleLine = (line: string) => {
    setAllOrchard(false);
    setSelectedLines((prev) =>
      prev.includes(line) ? prev.filter((item) => item !== line) : [...prev, line],
    );
  };

  const handleSaveAge = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const lines = allOrchard ? ['ALL'] : selectedLines;
    if (lines.length === 0) {
      setFormError('Vui lòng chọn ít nhất một hàng hoặc chọn "Cả vườn".');
      return;
    }

    if (ageInputMode === 'planted') {
      if (!plantedDate) {
        setFormError('Vui lòng chọn ngày trồng.');
        return;
      }
      if (plantedDate > todayIso) {
        setFormError('Ngày trồng không được nằm trong tương lai.');
        return;
      }
    } else {
      if (ageYears < 0 || ageMonths < 0 || ageMonths > 11) {
        setFormError('Tuổi cây không hợp lệ (năm >= 0, tháng từ 0 đến 11).');
        return;
      }
    }

    const payload =
      ageInputMode === 'planted'
        ? {lines, planted: plantedDate, variety}
        : {lines, age_years: ageYears, age_months: ageMonths, variety};

    if (isDemo && onDemoUpdate) {
      onDemoUpdate((prev) => {
        const nextLines = {...prev.lines};
        const targetKeys = allOrchard ? ALL_LINES : lines;
        const years =
          ageInputMode === 'planted'
            ? Math.max(0, new Date().getFullYear() - Number(plantedDate.slice(0, 4)))
            : ageYears;
        const months = ageInputMode === 'planted' ? 0 : ageMonths;
        const totalMonths = years * 12 + months;
        const isYoung = years < prev.young_years;

        for (const k of targetKeys) {
          const cur = nextLines[k];
          if (!cur) continue;
          nextLines[k] = {
            ...cur,
            age: {
              planted: ageInputMode === 'planted' ? plantedDate : todayIso,
              years,
              months,
              total_months: totalMonths,
            },
            variety,
            young: isYoung,
            source: isYoung ? 'age' : cur.source,
            name: isYoung ? 'Cây non (chưa cho trái)' : cur.name,
            idx: isYoung ? null : cur.idx ?? 0,
          };
        }
        return {...prev, lines: nextLines};
      });
      onClose();
      return;
    }

    setSubmitting(true);
    try {
      await saveCropConfig(baseUrl, payload, adminKey, readKey);
      await onMutated();
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không lưu được cấu hình tuổi cây.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (selectedLines.length === 0) {
      setFormError('Vui lòng chọn ít nhất một hàng.');
      return;
    }
    if (!eventDate) {
      setFormError('Vui lòng chọn ngày bắt đầu.');
      return;
    }
    if (eventDate > todayIso) {
      setFormError('Ngày bắt đầu không được nằm trong tương lai.');
      return;
    }

    const payload = {
      lines: selectedLines,
      stage: eventStage,
      date: eventDate,
      note: eventNote.trim(),
    };

    if (isDemo && onDemoUpdate) {
      onDemoUpdate((prev) => {
        const stDef = stages.find((s) => s.idx === eventStage) ?? stages[0];
        const nextSt = stages.find((s) => s.idx === eventStage + 1) ?? null;
        const nextLines = {...prev.lines};
        const newEvents = [...prev.events];
        let nextId = Math.max(10, ...prev.events.map((ev) => ev.id + 1));

        for (const line of selectedLines) {
          const cur = nextLines[line];
          if (cur) {
            nextLines[line] = {
              ...cur,
              source: 'confirmed',
              young: false,
              idx: stDef.idx,
              name: stDef.name,
              low: stDef.low,
              high: stDef.high,
              in_stage: 1,
              next_in: nextSt ? Math.max(1, nextSt.start_day - stDef.start_day) : null,
              next_name: nextSt ? nextSt.name : null,
              anchor: {stage: stDef.idx, name: stDef.name, date: eventDate, days_ago: 0},
              needs_confirm: false,
            };
          }
          newEvents.unshift({
            id: nextId++,
            line,
            stage: eventStage,
            date: eventDate,
            note: eventNote.trim(),
            created: Math.floor(Date.now() / 1000),
          });
        }
        return {...prev, lines: nextLines, events: newEvents};
      });
      onClose();
      return;
    }

    setSubmitting(true);
    try {
      await createCropEvent(baseUrl, payload, adminKey, readKey);
      await onMutated();
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không ghi được mốc giai đoạn.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEvent = async (id: number) => {
    setFormError(null);
    if (isDemo && onDemoUpdate) {
      onDemoUpdate((prev) => ({
        ...prev,
        events: prev.events.filter((ev) => ev.id !== id),
      }));
      setConfirmDeleteId(null);
      return;
    }

    setSubmitting(true);
    try {
      await deleteCropEvent(baseUrl, id, adminKey, readKey);
      setConfirmDeleteId(null);
      await onMutated();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không xóa được mốc giai đoạn.');
    } finally {
      setSubmitting(false);
    }
  };

  const sheetTitle =
    activeSheet === 'age'
      ? 'Nhập tuổi cây'
      : activeSheet === 'event'
      ? 'Ghi mốc giai đoạn'
      : 'Lịch sử mốc giai đoạn';

  const SheetIcon =
    activeSheet === 'age' ? Sprout : activeSheet === 'event' ? Calendar : History;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={sheetTitle}
    >
      <div className="w-full sm:max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] shadow-2xl overflow-hidden">
        {/* Mobile grab handle */}
        <div className="sm:hidden w-10 h-1.5 bg-[#DCE2D6] dark:bg-[#2F4035] rounded-full mx-auto mt-3" />

        {/* Header */}
        <div className="px-5 py-4 border-b border-[#ECEFE8] dark:border-[#233027] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SheetIcon className="w-5 h-5 text-[#235337] dark:text-[#68B684]" />
            <h2 className="text-base font-bold text-[#18241C] dark:text-[#E9EFEA]">
              {sheetTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#5A685E] dark:text-[#8FA195] hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {formError && (
            <div className="rounded-xl border border-[#F0CBB6] dark:border-[#593422] bg-[#FDF3ED] dark:bg-[#2A1D16] p-3 text-xs text-[#B4531F] dark:text-[#EB8B56] flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
              {formError.includes('khóa quản trị') && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToServerKey();
                  }}
                  className="font-semibold underline shrink-0"
                >
                  Nhập khóa
                </button>
              )}
            </div>
          )}

          {activeSheet === 'age' && (
            <form id="crop-age-form" onSubmit={handleSaveAge} className="space-y-4">
              {/* Line Selector */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#5A685E] dark:text-[#8FA195]">
                  Áp dụng cho hàng
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setAllOrchard((v) => !v)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold transition ${
                      allOrchard
                        ? 'bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812]'
                        : 'bg-[#F2F4EE] dark:bg-[#223027] text-[#18241C] dark:text-[#E9EFEA]'
                    }`}
                  >
                    Cả vườn
                  </button>
                  {ALL_LINES.map((line) => {
                    const active = !allOrchard && selectedLines.includes(line);
                    return (
                      <button
                        key={line}
                        type="button"
                        onClick={() => toggleLine(line)}
                        className={`min-h-[38px] min-w-[44px] px-3 rounded-xl text-xs font-semibold font-mono-num transition ${
                          active
                            ? 'bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812]'
                            : 'bg-[#F2F4EE] dark:bg-[#223027] text-[#18241C] dark:text-[#E9EFEA]'
                        }`}
                      >
                        {line}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Input Type Toggle */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#5A685E] dark:text-[#8FA195]">
                  Cách nhập tuổi cây
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAgeInputMode('planted')}
                    className={`min-h-[42px] rounded-xl text-xs font-semibold transition ${
                      ageInputMode === 'planted'
                        ? 'bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812]'
                        : 'bg-[#F2F4EE] dark:bg-[#223027] text-[#18241C] dark:text-[#E9EFEA]'
                    }`}
                  >
                    Theo ngày trồng
                  </button>
                  <button
                    type="button"
                    onClick={() => setAgeInputMode('age')}
                    className={`min-h-[42px] rounded-xl text-xs font-semibold transition ${
                      ageInputMode === 'age'
                        ? 'bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812]'
                        : 'bg-[#F2F4EE] dark:bg-[#223027] text-[#18241C] dark:text-[#E9EFEA]'
                    }`}
                  >
                    Theo số năm + tháng
                  </button>
                </div>
              </div>

              {ageInputMode === 'planted' ? (
                <label className="block space-y-1.5 text-xs">
                  <span className="font-semibold text-[#5A685E] dark:text-[#8FA195]">
                    Ngày trồng xuống đất
                  </span>
                  <input
                    type="date"
                    max={todayIso}
                    value={plantedDate}
                    onChange={(e) => setPlantedDate(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
                  />
                </label>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-semibold text-[#5A685E] dark:text-[#8FA195]">
                      Số năm
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={ageYears}
                      onChange={(e) => setAgeYears(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
                    />
                  </label>
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-semibold text-[#5A685E] dark:text-[#8FA195]">
                      Số tháng (0–11)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={11}
                      value={ageMonths}
                      onChange={(e) =>
                        setAgeMonths(Math.max(0, Math.min(11, Number(e.target.value) || 0)))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
                    />
                  </label>
                </div>
              )}

              {/* Variety */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#5A685E] dark:text-[#8FA195]">
                  Giống sầu riêng
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {VARIETIES.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setVariety(v)}
                      className={`min-h-[42px] rounded-xl text-xs font-semibold transition ${
                        variety === v
                          ? 'bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812]'
                          : 'bg-[#F2F4EE] dark:bg-[#223027] text-[#18241C] dark:text-[#E9EFEA]'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
            </form>
          )}

          {activeSheet === 'event' && (
            <form id="crop-event-form" onSubmit={handleSaveEvent} className="space-y-4">
              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#5A685E] dark:text-[#8FA195]">
                  Chọn hàng đã chuyển giai đoạn (chọn nhiều hàng được)
                </span>
                <div className="flex flex-wrap gap-2">
                  {ALL_LINES.map((line) => {
                    const active = selectedLines.includes(line);
                    return (
                      <button
                        key={line}
                        type="button"
                        onClick={() => toggleLine(line)}
                        className={`min-h-[38px] min-w-[44px] px-3 rounded-xl text-xs font-semibold font-mono-num transition ${
                          active
                            ? 'bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812]'
                            : 'bg-[#F2F4EE] dark:bg-[#223027] text-[#18241C] dark:text-[#E9EFEA]'
                        }`}
                      >
                        {line}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-[#5A685E] dark:text-[#8FA195]">
                  Giai đoạn đã bắt đầu
                </span>
                <select
                  value={eventStage}
                  onChange={(e) => setEventStage(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm text-[#18241C] dark:text-[#E9EFEA]"
                >
                  {stages.map((st) => (
                    <option key={st.idx} value={st.idx}>
                      {st.idx + 1}. {st.name}
                      {st.low != null && st.high != null
                        ? ` (${st.low}–${st.high}%)`
                        : ' (Không tưới)'}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-[#5A685E] dark:text-[#8FA195]">
                  Ngày bắt đầu giai đoạn
                </span>
                <input
                  type="date"
                  max={todayIso}
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
                />
              </label>

              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-[#5A685E] dark:text-[#8FA195]">
                  Ghi chú (tùy chọn)
                </span>
                <input
                  type="text"
                  maxLength={140}
                  value={eventNote}
                  onChange={(e) => setEventNote(e.target.value)}
                  placeholder="VD: Mắt cua sáng đều 80% cây"
                  className="w-full min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm text-[#18241C] dark:text-[#E9EFEA]"
                />
              </label>
            </form>
          )}

          {activeSheet === 'history' && (
            <div className="space-y-3">
              {!crop?.events?.length ? (
                <div className="py-6 text-center text-sm text-[#5A685E] dark:text-[#8FA195]">
                  Chưa có mốc giai đoạn nào được ghi nhận.
                </div>
              ) : (
                <div className="divide-y divide-[#ECEFE8] dark:divide-[#233027]">
                  {crop.events.map((ev) => (
                    <div key={ev.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]">
                            Hàng {ev.line} · {stageNameMap.get(ev.stage) ?? `Giai đoạn ${ev.stage + 1}`}
                          </div>
                          <div className="text-xs text-[#5A685E] dark:text-[#8FA195] font-mono-num">
                            {formatViDate(ev.date)}
                          </div>
                          {ev.note && (
                            <p className="text-xs text-[#5A685E] dark:text-[#8FA195] pt-0.5">
                              {ev.note}
                            </p>
                          )}
                        </div>

                        {confirmDeleteId === ev.id ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleDeleteEvent(ev.id)}
                              className="min-h-[36px] px-3 rounded-lg bg-[#B4531F] text-white text-xs font-semibold"
                            >
                              Xác nhận xóa
                            </button>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[36px] px-2.5 rounded-lg border border-[#DCE2D6] dark:border-[#26352B] text-xs text-[#5A685E] dark:text-[#8FA195]"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(ev.id)}
                            aria-label={`Xóa mốc hàng ${ev.line}`}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#B4531F] dark:text-[#EB8B56] hover:bg-[#FDF3ED] dark:hover:bg-[#2A1D16]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Bottom Action Bar */}
        <div className="px-5 py-4 border-t border-[#ECEFE8] dark:border-[#233027] bg-[#F8FAF6] dark:bg-[#141D17] flex items-center gap-2.5">
          {activeSheet === 'age' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] px-5 rounded-xl border border-[#DCE2D6] dark:border-[#26352B] text-sm font-semibold text-[#5A685E] dark:text-[#8FA195]"
              >
                Đóng
              </button>
              <button
                type="submit"
                form="crop-age-form"
                disabled={submitting}
                className="flex-1 min-h-[46px] rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-sm font-semibold disabled:opacity-60"
              >
                {submitting ? 'Đang lưu…' : 'Lưu tuổi cây'}
              </button>
            </>
          )}

          {activeSheet === 'event' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] px-5 rounded-xl border border-[#DCE2D6] dark:border-[#26352B] text-sm font-semibold text-[#5A685E] dark:text-[#8FA195]"
              >
                Đóng
              </button>
              <button
                type="submit"
                form="crop-event-form"
                disabled={submitting}
                className="flex-1 min-h-[46px] rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-sm font-semibold disabled:opacity-60"
              >
                {submitting ? 'Đang ghi…' : 'Ghi mốc giai đoạn'}
              </button>
            </>
          )}

          {activeSheet === 'history' && (
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[46px] rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-sm font-semibold"
            >
              Đóng
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
