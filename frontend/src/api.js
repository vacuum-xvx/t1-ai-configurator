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
    } catch {
      console.error('Не удалось прочитать тело ошибки');
    }
    throw new Error(errorMessage);
  }

  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export const api = {
  getModels: () => request('/models'),
  getGpus: () => request('/gpus'),
  getConfigurations: () => request('/configurations'),
  getSettings: () => request('/settings'),
  calculate: (payload) =>
    request('/calculations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  rerunCalculation: (id) =>
    request(`/calculations/${id}/rerun`, {
      method: 'POST',
    }),
  importCsv: async (type, file) => {
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`${BASE_URL}/import/${type}`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      let errorMessage = `Ошибка сервера: ${response.status}`;
      try {
        const text = await response.text();
        if (text) {
          const errorData = JSON.parse(text);
          errorMessage = errorData.message || errorData.error || errorMessage;
        }
      } catch {
        console.error('Не удалось прочитать тело ошибки импорта');
      }
      throw new Error(errorMessage);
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

  getSettings: () => request('/settings'),
  getSettingsVersions: () => request('/settings/versions'),
  getSettingsVersion: (id) => request(`/settings/versions/${id}`),
  updateSettings: (payload) =>
    request('/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
