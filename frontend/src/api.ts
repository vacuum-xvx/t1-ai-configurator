import type {
  AiModelInput,
  GpuInput,
  AiModel,
  BenchmarkTest,
  BenchmarkTestPayload,
  CalculationCandidatesChunk,
  CalculationComparison,
  PublicComparison,
  CalculationHistory,
  CalculationInput,
  CalculationResponse,
  CalculationRerun,
  CatalogPayload,
  CatalogRecord,
  CatalogType,
  ComparisonHistory,
  CreateComparisonInput,
  Gpu,
  GpuModelFit,
  GpuModelsQuery,
  WorkerStatus,
  GpuConfiguration,
  ImportReport,
  ServerPlatform,
  SettingsPayload,
  SettingsVersion,
  SettingsVersionSummary,
  Stand,
  StandEngineImage,
  StandEngineImageInput,
  StandImageCheck,
  StandInput,
  StandJob,
  Profile,
  Favorite,
  FavoriteKind,
  StandJobInput,
  PipelineEstimate,
  ClusterPlan,
  StandJobRouting,
  StandRegistry,
  StandRegistryInput,
  StandTask,
} from './api-types';
import { DEFAULT_BENCH_TOOL } from './api-types';

export type AuthRole = 'USER' | 'ADMIN' | 'DEMO';

export interface AuthUser {
  username: string;
  role: AuthRole;
  email?: string | null;
  department?: string | null;
  lastLoginAt?: string | null;
}

export interface UserAccount extends AuthUser {
  id: number;
  enabled: boolean;
  createdAt: string;
}

export interface LoginCredentials {
  username: string;
  password: string;
}

export interface CreateUserInput extends LoginCredentials {
  email: string;
  department: string;
}

type Id = string | number;
type ItemType = CatalogType | 'tests';
type ItemPayload<T extends ItemType> = T extends 'tests' ? BenchmarkTestPayload : CatalogPayload;
type ItemResponse<T extends ItemType> = T extends 'tests' ? BenchmarkTest : CatalogRecord;

class ApiError extends Error {
  constructor(
    message: string,
    readonly fieldErrors?: Record<string, string>,
    readonly status?: number,
    readonly code?: string
  ) {
    super(message);
  }
}

export function getApiError(error: unknown) {
  return error instanceof ApiError
    ? error
    : new ApiError(error instanceof Error ? error.message : '');
}

interface ErrorResponse {
  code?: string;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
}

const BASE_URL = '/api';
const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE']);
const authEndpoints = new Set(['/auth/login', '/auth/me', '/auth/logout']);
const sessionEvents = new EventTarget();
let sessionVersion = 0;

const CATALOG_CACHE_TTL_MS = 60_000;
const catalogCache = new Map<string, { value: unknown; expiresAt: number }>();
const inflightRequests = new Map<string, Promise<unknown>>();

export function invalidateCatalogCache(prefix?: string) {
  if (!prefix) {
    catalogCache.clear();
    inflightRequests.clear();
    return;
  }
  for (const key of [...catalogCache.keys()]) {
    if (key.startsWith(prefix)) catalogCache.delete(key);
  }
  for (const key of [...inflightRequests.keys()]) {
    if (key.startsWith(prefix)) inflightRequests.delete(key);
  }
}

function getCached<T>(key: string): T | undefined {
  const entry = catalogCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    catalogCache.delete(key);
    return undefined;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T): T {
  catalogCache.set(key, { value, expiresAt: Date.now() + CATALOG_CACHE_TTL_MS });
  return value;
}

function requestCached<T>(key: string, endpoint: string, signal?: AbortSignal): Promise<T> {
  const cached = getCached<T>(key);
  if (cached !== undefined) return Promise.resolve(cached);

  const existing = inflightRequests.get(key) as Promise<T> | undefined;
  if (existing && !signal) return existing;

  const promise = request<T>(endpoint, { signal }).then((value) => {
    if (!signal?.aborted) setCached(key, value);
    return value;
  });

  if (!signal) {
    const tracked = promise.finally(() => {
      if (inflightRequests.get(key) === tracked) inflightRequests.delete(key);
    });
    inflightRequests.set(key, tracked);
    return tracked;
  }
  return promise;
}

function waitMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

function withSliceQuery(endpoint: string, offset: number, limit: number): string {
  const sep = endpoint.includes('?') ? '&' : '?';
  return `${endpoint}${sep}offset=${offset}&limit=${limit}`;
}

export interface ProgressiveLoadOptions<T> {
  firstChunk?: number;
  nextChunk?: number;
  delayMs?: number;
  signal?: AbortSignal;
  forceRefresh?: boolean;
  onProgress?: (items: T[], done: boolean) => void;
}

export function onSessionExpired(listener: () => void) {
  sessionEvents.addEventListener('expired', listener);
  return () => sessionEvents.removeEventListener('expired', listener);
}

interface CsrfToken {
  headerName: string;
  token: string;
}

let pendingCsrfToken: Promise<CsrfToken> | undefined;

function getCsrfToken(): Promise<CsrfToken> {
  if (!pendingCsrfToken) {
    pendingCsrfToken = request<CsrfToken>('/auth/csrf', { cache: 'no-store' }).finally(() => {
      pendingCsrfToken = undefined;
    });
  }
  return pendingCsrfToken;
}

async function requestResponse(endpoint: string, options: RequestInit): Promise<Response> {
  const requestSessionVersion = sessionVersion;
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  const method = (options.method ?? 'GET').toUpperCase();
  if (!safeMethods.has(method)) {
    const { headerName, token } = await getCsrfToken();
    headers.set(headerName, token);
  }
  const response = await fetch(BASE_URL + endpoint, {
    ...options,
    credentials: 'same-origin',
    headers,
  });

  if (!response.ok) {
    if (
      response.status === 401 &&
      !authEndpoints.has(endpoint) &&
      !options.signal?.aborted &&
      requestSessionVersion === sessionVersion
    ) {
      sessionVersion += 1;
      sessionEvents.dispatchEvent(new Event('expired'));
    }

    let fieldErrors;
    let code;
    const forbidden = response.status === 403;
    let errorMessage = forbidden
      ? 'Сервер отклонил операцию. Проверьте права доступа.'
      : 'Ошибка сервера: ' + response.status;
    try {
      const text = await response.text();
      if (text) {
        const errorData: ErrorResponse = JSON.parse(text);
        const message = errorData.message || errorData.error;
        if (message && !(forbidden && /^(forbidden|access denied)$/i.test(message.trim()))) {
          errorMessage = message;
        }
        fieldErrors = errorData.fieldErrors;
        code = errorData.code;
      }
    } catch {
      console.error('Не удалось прочитать тело ошибки');
    }
    throw new ApiError(errorMessage, fieldErrors, response.status, code);
  }

  return response;
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const response = await requestResponse(endpoint, options);
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

async function requestCsv(endpoint: string, signal?: AbortSignal): Promise<Blob> {
  const response = await requestResponse(endpoint, {
    signal,
    headers: { Accept: 'text/csv, application/json' },
  });
  const contentType = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'text/csv') throw new ApiError('Сервер не вернул CSV-файл.');
  return response.blob();
}

