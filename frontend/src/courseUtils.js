export const PAGE_SIZE = 12;
export const ALL = 'all';

export function categoryOf(course) {
  return typeof course?.category === 'string' && course.category.trim()
    ? course.category.trim()
    : 'Без категории';
}

export function uniqueValues(courses, key) {
  return [...new Set(courses.map((course) => course?.[key]).filter((value) => typeof value === 'string' && value.trim()))]
    .sort((a, b) => a.localeCompare(b, 'ru'));
}

export function filterCourses(courses, { search = '', category = ALL, university = ALL, language = ALL, sort = 'default' }) {
  const query = search.trim().toLocaleLowerCase('ru');
  const matches = courses.filter((course) => {
    if (category !== ALL && categoryOf(course) !== category) return false;
    if (university !== ALL && course.university !== university) return false;
    if (language !== ALL && course.language !== language) return false;
    if (!query) return true;
    const haystack = [course.title, course.category, course.university, course.directions]
      .filter(Boolean).join(' ').toLocaleLowerCase('ru');
    return haystack.includes(query);
  });

  if (sort === 'title') return [...matches].sort((a, b) => String(a.title).localeCompare(String(b.title), 'ru'));
  if (sort === 'university') return [...matches].sort((a, b) => String(a.university || '').localeCompare(String(b.university || ''), 'ru'));
  return matches;
}

export function hydrateRecommendations(recommendations, courses) {
  const lookup = new Map(courses.map((course) => [String(course.course_id), course]));
  return recommendations.map((item) => ({
    ...(lookup.get(String(item.course_id)) || {}),
    ...item,
  }));
}

export function courseText(text) {
  return String(text || '')
    .replace(/\|\|/g, '\n\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\r/g, '')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function parseRoute(hash) {
  const raw = String(hash || '').replace(/^#\/?/, '');
  if (raw === 'recommendations') return { page: 'recommendations', courseId: null };
  if (raw.startsWith('course/')) {
    const id = raw.slice('course/'.length);
    if (/^\d+$/.test(id)) return { page: 'course', courseId: id };
  }
  return { page: 'catalog', courseId: null };
}

export function pageCount(length, pageSize = PAGE_SIZE) {
  return Math.max(1, Math.ceil(length / pageSize));
}

export function visiblePages(current, total) {
  return [...new Set([1, current - 1, current, current + 1, total])]
    .filter((value) => value >= 1 && value <= total)
    .sort((a, b) => a - b);
}


// Сравниваем только идентификаторы курсов: оценки разных ML-моделей могут
// иметь разные шкалы и напрямую не сопоставимы.
export function commonCourseCount(first, second) {
  const firstIds = new Set((first || []).map(item => String(item.course_id)));
  return new Set((second || []).filter(item => firstIds.has(String(item.course_id)))
    .map(item => String(item.course_id))).size;
}
