export const API_URL = "https://samwoo-warehouse-api.umayaris06.workers.dev";

const TOKEN_KEY = "samwoo.session";
let token = readStoredToken();
let onUnauthorized = () => {};

function readStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getToken() {
  return token;
}

export function setToken(value) {
  token = value;
  try {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage unavailable (private mode): session lasts until the tab closes.
  }
}

export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

// Calls the API and returns `data`, or throws an Error with the API's message.
export async function apiRequest(path, { method = "GET", body } = {}) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Tidak dapat menyambung ke pelayan. Semak sambungan internet.");
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error(`API memulangkan respons tidak sah (${response.status}).`);
  }

  if (response.status === 401 && token && !path.startsWith("/api/auth/login")) {
    onUnauthorized();
  }

  if (!response.ok || result.success !== true) {
    const error = new Error(result.error || `Permintaan gagal (${response.status}).`);
    error.status = response.status;
    throw error;
  }

  return result.data;
}
