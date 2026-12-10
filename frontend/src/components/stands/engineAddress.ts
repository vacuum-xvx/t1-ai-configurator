// Разбор того, что вставили в поле «Адрес движка». Обычно копируют не голый адрес, а кусок
// инструкции провайдера: «http://host:8000/v1» и ключ, curl-команду с Authorization или
// OPENAI_BASE_URL / OPENAI_API_KEY. Раскладываем на адрес (корень API, без /v1) и ключ.

export interface EngineAddress {
  url: string;
  /** null – ключа во вставке нет, поле ключа не трогаем. */
  apiKey: string | null;
}

const URL_PATTERN = /\bhttps?:\/\/[^\s"'<>`]+/i;
// host:port или IP:port без схемы – «10.24.19.88:8000», «gpu-01.local:30000/v1»
const BARE_HOST_PATTERN =
  /(?:^|[\s="'])((?:\d{1,3}(?:\.\d{1,3}){3}|localhost|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)+):\d{2,5}(?:\/[^\s"'<>`]*)?)/i;

// ?api_key=… в самом адресе
const QUERY_KEY_PATTERN = /[?&](?:api_key|apikey|key|token)=([A-Za-z0-9._~+/=-]{8,})/i;

const KEY_PATTERNS = [
  // Authorization: Bearer <key>, в том числе внутри curl -H "…"
  /\bbearer\s+([A-Za-z0-9._~+/=-]{8,})/i,
  // OPENAI_API_KEY=…, api_key: …, «API-ключ – …», token=…
  /(?:[A-Z_]*API_KEY|api[\s_-]?key|api-ключ|ключ|token|токен)["']?\s*[:=–-]?\s*["']?([A-Za-z0-9._~+/=-]{8,})/i,
  // Ключ в стиле OpenAI без подписи: sk-…
  /(?:^|\s)(sk-[A-Za-z0-9._-]{8,})/,
];

/** Корень API: без /v1 и служебных страниц (/docs, /health…), без query и хвостового слэша. */
export function normalizeEngineUrl(raw: string): string {
  let value = raw.trim().replace(/[),.;]+$/, '');
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) value = 'http://' + value;
  try {
    const url = new URL(value);
    // Корень API: без /v1/… и служебных страниц движка – часто копируют ссылку на /docs
    const path = url.pathname
      .replace(/\/(?:v1|docs)(?:\/.*)?$/i, '')
      .replace(/\/(?:redoc|openapi\.json|health|metrics|version|ping)\/?$/i, '')
      .replace(/\/+$/, '');
    return `${url.protocol}//${url.host}${path}`;
  } catch {
    return raw.trim();
  }
}

/**
 * null – во вставке нет ничего, кроме обычного ввода адреса: разбирать нечего, оставляем как есть.
 * Иначе – адрес (нормализованный) и ключ, если нашёлся.
 */
export function parseEngineAddress(raw: string): EngineAddress | null {
  const text = raw.trim();
  if (!text) return null;

  const urlMatch = text.match(URL_PATTERN)?.[0] ?? text.match(BARE_HOST_PATTERN)?.[1] ?? null;
  if (!urlMatch) return null;

  // Адрес из текста убираем, чтобы его кусок не приняли за ключ
  const rest = text.replace(urlMatch, ' ');
  const apiKey =
    urlMatch.match(QUERY_KEY_PATTERN)?.[1] ??
    KEY_PATTERNS.map((pattern) => rest.match(pattern)?.[1]).find(Boolean) ??
    null;

  return { url: normalizeEngineUrl(urlMatch), apiKey };
}
