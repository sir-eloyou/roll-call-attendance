'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  api,
  clearSession,
  formatCode,
  readSession,
  readActiveClassId,
  rpc
} from '../lib/supabase-client.js';
import { loadClassesData } from '../lib/classes.js';
import AppHeader from './AppHeader.jsx';

export default function CodesScreen() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [members, setMembers] = useState([]);
  const [activeClassId, setActiveClassId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const data = await loadClassesData();
      const memberRows = await api.get('members?select=id,name,access_code&order=created_at.asc');
      setClasses(data.classes);
      setStudents(data.students);
      setMembers(Array.isArray(memberRows) ? memberRows : []);
      setActiveClassId((current) => {
        if (current && data.classes.some((item) => item.id === current)) return current;
        const cached = readActiveClassId();
        if (cached && data.classes.some((item) => item.id === cached)) return cached;
        return data.classes.length ? data.classes[0].id : '';
      });
    } catch (loadError) {
      if (loadError && loadError.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
        return;
      }
      setError('Could not load codes. ' + (loadError && loadError.message ? loadError.message : ''));
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const current = readSession();
    if (!current) {
      router.replace('/login');
      return;
    }
    setSession(current);
    load();
  }, [router, load]);

  useEffect(() => {
    if (activeClassId) {
      try {
        const raw = window.localStorage.getItem('rollcall-attendance-v2');
        const data = raw ? JSON.parse(raw) : {};
        data.activeClassId = activeClassId;
        window.localStorage.setItem('rollcall-attendance-v2', JSON.stringify(data));
      } catch (e) {}
    }
  }, [activeClassId]);

  function memberForStudent(student) {
    if (!student || !student.member_id) return null;
    return members.find((item) => item.id === student.member_id) || null;
  }

  const classStudents = students
    .filter((s) => s.class_id === activeClassId)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));

  async function copyCode(code, name) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      setNotice(`Copied code for ${name}.`);
      setTimeout(() => setCopied(''), 1500);
    } catch (e) {
      setNotice('Could not copy. Copy manually.');
    }
  }

  async function copyAll() {
    const codes = classStudents
      .map((s) => {
        const m = memberForStudent(s);
        return m ? `${s.name}: ${formatCode(m.access_code)}` : '';
      })
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(codes);
      setNotice('Copied all codes.');
    } catch (e) {
      setNotice('Could not copy. Copy manually.');
    }
  }

  async function resetPassword(memberId, memberName) {
    if (!window.confirm(`Reset password for ${memberName}? They will create a new one at sign in.`)) return;
    setNotice('');
    try {
      const data = await rpc('teacher_reset_member_password', { p_member_id: memberId }, { auth: 'teacher' });
      if (data && data.error) {
        setNotice(data.error);
        return;
      }
      setNotice(`Password reset for ${memberName}. They will create a new one at sign in.`);
    } catch (err) {
      if (err && err.isAuth) {
        clearSession();
        router.replace('/login');
        return;
      }
      setNotice('Could not reset the password. Check your connection and try again.');
    }
  }

  const activeClass = classes.find((c) => c.id === activeClassId);

  if (!session) return null;

  return (
    <div className="page">
      <AppHeader
        classes={classes}
        activeClassId={activeClassId}
        onPickClass={setActiveClassId}
        activeTab="Codes"
        email={session.email}
        onSignOut={() => { clearSession(); router.replace('/login'); }}
      />
      <div className="page-inner">
        <main style={{ padding: '24px 16px 64px' }}>
          <section className="intro" aria-labelledby="codesPageTitle">
            <div className="intro-copy">
              <p className="eyebrow">Member access</p>
              <h1 id="codesPageTitle">Member <em>codes</em></h1>
              <p className="lede">Give each member their code. They use it to open their attendance record and QR ID card.</p>
            </div>
            <button className="btn btn-soft" type="button" onClick={copyAll} disabled={!classStudents.some((s) => memberForStudent(s))}>
              Copy all codes
            </button>
          </section>

          {error ? <p className="small-note is-error">{error}</p> : null}
          {notice ? <p role="status" className="small-note">{notice}</p> : null}

          <section className="panel page-panel" aria-labelledby="codesListTitle" style={{ marginTop: 16 }}>
            <div className="panel-head">
              <div>
                <h2 id="codesListTitle">Codes for this class or quorum</h2>
                <p>{activeClass ? `Give each member their code for ${activeClass.name}.` : 'Pick a class first.'}</p>
              </div>
            </div>

            {loading ? (
              <p className="small-note">Loading codes…</p>
            ) : classStudents.length ? (
              <div className="page-list">
                {classStudents.map((student) => {
                  const member = memberForStudent(student);
                  const code = member ? member.access_code : '';
                  return (
                    <div className="page-list-row" key={student.id}>
                      <div className="page-list-main">
                        <strong>{student.name}</strong>
                        <span className="page-list-note">
                          {code ? formatCode(code) : 'Code not loaded yet.'}
                        </span>
                      </div>
                      <div className="page-list-actions">
                        {code ? (
                          <button className="btn btn-soft btn-sm" type="button" onClick={() => copyCode(code, student.name)}>
                            {copied === code ? 'Copied' : 'Copy'}
                          </button>
                        ) : null}
                        {student.member_id ? (
                          <button className="btn btn-ghost btn-sm" type="button" onClick={() => resetPassword(student.member_id, student.name)}>
                            Reset password
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="small-note">Add members to this class or quorum first. Their codes will show here.</p>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
