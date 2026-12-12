export class ApiError extends Error {
  constructor(message, status, payload = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

async function request(path, { method = 'GET', body } = {}) {
  let response;

  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      'Нет связи с сервером. Проверьте, что приложение запущено.',
      0,
    );
  }

  if (response.status === 204) return null;

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    throw new ApiError(
      data?.error || `Ошибка запроса (${response.status})`,
      response.status,
      data,
    );
  }

  return data;
}

export const api = {
  health: () => request('/api/health'),
  getDemo: () => request('/api/demo'),

  getMaterials: () => request('/api/materials'),
  addMaterial: (payload) => request('/api/materials', { method: 'POST', body: payload }),
  updateMaterial: (id, payload) =>
    request(`/api/materials/${id}`, { method: 'PUT', body: payload }),
  deleteMaterial: (id) =>
    request(`/api/materials/${id}`, { method: 'DELETE' }),

  getProducts: () => request('/api/products'),
  addProduct: (payload) => request('/api/products', { method: 'POST', body: payload }),
  deleteProduct: (id) => request(`/api/products/${id}`, { method: 'DELETE' }),

  getCalculations: (params = {}) => {
    const options = typeof params === 'number' ? { limit: params } : params;
    const search = new URLSearchParams();

    if (options.limit != null) search.set('limit', String(options.limit));
    if (options.offset != null) search.set('offset', String(options.offset));
    if (options.q) search.set('q', options.q);
    if (options.dateFrom) search.set('dateFrom', options.dateFrom);
    if (options.dateTo) search.set('dateTo', options.dateTo);
    if (options.onlyLoss) search.set('onlyLoss', '1');

    const query = search.toString();
    return request(`/api/calculations${query ? `?${query}` : ''}`);
  },
  saveCalculation: (payload) =>
    request('/api/calculations', { method: 'POST', body: payload }),
  deleteCalculation: (id) =>
    request(`/api/calculations/${id}`, { method: 'DELETE' }),
  clearCalculations: () => request('/api/calculations', { method: 'DELETE' }),
};
