export type AdviceLevel = 'ok' | 'warn' | 'info';

export interface AdvicePerNodeItem {
  node: string;
  line: string;
  stage: string;
  action: string;
  detail: string;
  level: AdviceLevel;
  soil?: number | null;
}

export interface AdviceData {
  level: AdviceLevel;
  action: string;
  detail: string;
  window?: string;
  soil?: number | null;
  rain12?: number | null;
  per_node?: AdvicePerNodeItem[];
}

export interface StageData {
  name: string;
  day: number;
  idx: number;
  low?: number | null;
  high?: number | null;
}

export interface SoilNodeReading {
  s15?: number | null;
  s30?: number | null;
  age: number;
}

export interface AirReading {
  at?: number | null;
  ah?: number | null;
}

export interface ForecastDay {
  d: string;
  code: number;
  max: number;
  min: number;
  rain: number;
}

export interface OrchardStatusResponse {
  advice: AdviceData;
  stage: StageData;
  stages: string[];
  latest: {
    nodes: Record<string, SoilNodeReading | null | undefined>;
    air: AirReading;
    rain24: number;
  };
  forecast: ForecastDay[];
}

export type HistoryPoint = [number, number];

export interface OrchardHistoryResponse {
  [nodeId: string]: HistoryPoint[];
}

export interface CropAgeInfo {
  planted: string;
  years: number;
  months: number;
  total_months: number;
}

export interface CropAnchorInfo {
  stage: number;
  name: string;
  date: string;
  days_ago: number;
}

export interface CropLineState {
  line: string;
  source: 'confirmed' | 'default' | 'age';
  young: boolean;
  age: CropAgeInfo | null;
  variety: string | null;
  idx: number | null;
  name: string;
  low: number | null;
  high: number | null;
  day: number | null;
  in_stage: number | null;
  next_in: number | null;
  next_name: string | null;
  anchor: CropAnchorInfo | null;
  needs_confirm: boolean;
}

export interface CropStageDefinition {
  idx: number;
  name: string;
  start_day: number;
  low: number | null;
  high: number | null;
}

export interface CropEvent {
  id: number;
  line: string;
  stage: number;
  date: string;
  note: string;
  created: number;
}

export interface CropResponse {
  lines: Record<string, CropLineState>;
  default: CropLineState;
  young_years: number;
  stages: CropStageDefinition[];
  events: CropEvent[];
}

export interface CropConfigPayload {
  lines: string[];
  planted?: string;
  age_years?: number;
  age_months?: number;
  variety?: string;
}

export interface CropEventPayload {
  lines: string[];
  stage: number;
  date: string;
  note?: string;
}

export type ConnectionMode = 'same-origin' | 'auto' | 'custom' | 'demo';

export interface PiConnectionConfig {
  mode: ConnectionMode;
  gistUrl: string;
  customUrl: string;
  resolvedUrl: string;
  readKey: string;
  adminKey: string;
  refreshIntervalSec: number;
}

export interface NotificationSettings {
  morningEnabled: boolean;
  morningTime: string; // HH:mm, default "06:00"
  foregroundAlertsEnabled: boolean;
  quietStart: string; // HH:mm, default "22:00"
  quietEnd: string; // HH:mm, default "05:00"
  ntfyTopic: string;
  permissionAsked: boolean;
}

export interface InAppAlertBanner {
  id: string;
  alertKey: string;
  title: string;
  body: string;
  kind: 'soil' | 'node' | 'pi' | 'stage' | 'morning' | 'test';
  targetLine?: string;
  createdAt: number;
}

export interface IrrigationLogEntry {
  id: string;
  timestamp: number;
  zoneName: string;
  durationMinutes: number;
  estimatedLiters: number;
  trigger: 'Thủ công' | 'Lịch cố định';
}
