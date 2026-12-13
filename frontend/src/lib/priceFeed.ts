// Клиент сервиса цен (tools/price-feed): прайс-листы поставщиков → цены GPU и платформ в каталоге.
// Через ingress (k3s) и nginx фронтенда (compose) сервис доступен по /api/price-feed:
// под /api браузер сам отправляет куку сессии, и сервис знает, кто пришёл.

const BASE = '/api/price-feed';

export type PriceKind = 'gpu' | 'platform';
/** Комплектующие сборки: только поиск в прайсах, в каталог не пишутся. */
export type ComponentKind = 'platform' | 'cpu' | 'ram' | 'disk' | 'nic';

export interface PriceOffer {
  source: string;
  sku: string;
  kind: PriceKind | ComponentKind;
  title: string;
  brand: string;
  price_rub: number | null;
  url: string;
  availability: string;
  lead_time: string;
  extra: {
    tdpW?: number;
    cores?: number;
    socket?: string;
    moduleGb?: number;
    standard?: string;
    capacityTb?: number;
    interface?: string;
    ports?: number;
    portSpeed?: string;
    priceListDate?: string;
  };
}
export type PriceState = 'applied' | 'update' | 'held' | 'same' | 'no-offers' | 'failed';

export interface PriceSourceStatus {
  name: string;
  title: string | null;
  fetchedAt: string | null;
  items: number;
  priced: number;
  matched: number;
  error: string | null;
  errorAt: string | null;
}

export interface PriceFeedStatus {
  intervalHours: number;
  nextRunAt: string | null;
  running: boolean;
  sources: PriceSourceStatus[];
  lastRun: {
    finishedAt?: string;
    applyEnabled?: boolean;
    errors?: string[];
  };
}

export interface PriceProposal {
  kind: PriceKind;
  catalog_id: number;
  catalog_name: string;
  current_price: number | null;
  new_price: number | null;
  offers: { source: string; title: string; priceRub: number; url: string }[];
  state: PriceState;
  change_pct: number | null;
  error: string | null;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const isPost = (init?.method ?? 'GET').toUpperCase() === 'POST';
  const response = await fetch(BASE + path, {
    ...init,
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...(isPost || init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(isPost ? { 'X-Requested-With': 'price-feed' } : {}),
    },
  });
  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // Ответ не JSON – обычно прокси вернул HTML-страницу ошибки: сервис не запущен
  }
  if (!response.ok || data === null) {
    const message =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : response.status === 502 ||
            response.status === 503 ||
            response.status === 504 ||
            data === null
          ? 'Сервис цен не отвечает'
          : `HTTP ${response.status}`;
    throw Object.assign(new Error(message), { status: response.status });
  }
  return data as T;
}

export const priceFeed = {
  status: () => call<PriceFeedStatus>('/status'),
  prices: () => call<PriceProposal[]>('/prices'),
  offers: (kind: ComponentKind, query: string, signal?: AbortSignal) =>
    call<PriceOffer[]>(
      '/offers?' + new URLSearchParams({ kind, q: query, limit: '40' }).toString(),
      { signal }
    ),
  refresh: () => call<{ status: string }>('/refresh', { method: 'POST' }),
  apply: (kind: PriceKind, catalogId: number) =>
    call<PriceProposal>('/apply', { method: 'POST', body: JSON.stringify({ kind, catalogId }) }),
};
