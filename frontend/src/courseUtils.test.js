import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL, filterCourses, hydrateRecommendations, parseRoute, pageCount, courseText } from './courseUtils.js';

const courses = [
  { course_id: 1, title: 'Python для начинающих', category: 'Программирование', university: 'НИУ ВШЭ', language: 'ru' },
  { course_id: 2, title: 'Русский язык', category: null, university: 'СПбГУ', language: 'ru' },
  { course_id: 3, title: 'Data Science', category: 'Информатика', university: 'НИУ ВШЭ', language: 'en' },
];

test('filters titles, category, university and language', () => {
  assert.deepEqual(filterCourses(courses, { search: 'PYTHON', category: ALL, university: ALL, language: ALL }).map(x => x.course_id), [1]);
  assert.deepEqual(filterCourses(courses, { category: 'Информатика', university: 'НИУ ВШЭ', language: 'en' }).map(x => x.course_id), [3]);
  assert.deepEqual(filterCourses(courses, { category: 'Без категории' }).map(x => x.course_id), [2]);
});

test('joins recommendation scores with real course metadata', () => {
  const result = hydrateRecommendations([{ course_id: 1, title: 'Python', category: 'Программирование', score: 0.76 }], courses);
  assert.equal(result[0].university, 'НИУ ВШЭ');
  assert.equal(result[0].score, 0.76);
});

test('parses navigation routes', () => {
  assert.deepEqual(parseRoute('#/course/15'), { page: 'course', courseId: '15' });
  assert.equal(parseRoute('#/recommendations').page, 'recommendations');
  assert.equal(parseRoute('#/invalid').page, 'catalog');
});

test('paginates and formats descriptions', () => {
  assert.equal(pageCount(1189), 100);
  assert.equal(courseText('Часть 1||Часть 2 &nbsp;'), 'Часть 1\n\nЧасть 2');
});

import { commonCourseCount } from './courseUtils.js';

test('counts common recommendations by course ID, not by model score', () => {
  assert.equal(commonCourseCount([{ course_id: 1 }, { course_id: 2 }], [{ course_id: '2' }, { course_id: 7 }]), 1);
  assert.equal(commonCourseCount([], [{ course_id: 1 }]), 0);
  assert.equal(commonCourseCount([{ course_id: 1 }], [{ course_id: 1 }, { course_id: 1 }]), 1);
});
