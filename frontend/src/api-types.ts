export interface AiModel {
  id: number;
  name: string;
  developer?: string | null;
  paramsMrd?: number | null;
  maxContextTokens?: number | null;
  modality?: string | null;
  precisions?: string | null;
  quantizationMethod?: string | null;
  kvPrecision?: string | null;
  layersCount?: number | null;
  attentionHeads?: number | null;
  kvHeads?: number | null;
  headSize?: number | null;
  source?: string | null;
  sourceDate?: string | null;
  activeParamsMrd?: number | null;
  hfId?: string | null;
}

export interface Gpu {
  id: number;
  name: string;
  vramGb?: number | null;
  memoryBandwidthTbS?: number | null;
  memoryBandwidthGbS?: number | null;
  tflopsFp16?: number | null;
  tflopsFp8?: number | null;
  tflopsFp4?: number | null;
  powerW?: number | null;
  formFactor?: string | null;
  priceRub?: number | null;
  supportedPrecisions?: string | null;
  source?: string | null;
  sourceDate?: string | null;
  priceSource?: string | null;
  priceDate?: string | null;
}

export interface ServerPlatform {
  id: number;
  name: string;
  manufacturer?: string | null;
  gpuSlots?: number | null;
  gpuFormFactor?: string | null;
  nvlink?: boolean | null;
  cpuCount?: number | null;
  cpuTdpW?: number | null;
  otherPowerW?: number | null;
  priceWithoutGpuRub?: number | null;
  source?: string | null;
  sourceDate?: string | null;
  comment?: string | null;
}

export interface GpuConfiguration {
  id: number;
  name: string;
  configurationType?: 'PRESET' | 'BUILD' | null;
  loadType?: string | null;
  gpuName?: string | null;
  cardsPerServer?: number | null;
  servers?: number | null;
  rackLimitKw?: number | null;
  source?: string | null;
  sourceDate?: string | null;
  platformId?: number | null;
  platformName?: string | null;
  modelId?: number | null;
  modelName?: string | null;
  tp?: number | null;
  weightsPrecision?: string | null;
  kvPrecision?: string | null;
  quantizationMethod?: string | null;
  testIds?: number[] | null;
}

export interface BenchmarkTest {
  id: number;
  modelId?: number | null;
  modelName?: string | null;
  gpuId?: number | null;
  gpuName?: string | null;
  platformId?: number | null;
  platformName?: string | null;
  gpuCount?: number | null;
  tp?: number | null;
  runtime?: string | null;
  runtimeVersion?: string | null;
  weightsPrecision?: string | null;
  kvPrecision?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  concurrency?: number | null;
  requestRate?: number | null;
  numRequests?: number | null;
  numWarmups?: number | null;
  ttftP50Ms?: number | null;
  ttftP90Ms?: number | null;
  ttftP99Ms?: number | null;
  tpotP50Ms?: number | null;
  tpotP90Ms?: number | null;
  tpotP99Ms?: number | null;
  itlP50Ms?: number | null;
  itlP90Ms?: number | null;
  itlP99Ms?: number | null;
  e2eP50Ms?: number | null;
  e2eP90Ms?: number | null;
  e2eP99Ms?: number | null;
  outputThroughput?: number | null;
  requestThroughput?: number | null;
  peakVramGb?: number | null;
  sourceType?: string | null;
  sourceUrl?: string | null;
  measuredAt?: string | null;
  rawJson?: unknown;
  comment?: string | null;
}

export interface ImportReport {
  totalRows: number;
  created: number;
  updated: number;
  skipped: number;
  errors: ImportError[];
}

export interface ImportError {
  row: number;
  message: string;
}

export interface SettingsVersionSummary {
  id: number;
  versionNumber: number;
  createdAt: string;
  author?: string | null;
  comment?: string | null;
}

export interface SettingsVersion {
  id: number;
  versionNumber: number;
  createdAt: string;
  author?: string | null;
  comment?: string | null;
  settings: Setting[];
  costItems: CostItem[];
}

export interface Setting {
  id: number;
  settingKey: string;
  value: number;
  unit: string;
  source?: string | null;
  sourceDate?: string | null;
  comment?: string | null;
}

export interface CostItem {
  id: number;
  name: string;
  calculationType: string;
  value: number;
  enabled: boolean;
}

export interface CalculationHistoryItem {
  id: number;
  createdAt: string;
  author: string | null;
  scenario: string;
  settingsVersionId: number | null;
  applicationVersion: string | null;
  modelName: string | null;
  gpuName: string | null;
  totalTcoRub: number | null;
}