export const api = {
  login: async (credentials: LoginCredentials) => {
    const user = await request<AuthUser>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
    invalidateCatalogCache();
    sessionVersion += 1;
    return user;
  },
  /** Вход для жюри без пароля: сессию открывает сервис, если демо-вход включён. */
  demoLogin: async () => {
    const user = await request<AuthUser>('/auth/demo', { method: 'POST' });
    invalidateCatalogCache();
    sessionVersion += 1;
    return user;
  },
  isDemoAvailable: (signal?: AbortSignal) =>
    request<{ available: boolean }>('/auth/demo', { signal }).then(
      ({ available }) => available,
      () => false
    ),
  getCurrentUser: (signal?: AbortSignal) => request<AuthUser>('/auth/me', { signal }),
  getProfile: (signal?: AbortSignal) => request<Profile>('/profile', { signal }),
  setHfToken: (token: string) =>
    request<Profile>('/profile/hf-token', { method: 'PUT', body: JSON.stringify({ token }) }),
  clearHfToken: () => request<Profile>('/profile/hf-token', { method: 'DELETE' }),
  addSshKey: (name: string, privateKey: string) =>
    request<Profile>('/profile/ssh-keys', {
      method: 'POST',
      body: JSON.stringify({ name, privateKey }),
    }),
  deleteSshKey: (id: Id) =>
    request<Profile>('/profile/ssh-keys/' + encodeURIComponent(id), { method: 'DELETE' }),
  getFavorites: (signal?: AbortSignal) => request<Favorite[]>('/profile/favorites', { signal }),
  addFavorite: (kind: FavoriteKind, itemId: Id) =>
    request<void>('/profile/favorites/' + kind + '/' + encodeURIComponent(itemId), {
      method: 'PUT',
    }),
  removeFavorite: (kind: FavoriteKind, itemId: Id) =>
    request<void>('/profile/favorites/' + kind + '/' + encodeURIComponent(itemId), {
      method: 'DELETE',
    }),
  getMyStandJobs: (signal?: AbortSignal) => request<StandJob[]>('/profile/tests', { signal }),
  getUsers: (signal?: AbortSignal) => request<UserAccount[]>('/users', { signal }),
  createUser: (input: CreateUserInput) =>
    request<UserAccount>('/users', { method: 'POST', body: JSON.stringify(input) }),
  changeUserRole: (id: number, role: AuthRole) =>
    request<UserAccount>('/users/' + id + '/role', {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
  setUserEnabled: (id: number, enabled: boolean) =>
    request<UserAccount>('/users/' + id + (enabled ? '/unblock' : '/block'), { method: 'POST' }),
  logout: async () => {
    await request<void>('/auth/logout', { method: 'POST' });
    invalidateCatalogCache();
    sessionVersion += 1;
  },

  endPointType: (type: CatalogType | 'tests'): string => {
    if (type === 'model') {
      return 'models';
    }

    if (type === 'gpu') {
      return 'gpus';
    }

    if (type === 'platform') {
      return 'platforms';
    }

    if (type === 'config') {
      return 'configurations';
    }

    return type;
  },
  getStands: (signal?: AbortSignal) => request<Stand[]>('/stands', { signal }),
  getStand: (id: Id, signal?: AbortSignal) =>
    request<Stand>('/stands/' + encodeURIComponent(id), { signal }),
  createStand: (payload: StandInput) =>
    request<Stand>('/stands', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStand: (id: Id, payload: StandInput) =>
    request<Stand>('/stands/' + encodeURIComponent(id), {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  setStandAccepting: (id: Id, acceptingJobs: boolean) =>
    request<Stand>('/stands/' + encodeURIComponent(id) + '/accepting', {
      method: 'PATCH',
      body: JSON.stringify({ acceptingJobs }),
    }),
  checkStandApi: (id: Id) =>
    request<Stand>('/stands/' + encodeURIComponent(id) + '/check-api', {
      method: 'POST',
    }),
  retryStandRecovery: (id: Id) =>
    request<Stand>('/stands/' + encodeURIComponent(id) + '/recovery/retry', { method: 'POST' }),
  releaseStandRecovery: (id: Id) =>
    request<Stand>('/stands/' + encodeURIComponent(id) + '/recovery/release', { method: 'POST' }),
  trustStandHostKey: (id: Id, knownHostKey: string, fingerprint?: string | null) =>
    request<Stand>('/stands/' + encodeURIComponent(id) + '/trust-host-key', {
      method: 'POST',
      body: JSON.stringify({ knownHostKey, fingerprint }),
    }),
  checkStandImageOnStand: (id: Id, imageRef: string) =>
    request<StandTask>('/stands/' + encodeURIComponent(id) + '/check-image', {
      method: 'POST',
      body: JSON.stringify({ imageRef }),
    }),
  inspectStandSsh: (id: Id, trustHostKey = false) =>
    request<StandTask>(
      '/stands/' +
        encodeURIComponent(id) +
        '/inspect-ssh?trustHostKey=' +
        (trustHostKey ? 'true' : 'false'),
      { method: 'POST' }
    ),
  provisionStandSsh: (id: Id, options?: Record<string, unknown>) =>
    request<StandTask>('/stands/' + encodeURIComponent(id) + '/provision-ssh', {
      method: 'POST',
      body: JSON.stringify(options ?? {}),
    }),
  checkStandTunnelApi: (id: Id) =>
    request<StandTask>('/stands/' + encodeURIComponent(id) + '/check-tunnel-api', {
      method: 'POST',
    }),
  getStandTasks: (id: Id, signal?: AbortSignal) =>
    request<StandTask[]>('/stands/' + encodeURIComponent(id) + '/tasks', { signal }),
  /** Удалить скачанную модель со стенда – задача воркеру, ждать её через getStandTask. */
  deleteStandCachedModel: (id: Id, hfId: string) =>
    request<StandTask>(
      '/stands/' + encodeURIComponent(id) + '/cached-models?hfId=' + encodeURIComponent(hfId),
      { method: 'DELETE' }
    ),
  getStandTask: (taskId: Id, signal?: AbortSignal) =>
    request<StandTask>('/stands/tasks/' + encodeURIComponent(taskId), { signal }),
  deleteStand: (id: Id) =>
    request<void>('/stands/' + encodeURIComponent(id), {
      method: 'DELETE',
    }),
  getStandRegistries: (signal?: AbortSignal) =>
    request<StandRegistry[]>('/stands/registries', { signal }),
  createStandRegistry: (payload: StandRegistryInput) =>
    request<StandRegistry>('/stands/registries', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStandRegistry: (id: Id, payload: StandRegistryInput) =>
    request<StandRegistry>('/stands/registries/' + encodeURIComponent(id), {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteStandRegistry: (id: Id) =>
    request<void>('/stands/registries/' + encodeURIComponent(id), {
      method: 'DELETE',
    }),
  getStandImages: (signal?: AbortSignal) =>
    request<StandEngineImage[]>('/stands/images', { signal }),
  createStandImage: (payload: StandEngineImageInput) =>
    request<StandEngineImage>('/stands/images', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStandImage: (id: Id, payload: StandEngineImageInput) =>
    request<StandEngineImage>('/stands/images/' + encodeURIComponent(id), {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  checkStandImage: (payload: { imageId?: number; ref?: string }, signal?: AbortSignal) =>
    request<StandImageCheck>('/stands/images/check', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),
  deleteStandImage: (id: Id) =>
    request<void>('/stands/images/' + encodeURIComponent(id), {
      method: 'DELETE',
    }),
  getStandJobs: (signal?: AbortSignal, standId?: Id | null) =>
    request<StandJob[]>(
      standId != null ? '/stand/jobs?standId=' + encodeURIComponent(standId) : '/stand/jobs',
      { signal }
    ),
  getStandJobRouting: (id: Id, signal?: AbortSignal) =>
    request<StandJobRouting>('/stand/jobs/' + encodeURIComponent(id) + '/routing', { signal }),
  cancelStandJob: (id: Id) =>
    request<void>('/stand/jobs/' + encodeURIComponent(id), { method: 'DELETE' }),
  getClusters: (signal: AbortSignal) => request<ClusterPlan[]>('/stand/jobs/clusters', { signal }),
  previewCluster: (payload: StandJobInput, signal: AbortSignal) =>
    request<PipelineEstimate>('/stand/jobs/cluster-preview', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),
  createStandJob: (payload: StandJobInput) =>
    request<StandJob>('/stand/jobs', {
      method: 'POST',
      body: JSON.stringify({ ...payload, benchTool: payload.benchTool ?? DEFAULT_BENCH_TOOL }),
    }),
  /** Поэтапная догрузка списков: сразу отдает первую порцию, остальное догружает в фоне. */
  loadProgressive: async <T>(
    cacheKey: string,
    endpoint: string,
    options: ProgressiveLoadOptions<T> = {}
  ): Promise<T[]> => {
    const {
      firstChunk = 50,
      nextChunk = 80,
      delayMs = 25,
      signal,
      forceRefresh = false,
      onProgress,
    } = options;

    if (!forceRefresh) {
      const cached = getCached<T[]>(cacheKey);
      if (cached !== undefined) {
        onProgress?.(cached, true);
        return cached;
      }
    } else {
      invalidateCatalogCache(cacheKey);
    }

    const first = await request<T[]>(withSliceQuery(endpoint, 0, firstChunk), { signal });
    if (signal?.aborted) return first;

    const accumulated = [...first];
    if (first.length < firstChunk) {
      setCached(cacheKey, accumulated);
      onProgress?.(accumulated, true);
      return accumulated;
    }

    onProgress?.([...accumulated], false);

    let offset = first.length;
    while (!signal?.aborted) {
      await waitMs(delayMs, signal);
      if (signal?.aborted) break;

      const chunk = await request<T[]>(withSliceQuery(endpoint, offset, nextChunk), { signal });
      if (signal?.aborted) break;

      // Защита на случай эндпоинта или мока без серверного offset
      const firstId = (accumulated[0] as { id?: unknown } | undefined)?.id;
      const chunkFirstId = (chunk[0] as { id?: unknown } | undefined)?.id;
      if (chunk.length === 0 || (offset > 0 && firstId != null && chunkFirstId === firstId)) {
        setCached(cacheKey, accumulated);
        onProgress?.([...accumulated], true);
        break;
      }

      accumulated.push(...chunk);
      offset += chunk.length;
      const done = chunk.length < nextChunk;
      if (done) setCached(cacheKey, accumulated);
      onProgress?.([...accumulated], done);
      if (done) break;
    }

    return accumulated;
  },
  getTests: (signal?: AbortSignal) => requestCached<BenchmarkTest[]>('tests', '/tests', signal),
  getModelTests: (modelId: Id, signal?: AbortSignal) =>
    request<BenchmarkTest[]>('/tests?' + new URLSearchParams({ modelId: String(modelId) }), {
      signal,
    }),
  getTest: (id: Id) => request<BenchmarkTest>('/tests/' + encodeURIComponent(id)),
  getModels: (signal?: AbortSignal) => requestCached<AiModel[]>('models', '/models', signal),
  getGpus: (signal?: AbortSignal) => requestCached<Gpu[]>('gpus', '/gpus', signal),
  /** Исполнители тестов на связи и задан ли у них токен Hugging Face (только признак). */
  getWorkerStatus: () => request<WorkerStatus>('/stand/workers'),
  /** Какие модели каталога помещаются в память карты: минимум карт из 1, 2, 4, 8. */
  getGpuModels: (
    id: Id,
    params: GpuModelsQuery & { offset?: number; limit?: number },
    signal?: AbortSignal
  ) =>
    request<GpuModelFit[]>(
      '/gpus/' +
        encodeURIComponent(id) +
        '/models?' +
        new URLSearchParams(
          Object.entries(params)
            .filter(([, value]) => value != null)
            .map(([key, value]) => [key, String(value)])
        ).toString(),
      { signal }
    ),
  createModel: async (payload: AiModelInput) => {
    const created = await request<AiModel>('/models', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    invalidateCatalogCache('models');
    return created;
  },
  createGpu: async (payload: GpuInput) => {
    const created = await request<Gpu>('/gpus', { method: 'POST', body: JSON.stringify(payload) });
    invalidateCatalogCache('gpus');
    return created;
  },
  updateModel: async (id: Id, payload: AiModelInput) => {
    const updated = await request<AiModel>('/models/' + encodeURIComponent(id), {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    invalidateCatalogCache('models');
    return updated;
  },
  updateGpu: async (id: Id, payload: GpuInput) => {
    const updated = await request<Gpu>('/gpus/' + encodeURIComponent(id), {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    invalidateCatalogCache('gpus');
    return updated;
  },
  getConfigurations: (signal?: AbortSignal) =>
    requestCached<GpuConfiguration[]>('configurations', '/configurations', signal),
  getBuilds: (signal?: AbortSignal) =>
    requestCached<GpuConfiguration[]>('configurations:BUILD', '/configurations?type=BUILD', signal),
  getPlatforms: (signal?: AbortSignal) =>
    requestCached<ServerPlatform[]>('platforms', '/platforms', signal),
  getSettings: () => requestCached<SettingsVersion>('settings', '/settings'),
  getCalculationHistory: (query: string, signal?: AbortSignal) =>
    request<CalculationHistory>('/calculations?' + query, { signal }),
  /**
   * candidateLimit – сколько вариантов отдать сразу; candidateIndexes – только эти варианты
   * (для сравнения и КП). Без параметров – все варианты.
   */
  getCalculation: (
    id: Id,
    signal?: AbortSignal,
    options?: { candidateLimit?: number; candidateIndexes?: number[] }
  ) => {
    const query = new URLSearchParams();
    const limit = options?.candidateLimit;
    if (limit && limit > 0) query.set('candidateLimit', String(limit));
    for (const index of options?.candidateIndexes ?? [])
      query.append('candidateIndex', String(index));
    const suffix = query.size ? '?' + query : '';
    return request<CalculationResponse>('/calculations/' + encodeURIComponent(id) + suffix, {
      signal,
    });
  },
  getCalculationCandidates: (
    id: Id,
    params: { offset?: number; limit?: number; includeRejected?: boolean; rejectedOffset?: number },
    signal?: AbortSignal
  ) =>
    request<CalculationCandidatesChunk>(
      '/calculations/' +
        encodeURIComponent(id) +
        '/candidates?' +
        new URLSearchParams(
          Object.entries(params)
            .filter(([, value]) => value != null)
            .map(([key, value]) => [key, String(value)])
        ).toString(),
      { signal }
    ),
  getCalculationNewTests: (id: Id, signal?: AbortSignal) =>
    request<{ count: number; testIds: number[] }>(
      '/calculations/' + encodeURIComponent(id) + '/new-tests',
      { signal }
    ),
  /** withCandidates=false – без списков вариантов: для КП, которому нужны только вход и снимок. */
  exportCalculationCsv: (id: Id, signal?: AbortSignal, withCandidates = true) =>
    requestCsv(
      '/calculations/' +
        encodeURIComponent(id) +
        '/export/csv' +
        (withCandidates ? '' : '?candidates=false'),
      signal
    ),
  /** Пересчитать оба варианта с текущими тестами – новое сравнение, старое не меняется. */
  refreshComparison: (id: Id) =>
    request<CalculationComparison>('/comparisons/' + encodeURIComponent(id) + '/refresh', {
      method: 'POST',
    }),
  createComparison: (payload: CreateComparisonInput) =>
    request<CalculationComparison>('/comparisons', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getComparisonHistory: (page: number, size: number, signal?: AbortSignal) =>
    request<ComparisonHistory>(
      '/comparisons?' +
        new URLSearchParams({
          page: String(page),
          size: String(size),
        }),
      { signal }
    ),
  getComparison: (id: Id, signal?: AbortSignal) =>
    request<CalculationComparison>('/comparisons/' + encodeURIComponent(id), { signal }),
  shareComparison: (id: Id) =>
    request<CalculationComparison>('/comparisons/' + encodeURIComponent(id) + '/share', {
      method: 'POST',
    }),
  unshareComparison: (id: Id) =>
    request<void>('/comparisons/' + encodeURIComponent(id) + '/share', { method: 'DELETE' }),
  getShare: (kind: 'calculations' | 'tests', id: Id) =>
    request<{ shareToken: string | null }>('/' + kind + '/' + encodeURIComponent(id) + '/share'),
  share: (kind: 'calculations' | 'tests', id: Id) =>
    request<{ shareToken: string | null }>('/' + kind + '/' + encodeURIComponent(id) + '/share', {
      method: 'POST',
    }),
  unshare: (kind: 'calculations' | 'tests', id: Id) =>
    request<void>('/' + kind + '/' + encodeURIComponent(id) + '/share', { method: 'DELETE' }),
  getPublicCalculation: (token: string, signal?: AbortSignal) =>
    request<CalculationResponse>('/public/calculations/' + encodeURIComponent(token), { signal }),
  getPublicCalculationCandidates: (token: string, offset: number, signal?: AbortSignal) =>
    request<CalculationCandidatesChunk>(
      '/public/calculations/' +
        encodeURIComponent(token) +
        '/candidates?offset=' +
        offset +
        '&limit=1000',
      { signal }
    ),
  getPublicTest: (token: string, signal?: AbortSignal) =>
    request<BenchmarkTest>('/public/tests/' + encodeURIComponent(token), { signal }),
  getPublicComparison: (token: string, signal?: AbortSignal) =>
    request<PublicComparison>('/public/comparisons/' + encodeURIComponent(token), { signal }),
  exportComparisonCsv: (id: Id) =>
    requestCsv('/comparisons/' + encodeURIComponent(id) + '/export/csv'),
  previewCalculation: (payload: CalculationInput, signal?: AbortSignal) =>
    request<CalculationResponse>('/calculations/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),
  previewCalculationBatch: (payloads: CalculationInput[], signal?: AbortSignal) =>
    request<CalculationResponse[]>('/calculations/preview-batch', {
      method: 'POST',
      body: JSON.stringify(payloads),
      signal,
    }),
  calculate: (payload: CalculationInput, options?: { candidateLimit?: number }) => {
    const limit = options?.candidateLimit;
    const suffix = limit && limit > 0 ? `?candidateLimit=${encodeURIComponent(limit)}` : '';
    return request<CalculationResponse>('/calculations' + suffix, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  rerunCalculation: (id: Id) =>
    request<CalculationRerun>(`/calculations/${id}/rerun`, {
      method: 'POST',
    }),
  importCsv: async (type: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const report = await request<ImportReport>('/import/' + encodeURIComponent(type), {
      method: 'POST',
      body: formData,
    });
    invalidateCatalogCache();
    return report;
  },

  createItem: async <T extends ItemType>(type: T, data: ItemPayload<T>) => {
    const created = await request<ItemResponse<T>>(`/${api.endPointType(type)}`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    invalidateCatalogCache();
    return created;
  },

  updateItem: async <T extends ItemType>(type: T, id: Id, data: ItemPayload<T>) => {
    const updated = await request<ItemResponse<T>>(`/${api.endPointType(type)}/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    invalidateCatalogCache();
    return updated;
  },

  deleteItem: async (type: CatalogType | 'tests', id: Id) => {
    await request<void>(`/${api.endPointType(type)}/${id}`, {
      method: 'DELETE',
    });
    invalidateCatalogCache();
  },

  getSettingsVersions: (signal?: AbortSignal) =>
    request<SettingsVersionSummary[]>('/settings/versions', { signal }),
  getSettingsVersion: (id: Id, signal?: AbortSignal) =>
    request<SettingsVersion>(`/settings/versions/${id}`, { signal }),
  updateSettings: async (payload: SettingsPayload) => {
    const updated = await request<SettingsVersion>('/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    invalidateCatalogCache('settings');
    return updated;
  },
};
