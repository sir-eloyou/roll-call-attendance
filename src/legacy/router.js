// Small page router for Roll Call.
// It uses the URL hash, so the back button and refresh work without server rewrites.

export function createRouter(options = {}) {
  const routes = Array.isArray(options.routes) ? options.routes : [];
  let handler = typeof options.onChange === 'function' ? options.onChange : function () {};
  let started = false;

  function cleanPath(path) {
    if (!path) return '/';
    let value = String(path).split('?')[0].split('#')[0];
    if (value.charAt(0) !== '/') value = '/' + value;
    if (value.length > 1) value = value.replace(/\/+$/, '');
    return value || '/';
  }

  function parseHash(hash) {
    let value = hash || '';
    if (value.charAt(0) === '#') value = value.slice(1);
    const parts = value.split('?');
    const path = cleanPath(parts[0] || '/');
    const query = {};
    if (parts[1]) {
      const params = new URLSearchParams(parts[1]);
      params.forEach(function (v, k) { query[k] = v; });
    }
    return { path: path, query: query, search: parts[1] ? '?' + parts[1] : '' };
  }

  function current() {
    return parseHash(window.location.hash);
  }

  function routeFor(path) {
    const wanted = cleanPath(path);
    return routes.find(function (route) { return route.path === wanted; })
      || routes.find(function (route) { return route.path === '*'; })
      || null;
  }

  function notify() {
    try { handler(current()); }
    catch (error) { console.error('Route change failed.', error); }
  }

  function toHash(path) {
    let value = String(path || '');
    if (value.charAt(0) === '#') return value;
    if (value.charAt(0) === '/') value = value.slice(1);
    return '#' + value;
  }

  function navigate(path, options2 = {}) {
    const nextHash = toHash(path);
    const hereHash = window.location.hash || '#/';
    // Normalize for compare
    const nextNorm = nextHash === '#' ? '#/' : nextHash;
    const hereNorm = hereHash === '' ? '#/' : hereHash;
    if (nextNorm === hereNorm) { notify(); return; }
    if (options2.replace) {
      window.history.replaceState({}, '', nextNorm);
      notify();
    } else {
      window.location.hash = nextNorm;
      // hashchange event will notify
    }
  }

  function replaceQuery(values, options2 = {}) {
    const state = current();
    const params = new URLSearchParams(state.search.replace(/^\?/, ''));
    Object.keys(values).forEach(function (key) {
      const value = values[key];
      if (value === null || value === undefined || value === '') params.delete(key);
      else params.set(key, value);
    });
    const search = params.toString();
    const hash = '#' + state.path.replace(/^\//, '') + (search ? '?' + search : '');
    window.history.replaceState({}, '', hash);
    if (options2.silent !== true) notify();
  }

  function handleClick(event) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest ? event.target.closest('[data-route]') : null;
    if (!link) return;
    const href = link.getAttribute('href') || link.dataset.route || '';
    if (!href || href.charAt(0) !== '#') return;
    event.preventDefault();
    navigate(href);
  }

  function start() {
    if (started) return;
    started = true;
    window.addEventListener('hashchange', notify);
    document.addEventListener('click', handleClick);
    if (!window.location.hash) window.history.replaceState({}, '', '#/');
    notify();
  }

  return {
    start: start,
    navigate: navigate,
    replaceQuery: replaceQuery,
    current: current,
    routeFor: routeFor,
    onChange: function (fn) { handler = fn; }
  };
}