import React, { useEffect, useMemo, useState } from 'react';
import { ALGORITHMS, apiBase, getCourses, getRecommendations, saveInteraction } from './api.js';
import {
  ALL, PAGE_SIZE, categoryOf, courseText, filterCourses,
  commonCourseCount, hydrateRecommendations, pageCount, parseRoute, uniqueValues, visiblePages,
} from './courseUtils.js';

const themes = ['violet', 'blue', 'peach', 'mint', 'pink', 'amber'];
const languageLabels = { ru: 'Русский', en: 'English' };

function cleanId(value) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function Icon({ name, size = 20 }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
    sparkles: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 17 .7 1.3L21 19l-1.3.7L19 21l-.7-1.3L17 19l1.3-.7L19 17Z"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4"/></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
    back: <><path d="m14 6-6 6 6 6"/></>,
    book: <><path d="M4 5.5C4 4.7 4.7 4 5.5 4H11c1.7 0 2.7.7 3 2 0-1.3 1.3-2 3-2h1.5c.8 0 1.5.7 1.5 1.5v13c0 .8-.7 1.5-1.5 1.5H17c-1.7 0-3 .8-3 2-0-1.2-1.3-2-3-2H5.5c-.8 0-1.5-.7-1.5-1.5v-13ZM14 6v14"/></>,
    check: <><path d="m5 12 4 4L19 6"/></>,
    heart: <><path d="M20.5 8.5c0 5-8.5 10.5-8.5 10.5S3.5 13.5 3.5 8.5a4.7 4.7 0 0 1 8.5-2.8 4.7 4.7 0 0 1 8.5 2.8Z"/></>,
    university: <><path d="m3 9 9-5 9 5-9 5-9-5Z"/><path d="M6 11v7m4-5v5m4-5v5m4-7v7M4 20h16"/></>,
    globe: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 9a7 7 0 0 1 12-2l2 5M4 12l2 5a7 7 0 0 0 12-2"/></>,
    close: <><path d="M6 6l12 12M18 6 6 18"/></>,
  };
  return <svg {...common}>{paths[name] || paths.book}</svg>;
}

function Art({ courseId, compact = false }) {
  const number = Number(courseId) || 0;
  const theme = themes[((number % themes.length) + themes.length) % themes.length];
  return <div className={`course-art ${theme} ${compact ? 'compact' : ''}`} aria-hidden="true">
    <div className="art-ring art-ring-a"/><div className="art-ring art-ring-b"/>
    <div className="art-core"><Icon name="book" size={compact ? 36 : 52}/></div>
    <span className="art-label">EDUMATH / LEARN</span>
  </div>;
}

function CourseCard({ course, onOpen, isRecommended = false }) {
  const preview = courseText(course.description);
  const hasScore = Number.isFinite(Number(course.score)) && course.score != null;
  return <article className="course-card">
    <Art courseId={course.course_id}/>
    <div className="course-content">
      <div className="card-top"><span className="category-chip" title={categoryOf(course)}>{categoryOf(course)}</span>{isRecommended && <span className="rec-tag"><Icon name="sparkles" size={14}/> Для вас</span>}</div>
      <h3>{course.title || 'Курс без названия'}</h3>
      <p className="card-description">{preview || 'Описание курса пока отсутствует.'}</p>
      <div className="card-meta"><span><Icon name="university" size={14}/>{course.university || 'Университет не указан'}</span><span>{languageLabels[course.language] || course.language || 'Язык не указан'}</span></div>
      <div className="card-actions"><button className="text-button" onClick={() => onOpen(course.course_id)}>Подробнее <Icon name="arrow" size={16}/></button>{hasScore && isRecommended && <span className="model-score" title="Внутренняя оценка ML-модели, не процент вероятности">ML: {Number(course.score).toFixed(3)}</span>}</div>
    </div>
  </article>;
}

