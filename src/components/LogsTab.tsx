import React, {useMemo, useState} from 'react';
import {Download, Plus} from 'lucide-react';
import type {IrrigationLogEntry} from '../types/orchard';

interface LogsTabProps {
  logs: IrrigationLogEntry[];
  onAddManualLog: (entry: Omit<IrrigationLogEntry, 'id' | 'timestamp'>) => void;
}

const ZONE_LINES = [
  {key: 'H1', value: 'H1 · Node 1', label: 'Hàng H1 (Node 1)'},
  {key: 'H2', value: 'H2', label: 'Hàng H2'},
  {key: 'H3', value: 'H3 · Node 2', label: 'Hàng H3 (Node 2)'},
  {key: 'H4', value: 'H4', label: 'Hàng H4'},
  {key: 'H5', value: 'H5 · Node 3', label: 'Hàng H5 (Node 3)'},
  {key: 'H6', value: 'H6', label: 'Hàng H6'},
  {key: 'H7', value: 'H7', label: 'Hàng H7'},
  {key: 'H8', value: 'H8', label: 'Hàng H8'},
] as const;

type FilterLine = 'all' | (typeof ZONE_LINES)[number]['key'];

export const LogsTab: React.FC<LogsTabProps> = ({logs, onAddManualLog}) => {
  const [filterZone, setFilterZone] = useState<FilterLine>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newZone, setNewZone] = useState<string>(ZONE_LINES[0].value);
  const [newMinutes, setNewMinutes] = useState(20);

  const filtered = useMemo(() => {
    if (filterZone === 'all') return logs;
    const pattern = new RegExp(`\\b${filterZone}\\b`, 'i');
    return logs.filter((item) => pattern.test(item.zoneName));
  }, [logs, filterZone]);

  const totalMinutes = filtered.reduce((acc, l) => acc + l.durationMinutes, 0);
  const totalLiters = filtered.reduce((acc, l) => acc + l.estimatedLiters, 0);

  const handleExportCsv = () => {
    const header = 'Thoi gian,Hang,Thoi luong (phut),Luong nuoc uoc tinh (lit),Nguon lenh\n';
    const rows = filtered
      .map((l) => {
        const dt = new Date(l.timestamp).toLocaleString('vi-VN');
        return `"${dt}","${l.zoneName}",${l.durationMinutes},${l.estimatedLiters},"${l.trigger}"`;
      })
      .join('\n');
    const blob = new Blob(['\ufeff' + header + rows], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nhat-ky-tuoi-sau-rieng-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    const rate = 120;
    onAddManualLog({
      zoneName: newZone,
      durationMinutes: newMinutes,
      estimatedLiters: newMinutes * rate,
      trigger: 'Thủ công',
    });
    setShowAddForm(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-[#18241C] dark:text-[#E9EFEA]">
            Nhật ký tưới tiêu
          </h2>
          <p className="text-xs sm:text-sm text-[#5A685E] dark:text-[#8FA195]">
            Tổng <span className="font-mono-num font-semibold">{totalMinutes} phút</span>
            {' · '}
            <span className="font-mono-num font-semibold">
              {totalLiters.toLocaleString('vi-VN')} lít
            </span>{' '}
            trong danh sách
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Ghi nhận lượt tưới</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-white dark:bg-[#18221B] text-xs font-semibold text-[#18241C] dark:text-[#E9EFEA] whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Tải CSV</span>
          </button>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleSaveManual}
          className="rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
        >
          <label className="space-y-1 text-xs">
            <span className="text-[#5A685E] dark:text-[#8FA195] font-medium">Hàng cây</span>
            <select
              value={newZone}
              onChange={(e) => setNewZone(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm text-[#18241C] dark:text-[#E9EFEA]"
            >
              {ZONE_LINES.map((z) => (
                <option key={z.key} value={z.value}>
                  {z.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-[#5A685E] dark:text-[#8FA195] font-medium">Thời lượng (phút)</span>
            <input
              type="number"
              min={5}
              max={120}
              value={newMinutes}
              onChange={(e) => setNewMinutes(Math.max(5, Number(e.target.value) || 15))}
              className="w-full min-h-[44px] rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-[#F6F8F3] dark:bg-[#1E2A22] px-3 text-sm font-mono-num text-[#18241C] dark:text-[#E9EFEA]"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 min-h-[44px] rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-sm font-semibold"
            >
              Lưu nhật ký
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[44px] px-4 rounded-xl border border-[#DCE2D6] dark:border-[#26352B] text-sm text-[#5A685E] dark:text-[#8FA195]"
            >
              Hủy
            </button>
          </div>
        </form>
      )}

      {/* Filter Segmented Control */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-[#E4E8DF] dark:bg-[#1D2820] overflow-x-auto max-w-full">
        {(['all', ...ZONE_LINES.map((z) => z.key)] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilterZone(key)}
            className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
              filterZone === key
                ? 'bg-white dark:bg-[#2A392E] text-[#18241C] dark:text-[#E9EFEA] shadow-xs'
                : 'text-[#5A685E] dark:text-[#8FA195] hover:text-[#18241C] dark:hover:text-[#E9EFEA]'
            }`}
          >
            {key === 'all' ? 'Tất cả' : key}
          </button>
        ))}
      </div>

      {/* Log List */}
      <section className="rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] divide-y divide-[#ECEFE8] dark:divide-[#233027]">
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-sm text-[#5A685E] dark:text-[#8FA195]">
            Chưa có lượt tưới nào được ghi nhận.
          </div>
        ) : (
          filtered.map((entry) => (
            <div
              key={entry.id}
              className="p-4 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-[#18241C] dark:text-[#E9EFEA]">
                  {entry.zoneName}
                </div>
                <div className="text-xs text-[#5A685E] dark:text-[#8FA195]">
                  {new Date(entry.timestamp).toLocaleString('vi-VN', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                  {' · '}
                  {entry.trigger}
                </div>
              </div>

              <div className="text-right">
                <div className="font-mono-num text-sm font-bold text-[#18241C] dark:text-[#E9EFEA]">
                  {entry.durationMinutes} phút
                </div>
                <div className="font-mono-num text-xs text-[#235337] dark:text-[#68B684]">
                  ~{entry.estimatedLiters.toLocaleString('vi-VN')} lít
                </div>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
};
