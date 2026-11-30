export const API_URL = "https://samwoo-warehouse-api.umayaris06.workers.dev";

// Calls the API and returns `data`, or throws an Error with the API's message.
export async function apiRequest(path, { method = "GET", body } = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error(`API memulangkan respons tidak sah (${response.status}).`);
  }

  if (!response.ok || result.success !== true) {
    throw new Error(result.error || `Permintaan gagal (${response.status}).`);
  }

  return result.data;
}
