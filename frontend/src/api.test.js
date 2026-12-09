import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendationsPath, getRecommendations, ALGORITHMS } from './api.js';

test('all three algorithms construct real supported API requests', () => {
  assert.deepEqual(ALGORITHMS.map(option => option.id), ['content', 'svd', 'hybrid']);
  assert.equal(recommendationsPath(7, 'svd'), '/recommendations?user_id=7&algorithm=svd');
  assert.throws(() => recommendationsPath(1, 'unknown'), /Неизвестный алгоритм/);
});

test('request sends selected model and returns recommendations', async () => {
  const originalFetch = globalThis.fetch;
  let requested = '';
  globalThis.fetch = async (url) => {
    requested = url;
    return { ok: true, status: 200, json: async () => [{ course_id: 1, title: 'Курс' }] };
  };
  try {
    const courses = await getRecommendations(8, undefined, 'hybrid');
    assert.match(requested, /user_id=8&algorithm=hybrid/);
    assert.equal(courses[0].course_id, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('HTTP 409 is preserved so UI can explain missing SVD history', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 409, json: async () => ({ detail: 'Недостаточно пользователей для SVD' }) });
  try {
    await assert.rejects(() => getRecommendations(1, undefined, 'svd'), error => error.status === 409 && /Недостаточно пользователей/.test(error.message));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
