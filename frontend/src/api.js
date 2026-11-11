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
    let errorMessage = `Ошибка сервера: ${response.status}`;
    try {
      const text = await response.text();
      if (text) {
        const errorData = JSON.parse(text);
        errorMessage = errorData.message || errorData.error || errorMessage;
      }
    } catch (e) {
      // Игнорируем ошибки парсинга
    }
    throw new Error(errorMessage);
  }

  // Безопасное чтение тела ответа (чтобы не падать на пустых ответах при DELETE)
  const text = await response.text();
  return text ? JSON.parse(text) : null;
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

  createItem: (type, data) => {
    const endpoint = type === 'model' ? 'models' : type === 'gpu' ? 'gpus' : 'configurations';
    return request(`/${endpoint}`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateItem: (type, id, data) => {
    const endpoint = type === 'model' ? 'models' : type === 'gpu' ? 'gpus' : 'configurations';
    return request(`/${endpoint}/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  deleteItem: (type, id) => {
    const endpoint = type === 'model' ? 'models' : type === 'gpu' ? 'gpus' : 'configurations';
    return request(`/${endpoint}/${id}`, {
      method: 'DELETE',
    });
  },
};
