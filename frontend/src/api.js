const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

async function request(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      signal,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new Error(`Нет соединения с Backend (${API_BASE}). Проверь, что FastAPI запущен.`);
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(`Сервер вернул некорректный JSON (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    const detail = typeof data?.detail === 'string' ? data.detail : `HTTP ${response.status}`;
    throw new Error(`Не удалось выполнить запрос: ${detail}`);
  }
  return data;
}

export async function getCourses(signal) {
  const data = await request('/courses', { signal });
  if (!Array.isArray(data)) throw new Error('Неверный формат /courses: ожидался массив.');
  return data;
}

export async function getRecommendations(userId, signal) {
  const data = await request(`/recommendations?user_id=${encodeURIComponent(userId)}`, { signal });
  if (!Array.isArray(data)) throw new Error('Неверный формат /recommendations: ожидался массив.');
  return data;
}

export async function saveInteraction({ userId, courseId, weight }) {
  return request('/interactions', {
    method: 'POST',
    body: { user_id: userId, course_id: courseId, weight },
  });
}

export const apiBase = API_BASE;
