const API_BASE = (import.meta.env?.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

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
    const error = new Error(`Не удалось выполнить запрос: ${detail}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function getCourses(signal) {
  const data = await request('/courses', { signal });
  if (!Array.isArray(data)) throw new Error('Неверный формат /courses: ожидался массив.');
  return data;
}

export const ALGORITHMS = [
  { id: 'content', name: 'По содержанию', description: 'Анализ описаний курсов и твоих интересов. Доступен и новым пользователям.' },
  { id: 'svd', name: 'SVD', description: 'Находит закономерности в действиях разных пользователей. Требует общей истории интересов.' },
  { id: 'hybrid', name: 'Гибридный', description: 'Совмещает признаки курсов и коллаборативную модель. Требует истории для SVD.' },
];

export function recommendationsPath(userId, algorithm = 'content') {
  if (!ALGORITHMS.some(item => item.id === algorithm)) {
    throw new Error('Неизвестный алгоритм рекомендаций.');
  }
  return `/recommendations?${new URLSearchParams({ user_id: String(userId), algorithm }).toString()}`;
}

export async function getRecommendations(userId, signal, algorithm = 'content') {
  const data = await request(recommendationsPath(userId, algorithm), { signal });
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
