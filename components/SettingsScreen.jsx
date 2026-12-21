'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { clearSession, readSession } from '../lib/supabase-client.js';
import AppHeader from './AppHeader.jsx';

export default function SettingsScreen() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const current = readSession();
    if (!current) {
      router.replace('/login');
      return;
    }
    setSession(current);
    setLoading(false);
  }, [router]);

  const signOut = useCallback(() => {
    clearSession();
    router.replace('/login');
  }, [router]);

  if (loading || !session) return null;

  return (
    <div className="page">
      <AppHeader
        classes={[]}
        activeClassId=""
        onPickClass={() => {}}
        activeTab="Settings"
        email={session.email}
        onSignOut={signOut}
      />
      <div className="page-inner">
        <main style={{ padding: '24px 16px 64px' }}>
          <section className="intro" aria-labelledby="settingsPageTitle">
            <div className="intro-copy">
              <p className="eyebrow">Account</p>
              <h1 id="settingsPageTitle">Settings</h1>
              <p className="lede">Your account, theme, and sign out.</p>
            </div>
          </section>

          <div className="settings-grid" style={{ marginTop: 16 }}>
            <section className="panel page-panel" aria-labelledby="settingsAccountTitle">
              <div className="panel-head">
                <div>
                  <h2 id="settingsAccountTitle">Account</h2>
                  <p>Classes and attendance are private to this account.</p>
                </div>
              </div>
              <p className="settings-row"><span>Signed in as</span><strong>{session.email}</strong></p>
              <button className="btn btn-ghost btn-block" type="button" onClick={signOut}>Sign out</button>
            </section>
            <section className="panel page-panel" aria-labelledby="settingsLookTitle">
              <div className="panel-head">
                <div>
                  <h2 id="settingsLookTitle">Look</h2>
                  <p>Switch between light and dark mode.</p>
                </div>
              </div>
              <button className="btn btn-soft btn-block" type="button" onClick={() => {
                const root = document.documentElement;
                const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
                root.dataset.theme = next;
                root.style.colorScheme = next;
                const meta = document.querySelector('meta[name="theme-color"]');
                if (meta) meta.setAttribute('content', next === 'dark' ? '#1a1625' : '#f7f2e8');
                try { window.localStorage.setItem('rollcall-theme-v1', next); } catch (e) {}
              }}>
                <span className="theme-toggle-label">Dark mode</span>
              </button>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}