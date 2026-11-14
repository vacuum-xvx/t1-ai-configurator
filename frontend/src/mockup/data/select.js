// Экран 1 «Новый подбор» — значения формы по умолчанию.
// Батч S по умолчанию «авто»: инженер обычно его не знает, сервис подбирает сам.
// Поля ручного ввода модели (Ф2.2): обозначение, подпись, пример
export const manualFields = [
  ['n', 'Параметров N', 'млрд', 70.6],
  ['nAct', 'Активных N_акт', 'млрд', 70.6],
  ['layers', 'Слоёв L', '', 80],
  ['kvHeads', 'KV-голов H_kv', '', 8],
  ['headDim', 'Размер головы d', '', 128],
  ['context', 'Макс. контекст', 'ток.', 128000],
];

export const models = [
  { name: 'Llama 3.3 70B Instruct', context: 128000 },
  { name: 'Llama 3.1 8B Instruct', context: 128000 },
  { name: 'Qwen2.5 72B Instruct', context: 32768 },
  { name: 'Qwen3 30B-A3B', context: 32768 },
];

// Точность весов и KV-кэша: как на сайте (CalculatePage) + INT4 (AWQ / GPTQ) из плана спринта 2.
// gb — сколько весит Llama 3.3 70B в этой точности, чтобы инженер видел выигрыш сразу в списке
export const precisions = [
  { id: 'bf16', label: 'BF16 / FP16', gb: 141 },
  { id: 'fp8', label: 'FP8', gb: 71 },
  { id: 'int8', label: 'INT8', gb: 71 },
  { id: 'int4', label: 'INT4 (AWQ, GPTQ)', gb: 38 },
  { id: 'fp4', label: 'FP4 (NVFP4)', gb: 38 },
];

export const kvPrecisions = [
  ['16', '16 бит'],
  ['fp8', 'FP8'],
  ['int8', 'INT8'],
];

export const options = {
  gpus: ['Любые из каталога', 'H200 141 ГБ', 'H100 80 ГБ SXM', 'MetaX C500 64 ГБ'],
  platforms: [
    'Любые из каталога',
    'HGX, 8 карт SXM',
    'PCIe-сервер, 8 карт',
    'MetaX-сервер, 8 карт',
  ],
};

export const defaults = {
  model: 'Llama 3.3 70B Instruct',
  weights: 'bf16',
  kv: '16',
  rps: 10,
  sessions: 100,
  tokensIn: 2000,
  tokensOut: 500,
  ttft: 500,
  tpot: 50,
  batch: 'auto',
  batchValue: 16,
  rpsMargin: 20,
  reserve: true,
  rackLimit: 8,
  gpu: 'Любые из каталога',
  platform: 'Любые из каталога',
  settingsVersion: 3,
};