function EmptyState({ title, description, onReset, actionLabel = 'Сбросить фильтры' }) {
  return <div className="empty-state"><div className="empty-icon"><Icon name="search" size={26}/></div><h3>{title}</h3><p>{description}</p>{onReset && <button className="outline-button" onClick={onReset}>{actionLabel}</button>}</div>;
}

function CourseDetail({ course, userId, onBack, onSave, status }) {
  if (!course) return <EmptyState title="Курс не найден" description="Возможно, он ещё не загружен или отсутствует в каталоге." onReset={onBack} actionLabel="Вернуться в каталог"/>;
  const description = courseText(course.description);
  const directions = String(course.directions || '').split(';').map(x => x.trim()).filter(Boolean);
  const saving = status?.state === 'saving';
  return <div className="detail-view">
    <button className="back-button" onClick={onBack}><Icon name="back" size={17}/> Назад к курсам</button>
    <div className="detail-layout">
      <section className="detail-main">
        <Art courseId={course.course_id} compact/>
        <div className="detail-body"><span className="eyebrow dark">ОБРАЗОВАТЕЛЬНЫЙ МАТЕРИАЛ</span><h1>{course.title}</h1><span className="category-chip large">{categoryOf(course)}</span>
          <h2>О курсе</h2><p className="full-description">{description || 'Подробное описание пока отсутствует.'}</p>
          {directions.length > 0 && <><h2>Направления подготовки</h2><div className="tags">{directions.map(dir => <span className="direction-tag" key={dir}>{dir}</span>)}</div></>}
        </div>
      </section>
      <aside className="detail-aside"><h3>Информация</h3><div className="detail-info"><Icon name="university"/><div><small>Университет</small><strong>{course.university || 'Не указан'}</strong></div></div><div className="detail-info"><Icon name="globe"/><div><small>Язык обучения</small><strong>{languageLabels[course.language] || course.language || 'Не указан'}</strong></div></div><div className="detail-info"><Icon name="book"/><div><small>ID курса</small><strong>#{course.course_id}</strong></div></div>
        <div className="feedback-block"><h3>Тебе интересен этот курс?</h3><p>Отметь уровень интереса. Мы сохраним его для пользователя #{userId} и учтём в будущих рекомендациях.</p><div className="feedback-buttons"><button type="button" className="outline-button" disabled={saving} onClick={() => onSave(course.course_id, 0.5)}><Icon name="heart" size={16}/> Интересно</button><button type="button" className="violet-button" disabled={saving} onClick={() => onSave(course.course_id, 1.0)}><Icon name="sparkles" size={16}/> Очень интересно</button></div>
        {status?.state === 'saved' && <p className="save-message success" role="status"><Icon name="check" size={17}/> Сохранено (вес {status.weight}). Рекомендации обновятся.</p>}
        {status?.state === 'error' && <p className="save-message error" role="alert">{status.message}</p>}
        {saving && <p className="save-message" role="status">Сохраняем...</p>}
        </div>
      </aside>
    </div>
  </div>;
}

