const BASE_URL = '/api';

/**
 * Универсальная обёртка для fetch
 * @param {string} endpoint - путь (например, '/models')
 * @param {object} options - настройки fetch (method, body, headers)
 */
async function request(endpoint, options = {}) {
  const response = await fetch(`${BASE_URL}${endpoint}`, {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => null);
    console.error('Детали ошибки от бэкенда:', errorData);
    throw new Error(`Ошибка сервера: ${response.status}`);
  }
  return response.json();
}

export const api = {
  getModels: () => request('/models'),
  getGpus: () => request('/gpus'),
  getConfigurations: () => request('/configurations'),
  calculate: (payload) =>
    request('/calculate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  importCsv: async (type, file) => {
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`${BASE_URL}/import/${type}`, {
      method: 'POST',
      body: formData, 
    });

    if (!response.ok) {
      throw new Error(`Ошибка импорта: ${response.status}`);
    }
    return response.json();
  },
};
