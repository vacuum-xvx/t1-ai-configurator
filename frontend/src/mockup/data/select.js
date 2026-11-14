// Экран 1 «Подбор» — значения формы нагрузки по умолчанию
export const options = {
  models: [
    'Llama 3.3 70B Instruct',
    'Llama 3.1 8B Instruct',
    'Qwen2.5 72B Instruct',
    'Qwen3 30B-A3B',
  ],
  weights: ['BF16', 'FP8', 'INT8'],
  kv: ['16 бит', '8 бит'],
  gpus: ['Все из каталога'],
  platforms: ['Все из каталога'],
};

export const defaults = {
  model: 'Llama 3.3 70B Instruct',
  weights: 'BF16',
  kv: '16 бит',
  rps: 10,
  sessions: 100,
  sessionsPerCopy: 16,
  tokensIn: 2000,
  tokensOut: 500,
  ttft: 500,
  tpot: 50,
  rpsReserve: 20,
  horizon: 5,
  rackLimit: 8,
  nPlusOne: true,
  gpus: 'Все из каталога',
  platforms: 'Все из каталога',
  settingsVersion: 3,
};
