import type { CalculationInput, CalculationResponse, LoadProfile } from './api-types';

export type ManualModelField =
  | 'paramsMrd'
  | 'activeParamsMrd'
  | 'layersCount'
  | 'attentionHeads'
  | 'kvHeads'
  | 'headSize'
  | 'maxContextTokens';

export interface CalculationForm {
  model: string;
  load_profile: LoadProfile;
  weight_precision: string;
  ttft_ms: string;
  ttft?: string;
  tpot_ms: string;
  rps: string;
  sessions: string;
  request: string;
  response: string;
  batch_mode: string;
  batch_size: string;
  reserve_percent: string;
  rack_limit: string;
  gpu: string;
  server_platform: string;
  equipment_mode: 'manual' | 'catalog' | 'upgrade';
  configuration: string;
  cards_per_server: string;
  existing_servers: string;
  existing_racks: string;
  kv_precision: string;
  n_plus_one: boolean;
  manualModel: Record<ManualModelField, string> & { modelName: string };
}

export interface ResultInput {
  formData?: Partial<CalculationForm>;
  calculationInput?: CalculationInput;
  modelName?: string;
}

export interface ResultState extends ResultInput {
  result: CalculationResponse;
}