export interface CalculationHistory {
  content: CalculationHistoryItem[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export interface CalculationResponse {
  id?: number | null;
  createdAt?: string | null;
  author?: string | null;
  scenario?: string | null;
  settingsVersionId?: number | null;
  applicationVersion?: string | null;
  selected?: CalculationCandidate | null;
  candidates?: CalculationCandidate[] | null;
  rejectedCandidates?: RejectedCandidate[] | null;
  result?: CalculationDetails | null;
  calculationId?: number | null;
  settingsVersionNumber?: number | null;
  request?: CalculationInput | null;
}

export interface ComparisonVariantRequest {
  calculationId: number;
  candidateIndex: number | null;
}

export interface CreateComparisonInput {
  name: string;
  author: string;
  variantA: ComparisonVariantRequest;
  variantB: ComparisonVariantRequest;
}

export interface ComparisonVariant extends ComparisonVariantRequest {
  scenario: string;
  settingsVersionId: number | null;
  modelName: string | null;
  gpuName: string | null;
  platformName: string | null;
  tp: number | null;
  gpuCount: number | null;
  totalCards: number | null;
  servers: number | null;
  racks: number | null;
  totalPowerKw: number | null;
  ttftP99Ms: number | null;
  tpotP99Ms: number | null;
  achievedRps: number | null;
  capexRub: number | null;
  totalTcoRub: number | null;
}

export interface CalculationComparison {
  id: number;
  name: string;
  author: string;
  createdAt: string;
  variantA: ComparisonVariant;
  variantB: ComparisonVariant;
  differences: {
    code: string;
    name: string;
    unit: string;
    valueA: number | null;
    valueB: number | null;
    absoluteDifference: number | null;
    percentageDifference: number | null;
  }[];
}

export interface ComparisonHistory {
  items: CalculationComparison[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export interface CalculationCandidate extends CalculationDetails {
  modelId?: number | null;
  modelName?: string | null;
  gpuId?: number | null;
  gpuName: string;
  platformId?: number | null;
  platformName?: string | null;
  tp?: number | null;
  gpuCount?: number | null;
  tests?: CalculationTest[] | null;
  totalCards?: number | null;
  servers?: number | null;
  racks?: number | null;
  totalPowerKw?: number | null;
  ttftP99Ms?: number | null;
  tpotP99Ms?: number | null;
  achievedRps?: number | null;
  speedLevel?: string | null;
  speedStatus?: string | null;
  capexRub?: number | null;
  totalTcoRub?: number | null;
  id?: string | number;
  result?: CalculationDetails | null;
  ttftMs?: number | null;
  tpotMs?: number | null;
  weightsPrecision?: string | null;
  kvPrecision?: string | null;
}

export interface CalculationTest {
  id?: number | null;
  name?: string | null;
  sourceType?: string | null;
  ttftP50Ms?: number | null;
  ttftP90Ms?: number | null;
  ttftP99Ms?: number | null;
  tpotP50Ms?: number | null;
  tpotP90Ms?: number | null;
  tpotP99Ms?: number | null;
  rps?: number | null;
  throughput?: number | null;
}

export interface RejectedCandidate {
  gpuId?: number | null;
  gpuName?: string | null;
  platformId?: number | null;
  platformName?: string | null;
  tp?: number | null;
  code?: string | null;
  reason?: string | null;
}

export interface CalculationDetails {
  memory?: MemoryDetails | null;
  performance?: PerformanceDetails | null;
  placement?: PlacementDetails | null;
  cost?: CostDetails | null;
  yearlyCosts?: YearCost[] | null;
  warnings?: string[] | null;
  alternatives?: MemoryAlternatives | null;
}

export interface MemoryAlternatives {
  fp8?: Fp8Alternative | null;
  maxFittingContextTokens?: number | null;
  maxFittingInputTokens?: number | null;
  maxFittingOutputTokens?: number | null;
  recommendedCardsPerServer?: number | null;
  additionalCardsForMemory?: number | null;
  fitsWithRecommendedCards?: boolean | null;
  availableMemoryWithRecommendedCardsGb?: number | null;
  missingMemoryWithRecommendedCardsGb?: number | null;
}

export interface Fp8Alternative {
  weightsPrecision?: string | null;
  kvPrecision?: string | null;
  weightsGb?: number | null;
  kvGb?: number | null;
  totalGb?: number | null;
  availableGb?: number | null;
  missingGb?: number | null;
  fits?: boolean | null;
  ttftMs?: number | null;
  tpotMs?: number | null;
}

export interface MemoryDetails {
  weightsGb?: number | null;
  kvGb?: number | null;
  totalGb?: number | null;
  availableGb?: number | null;
}

export interface PerformanceDetails {
  ttftMs?: number | null;
  tpotMs?: number | null;
  speedLevel?: string | null;
  speedStatus?: string | null;
  rps?: number | null;
  throughput?: number | null;
  targetRps?: number | null;
  achievedRps?: number | null;
  usedTests?: CalculationTest[] | null;
  ttftK?: number | null;
  tpotK?: number | null;
  ttftLevel?: string | null;
  ttftStatus?: string | null;
  tpotLevel?: string | null;
  tpotStatus?: string | null;
  canSendToTest?: boolean | null;
}

export interface PlacementDetails {
  rpsCopies?: number | null;
  sessionCopies?: number | null;
  reserveCopies?: number | null;
  totalCopies?: number | null;
  cardsPerCopy?: number | null;
  totalCards?: number | null;
  copiesPerServer?: number | null;
  servers?: number | null;
  serverPowerKw?: number | null;
  serversPerRack?: number | null;
  racks?: number | null;
  totalPowerKw?: number | null;
  existingServers?: number | null;
  additionalServers?: number | null;
  additionalCards?: number | null;
  equipmentSufficient?: boolean | null;
}

export interface CostDetails {
  capexRub?: number | null;
  electricityPerYearRub?: number | null;
  warrantyPerYearRub?: number | null;
  otherCostsPerYearRub?: number | null;
  horizonYears?: number | null;
  totalTcoRub?: number | null;
  costItems?: CalculationCostItem[] | null;
}

export interface CalculationCostItem {
  name?: string | null;
  calculationType?: string | null;
  perYearRub?: number | null;
  totalRub?: number | null;
}

export interface YearCost {
  year?: number | null;
  capexRub?: number | null;
  electricityRub?: number | null;
  warrantyRub?: number | null;
  otherCostsRub?: number | null;
  totalRub?: number | null;
}

export type CatalogType = 'model' | 'gpu' | 'platform' | 'config';
export type CatalogRecord = AiModel | Gpu | ServerPlatform | GpuConfiguration;
export type CatalogRow = Pick<CatalogRecord, 'id' | 'name'> &
  Partial<AiModel & Gpu & ServerPlatform & GpuConfiguration> & { type: CatalogType };
export type CatalogPayload = Record<string, string | number | boolean | number[] | null>;
export type BenchmarkTestPayload = Partial<BenchmarkTest>;
export type SettingsPayload = Pick<SettingsVersion, 'author' | 'comment'> & {
  settings: Omit<Setting, 'id'>[];
  costItems: Omit<CostItem, 'id'>[];
};

export interface CalculationInput {
  scenario?: 'NEW_SELECTION' | 'OWN_EQUIPMENT';
  model?: {
    modelId?: number;
    modelName?: string;
    paramsMrd?: number;
    activeParamsMrd?: number;
    layersCount?: number;
    attentionHeads?: number;
    kvHeads?: number;
    headSize?: number;
    maxContextTokens?: number | null;
  };
  weightsPrecision?: string | null;
  kvPrecision?: string | null;
  load?: {
    inputTokens?: number;
    outputTokens?: number;
    contextTokens?: number;
    sessionsPerCopy?: number;
    totalSessions?: number;
    targetTtftSeconds?: number;
    targetTpotMs?: number;
    targetRps?: number;
  };
  equipment?: { cardsPerServer?: number; servers?: number; racks?: number } | null;
  gpuId?: number;
  platformId?: number;
  configurationId?: number;
  author?: string;
  comment?: string;
}

export interface CalculationRerun {
  calculationId: number;
  settingsVersionId: number;
  identical: boolean;
  originalResult: CalculationResponse;
  rerunResult: CalculationResponse;
}

export type StandJobStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED' | 'CANCELLED';

interface StandEquipment {
  id: number | null;
  name?: string | null;
}

export interface StandJobInput {
  calculationId: number | null;
  variant: {
    model: StandEquipment & { hfId?: string | null };
    gpu: StandEquipment;
    platform: StandEquipment | null;
    gpuCount: number | null;
    tp: number | null;
    weightsPrecision?: string | null;
    kvPrecision?: string | null;
  };
  load: {
    inputTokens: number | null;
    outputTokens: number | null;
    concurrency: number | null;
    requestRate: number | null;
  };
}

export interface StandJob extends StandJobInput {
  author?: string | null;
  id: number;
  status: StandJobStatus;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  testId: number | null;
}
