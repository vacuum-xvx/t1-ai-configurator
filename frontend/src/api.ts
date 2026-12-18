import type {
  AiModelInput,
  GpuInput,
  AiModel,
  BenchmarkTest,
  BenchmarkTestPayload,
  CalculationComparison,
  PublicComparison,
  CalculationHistory,
  CalculationInput,
  CalculationResponse,
  CalculationCandidatesPage,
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
  StandCreated,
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
  StandTokenResponse,
} from './api-types';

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
    sessionVersion += 1;
    return user;
  },
  /** Вход для жюри без пароля: сессию открывает сервис, если демо-вход включён. */
  demoLogin: async () => {
    const user = await request<AuthUser>('/auth/demo', { method: 'POST' });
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
    request<StandCreated>('/stands', {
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
  rotateStandToken: (id: Id) =>
    request<StandTokenResponse>('/stands/' + encodeURIComponent(id) + '/rotate-token', {
      method: 'POST',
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
      body: JSON.stringify(payload),
    }),
  getTests: (signal?: AbortSignal) => request<BenchmarkTest[]>('/tests', { signal }),
  getModelTests: (modelId: Id, signal?: AbortSignal) =>
    request<BenchmarkTest[]>('/tests?' + new URLSearchParams({ modelId: String(modelId) }), {
      signal,
    }),
  getTest: (id: Id) => request<BenchmarkTest>('/tests/' + encodeURIComponent(id)),
  getModels: (signal?: AbortSignal) => request<AiModel[]>('/models', { signal }),
  getGpus: (signal?: AbortSignal) => request<Gpu[]>('/gpus', { signal }),
  /** Исполнители тестов на связи и задан ли у них токен Hugging Face (только признак). */
  getWorkerStatus: () => request<WorkerStatus>('/stand/workers'),
  /** Какие модели каталога помещаются в память карты: минимум карт из 1, 2, 4, 8. */
  getGpuModels: (id: Id, params: GpuModelsQuery, signal?: AbortSignal) =>
    request<GpuModelFit[]>(
      '/gpus/' +
        encodeURIComponent(id) +
        '/models?' +
        new URLSearchParams(
          Object.entries(params).map(([key, value]) => [key, String(value)])
        ).toString(),
      { signal }
    ),
  createModel: (payload: AiModelInput) =>
    request<AiModel>('/models', { method: 'POST', body: JSON.stringify(payload) }),
  createGpu: (payload: GpuInput) =>
    request<Gpu>('/gpus', { method: 'POST', body: JSON.stringify(payload) }),
  updateModel: (id: Id, payload: AiModelInput) =>
    request<AiModel>('/models/' + encodeURIComponent(id), {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  updateGpu: (id: Id, payload: GpuInput) =>
    request<Gpu>('/gpus/' + encodeURIComponent(id), {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getConfigurations: (signal?: AbortSignal) =>
    request<GpuConfiguration[]>('/configurations', { signal }),
  getBuilds: (signal?: AbortSignal) =>
    request<GpuConfiguration[]>('/configurations?type=BUILD', { signal }),
  getPlatforms: (signal?: AbortSignal) => request<ServerPlatform[]>('/platforms', { signal }),
  getSettings: () => request<SettingsVersion>('/settings'),
  getCalculationHistory: (query: string, signal?: AbortSignal) =>
    request<CalculationHistory>('/calculations?' + query, { signal }),
  /** candidateLimit – сколько вариантов отдать сразу; остальные – getCalculationCandidates. */
  getCalculation: (id: Id, signal?: AbortSignal, candidateLimit?: number) =>
    request<CalculationResponse>(
      '/calculations/' +
        encodeURIComponent(id) +
        (candidateLimit ? '?candidateLimit=' + candidateLimit : ''),
      { signal }
    ),
  getCalculationCandidates: (
    id: Id,
    query: { offset: number; limit: number; includeRejected: boolean; rejectedOffset: number },
    signal?: AbortSignal
  ) =>
    request<CalculationCandidatesPage>(
      '/calculations/' +
        encodeURIComponent(id) +
        '/candidates?' +
        new URLSearchParams({
          offset: String(query.offset),
          limit: String(query.limit),
          includeRejected: String(query.includeRejected),
          rejectedOffset: String(query.rejectedOffset),
        }),
      { signal }
    ),
  getCalculationNewTests: (id: Id, signal?: AbortSignal) =>
    request<{ count: number; testIds: number[] }>(
      '/calculations/' + encodeURIComponent(id) + '/new-tests',
      { signal }
    ),
  exportCalculationCsv: (id: Id, signal?: AbortSignal) =>
    requestCsv('/calculations/' + encodeURIComponent(id) + '/export/csv', signal),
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
  calculate: (payload: CalculationInput, candidateLimit?: number) =>
    request<CalculationResponse>(
      '/calculations' + (candidateLimit ? '?candidateLimit=' + candidateLimit : ''),
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  rerunCalculation: (id: Id) =>
    request<CalculationRerun>(`/calculations/${id}/rerun`, {
      method: 'POST',
    }),
  importCsv: (type: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<ImportReport>('/import/' + encodeURIComponent(type), {
      method: 'POST',
      body: formData,
    });
  },

  createItem: <T extends ItemType>(type: T, data: ItemPayload<T>) => {
    return request<ItemResponse<T>>(`/${api.endPointType(type)}`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateItem: <T extends ItemType>(type: T, id: Id, data: ItemPayload<T>) => {
    return request<ItemResponse<T>>(`/${api.endPointType(type)}/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  deleteItem: (type: CatalogType | 'tests', id: Id) => {
    return request<void>(`/${api.endPointType(type)}/${id}`, {
      method: 'DELETE',
    });
  },

  getSettingsVersions: (signal?: AbortSignal) =>
    request<SettingsVersionSummary[]>('/settings/versions', { signal }),
  getSettingsVersion: (id: Id, signal?: AbortSignal) =>
    request<SettingsVersion>(`/settings/versions/${id}`, { signal }),
  updateSettings: (payload: SettingsPayload) =>
    request<SettingsVersion>('/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
