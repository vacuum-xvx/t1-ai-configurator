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
    let fieldErrors;
    let errorMessage = `Ошибка сервера: ${response.status}`;
    try {
      const text = await response.text();
      if (text) {
        const errorData = JSON.parse(text);
        errorMessage = errorData.message || errorData.error || errorMessage;
        fieldErrors = errorData.fieldErrors;
      }
    } catch {
      console.error('Не удалось прочитать тело ошибки');
    }
    throw Object.assign(new Error(errorMessage), { fieldErrors });
  }

  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export const api = {
  endPointType: (type) => {
    if (type === 'model') {
      return 'models';
    }

    if (type === 'gpu') {
      return 'gpus';
    }

    if (type === 'platform') {
      return 'platforms';
    }

    if (type === 'config') {
      return 'configurations';
    }

    return type;
  },
  getStandJobs: (signal) => request('/stand/jobs', { signal }),
  cancelStandJob: (id) => request('/stand/jobs/' + encodeURIComponent(id), { method: 'DELETE' }),
  createStandJob: (payload) =>
    request('/stand/jobs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getTests: () => request('/tests'),
  getTest: (id) => request('/tests/' + encodeURIComponent(id)),
  getModels: () => request('/models'),
  getGpus: () => request('/gpus'),
  getConfigurations: () => request('/configurations'),
  getPlatforms: () => request('/platforms'),
  getSettings: () => request('/settings'),
  getCalculation: (id, signal) => request('/calculations/' + encodeURIComponent(id), { signal }),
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
    return request(`/${api.endPointType(type)}`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateItem: (type, id, data) => {
    return request(`/${api.endPointType(type)}/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  deleteItem: (type, id) => {
    return request(`/${api.endPointType(type)}/${id}`, {
      method: 'DELETE',
    });
  },

  getSettingsVersions: () => request('/settings/versions'),
  getSettingsVersion: (id) => request(`/settings/versions/${id}`),
  updateSettings: (payload) =>
    request('/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
