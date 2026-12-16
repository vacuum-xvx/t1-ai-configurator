# Стенд

Открывается только из-под VPN Т1.

| Окружение | Сайт | API (Swagger) |
|---|---|---|
| prod | https://it-camp-5 | https://it-camp-5/api/docs |
| dev | https://dev.it-camp-5 | https://dev.it-camp-5/api/docs |

## 1. Имена стенда

DNS для стенда нет, имена прописываем вручную, один раз.

**Linux, macOS:**
```bash
echo '10.10.144.105 it-camp-5 dev.it-camp-5' | sudo tee -a /etc/hosts
```

**Windows:** Блокнот → «Запуск от имени администратора» → открыть
`C:\Windows\System32\drivers\etc\hosts` → добавить в конец строку
`10.10.144.105 it-camp-5 dev.it-camp-5` → сохранить.

## 2. Наш корневой сертификат

Без него браузер покажет «Подключение не защищено». Файл — [`root-ca.crt`](root-ca.crt).
Это публичный сертификат, не секрет: им можно только проверять подписи.

- **Windows (Chrome, Edge):** двойной клик по файлу → «Установить сертификат» →
  «Локальный компьютер» → «Поместить все сертификаты в следующее хранилище» →
  «Доверенные корневые центры сертификации».
- **macOS (Chrome, Safari):** двойной клик → связка ключей «Система» →
  открыть сертификат → «Доверие» → «Всегда доверять».
- **Linux, Chrome:** `chrome://certificate-manager` → «Установленные вами» →
  «Доверенные сертификаты» → «Импорт».
- **Firefox (любая ОС):** Настройки → «Приватность и защита» → «Сертификаты» →
  «Просмотр сертификатов» → «Центры сертификации» → «Импортировать» →
  отметить «Доверять при идентификации веб-сайтов».

Перезапустите браузер и откройте https://it-camp-5 — замок без предупреждений.

Проверка из терминала:
```bash
curl --cacert docs/root-ca.crt -I https://it-camp-5/
```
Ответ `HTTP/2 200` — всё в порядке.

## 3. Симулятор vLLM

В namespace `stand` два экземпляра [llm-d-inference-sim](https://github.com/llm-d/llm-d-inference-sim) v1.2.0.
Отвечают как vLLM (OpenAI API) с заданными задержками, без GPU и модели. Реальную скорость не меряют.
Манифест — [`deploy/stand/sim.yaml`](../deploy/stand/sim.yaml), образ берётся с ghcr.io по дайджесту.

| Service | Модель (`model` в запросе) |
|---|---|
| `http://sim-llama-8b.stand:8000` | `meta-llama/Llama-3.1-8B-Instruct` |
| `http://sim-qwen3-30b.stand:8000` | `Qwen/Qwen3-30B-A3B` |

Эндпоинты: `/v1/models`, `/v1/chat/completions`, `/metrics`, `/health/ready`.
Снаружи кластера сервисы не видны. Проверка с ВМ:
```bash
sudo kubectl -n stand port-forward svc/sim-llama-8b 8000:8000 >/dev/null &
sleep 2
curl -s localhost:8000/v1/models
kill %%
```

### Задержки

Одна H100 SXM, BF16 (b_w = 2 байта), TP = 1, S = 1.
F = 989 TFLOPS (BF16 без разреженности), B = 3,35 ТБ/с.

| | Llama 3.1 8B | Qwen3-30B-A3B |
|---|---|---|
| N_акт | 8,03 млрд | 3,3 млрд (MoE, всего 30,5) |
| prefill-time-per-token = 2·N_акт/F | 2·8,03e9 / 989e12 ≈ 16 µs | 2·3,3e9 / 989e12 ≈ 6,7 µs |
| inter-token-latency = N_акт·b_w/B | 8,03e9·2 / 3,35e12 ≈ 4,8 ms | 3,3e9·2 / 3,35e12 ≈ 2,0 ms |

Как симулятор считает время (`latency-calculator: per-token`):
- TTFT = prefill-overhead + токенов_в_запросе × prefill-time-per-token;
- ответ = TTFT + (токенов_в_ответе − 1) × inter-token-latency.

Пример: запрос 1 000 токенов к Llama → TTFT = 20 ms + 1 000 × 16 µs = 36 ms.

Допущения (формул для них нет):
- prefill-overhead = 20 ms;
- time-factor-under-load = 2.0: при 64 одновременных запросах задержки растут до ×2;
- разброс (std-dev) = 10 % от среднего, допуск симулятора — до 30 %.

Прочие настройки: max-model-len = 40 960, max-num-seqs = 64.

**Длина ответа случайная** (режим `random`, не больше `max_tokens`), бывает и 1 токен.
Проверять нужно время на токен, а не время всего ответа: в `usage.completion_tokens`
ответа — сколько токенов сгенерировано, в `/metrics` — гистограммы
`vllm:time_to_first_token_seconds` и `vllm:inter_token_latency_seconds`.

Проверено 14.11 на стенде: Qwen, 26 токенов → 0,09 с (по формуле 20 + 26 × 2 = 72 ms
плюс туннель); Llama, 200 токенов → 1,09 с (по формуле ≈ 0,98 с).

Источники: H100 SXM — [NVIDIA H100 datasheet](https://www.nvidia.com/en-us/data-center/h100/);
N_акт Qwen3-30B-A3B — [карточка модели](https://huggingface.co/Qwen/Qwen3-30B-A3B).

## 4. Как сервис гоняет тесты

Агента на стендах нет. Тесты гоняет воркер (`benchmark-worker` из Helm-чарта): он сам ходит к стенду
по адресу движка или по SSH и отдаёт результат бэкенду. Симуляторы из раздела 3 подключаются в разделе
«Стенды» как обычный стенд по адресу движка, например `http://sim-qwen3-30b.stand:8000`.