export default function App() {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  const [backPage, setBackPage] = useState('catalog');
  const [courses, setCourses] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [recommendationsLoading, setRecommendationsLoading] = useState(false);
  const [coursesError, setCoursesError] = useState('');
  const [recommendationsError, setRecommendationsError] = useState('');
  const [recommendationsErrorStatus, setRecommendationsErrorStatus] = useState(null);
  const [algorithm, setAlgorithm] = useState('content');
  const [showComparison, setShowComparison] = useState(false);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonData, setComparisonData] = useState(null);
  const [userIdInput, setUserIdInput] = useState('1');
  const [activeUserId, setActiveUserId] = useState(1);
  const [userError, setUserError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(ALL);
  const [university, setUniversity] = useState(ALL);
  const [language, setLanguage] = useState(ALL);
  const [sort, setSort] = useState('default');
  const [page, setPage] = useState(1);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [recommendVersion, setRecommendVersion] = useState(0);
  const [saveStates, setSaveStates] = useState({});

  useEffect(() => {
    const onHashChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (pageName, courseId) => {
    if (pageName === 'course') {
      setBackPage(route.page === 'recommendations' ? 'recommendations' : 'catalog');
      window.location.hash = `/course/${courseId}`;
    } else {
      window.location.hash = pageName === 'recommendations' ? '/recommendations' : '/catalog';
      setRoute(parseRoute(window.location.hash));
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  useEffect(() => {
    const controller = new AbortController();
    setCoursesLoading(true);
    setCoursesError('');
    getCourses(controller.signal)
      .then(setCourses)
      .catch(error => { if (error.name !== 'AbortError') setCoursesError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setCoursesLoading(false); });
    return () => controller.abort();
  }, [refreshVersion]);

  useEffect(() => {
    if (route.page !== 'recommendations') return;
    const controller = new AbortController();
    setRecommendationsLoading(true);
    setRecommendationsError('');
    setRecommendationsErrorStatus(null);
    getRecommendations(activeUserId, controller.signal, algorithm)
      .then(setRecommendations)
      .catch(error => {
        if (error.name !== 'AbortError') {
          setRecommendationsError(error.message);
          setRecommendationsErrorStatus(error.status || null);
        }
      })
      .finally(() => { if (!controller.signal.aborted) setRecommendationsLoading(false); });
    return () => controller.abort();
  }, [route.page, activeUserId, algorithm, recommendVersion]);

  // Сравнение запускается только по желанию пользователя и использует живой API.
  useEffect(() => {
    if (route.page !== 'recommendations' || !showComparison) return;
    const controller = new AbortController();
    setComparisonLoading(true);
    setComparisonData(null);

    Promise.all(ALGORITHMS.map(async option => {
      try {
        const items = await getRecommendations(activeUserId, controller.signal, option.id);
        return [option.id, { state: 'ready', items }];
      } catch (error) {
        return [option.id, { state: 'error', status: error.status, message: error.message }];
      }
    })).then(entries => {
      if (!controller.signal.aborted) setComparisonData(Object.fromEntries(entries));
    }).finally(() => {
      if (!controller.signal.aborted) setComparisonLoading(false);
    });
    return () => controller.abort();
  }, [route.page, showComparison, activeUserId, recommendVersion]);

  const categories = useMemo(() => uniqueValues(courses, 'category'), [courses]);
  const universities = useMemo(() => uniqueValues(courses, 'university'), [courses]);
  const languages = useMemo(() => uniqueValues(courses, 'language'), [courses]);
  const filtered = useMemo(() => filterCourses(courses, { search, category, university, language, sort }), [courses, search, category, university, language, sort]);
  const totalPages = pageCount(filtered.length);
  const pageItems = useMemo(() => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [filtered, page]);
  const recommendationsFull = useMemo(() => hydrateRecommendations(recommendations, courses), [recommendations, courses]);
  const courseById = useMemo(() => new Map(courses.map(c => [String(c.course_id), c])), [courses]);
  const selectedCourse = route.page === 'course' ? courseById.get(String(route.courseId)) : undefined;
  const courseStatus = selectedCourse ? saveStates[`${activeUserId}:${selectedCourse.course_id}`] : null;

  const changeFilter = (setter) => (value) => { setter(value); setPage(1); };
  const clearFilters = () => { setSearch(''); setCategory(ALL); setUniversity(ALL); setLanguage(ALL); setSort('default'); setPage(1); };
  const applyUser = (event) => {
    event.preventDefault();
    const parsed = cleanId(userIdInput);
    if (!parsed) { setUserError('Укажи положительный целый ID пользователя.'); return; }
    setUserError('');
    setActiveUserId(parsed);
    setRecommendVersion(x => x + 1);
  };
  const onSave = async (courseId, weight) => {
    const key = `${activeUserId}:${courseId}`;
    setSaveStates(old => ({ ...old, [key]: { state: 'saving' } }));
    try {
      await saveInteraction({ userId: activeUserId, courseId: Number(courseId), weight });
      setSaveStates(old => ({ ...old, [key]: { state: 'saved', weight } }));
      setRecommendVersion(x => x + 1);
    } catch (error) {
      setSaveStates(old => ({ ...old, [key]: { state: 'error', message: error.message } }));
    }
  };

  const isCatalog = route.page === 'catalog';
  const isRec = route.page === 'recommendations';
  const waiting = isCatalog ? coursesLoading : recommendationsLoading;
  const error = isCatalog ? coursesError : recommendationsError;

  return <div className="layout">
    <aside className="sidebar">
      <button className="brand" onClick={() => navigate('catalog')} aria-label="EduMath — каталог"><span className="brand-symbol">✳</span><span>Edu<span className="brand-accent">Math</span></span></button>
      <p className="side-label">ПЛАТФОРМА</p>
      <button className={`nav-link ${isCatalog ? 'active' : ''}`} aria-current={isCatalog ? 'page' : undefined} onClick={() => navigate('catalog')}><Icon name="grid"/> <span>Каталог курсов</span></button>
      <button className={`nav-link ${isRec ? 'active' : ''}`} aria-current={isRec ? 'page' : undefined} onClick={() => navigate('recommendations')}><Icon name="sparkles"/> <span>Рекомендации</span></button>
      <div className="sidebar-footer"><div className="side-avatar">E</div><div><strong>EduMath</strong><small>Учебная платформа</small></div></div>
    </aside>
    <main className="main">
      <header className="topbar"><span className="topbar-name">Образовательная платформа <span className="topbar-divider">/</span> {route.page === 'course' ? 'Информация о курсе' : isCatalog ? 'Каталог' : 'Рекомендации'}</span><span className={`api-status ${coursesError ? 'disconnected' : ''}`} title={apiBase}><span className="status-dot"/> {coursesError ? 'API недоступен' : coursesLoading ? 'Подключение...' : 'API подключён'}</span></header>
      <div className="content">
        {isCatalog && <>
          <section className="hero"><div className="hero-copy"><span className="eyebrow">✦ НАЧНИ СВОЙ ПУТЬ</span><h1>Знания, которые<br/><em>двигают вперёд.</em></h1><p>Исследуй образовательные курсы ведущих университетов и находи то, что действительно интересно.</p><button className="hero-button" onClick={() => navigate('recommendations')}>Перейти к рекомендациям <Icon name="arrow" size={18}/></button></div><div className="hero-figure" aria-hidden="true"><div className="hero-emblem">✳</div><div className="figure-orbit one"/><div className="figure-orbit two"/><span className="figure-spark one">✦</span><span className="figure-spark two">✧</span></div></section>
          <div className="stats-row"><div><strong>{coursesLoading ? '—' : courses.length.toLocaleString('ru-RU')}</strong><span>курсов в каталоге</span></div><div><strong>{coursesLoading ? '—' : universities.length}</strong><span>университетов</span></div><div><strong>{coursesLoading ? '—' : categories.length}</strong><span>направлений</span></div></div>
          <div className="section-heading"><div><span className="eyebrow dark">ИССЛЕДУЙ И ВЫБИРАЙ</span><h2>Каталог курсов</h2><p>Курсы OpenEdu для самостоятельного обучения</p></div><span className="count-pill">{filtered.length.toLocaleString('ru-RU')} найдено</span></div>
          <div className="filter-panel"><label className="search-wrap"><Icon name="search" size={19}/><input aria-label="Поиск по названию, университету или направлению" placeholder="Поиск курсов, тем и университетов..." value={search} onChange={(e) => changeFilter(setSearch)(e.target.value)}/></label><div className="filter-selects"><label><span>Направление</span><select value={category} onChange={e => changeFilter(setCategory)(e.target.value)}><option value={ALL}>Все направления</option><option value="Без категории">Без категории</option>{categories.map(c => <option value={c} key={c}>{c}</option>)}</select></label><label><span>Университет</span><select value={university} onChange={e => changeFilter(setUniversity)(e.target.value)}><option value={ALL}>Все университеты</option>{universities.map(u => <option value={u} key={u}>{u}</option>)}</select></label><label><span>Язык</span><select value={language} onChange={e => changeFilter(setLanguage)(e.target.value)}><option value={ALL}>Все языки</option>{languages.map(l => <option value={l} key={l}>{languageLabels[l] || l}</option>)}</select></label><label><span>Сортировка</span><select value={sort} onChange={e => changeFilter(setSort)(e.target.value)}><option value="default">По умолчанию</option><option value="title">По названию</option><option value="university">По университету</option></select></label></div><div className="filter-footer"><span>На странице до {PAGE_SIZE} курсов</span><button className="clear-button" onClick={clearFilters}>Сбросить фильтры <Icon name="close" size={14}/></button></div></div>
        </>}

        {isRec && <>
          <section className="rec-hero"><div className="rec-icon"><Icon name="sparkles" size={26}/></div><span className="eyebrow dark">ПЕРСОНАЛЬНАЯ ПОДБОРКА</span><h1>Рекомендации для тебя</h1><p>Выборка формируется ML-моделью с учётом интересов пользователя. Отмеченные курсы исключаются из следующей подборки.</p><form className="user-control" onSubmit={applyUser}><label htmlFor="userId">ID пользователя</label><input id="userId" type="number" min="1" step="1" value={userIdInput} onChange={e => setUserIdInput(e.target.value)}/><button type="submit" className="violet-button">Применить</button><button type="button" className="outline-button" onClick={() => setRecommendVersion(x => x + 1)}><Icon name="refresh" size={16}/> Обновить</button></form>{userError && <p className="form-error" role="alert">{userError}</p>}<p className="user-hint">Текущий профиль: #{activeUserId}. Это учебные профили без регистрации.</p>
          <div className="algorithm-picker"><strong>Способ подбора</strong><div className="algorithm-buttons" role="group" aria-label="Выбрать алгоритм рекомендаций">{ALGORITHMS.map(option => <button key={option.id} type="button" className={`algorithm-option ${algorithm === option.id ? 'chosen' : ''}`} aria-pressed={algorithm === option.id} onClick={() => setAlgorithm(option.id)}>{option.name}</button>)}</div><p className="algorithm-description">{ALGORITHMS.find(option => option.id === algorithm)?.description}</p></div>
          </section>
          <div className="section-heading"><div><span className="eyebrow dark">ПОДОБРАНО АЛГОРИТМОМ</span><h2>Твоя подборка · {ALGORITHMS.find(option => option.id === algorithm)?.name}</h2><p>Открой курс и отметь интерес, чтобы повлиять на следующие рекомендации.</p></div><span className="count-pill">{recommendationsFull.length} курсов</span></div>
          <div className="compare-toggle"><button type="button" className="outline-button" aria-expanded={showComparison} aria-controls="model-comparison" onClick={() => setShowComparison(open => !open)}><Icon name="sparkles" size={17}/>{showComparison ? 'Скрыть сравнение' : 'Сравнить три алгоритма'}</button></div>
          {showComparison && <section className="model-comparison" id="model-comparison" aria-label="Сравнение рекомендаций разных алгоритмов"><div className="comparison-intro"><div><span className="eyebrow dark">РЕАЛЬНЫЕ ОТВЕТЫ API</span><h3>Сравнение подборок</h3></div><p>Здесь сравниваются списки курсов для одного профиля. Это не A/B-тест и не Precision@10 / NDCG@10 — для оценки качества нужны отдельные ML-эксперименты.</p></div>
          {comparisonLoading && <p role="status" className="comparison-loading"><span className="spinner"/> Запрашиваем рекомендации трёх моделей...</p>}
          {comparisonData && <div className="comparison-grid">{ALGORITHMS.map(option => {const result = comparisonData[option.id]; const baseline = comparisonData.content; return <div className="comparison-card" key={option.id}><div className="comparison-card-heading"><strong>{option.name}</strong><span>{result?.state === 'ready' ? `${result.items.length} курсов` : 'Недоступно'}</span></div>{result?.state === 'error' ? <p className="comparison-unavailable">{result.status === 409 ? 'Недостаточно совместной истории оценок пользователей для этой модели.' : result.message}</p> : result?.items.length ? <><ol className="comparison-list">{result.items.slice(0, 5).map(item => <li key={item.course_id}><button type="button" onClick={() => navigate('course', item.course_id)}>{item.title}</button></li>)}</ol>{baseline?.state === 'ready' && option.id !== 'content' && <p className="comparison-overlap">Общих с контентной выдачей: {commonCourseCount(baseline.items, result.items)}</p>}</> : <p className="comparison-unavailable">Рекомендаций пока нет.</p>}</div>;})}</div>}
          </section>}
        </>}

        {route.page === 'course' && <>{coursesLoading ? <div className="notice">Загружаем данные курса...</div> : coursesError ? <div className="notice error">{coursesError}</div> : <CourseDetail course={selectedCourse} userId={activeUserId} onBack={() => navigate(backPage)} onSave={onSave} status={courseStatus}/>}</>}

        {(isCatalog || isRec) && <>
          {waiting && <div className="notice loading" role="status"><span className="spinner"/> Загружаем {isCatalog ? 'каталог курсов' : 'персональные рекомендации'}...</div>}
          {!waiting && error && <div className="notice error" role="alert"><strong>{isRec && recommendationsErrorStatus === 409 ? 'Для этого алгоритма пока недостаточно данных' : 'Не удалось загрузить данные'}</strong><p>{error}</p>{isRec && recommendationsErrorStatus === 409 ? <><p>SVD и гибридной модели нужны взаимодействия нескольких пользователей с общими курсами. Можно отмечать курсы под разными тестовыми профилями или выбрать контентную модель.</p><button className="outline-button" onClick={() => setAlgorithm('content')}>Показать контентные рекомендации</button></> : <><p>Проверь, что Backend запущен и доступен по адресу {apiBase}.</p><button className="outline-button" onClick={() => isCatalog ? setRefreshVersion(v => v + 1) : setRecommendVersion(v => v + 1)}>Повторить запрос</button></>}</div>}
          {!waiting && !error && isCatalog && filtered.length === 0 && <EmptyState title="Курсы не найдены" description="Попробуй убрать часть фильтров или изменить поисковый запрос." onReset={clearFilters}/>}
          {!waiting && !error && isRec && recommendationsFull.length === 0 && <EmptyState title="Пока нет рекомендаций" description="Для этого профиля сервер вернул пустой список. Попробуй обновить подборку." onReset={() => setRecommendVersion(v => v + 1)} actionLabel="Обновить"/>}
          {!waiting && !error && <section className="course-grid">{(isCatalog ? pageItems : recommendationsFull).map((course) => <CourseCard key={course.course_id} course={course} onOpen={(id) => navigate('course', id)} isRecommended={isRec}/>)}</section>}
          {isCatalog && !waiting && !error && filtered.length > PAGE_SIZE && <nav className="pagination" aria-label="Страницы каталога"><button disabled={page === 1} onClick={() => {setPage(p => p - 1); window.scrollTo({top: 410, behavior: 'smooth'});}}>← Назад</button>{visiblePages(page, totalPages).map((n, idx, arr) => <React.Fragment key={n}>{idx > 0 && n - arr[idx - 1] > 1 && <span className="page-ellipsis">…</span>}<button className={n === page ? 'selected' : ''} aria-current={n === page ? 'page' : undefined} onClick={() => { setPage(n); window.scrollTo({ top: 410, behavior: 'smooth' }); }}>{n}</button></React.Fragment>)}<button disabled={page === totalPages} onClick={() => {setPage(p => p + 1); window.scrollTo({top: 410, behavior: 'smooth'});}}>Дальше →</button></nav>}
        </>}
        <footer className="footer">EduMath · Рекомендательная система образовательных курсов · 2026 <span>Учебный проект</span></footer>
      </div>
    </main>
  </div>;
}
