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
  topsInt8?: number | null;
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
  /** Высота в юнитах; null – расчёт оценит по слотам и форм-фактору. */
  heightU?: number | null;
  /** Полная конфигурация заказчика – все поля необязательные. */
  cpuModel?: string | null;
  ramGb?: number | null;
  storage?: string | null;
  storageTb?: number | null;
  network?: string | null;
  interconnect?: string | null;
  customer?: string | null;
  /** Карты, которые уже стоят в сервере заказчика; null – карты подбирает расчёт. */
  gpuId?: number | null;
  gpuName?: string | null;
  /** Цена одной карты из каталога – для цены сервера с картами. */
  gpuPriceRub?: number | null;
  gpuCount?: number | null;
  /** Сколько таких серверов у заказчика. */
  serverCount?: number | null;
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
  /** Сборка заведена из сервера заказчика (платформы с картами). */
  fromPlatformId?: number | null;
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
  successRate?: number | null;
  networkRttMs?: number | null;
  gpuUtilizationPct?: number | null;
  gpuPowerWatts?: number | null;
  executionMode?: string | null;
  /** Часть весов была в ОЗУ, ГБ на карту; такие замеры не калибруют расчёт. */
  cpuOffloadGb?: number | null;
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
  /** Сколько вариантов всего; в candidates может прийти только начало списка. */
  totalCandidates?: number | null;
  totalRejectedCandidates?: number | null;
}

/** Следующая часть вариантов сохранённого расчёта. */
export interface CalculationCandidatesPage {
  candidates: CalculationCandidate[];
  totalCandidates: number;
  hasMoreCandidates: boolean;
  rejectedCandidates: RejectedCandidate[];
  totalRejectedCandidates: number;
  hasMoreRejected: boolean;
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
  /** Токен публичной ссылки; null – по ссылке не открывается. */
  shareToken?: string | null;
}

/** Сравнение по публичной ссылке: снимок и оба расчёта с версиями настроек. */
export interface PublicComparison {
  comparison: CalculationComparison;
  calculationA: CalculationResponse;
  calculationB: CalculationResponse;
  settingsA?: SettingsVersion | null;
  settingsB?: SettingsVersion | null;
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
  /** Батч кандидата – сессий на одну копию модели. */
  sessionsPerCopy?: number | null;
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
  /** Не хватает видеопамяти, ГБ (только MEMORY_NOT_FIT; в старых расчётах нет). */
  missingMemoryGb?: number | null;
  /** Вес модели при этой точности, ГБ. */
  weightsGb?: number | null;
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
  /** Более лёгкие точности весов: помещается ли модель и при скольких GPU в сервере. */
  quantized?: QuantizationAlternative[] | null;
  /** Своё оборудование не держит нагрузку: другие точности на том же железе (полный пересчёт). */
  settingChanges?: SettingAlternative[] | null;
}

export interface SettingAlternative {
  weightsPrecision: string;
  kvPrecision: string;
  /** Оборудования хватает с этими настройками. */
  sufficient: boolean;
  rps?: number | null;
  sessions?: number | null;
  /** Сколько серверов всё равно докупать. */
  additionalServers?: number | null;
  ttftMs?: number | null;
  tpotMs?: number | null;
  modelHasVariant?: boolean | null;
}

