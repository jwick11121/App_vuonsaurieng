import React, {useMemo, useState} from 'react';
import type {HistoryPoint} from '../types/orchard';

interface SoilMoistureChartProps {
  node1: HistoryPoint[];
  node2: HistoryPoint[];
  node3?: HistoryPoint[];
  lowThreshold?: number | null;
  highThreshold?: number | null;
}

export const SoilMoistureChart: React.FC<SoilMoistureChartProps> = ({
  node1,
  node2,
  node3 = [],
  lowThreshold,
  highThreshold,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 600;
  const height = 190;
  const padLeft = 36;
  const padRight = 12;
  const padTop = 12;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const {t0, t1, samples} = useMemo(() => {
    const allTs = [
      ...node1.map((p) => p[0]),
      ...node2.map((p) => p[0]),
      ...node3.map((p) => p[0]),
    ];
    const maxT = allTs.length ? Math.max(...allTs) : Math.floor(Date.now() / 1000);
    const minT = maxT - 86400;

    const primary = [node1, node2, node3].sort((a, b) => b.length - a.length)[0] || [];
    const mapped = primary.map(([t]) => {
      const findNearest = (pts: HistoryPoint[]) => {
        if (!pts.length) return null;
        let best = pts[0];
        let bestDist = Math.abs(pts[0][0] - t);
        for (const p of pts) {
          const d = Math.abs(p[0] - t);
          if (d < bestDist) {
            best = p;
            bestDist = d;
          }
        }
        return bestDist <= 3600 ? best[1] : null;
      };
      return {
        t,
        v1: findNearest(node1),
        v2: findNearest(node2),
        v3: findNearest(node3),
      };
    });

    return {t0: minT, t1: maxT, samples: mapped};
  }, [node1, node2, node3]);

  const xOf = (t: number) => {
    const ratio = Math.max(0, Math.min(1, (t - t0) / (t1 - t0 || 1)));
    return padLeft + ratio * plotW;
  };

  const yOf = (val: number) => {
    const clamped = Math.max(0, Math.min(100, val));
    return padTop + ((100 - clamped) / 100) * plotH;
  };

  const buildPolyline = (pts: HistoryPoint[]) =>
    pts
      .filter(([t]) => t >= t0 && t <= t1)
      .map(([t, v]) => `${xOf(t).toFixed(1)},${yOf(v).toFixed(1)}`)
      .join(' ');

  const poly1 = buildPolyline(node1);
  const poly2 = buildPolyline(node2);
  const poly3 = buildPolyline(node3);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!samples.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const ratio = Math.max(0, Math.min(1, (relX - padLeft) / plotW));
    const targetT = t0 + ratio * (t1 - t0);
    let nearest = 0;
    let bestD = Infinity;
    samples.forEach((s, i) => {
      const d = Math.abs(s.t - targetT);
      if (d < bestD) {
        bestD = d;
        nearest = i;
      }
    });
    setHoverIdx(nearest);
  };

  const activeSample = hoverIdx !== null ? samples[hoverIdx] : null;

  const formatTime = (sec: number) =>
    new Date(sec * 1000).toLocaleTimeString('vi-VN', {hour: '2-digit', minute: '2-digit'});

  const bandTop = highThreshold != null ? yOf(highThreshold) : null;
  const bandBottom = lowThreshold != null ? yOf(lowThreshold) : null;

  const timeTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => t0 + r * (t1 - t0));

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A685E] dark:text-[#8FA195]">
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#18241C] dark:text-[#E9EFEA]">
            <span className="w-3 h-0.5 bg-[#235337] dark:bg-[#68B684] inline-block" />
            Node 1 · H1
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-[#18241C] dark:text-[#E9EFEA]">
            <span className="w-3 h-0.5 bg-[#8A5A3B] dark:bg-[#C9906B] inline-block" />
            Node 2 · H3
          </span>
          {node3.length > 0 && (
            <span className="inline-flex items-center gap-1.5 font-medium text-[#18241C] dark:text-[#E9EFEA]">
              <span className="w-3 h-0.5 bg-[#246380] dark:bg-[#65B4D4] inline-block" />
              Node 3 · H5
            </span>
          )}
        </div>
        {activeSample ? (
          <div className="font-mono-num text-[#18241C] dark:text-[#E9EFEA]">
            {formatTime(activeSample.t)}
            {' · '}
            N1: {activeSample.v1 != null ? `${activeSample.v1.toFixed(1)}%` : '--'}
            {' · '}
            N2: {activeSample.v2 != null ? `${activeSample.v2.toFixed(1)}%` : '--'}
            {node3.length > 0 && (
              <>
                {' · '}
                N3: {activeSample.v3 != null ? `${activeSample.v3.toFixed(1)}%` : '--'}
              </>
            )}
          </div>
        ) : (
          <span>
            {lowThreshold != null && highThreshold != null
              ? `Vùng tối ưu: ${lowThreshold}–${highThreshold}%`
              : 'Chạm hoặc rê chuột để xem chi tiết'}
          </span>
        )}
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-44 sm:h-48 select-none touch-pan-y"
          onPointerMove={handlePointerMove}
          onPointerDown={handlePointerMove}
          onPointerLeave={() => setHoverIdx(null)}
          role="img"
          aria-label="Biểu đồ độ ẩm đất 15 cm trong 24 giờ"
        >
          {bandTop !== null && bandBottom !== null && (
            <rect
              x={padLeft}
              y={bandTop}
              width={plotW}
              height={Math.max(2, bandBottom - bandTop)}
              className="fill-[#235337]/10 dark:fill-[#68B684]/12"
            />
          )}

          {[25, 50, 75].map((pct) => {
            const y = yOf(pct);
            return (
              <g key={pct}>
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={y}
                  y2={y}
                  className="stroke-[#DCE2D6] dark:stroke-[#26352B]"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 6}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#5A685E] dark:fill-[#8FA195] text-[10px] font-mono-num"
                >
                  {pct}%
                </text>
              </g>
            );
          })}

          {timeTicks.map((ts, i) => (
            <text
              key={i}
              x={xOf(ts)}
              y={height - 6}
              textAnchor={i === 0 ? 'start' : i === timeTicks.length - 1 ? 'end' : 'middle'}
              className="fill-[#5A685E] dark:fill-[#8FA195] text-[10px] font-mono-num"
            >
              {formatTime(ts)}
            </text>
          ))}

          {poly1 && (
            <polyline
              fill="none"
              className="stroke-[#235337] dark:stroke-[#68B684]"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={poly1}
            />
          )}

          {poly2 && (
            <polyline
              fill="none"
              className="stroke-[#8A5A3B] dark:stroke-[#C9906B]"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={poly2}
            />
          )}

          {poly3 && (
            <polyline
              fill="none"
              className="stroke-[#246380] dark:stroke-[#65B4D4]"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={poly3}
            />
          )}

          {activeSample && (
            <g>
              <line
                x1={xOf(activeSample.t)}
                x2={xOf(activeSample.t)}
                y1={padTop}
                y2={padTop + plotH}
                className="stroke-[#18241C]/30 dark:stroke-[#E9EFEA]/30"
                strokeWidth="1"
              />
              {activeSample.v1 != null && (
                <circle
                  cx={xOf(activeSample.t)}
                  cy={yOf(activeSample.v1)}
                  r="4"
                  className="fill-[#235337] dark:fill-[#68B684] stroke-white dark:stroke-[#18221B]"
                  strokeWidth="2"
                />
              )}
              {activeSample.v2 != null && (
                <circle
                  cx={xOf(activeSample.t)}
                  cy={yOf(activeSample.v2)}
                  r="4"
                  className="fill-[#8A5A3B] dark:fill-[#C9906B] stroke-white dark:stroke-[#18221B]"
                  strokeWidth="2"
                />
              )}
              {activeSample.v3 != null && (
                <circle
                  cx={xOf(activeSample.t)}
                  cy={yOf(activeSample.v3)}
                  r="4"
                  className="fill-[#246380] dark:fill-[#65B4D4] stroke-white dark:stroke-[#18221B]"
                  strokeWidth="2"
                />
              )}
            </g>
          )}

          {!poly1 && !poly2 && !poly3 && (
            <text
              x={width / 2}
              y={height / 2}
              textAnchor="middle"
              className="fill-[#5A685E] dark:fill-[#8FA195] text-xs"
            >
              Chưa có dữ liệu lịch sử 24 giờ
            </text>
          )}
        </svg>
      </div>
    </div>
  );
};
