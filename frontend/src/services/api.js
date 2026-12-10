const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const TOKEN_KEY = 'sr_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

/**
 * Calls the backend. Throws an Error with .status, .code and .fieldErrors when the request fails.
 * body: a plain object is sent as JSON; a FormData object is sent as a file upload (multipart).
 */
export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload;
  if (body instanceof FormData) {
    // Do not set Content-Type: the browser adds it together with the multipart boundary.
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: payload });
  } catch {
    throw new Error('Cannot reach the server. Check that the backend is running on port 5000.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || 'Something went wrong');
    err.status = res.status;
    err.code = data.code;
    err.fieldErrors = data.errors || {};
    throw err;
  }
  return data;
}

/** Every file, section, and reviewer endpoint in one place. The views never write URLs themselves. */
export const fileApi = {
  list: () => api('/files'),
  get: (id) => api(`/files/${id}`),
  upload(file) {
    const form = new FormData();
    form.append('file', file); // the backend reads the field named "file"
    return api('/files', { method: 'POST', body: form });
  },
  remove: (id) => api(`/files/${id}`, { method: 'DELETE' }),
  generate: (id) => api(`/files/${id}/generate`, { method: 'POST' }),
  reviewer: (id) => api(`/files/${id}/reviewer`),
  search: (id, term) => api(`/files/${id}/search?q=${encodeURIComponent(term)}`),
  saveSection: (sectionId, { heading, content }) =>
    api(`/sections/${sectionId}`, { method: 'PUT', body: { heading, content } }),
};
