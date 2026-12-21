'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  api,
  clearSession,
  formatCode,
  makeAccessCode,
  makeId,
  readSession,
  rememberActiveClass
} from '../lib/supabase-client.js';

export default function AdminScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [members, setMembers] = useState([]);
  const [classError, setClassError] = useState('');
  const [memberError, setMemberError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const goLogin = useCallback(() => {
    clearSession();
    router.replace('/login');
  }, [router]);

  const load = useCallback(async () => {
    const [classRows, studentRows, memberRows] = await Promise.all([
      api.get('classes?select=id,name&order=created_at.asc,id.asc'),
      api.get('students?select=id,name,class_id,member_id'),
      api.get('members?select=id,name,access_code&order=created_at.asc')
    ]);
    setClasses(Array.isArray(classRows) ? classRows : []);
    setStudents(Array.isArray(studentRows) ? studentRows : []);
    setMembers(Array.isArray(memberRows) ? memberRows : []);
  }, []);

  useEffect(() => {
    const session = readSession();
    if (!session) {
      router.replace('/login');
      return;
    }
    setEmail(session.user.email);
    load()
      .catch((error) => {
        if (error.message === 'SESSION_ENDED') goLogin();
        else setClassError(error.message);
      })
      .finally(() => setLoading(false));
  }, [goLogin, load, router]);

  async function createClass(event) {
    event.preventDefault();
    setClassError('');
    setNotice('');
    const input = event.currentTarget.elements.namedItem('className');
    const name = String(input.value || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) {
      setClassError('Enter the class or quorum name.');
      return;
    }
    if (classes.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      setClassError('You already have a class or quorum with this name.');
      return;
    }
    setBusy(true);
    try {
      const saved = await api.insert('classes', { id: makeId(), name });
      const created = Array.isArray(saved) ? saved[0] : saved;
      input.value = '';
      setNotice('Class or quorum “' + name + '” created.');
      await load();
      if (created && created.id) rememberActiveClass(created.id);
    } catch (error) {
      if (error.message === 'SESSION_ENDED') return goLogin();
      setClassError('Could not create the class or quorum. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function renameClass(item) {
    const answer = window.prompt('Class or quorum name', item.name);
    if (answer === null) return;
    const name = String(answer).trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name || name === item.name) return;
    if (classes.some((row) => row.id !== item.id && row.name.toLowerCase() === name.toLowerCase())) {
      setClassError('You already have a class or quorum with this name.');
      return;
    }
    setClassError('');
    setNotice('');
    setBusy(true);
    try {
      const saved = await api.update('classes?id=eq.' + encodeURIComponent(item.id), { name });
      if (Array.isArray(saved) && !saved.length) {
        setClassError('The database did not rename this class. Check the update rule in Supabase.');
        return;
      }
      setNotice('Renamed to “' + name + '”.');
      await load();
    } catch (error) {
      if (error.message === 'SESSION_ENDED') return goLogin();
      setClassError('Could not rename the class. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteClass(item) {
    const count = students.filter((student) => student.class_id === item.id).length;
    const ok = window.confirm(
      'Delete ' + item.name + '?\n\nThis removes the class, its ' + count +
      (count === 1 ? ' member' : ' members') + ', and all attendance marks. This cannot be undone.'
    );
    if (!ok) return;
    setClassError('');
    setNotice('');
    setBusy(true);
    const memberIds = students
      .filter((student) => student.class_id === item.id && student.member_id)
      .map((student) => student.member_id);
    try {
      const removed = await api.remove('classes?id=eq.' + encodeURIComponent(item.id));
      if (Array.isArray(removed) && !removed.length) {
        setClassError('The database did not delete this class. Check the delete rule in Supabase.');
        return;
      }
      for (const memberId of memberIds) {
        try {
          const left = await api.get(
            'students?select=id&member_id=eq.' + encodeURIComponent(memberId) + '&limit=1'
          );
          if (!Array.isArray(left) || !left.length) {
            await api.remove('members?id=eq.' + encodeURIComponent(memberId));
          }
        } catch (error) {
          // The class is gone. The account stays; the teacher can delete it below.
        }
      }
      setNotice('“' + item.name + '” deleted.');
      await load();
    } catch (error) {
      if (error.message === 'SESSION_ENDED') return goLogin();
      setClassError('Could not delete the class. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function createMember(event) {
    event.preventDefault();
    setMemberError('');
    setNotice('');
    const input = event.currentTarget.elements.namedItem('memberName');
    const name = String(input.value || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) {
      setMemberError('Enter the member name.');
      return;
    }
    const taken = new Set(members.map((member) => String(member.access_code || '').toUpperCase()));
    const code = makeAccessCode(taken);
    if (!code) {
      setMemberError('Could not make a sign-in code. Try again.');
      return;
    }
    setBusy(true);
    try {
      const saved = await api.insert('members', { id: makeId(), name, access_code: code });
      const created = Array.isArray(saved) ? saved[0] : saved;
      input.value = '';
      setNotice(name + ' created. Sign-in code: ' + formatCode((created && created.access_code) || code) + '.');
      await load();
    } catch (error) {
      if (error.message === 'SESSION_ENDED') return goLogin();
      setMemberError('Could not create the member. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteMember(member, studentIds) {
    const ok = window.confirm(
      'Delete ' + member.name + '?\n\nThis removes the sign-in code, the photo, and every attendance mark for this member. This cannot be undone.'
    );
    if (!ok) return;
    setMemberError('');
    setNotice('');
    setBusy(true);
    try {
      if (studentIds.length) {
        const ids = studentIds.map(encodeURIComponent).join(',');
        const removed = await api.remove('students?id=in.(' + ids + ')');
        if (Array.isArray(removed) && !removed.length) {
          setMemberError('The database did not delete this member. Check the delete rule in Supabase.');
          return;
        }
      }
      const removedMember = await api.remove('members?id=eq.' + encodeURIComponent(member.id));
      if (Array.isArray(removedMember) && !removedMember.length) {
        setMemberError('The database did not delete this account. Check the delete rule in Supabase.');
        return;
      }
      setNotice(member.name + ' deleted.');
      await load();
    } catch (error) {
      if (error.message === 'SESSION_ENDED') return goLogin();
      setMemberError('Could not delete the account. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function openClass(classId) {
    rememberActiveClass(classId);
    window.location.href = '/#attendance';
  }

  if (loading) {
    return (
      <main className="page-inner" style={{ padding: '32px 16px' }}>
        <p className="page-list-note">Loading your classes…</p>
      </main>
    );
  }

  return (
    <main className="page-inner" style={{ padding: '24px 16px 64px' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div>
          <p className="eyebrow">Admin</p>
          <h1 style={{ margin: '4px 0 0', fontSize: '1.6rem' }}>Manage classes and members</h1>
          <p className="page-list-note" style={{ margin: '4px 0 0' }}>{email}</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <a className="btn btn-soft btn-sm" href="/#classes">Class pages</a>
          <button className="btn btn-ghost btn-sm" type="button" onClick={goLogin}>Sign out</button>
        </div>
      </div>

      {notice ? (
        <p role="status" style={{ margin: '14px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>{notice}</p>
      ) : null}

      <section className="panel page-panel" style={{ marginTop: 18 }}>
        <div className="panel-head panel-head-action">
          <div>
            <h2>Classes and quorums</h2>
            <p className="page-list-note">
              {classes.length} class{classes.length === 1 ? '' : 'es'} or quorum{classes.length === 1 ? '' : 's'}.
            </p>
          </div>
          {classes.length ? (
            <button className="btn btn-primary btn-sm" type="button" onClick={() => openClass(classes[0].id)}>
              Take attendance
            </button>
          ) : null}
        </div>
        <form className="page-create" onSubmit={createClass} noValidate>
          <input name="className" type="text" placeholder="Class or quorum name" maxLength={60} autoComplete="off" aria-label="Class or quorum name" />
          <button className="btn btn-primary" type="submit" disabled={busy}>Create class</button>
        </form>
        {classError ? (
          <p className="page-list-note" role="alert" style={{ color: 'var(--destructive)' }}>{classError}</p>
        ) : null}
        {classes.length ? (
          <div className="page-list">
            {classes.map((item) => {
              const count = students.filter((student) => student.class_id === item.id).length;
              return (
                <div className="page-list-row" key={item.id}>
                  <div className="page-list-main">
                    <strong>{item.name}</strong>
                    <span className="page-list-note">{count} member{count === 1 ? '' : 's'}</span>
                  </div>
                  <div className="page-list-actions">
                    <button className="btn btn-soft btn-sm" type="button" onClick={() => openClass(item.id)}>
                      Take attendance
                    </button>
                    <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => renameClass(item)}>
                      Rename
                    </button>
                    <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => deleteClass(item)}>
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="page-list-note">No classes or quorums yet. Create one above.</p>
        )}
      </section>

      <section className="panel page-panel">
        <div className="panel-head">
          <div>
            <h2>Member accounts</h2>
            <p className="page-list-note">Every member account, with or without a class.</p>
          </div>
        </div>
        <form className="page-create" onSubmit={createMember} noValidate>
          <input name="memberName" type="text" placeholder="Member full name" maxLength={60} autoComplete="off" aria-label="Member full name" />
          <button className="btn btn-primary" type="submit" disabled={busy}>Create member</button>
        </form>
        {memberError ? (
          <p className="page-list-note" role="alert" style={{ color: 'var(--destructive)' }}>{memberError}</p>
        ) : null}
        {members.length ? (
          <div className="page-list">
            {members.map((member) => {
              const owned = students.filter((student) => student.member_id === member.id);
              const names = owned
                .map((student) => (classes.find((item) => item.id === student.class_id) || {}).name)
                .filter(Boolean);
              return (
                <div className="page-list-row" key={member.id}>
                  <div className="page-list-main">
                    <strong>{member.name}</strong>
                    <span className="page-list-note">
                      {formatCode(member.access_code)}
                      {names.length ? ' · ' + names.join(', ') : ' · no class yet'}
                    </span>
                  </div>
                  <div className="page-list-actions">
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      disabled={busy}
                      onClick={() => deleteMember(member, owned.map((student) => student.id))}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="page-list-note">No member accounts yet.</p>
        )}
      </section>
    </main>
  );
}
