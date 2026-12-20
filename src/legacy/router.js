// Small page router for Roll Call.
// It uses real URLs and the History API, so the back button and refresh work.

export function createRouter(options = {}) {
  const routes = Array.isArray(options.routes) ? options.routes : [];
  let handler = typeof options.onChange === 'function' ? options.onChange : function () {};
  let started = false;

  function cleanPath(path) {
    if (!path) return '/';
    let value = path.split('?')[0].split('#')[0];
    if (value.length > 1) value = value.replace(/\/+$/, '');
    return value || '/';
  }

  function current() {
    const url = new URL(window.location.href);
    const query = {};
    url.searchParams.forEach(function (value, key) {
      query[key] = value;
    });
    return { path: cleanPath(url.pathname), query: query, search: url.search };
  }

  function routeFor(path) {
    const wanted = cleanPath(path);
    return routes.find(function (route) {
      return route.path === wanted;
    }) || routes.find(function (route) {
      return route.path === '*';
    }) || null;
  }

  function notify() {
    try {
      handler(current());
    } catch (error) {
      console.error('Route change failed.', error);
    }
  }

  function navigate(path, options2 = {}) {
    const target = new URL(path, window.location.origin);
    const next = target.pathname + target.search + target.hash;
    const here = window.location.pathname + window.location.search + window.location.hash;
    if (next === here) {
      notify();
      return;
    }
    if (options2.replace) window.history.replaceState({}, '', next);
    else window.history.pushState({}, '', next);
    notify();
  }

  function replaceQuery(values, options2 = {}) {
    const url = new URL(window.location.href);
    Object.keys(values).forEach(function (key) {
      const value = values[key];
      if (value === null || value === undefined || value === '') url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    });
    const next = url.pathname + (url.search === '?' ? '' : url.search) + url.hash;
    window.history.replaceState({}, '', next);
    if (options2.silent !== true) notify();
  }

  function handleClick(event) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest ? event.target.closest('[data-route]') : null;
    if (!link) return;
    const href = link.getAttribute('href') || link.dataset.route || '';
    if (!href || href.charAt(0) !== '/') return;
    event.preventDefault();
    navigate(href);
  }

  function start() {
    if (started) return;
    started = true;
    window.addEventListener('popstate', notify);
    document.addEventListener('click', handleClick);
    notify();
  }

  return {
    start: start,
    navigate: navigate,
    replaceQuery: replaceQuery,
    current: current,
    routeFor: routeFor,
    onChange: function (fn) {
      handler = fn;
    }
  };
}
