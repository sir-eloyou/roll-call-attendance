'use client';

import { useEffect, useState } from 'react';

const THEME_KEY = 'rollcall-theme-v1';
const TABS = [
  { href: '/attendance', label: 'Take attendance' },
  { href: '/scan', label: 'Teacher scan' },
  { href: '/history', label: 'History' },
  { href: '/members', label: 'Members' },
  { href: '/classes', label: 'Classes' },
  { href: '/codes', label: 'Codes' },
  { href: '/settings', label: 'Settings' }
];

export default function AppHeader({ classes, activeClassId, onPickClass, activeTab, email, onSignOut }) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    function onDocument(event) {
      const strip = document.querySelector('.top-strip');
      if (!strip || strip.contains(event.target)) return;
      setMenuOpen(false);
    }
    document.addEventListener('click', onDocument);
    return () => document.removeEventListener('click', onDocument);
  }, []);

  function toggleTheme() {
    const root = document.documentElement;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    root.style.colorScheme = next;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? '#09090b' : '#fafafa');
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch (error) {
      // The theme still changes on this page.
    }
  }

  return (
    <>
      <div className="top-strip">
        <div className="strip-brand">
          <img className="strip-icon" src="/icon.png" alt="" aria-hidden="true" />
          <span className="strip-title">Roll Call</span>
        </div>
        {classes.length ? (
          <section className="class-bar" aria-label="Class">
            <div className="class-picker">
              <label htmlFor="classSelect">Class or quorum</label>
              <select id="classSelect" value={activeClassId} onChange={(event) => onPickClass(event.target.value)}>
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </div>
          </section>
        ) : null}
        <div className="account header-account">
          <button
            className="header-icon-btn hamburger-btn"
            type="button"
            aria-label="Open account menu"
            aria-expanded={menuOpen}
            aria-controls="headerMenu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" focusable="false"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          {menuOpen ? (
            <div className="header-menu" id="headerMenu">
              <div className="header-menu-email">{email}</div>
              <a className="header-menu-item" href="/admin">Admin</a>
              <button className="header-menu-item" type="button" onClick={toggleTheme}>
                <span className="theme-toggle-label">
                  {typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
                    ? 'Light mode'
                    : 'Dark mode'}
                </span>
              </button>
              <button className="header-menu-item" type="button" onClick={onSignOut}>Sign out</button>
            </div>
          ) : null}
        </div>
      </div>
      <nav className="page-nav" aria-label="Pages">
        {TABS.map((tab) => (
          <a
            key={tab.href}
            className={'tab' + (tab.label === activeTab ? ' is-active' : '')}
            href={tab.href}
            aria-current={tab.label === activeTab ? 'page' : undefined}
          >
            {tab.label}
          </a>
        ))}
      </nav>
    </>
  );
}
