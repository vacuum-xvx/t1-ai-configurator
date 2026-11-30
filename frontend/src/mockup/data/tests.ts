// Экран 4 «Тесты» — каталог тестов, заявки и карточка теста № 27
export const filters = {
  models: ['Все модели', 'Llama 3.3 70B', 'Llama 3.1 70B', 'Llama 3.1 8B', 'Qwen3 30B-A3B (MoE)'],
  gpus: ['Все GPU', 'H100 SXM', 'H200', 'MetaX C500'],
  sources: ['Все источники', 'Открытый источник', 'Симулятор'],
  runtimes: ['Все рантаймы', 'vLLM 0.11', 'llm-d-inference-sim 0.9.0'],
  periods: ['За всё время', 'За месяц', 'За неделю'],
};

// source: 'open' — открытый источник, 'sim' — симулятор
export const catalog = [
  {
    id: 1,
    model: 'Llama 3.3 70B',
    gpu: '4 карты H100 SXM',
    tp: 4,
    runtime: 'vLLM 0.11',
    precision: 'BF16',
    tokens: '2000 → 500',
    s: 16,
    ttft: 112,
    tpot: 18,
    throughput: 880,
    rps: 1.8,
    source: 'open',
    date: '10.2026',
  },
  {
    id: 2,
    model: 'Llama 3.1 70B',
    gpu: '2 карты H200',
    tp: 2,
    runtime: 'vLLM 0.11',
    precision: 'BF16',
    tokens: '2048 → 512',
    s: 16,
    ttft: 205,
    tpot: 23,
    throughput: 690,
    rps: 1.3,
    source: 'open',
    date: '09.2026',
  },
  {
    id: 3,
    model: 'Llama 3.1 8B',
    gpu: '1 карта H100 SXM',
    tp: 1,
    runtime: 'vLLM 0.11',
    precision: 'BF16',
    tokens: '1024 → 256',
    s: 32,
    ttft: 41,
    tpot: 9,
    throughput: 3500,
    rps: 12.9,
    source: 'open',
    date: '09.2026',
  },
  {
    id: 4,
    model: 'Qwen3 30B-A3B (MoE)',
    gpu: '1 карта H200',
    tp: 1,
    runtime: 'vLLM 0.11',
    precision: 'FP8',
    tokens: '2000 → 500',
    s: 32,
    ttft: 96,
    tpot: 11,
    throughput: 2900,
    rps: 5.6,
    source: 'open',
    date: '10.2026',
  },
  {
    id: 27,
    model: 'Llama 3.3 70B',
    gpu: '4 карты MetaX C500',
    tp: 4,
    runtime: 'llm-d-inference-sim 0.9.0',
    precision: 'BF16',
    tokens: '2000 → 500',
    s: 16,
    ttft: 380,
    tpot: 32,
    throughput: 500,
    rps: 1.0,
    source: 'sim',
    date: '25.11.2026',
    link: 'tests/27',
  },
];

// target — модель и сборка: по нему ищем «похожую» заявку, чтобы не создавать вторую.
// Нагрузку в заявках взял из параметров тестов каталога (в задании её значений нет)
export interface MockRequest {
  id: number;
  target: string;
  load: string;
  status: import('../components/Badges').RequestStatus;
  created: string;
  author: string;
  action?: string;
  link?: string;
  note?: string;
  watch?: boolean;
}

export const requests: MockRequest[] = [
  {
    id: 14,
    target: 'Llama 3.3 70B · 4 карты MetaX C500',
    load: '2000 → 500 ток. · 16 одновременно',
    status: 'running',
    created: '25.11 10:42',
    author: 'Никита',
  },
  {
    id: 13,
    target: 'Qwen3 30B-A3B · 1 карта H200',
    load: '2000 → 500 ток. · 32 одновременно',
    status: 'queued',
    created: '25.11 10:44',
    author: 'Лиза',
    action: 'cancel',
  },
  {
    id: 12,
    target: 'Llama 3.3 70B · 4 карты MetaX C500',
    load: '2000 → 500 ток. · 16 одновременно',
    status: 'done',
    created: '25.11 10:31',
    author: 'Лиза',
    action: 'open',
    link: 'tests/27',
  },
  {
    id: 11,
    target: 'Llama 3.1 8B · 1 карта H100 SXM',
    load: '1024 → 256 ток. · 32 одновременно',
    status: 'error',
    note: 'таймаут 15 мин',
    created: '25.11 09:58',
    author: 'Лиза',
  },
];

export const testCard = {
  id: 27,
  title: 'Llama 3.3 70B · 4 карты MetaX C500',
  params: [
    ['Рантайм', 'llm-d-inference-sim v0.9.0'],
    ['Точность', 'BF16 / KV 16 бит'],
    ['Запрос', '2000 ток.'],
    ['Ответ', '500 ток.'],
    ['Одновременно', '16 запросов'],
    ['Запросов', '200'],
    ['Прогрев', '16'],
    ['Ошибок', '0'],
    ['Throughput', '500 ток/с'],
    ['RPS', '1,0'],
  ],
  // Симулятор не считает задержки сам — показываем, с какими настройками он запущен
  simConfig: 'TTFT 350 мс, ITL 30 мс, ×1,1 под нагрузкой',
  source: 'заявка № 12 со стенда',
  percentiles: [
    { metric: 'TTFT', p50: '352', p90: '371', p99: '380', unit: 'мс' },
    { metric: 'TPOT', p50: '30', p90: '31', p99: '32', unit: 'мс' },
    { metric: 'ITL', p50: '30', p90: '32', p99: '33', unit: 'мс' },
    { metric: 'E2E', p50: '15,6', p90: '16,0', p99: '16,4', unit: 'с' },
  ],
  command:
    'vllm bench serve --backend openai --base-url http://llm-d-sim:8000 --model meta-llama/Llama-3.3-70B-Instruct --dataset-name random --random-input-len 2000 --random-output-len 500 --max-concurrency 16 --num-prompts 200 --num-warmups 16 --percentile-metrics ttft,tpot,itl,e2el --metric-percentiles 50,90,99',
};
