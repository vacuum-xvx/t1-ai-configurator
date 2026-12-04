import type {
  AiModel,
  BenchmarkTest,
  BenchmarkTestPayload,
  CalculationInput,
  CalculationResponse,
  CalculationRerun,
  CatalogPayload,
  CatalogRecord,
  CatalogType,
  Gpu,
  GpuConfiguration,
  ImportReport,
  ServerPlatform,
  SettingsPayload,
  SettingsVersion,
  SettingsVersionSummary,
  StandJob,
  StandJobInput,
} from './api-types';

export type AuthRole = 'USER' | 'ADMIN';

export interface AuthUser {
  username: string;
  role: AuthRole;
}

export interface LoginCredentials {
  username: string;
  password: string;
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

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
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
    let fieldErrors;
    let code;
    let errorMessage = `Ошибка сервера: ${response.status}`;
    try {
      const text = await response.text();
      if (text) {
        const errorData: ErrorResponse = JSON.parse(text);
        errorMessage = errorData.message || errorData.error || errorMessage;
        fieldErrors = errorData.fieldErrors;
        code = errorData.code;
      }
    } catch {
      console.error('Не удалось прочитать тело ошибки');
    }
    throw new ApiError(errorMessage, fieldErrors, response.status, code);
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

export const api = {
  login: (credentials: LoginCredentials) =>
    request<AuthUser>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    }),
  getCurrentUser: (signal?: AbortSignal) => request<AuthUser>('/auth/me', { signal }),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),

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
  getStandJobs: (signal?: AbortSignal) => request<StandJob[]>('/stand/jobs', { signal }),
  cancelStandJob: (id: Id) =>
    request<void>('/stand/jobs/' + encodeURIComponent(id), { method: 'DELETE' }),
  createStandJob: (payload: StandJobInput) =>
    request<StandJob>('/stand/jobs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getTests: () => request<BenchmarkTest[]>('/tests'),
  getTest: (id: Id) => request<BenchmarkTest>('/tests/' + encodeURIComponent(id)),
  getModels: () => request<AiModel[]>('/models'),
  getGpus: () => request<Gpu[]>('/gpus'),
  getConfigurations: () => request<GpuConfiguration[]>('/configurations'),
  getPlatforms: () => request<ServerPlatform[]>('/platforms'),
  getSettings: () => request<SettingsVersion>('/settings'),
  getCalculation: (id: Id, signal?: AbortSignal) =>
    request<CalculationResponse>('/calculations/' + encodeURIComponent(id), { signal }),
  calculate: (payload: CalculationInput) =>
    request<CalculationResponse>('/calculations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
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

  getSettingsVersions: () => request<SettingsVersionSummary[]>('/settings/versions'),
  getSettingsVersion: (id: Id) => request<SettingsVersion>(`/settings/versions/${id}`),
  updateSettings: (payload: SettingsPayload) =>
    request<SettingsVersion>('/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
