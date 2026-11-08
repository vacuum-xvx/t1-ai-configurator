import models from '@/mocks/models.json';
import gpus from '@/mocks/gpus.json';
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
    throw new Error(`API Error: ${response.status} ${response.statusText}`);
  }

  return response.json();
}

export const api = {
  getGpus: () => request('/gpus'),
  calculate: (payload) =>
    request('/calculate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function getModels() {
  await delay(300);
  return models;
}

export async function getGpus() {
  await delay(300);
  return gpus;
}
