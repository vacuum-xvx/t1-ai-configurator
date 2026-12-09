// Короткое человеческое описание длинной ошибки стенда (Docker, SSH, vLLM, реестр образов).
// Полный текст никуда не пропадает – его показывает «Подробнее».

const RULES: [RegExp, string][] = [
  [
    /^(?:в заявке не указан hfId модели[.!]?|модель не разв[её]рнута на стенде[ \t]*:[ \t]*(?:none|null|undefined)?[.!]?)[ \t]*$/im,
    'У модели не указан ID на Hugging Face. Добавьте ID в каталоге и создайте заявку заново.',
  ],
  [
    /^модель не разв[её]рнута на (?:стенде|движке)(?:[ \t:.!]|$)/im,
    'Модель не развёрнута на стенде.',
  ],
  [
    /driver\/library version mismatch/i,
    'Драйвер NVIDIA не совпадает с библиотекой – перезагрузите сервер',
  ],
  [
    /nvidia-container-cli|could not select device driver.*gpu|no nvidia gpu|nvml error/i,
    'Docker не видит GPU (NVIDIA Container Toolkit)',
  ],
  [
    /cuda out of memory|outofmemoryerror|not enough (gpu )?memory|insufficient.*memory|kv cache.*(larger|exceed)/i,
    'Не хватило видеопамяти для модели',
  ],
  [/max_model_len|max model len/i, 'Контекст модели не помещается – уменьшите длину запроса'],
  [
    /(не удалось скачать образ|pull access denied|manifest unknown|failed to pull).*?(deadline exceeded|timeout|i\/o timeout)/is,
    'Реестр образов не ответил вовремя',
  ],
  [
    /pull access denied|unauthorized: |authentication required|denied: requested access/i,
    'Нет доступа к реестру образов',
  ],
  [
    /manifest unknown|not found: manifest|manifest for .* not found/i,
    'Образ с таким тегом не найден',
  ],
  [/не удалось скачать образ/i, 'Не удалось скачать образ движка'],
  [/no space left on device/i, 'Закончилось место на диске сервера'],
  [
    /gated repo|access to model .* is restricted|401 client error|403 client error/i,
    'Нет доступа к модели на Hugging Face (нужен токен)',
  ],
  [
    /repository not found|repo.* not found|is not a valid model identifier/i,
    'Модель не найдена на Hugging Face',
  ],
  [
    /engine core initialization failed|движок на стенде упал при запуске/i,
    'Движок упал при запуске',
  ],
  [
    /permission denied \(publickey|authentication failed|auth fail/i,
    'SSH отклонил логин, пароль или ключ',
  ],
  [
    /kex_exchange_identification|connection closed by remote host|connection reset by peer/i,
    'SSH-сервер закрыл соединение',
  ],
  [/connection refused/i, 'Сервер отказал в подключении – порт закрыт'],
  [
    /host key verification failed|remote host identification has changed/i,
    'Ключ сервера изменился – проверьте и закрепите заново',
  ],
  [
    /no route to host|network is unreachable|name or service not known|could not resolve/i,
    'Сервер недоступен по сети',
  ],
  [/timed out|timeout|deadline exceeded/i, 'Сервер не ответил вовремя'],
  [
    /docker: command not found|docker: not found|cannot connect to the docker daemon/i,
    'На сервере нет запущенного Docker',
  ],
];

export interface ErrorSummary {
  short: string;
  /** true – короткий текст отличается от полного, есть что раскрыть. */
  hasDetails: boolean;
}

const MAX_SHORT = 90;

export function summarizeError(raw: string): ErrorSummary {
  const text = raw.trim();
  for (const [pattern, short] of RULES) {
    if (pattern.test(text)) return { short, hasDetails: true };
  }
  // Неизвестная ошибка: первая фраза, не длиннее MAX_SHORT
  const first = text.split(/(?<=[.!?])\s|\n/)[0] ?? text;
  if (first.length <= MAX_SHORT && first.length === text.length) {
    return { short: text, hasDetails: false };
  }
  const cut = first.length > MAX_SHORT ? `${first.slice(0, MAX_SHORT).trimEnd()}…` : first;
  return { short: cut, hasDetails: true };
}