export interface QuantizationAlternative {
  weightsPrecision: string;
  kvPrecision?: string | null;
  totalGb?: number | null;
  /** Помещается на текущем числе GPU в сервере. */
  fitsNow?: boolean | null;
  /** Наименьшее число GPU в сервере, при котором помещается; null – не помещается и на максимуме. */
  cardsPerServer?: number | null;
  /** Карта считает эту точность (INT4 – в 16 битах). */
  gpuSupported?: boolean | null;
  /** У модели в каталоге есть такой вариант весов. */
  modelHasVariant?: boolean | null;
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
  serversPerRackByPower?: number | null;
  serversPerRackBySpace?: number | null;
  serverHeightU?: number | null;
  serverHeightEstimated?: boolean | null;
  /** На скольких серверах одна копия (PP); 1 – копия в одном сервере. */
  serversPerCopy?: number | null;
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

export type LoadProfile = 'CHAT' | 'RAG' | 'BATCH' | 'MANUAL';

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
    profile?: LoadProfile | null;
    inputTokens?: number;
    outputTokens?: number;
    contextTokens?: number;
    sessionsPerCopy?: number;
    totalSessions?: number;
    targetTtftSeconds?: number;
    targetTpotMs?: number;
    targetRps?: number;
    /** Переопределения настроек для этого расчёта; не заданы – берутся из «Настроек». */
    rpsReservePercent?: number;
    nPlusOne?: boolean;
    rackPowerLimitKw?: number;
    /** Батч «Авто»: сервис перебирает размеры батча и берёт самый дешёвый подходящий. */
    autoBatch?: boolean;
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

export type StandJobStatus =
  'QUEUED' | 'ASSIGNED' | 'RUNNING' | 'CANCELLING' | 'DONE' | 'FAILED' | 'CANCELLED';

export type TestSourceType = 'OPEN_SOURCE' | 'OUR_SERVICE' | 'UNVERIFIED_API' | 'SIMULATOR';

export type StandStatus = 'CONNECTING' | 'ONLINE' | 'OFFLINE';

export type StandEngineImageKind = 'GPU' | 'SIMULATOR' | 'AGENT';

export type StandOnboardingMode = 'SSH_HOST' | 'SSH_CONTAINER' | 'INFERENCE_API' | 'MANUAL';

export type StandVerificationLevel = 'VERIFIED_GPU' | 'UNVERIFIED_API' | 'SIMULATOR';

export type StandExecutorType = 'AGENT' | 'SSH' | 'HTTP_API';

export type StandChannelStatus = 'UNCONFIGURED' | 'CHECKING' | 'READY' | 'ERROR';

export type StandSshAuthType = 'KEY' | 'PASSWORD';

export type StandTaskType =
  | 'INSPECT_SSH'
  | 'PROVISION_SSH'
  | 'CHECK_TUNNEL_API'
  | 'CLEANUP_BENCH'
  | 'CHECK_IMAGE'
  | 'DELETE_MODEL';

export type StandTaskStatus = 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED';

export interface StandSshConfig {
  enabled: boolean;
  host?: string | null;
  port?: number | null;
  user?: string | null;
  authType?: StandSshAuthType | null;
  hasSecret: boolean;
  hasKnownHostKey: boolean;
  hostFingerprint?: string | null;
  isContainer: boolean;
  hasDocker: boolean;
  autoManage: boolean;
  installAgent: boolean;
  workDir?: string | null;
  hfCacheDir?: string | null;
  engineContainer?: string | null;
  enginePort?: number | null;
  status: StandChannelStatus;
  checkedAt?: string | null;
  lastError?: string | null;
  /** ОЗУ стенда по SSH-проверке, ГБ; null – ещё не проверяли. */
  ramTotalGb?: number | null;
  ramAvailableGb?: number | null;
}

export interface StandApiConfig {
  enabled: boolean;
  url?: string | null;
  hasApiKey: boolean;
  viaSshTunnel: boolean;
  remotePort?: number | null;
  discoveredModels: string[];
  status: StandChannelStatus;
  checkedAt?: string | null;
  lastError?: string | null;
}

export interface StandTask {
  id: number;
  standId: number;
  taskType: StandTaskType;
  status: StandTaskStatus;
  workerId?: string | null;
  result?: Record<string, unknown> | null;
  logs?: string | null;
  error?: string | null;
  createdAt: string;
  startedAt?: string | null;
  finishedAt?: string | null;
}

export interface StandRegistry {
  id: number;
  name: string;
  domain: string;
  username?: string | null;
  hasPassword: boolean;
  createdAt: string;
}

export interface StandRegistryInput {
  name: string;
  domain: string;
  username?: string | null;
  password?: string | null;
}

export interface StandEngineImage {
  id: number;
  registryId: number;
  registryName: string;
  registryDomain: string;
  name: string;
  tag: string;
  fullImage: string;
  kind: StandEngineImageKind;
  arch?: string | null;
  summary?: string | null;
  createdAt: string;
}

/** Проверка образа с самого стенда: LOCAL – уже скачан, OK – виден в Registry, FAILED – нет,
 * SKIPPED – не нужен (Docker нет, движок запускается процессом). */
/** complete=false – загрузка оборвалась: место занято, запустить модель из этих файлов нельзя. */
export interface StandCachedModel {
  hfId: string;
  sizeGb?: number | null;
  complete: boolean;
}

export interface StandStorage {
  /** Свободно там, куда движок качает веса. */
  freeGb?: number | null;
  path?: string | null;
  models: StandCachedModel[];
  checkedAt?: string | null;
}

export interface StandImageOnStand {
  image: string;
  status: 'LOCAL' | 'OK' | 'FAILED' | 'SKIPPED';
  message?: string | null;
  checkedAt?: string | null;
}

export type StandImageCheckCode = 'OK' | 'NOT_FOUND' | 'UNAUTHORIZED' | 'UNREACHABLE' | 'INVALID';

/** Проверка доступа к образу и разобранная ссылка на него. */
export interface StandImageCheck {
  ok: boolean;
  code: StandImageCheckCode;
  message: string;
  registry?: string | null;
  repository?: string | null;
  tag?: string | null;
  registryId?: number | null;
}

export interface StandEngineImageInput {
  registryId: number;
  name: string;
  tag?: string | null;
  kind?: StandEngineImageKind | null;
  arch?: string | null;
  summary?: string | null;
}

export interface StandRef {
  id: number;
  name: string;
}

export interface StandModelRef {
  id: number;
  name: string;
  hfId?: string | null;
}

export interface Stand {
  id: number;
  name: string;
  host: string;
  status: StandStatus;
  isSimulator: boolean;
  onboardingMode?: StandOnboardingMode;
  verificationLevel?: StandVerificationLevel;
  acceptingJobs: boolean;
  maxConcurrentJobs: number;
  supportsAllModels: boolean;
  modelFamilies?: string[];
  readyForAutoTests?: boolean;
  cleanupRequired?: boolean;
  availableExecutors?: StandExecutorType[];
  gpu?: StandRef | null;
  gpuCount: number;
  platform?: StandRef | null;
  hardwareDescription?: string | null;
  engineImage?: StandEngineImage | null;
  engineImageRef?: string | null;
  runtime?: string | null;
  runtimeVersion?: string | null;
  agentVersion?: string | null;
  agentEnabled?: boolean;
  models: StandModelRef[];
  tokenPrefix?: string | null;
  lastSeenAt: string | null;
  ssh?: StandSshConfig | null;
  api?: StandApiConfig | null;
  runningJobsCount: number;
  completedJobsCount: number;
  comment?: string | null;
  createdAt: string;
  /** Настройка не завершена: стенд в пуле, но заявки на него не идут. */
  draft?: boolean;
  /** Почему стенд не удалось вернуть в работу после сбоя. */
  cleanupError?: string | null;
  /** Карта занята чужой задачей – заявки на стенд временно не идут. */
  gpuBusyReason?: string | null;
  /** Видит ли образ сам стенд (проверка по SSH) – только для образа, выбранного сейчас. */
  imageOnStand?: StandImageOnStand | null;
  /** Диск стенда по последней проверке: свободное место и скачанные модели. */
  storage?: StandStorage | null;
}

export interface StandCreated extends Stand {
  agentToken?: string | null;
}

export interface StandInput {
  name: string;
  host: string;
  isSimulator: boolean;
  draft?: boolean | null;
  onboardingMode?: StandOnboardingMode;
  verificationLevel?: StandVerificationLevel;
  acceptingJobs?: boolean | null;
  maxConcurrentJobs?: number | null;
  supportsAllModels?: boolean;
  modelFamilies?: string[] | null;
  gpuId?: number | null;
  gpuCount?: number | null;
  platformId?: number | null;
  hardwareDescription?: string | null;
  engineImageId?: number | null;
  engineImageRef?: string | null;
  runtime?: string | null;
  runtimeVersion?: string | null;
  agentEnabled?: boolean;
  sshEnabled?: boolean;
  sshHost?: string | null;
  sshPort?: number | null;
  sshUser?: string | null;
  sshAuthType?: StandSshAuthType | null;
  sshSecret?: string | null;
  /** Ключ из профиля вместо sshSecret: сервис подставит его сам. */
  sshKeyId?: number | null;
  sshKnownHostKey?: string | null;
  sshIsContainer?: boolean;
  sshAutoManage?: boolean;
  sshInstallAgent?: boolean;
  sshWorkDir?: string | null;
  sshHfCacheDir?: string | null;
  sshEngineContainer?: string | null;
  sshEnginePort?: number | null;
  apiEnabled?: boolean;
  apiUrl?: string | null;
  apiKey?: string | null;
  apiViaSshTunnel?: boolean;
  apiRemotePort?: number | null;
  modelIds?: number[] | null;
  comment?: string | null;
}

export interface StandTokenResponse {
  standId: number;
  tokenPrefix: string;
  agentToken: string;
}

export interface StandRoutingCandidate {
  standId: number;
  standName: string;
  status: StandStatus;
  isSimulator: boolean;
  acceptingJobs: boolean;
  runningJobsCount: number;
  maxConcurrentJobs: number;
  eligible: boolean;
  preferredExecutor?: StandExecutorType | null;
  availableExecutors?: StandExecutorType[];
  reason: string;
}

export interface StandJobRouting {
  jobId: number;
  status: StandJobStatus;
  stands: StandRoutingCandidate[];
}

interface StandEquipment {
  id: number | null;
  name?: string | null;
}

export type StandBenchTool = 'VLLM_BENCH' | 'GUIDELLM';

export interface ClusterPlan {
  name: string;
  nodes: { standId: number; address: string }[];
  bandwidthGbps: number;
  latencyUs: number;
}

export interface PipelineEstimate {
  suggestedTp: number | null;
  weightsGb: number;
  kvGb: number;
  availableGb: number;
  prefillNetworkMs: number;
  decodeNetworkMs: number;
  fits: boolean;
}

export interface StandJobInput {
  clusterPlan?: ClusterPlan | null;
  calculationId: number | null;
  targetStandId?: number | null;
  /** Чем мерить; без поля – vllm bench serve. */
  benchTool?: StandBenchTool;
  variant: {
    model: StandEquipment & { hfId?: string | null };
    gpu: StandEquipment;
    platform: StandEquipment | null;
    gpuCount: number | null;
    tp: number | null;
    weightsPrecision?: string | null;
    kvPrecision?: string | null;
    /** Выгрузка весов в ОЗУ, ГБ на карту (vLLM --cpu-offload-gb); только SSH-стенд. */
    cpuOffloadGb?: number | null;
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
  assignedExecutor?: StandExecutorType | null;
  progressStage?: string | null;
  progressPct?: number | null;
  routingReason?: string | null;
  networkRttMs?: number | null;
  createdAt: string;
  assignedAt?: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  testId: number | null;
  stand?: StandRef | null;
  targetStand?: StandRef | null;
  sourceType?: TestSourceType | null;
}

/** Тело POST /api/models – поля как в AiModelRequestDto. */
export interface AiModelInput {
  name: string;
  developer: string;
  paramsMrd: number;
  maxContextTokens: number;
  modality: string;
  precisions: string;
  quantizationMethod?: string | null;
  layersCount?: number | null;
  attentionHeads?: number | null;
  kvHeads?: number | null;
  headSize?: number | null;
  source: string;
  sourceDate: string;
  activeParamsMrd?: number | null;
  hfId?: string | null;
}

/** Тело POST /api/gpus – поля как в GpuRequestDto. */
export interface GpuInput {
  name: string;
  vramGb: number;
  memoryBandwidthTbS?: number | null;
  tflopsFp16?: number | null;
  tflopsFp8?: number | null;
  tflopsFp4?: number | null;
  topsInt8?: number | null;
  powerW?: number | null;
  formFactor: string;
  priceRub?: number | null;
  supportedPrecisions: string;
  source: string;
  sourceDate: string;
  priceSource: string;
  priceDate: string;
}

export interface GpuModelsQuery {
  cardsPerServer: number;
  inputTokens: number;
  outputTokens: number;
  contextTokens: number;
  sessions: number;
  weightsPrecision: string;
  kvPrecision: string;
}

/** Ответ GET /gpus/{id}/models: проверка совместимости по памяти и оценка скорости. */
export interface GpuModelFit {
  attempts?: { gpuCount: number; fits: boolean; message?: string | null }[];
  modelId: number;
  modelName: string;
  compatible: boolean;
  verdict?: string | null;
  /** Минимум карт, на котором модель помещается (или максимум, который пробовали). */
  selectedGpuCount?: number | null;
  requiredMemoryGb?: number | null;
  availableMemoryGb?: number | null;
  missingMemoryGb?: number | null;
  weightsGb?: number | null;
  kvCacheGb?: number | null;
  ttftMs?: number | null;
  tpotMs?: number | null;
  performanceStatus?: string | null;
  performanceNote?: string | null;
  reasonCode?: string | null;
  reason?: string | null;
}

/** GET /stand/workers. hfTokenConfigured: true – у всех на связи, false – не у всех, null – неизвестно. */
export interface WorkerStatus {
  online: number;
  hfTokenConfigured: boolean | null;
}

/** Профиль вошедшего: секреты не приходят, только признаки. GET /api/profile */
export interface Profile {
  username: string;
  role: string;
  email: string | null;
  department: string | null;
  lastLoginAt: string | null;
  hfTokenSet: boolean;
  hfTokenUpdatedAt: string | null;
  sshKeys: { id: number; name: string; keyType: string; createdAt: string }[];
  stats: { calculations: number; comparisons: number; tests: number; favorites: number };
}

export type FavoriteKind = 'model' | 'gpu' | 'platform' | 'config' | 'calculation' | 'comparison';

export interface Favorite {
  kind: FavoriteKind;
  itemId: number;
  name: string;
  createdAt: string;
}
