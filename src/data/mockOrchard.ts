import type {
  CropLineState,
  CropResponse,
  CropStageDefinition,
  IrrigationLogEntry,
  OrchardHistoryResponse,
  OrchardStatusResponse,
} from '../types/orchard';

export const PI_STAGES = [
  'Cắt nước, xử lý ra hoa',
  'Ra nụ',
  'Nở hoa',
  'Đậu trái',
  'Nuôi trái (đầu)',
  'Nuôi trái (cuối)',
  'Chín, thu hoạch',
  'Phục hồi sau thu hoạch',
];

export const CROP_STAGE_DEFS: CropStageDefinition[] = [
  {idx: 0, name: 'Cắt nước, xử lý ra hoa', start_day: 0, low: null, high: null},
  {idx: 1, name: 'Ra nụ', start_day: 20, low: 35, high: 60},
  {idx: 2, name: 'Nở hoa', start_day: 40, low: 35, high: 55},
  {idx: 3, name: 'Đậu trái', start_day: 55, low: 50, high: 70},
  {idx: 4, name: 'Nuôi trái (đầu)', start_day: 75, low: 55, high: 75},
  {idx: 5, name: 'Nuôi trái (cuối)', start_day: 115, low: 55, high: 75},
  {idx: 6, name: 'Chín, thu hoạch', start_day: 155, low: 35, high: 55},
  {idx: 7, name: 'Phục hồi sau thu hoạch', start_day: 175, low: 50, high: 70},
];

export const STAGE_GUIDE: Record<string, {threshold: string; note: string}> = {
  'Cắt nước, xử lý ra hoa': {
    threshold: 'Không tưới theo kế hoạch',
    note: 'Giữ đất khô có kiểm soát để cây phân hóa mầm hoa, theo dõi lá tránh héo rũ quá mức.',
  },
  'Ra nụ': {
    threshold: '35–60%',
    note: 'Tưới nhấp nhẹ giữ ẩm đều khi mắt cua sáng rõ, tránh sốc nước đột ngột.',
  },
  'Nở hoa': {
    threshold: '35–55%',
    note: 'Tưới nhẹ buổi sáng trước khi hoa bung nhụy chiều tối, hạn chế tưới trực tiếp lên bông.',
  },
  'Đậu trái': {
    threshold: '50–70%',
    note: 'Duy trì độ ẩm ổn định giúp trái non bám cuống tốt và giảm rụng sinh lý.',
  },
  'Nuôi trái (đầu)': {
    threshold: '55–75%',
    note: 'Tăng dần lượng nước đều quanh tán để trái phát triển hộc tròn đều.',
  },
  'Nuôi trái (cuối)': {
    threshold: '55–75%',
    note: 'Đảm bảo đủ ẩm cho giai đoạn vào cơm, tránh để đất quá khô rồi tưới đẫm gây nứt trái.',
  },
  'Chín, thu hoạch': {
    threshold: '35–55%',
    note: 'Giảm nước trước thu hoạch 10–14 ngày giúp cơm sầu riêng ráo, vàng và đậm vị.',
  },
  'Phục hồi sau thu hoạch': {
    threshold: '50–70%',
    note: 'Tưới giữ ẩm kết hợp rửa vườn và phục hồi bộ rễ chuẩn bị cơi đọt mới.',
  },
};

export function createDemoStatus(): OrchardStatusResponse {
  const now = new Date();
  const forecast = Array.from({length: 6}, (_, idx) => {
    const d = new Date(now);
    d.setDate(now.getDate() + idx);
    const iso = d.toISOString().slice(0, 10);
    const presets = [
      {code: 3, max: 32.1, min: 24.0, rain: 6.5, gust_max: 24},
      {code: 95, max: 31.1, min: 23.8, rain: 14.5, gust_max: 42},
      {code: 80, max: 30.6, min: 23.5, rain: 8.4, gust_max: 31},
      {code: 1, max: 33.8, min: 24.0, rain: 0.0, gust_max: 18},
      {code: 0, max: 34.5, min: 24.6, rain: 0.0, gust_max: 15},
      {code: 2, max: 32.4, min: 23.9, rain: 2.1, gust_max: 22},
    ];
    return {d: iso, ...presets[idx]};
  });

  return {
    advice: {
      level: 'warn',
      action: 'Tưới',
      detail: 'Node 2 (hàng H3, ra nụ): đất 30% thấp hơn ngưỡng 35%.',
      window: 'Khung giờ 05:30-07:00, khoảng 20 phút (lịch cố định).',
      soil: 30.0,
      rain12: 0.0,
      per_node: [
        {
          node: '1',
          line: 'H1',
          stage: 'Nở hoa',
          action: 'Theo dõi',
          detail: 'Node 1 (hàng H1, nở hoa): đất 55%, nằm trong ngưỡng 35–55%.',
          level: 'ok',
          soil: 55.0,
        },
        {
          node: '2',
          line: 'H3',
          stage: 'Ra nụ',
          action: 'Tưới',
          detail: 'Node 2 (hàng H3, ra nụ): đất 30% thấp hơn ngưỡng 35%.',
          level: 'warn',
          soil: 30.0,
        },
        {
          node: '3',
          line: 'H5',
          stage: 'Cây non (chưa cho trái)',
          action: 'Theo dõi',
          detail: 'Node 3 (hàng H5, cây non): đất 58%, đủ ẩm.',
          level: 'ok',
          soil: 58.0,
        },
      ],
    },
    stage: {
      name: 'Ra nụ',
      day: 25,
      idx: 1,
      low: 35,
      high: 60,
    },
    stages: PI_STAGES,
    latest: {
      nodes: {
        '1': {s15: 55.0, s30: 48.0, age: 120},
        '2': {s15: 30.0, s30: 42.5, age: 180},
        '3': {s15: 58.0, s30: 54.0, age: 150},
      },
      air: {at: 31.5, ah: 68.0},
      rain24: 0.0,
      rain6: 0.0,
      rain20: 0.0,
    },
    forecast,
  };
}

