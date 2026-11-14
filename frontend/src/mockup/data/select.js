// Экран 1 «Новый подбор» — значения формы по умолчанию.
// Батч S по умолчанию «авто»: инженер обычно его не знает, сервис подбирает сам.
export const models = [
  { name: 'Llama 3.3 70B Instruct', context: 128000 },
  { name: 'Llama 3.1 8B Instruct', context: 128000 },
  { name: 'Qwen2.5 72B Instruct', context: 32768 },
  { name: 'Qwen3 30B-A3B', context: 32768 },
];

export const options = {
  gpus: ['Любые из каталога', 'H200 141 ГБ', 'H100 80 ГБ SXM', 'MetaX C500 64 ГБ'],
  platforms: ['Любые из каталога', 'HGX 8 × SXM', 'Сервер 8 × PCIe', 'Сервер 8 × C500'],
};

export const defaults = {
  model: 'Llama 3.3 70B Instruct',
  weights: '16',
  rps: 10,
  sessions: 100,
  tokensIn: 2000,
  tokensOut: 500,
  ttft: 500,
  tpot: 50,
  batch: 'auto',
  batchValue: 16,
  kvFp8: false,
  rpsMargin: 20,
  reserve: true,
  rackLimit: 8,
  gpu: 'Любые из каталога',
  platform: 'Любые из каталога',
  settingsVersion: 3,
};