export function createDemoCrop(): CropResponse {
  const mkLine = (
    line: string,
    overrides: Partial<CropLineState> = {},
  ): CropLineState => ({
    line,
    source: 'confirmed',
    young: false,
    age: {planted: '2022-06-03', years: 4, months: 6, total_months: 54},
    variety: 'Ri6',
    idx: 1,
    name: 'Ra nụ',
    low: 35,
    high: 60,
    day: 25,
    in_stage: 5,
    next_in: 15,
    next_name: 'Nở hoa',
    anchor: {stage: 1, name: 'Ra nụ', date: '2026-11-27', days_ago: 5},
    needs_confirm: false,
    ...overrides,
  });

  const lines: Record<string, CropLineState> = {
    H1: mkLine('H1', {source: 'default', age: null, variety: null, anchor: null, needs_confirm: true}),
    H2: mkLine('H2', {source: 'default', age: null, variety: null, anchor: null, needs_confirm: false}),
    H3: mkLine('H3', {
      source: 'age',
      young: true,
      age: {planted: '2025-03-10', years: 1, months: 8, total_months: 20},
      variety: 'Monthong',
      idx: null,
      name: 'Cây non (chưa cho trái)',
      low: 50,
      high: 70,
      day: null,
      in_stage: null,
      next_in: null,
      next_name: null,
      anchor: null,
      needs_confirm: false,
    }),
    H4: mkLine('H4', {idx: 2, name: 'Nở hoa', low: 35, high: 55, day: 42, in_stage: 2, next_in: 13, next_name: 'Đậu trái'}),
    H5: mkLine('H5', {needs_confirm: true}),
    H6: mkLine('H6', {variety: 'Monthong'}),
    H7: mkLine('H7', {
      idx: 2,
      name: 'Nở hoa',
      low: 35,
      high: 55,
      day: 42,
      in_stage: 2,
      next_in: 13,
      next_name: 'Đậu trái',
      anchor: {stage: 2, name: 'Nở hoa', date: '2026-11-30', days_ago: 2},
    }),
    H8: mkLine('H8', {source: 'default', age: null, variety: null, anchor: null}),
  };

  return {
    lines,
    default: mkLine('ALL'),
    young_years: 3,
    stages: CROP_STAGE_DEFS,
    events: [
      {
        id: 5,
        line: 'H7',
        stage: 2,
        date: '2026-11-30',
        note: 'Bắt đầu xổ nhụy lác đác',
        created: Math.floor(Date.now() / 1000) - 86400 * 2,
      },
      {
        id: 4,
        line: 'H5',
        stage: 1,
        date: '2026-11-27',
        note: 'Mắt cua sáng đều',
        created: Math.floor(Date.now() / 1000) - 86400 * 5,
      },
    ],
  };
}

export function createDemoHistory(): OrchardHistoryResponse {
  const nowSec = Math.floor(Date.now() / 1000);
  const points1: [number, number][] = [];
  const points2: [number, number][] = [];
  const points3: [number, number][] = [];

  for (let i = 48; i >= 0; i--) {
    const t = nowSec - i * 1800;
    const progress = (48 - i) / 48;
    const diurnal = Math.sin(progress * Math.PI * 1.4) * 3.0;
    const v1 = Math.max(25, Math.min(80, 62.0 - progress * 7.0 - diurnal));
    const v2 = Math.max(25, Math.min(80, 39.0 - progress * 9.0 - diurnal * 0.7));
    const v3 = Math.max(25, Math.min(80, 61.0 - progress * 3.5 - diurnal * 0.5));
    points1.push([t, Number(v1.toFixed(1))]);
    points2.push([t, Number(v2.toFixed(1))]);
    points3.push([t, Number(v3.toFixed(1))]);
  }

  return {'1': points1, '2': points2, '3': points3};
}

export const INITIAL_LOGS: IrrigationLogEntry[] = [
  {
    id: 'log-1',
    timestamp: Date.now() - 1000 * 60 * 60 * 14,
    zoneName: 'H1 · Node 1',
    durationMinutes: 20,
    estimatedLiters: 2400,
    trigger: 'Lịch cố định',
  },
  {
    id: 'log-2',
    timestamp: Date.now() - 1000 * 60 * 60 * 14.5,
    zoneName: 'H3 · Node 2',
    durationMinutes: 20,
    estimatedLiters: 2400,
    trigger: 'Lịch cố định',
  },
  {
    id: 'log-3',
    timestamp: Date.now() - 1000 * 60 * 60 * 15,
    zoneName: 'H5 · Node 3',
    durationMinutes: 15,
    estimatedLiters: 1800,
    trigger: 'Lịch cố định',
  },
];
