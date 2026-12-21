'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  api,
  clearSession,
  readSession,
  rememberActiveClass,
  readActiveClassId
} from '../lib/supabase-client.js';
import { loadClassesData, createClass, renameClass, deleteClass } from '../lib/classes.js';
import AppHeader from './AppHeader.jsx';

export default function ClassesScreen() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [activeClassId, setActiveClassId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [renameId, setRenameId] = useState('');
  const [renameName, setRenameName] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const data = await loadClassesData();
      setClasses(data.classes);
      setStudents(data.students);
      setActiveClassId((current) => {
        if (current && data.classes.some((item) => item.id === current)) return current;
        const cached = readActiveClassId();
        if (cached && data.classes.some((item) => item.id === cached)) return cached;
        return data.classes.length ? data.classes[0].id : '';
      });
    } catch (loadError) {
      setError('Could not load classes. ' + (loadError && loadError.message ? loadError.message : ''));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const currentSession = readSession();
    if (!currentSession) {
      router.replace('/login');
      return;
    }
    setSession(currentSession);
    load();
  }, [router, load]);

  useEffect(() => {
    if (activeClassId) rememberActiveClass(activeClassId);
  }, [activeClassId]);

  function memberCount(classId) {
    return students.filter((student) => student.class_id === classId).length;
  }

  async function handleCreate(event) {
    event.preventDefault();
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    try {
      const saved = await createClass(name);
      if (saved.id) {
        setNewName('');
        setActiveClassId(saved.id);
        await load();
      }
    } catch (createError) {
      setError('Could not create the class. ' + (createError && createError.message ? createError.message : ''));
    } finally {
      setCreating(false);
    }
  }

  async function handleRename(event) {
    event.preventDefault();
    if (!renameId || !renameName.trim()) return;
    try {
      await renameClass(renameId, renameName.trim());
      setRenameId('');
      setRenameName('');
      await load();
    } catch (renameError) {
      setError('Could not rename the class. ' + (renameError && renameError.message ? renameError.message : ''));
    }
  }

  async function handleDelete(classId) {
    if (!window.confirm('Delete this class? Its members and attendance are removed.')) return;
    try {
      await deleteClass(classId, students);
      if (activeClassId === classId) setActiveClassId('');
      await load();
    } catch (deleteError) {
      setError('Could not delete the class. ' + (deleteError && deleteError.message ? deleteError.message : ''));
    }
  }

  function openClass(classId) {
    setActiveClassId(classId);
    rememberActiveClass(classId);
    window.location.href = '/#attendance';
  }

  if (!session) return null;

  return (
    <div className="page">
      <AppHeader
        classes={classes}
        activeClassId={activeClassId}
        onPickClass={setActiveClassId}
        activeTab="Classes"
        email={session.email}
        onSignOut={() => {
          clearSession();
          router.replace('/login');
        }}
      />
      <div className="page-inner">
        <main>
          <section className="intro" aria-labelledby="classesPageTitle">
            <div className="intro-copy">
              <p className="eyebrow">Classes</p>
              <h1 id="classesPageTitle">Your classes and quorums</h1>
              <p className="lede">Open a class or quorum to take attendance.</p>
            </div>
            <form className="classes-new-form" onSubmit={handleCreate}>
              <input
                type="text"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder="New class or quorum name"
              />
              <button className="btn btn-primary" type="submit" disabled={creating}>
                {creating ? 'Creating...' : 'New class or quorum'}
              </button>
            </form>
          </section>

          {error ? <p className="small-note is-error">{error}</p> : null}

          <section className="panel page-panel" aria-labelledby="classesListTitle">
            <div className="panel-head">
              <div>
                <h2 id="classesListTitle">All classes and quorums</h2>
                <p>{classes.length} class or quorum.</p>
              </div>
            </div>
            <div className="page-list">
              {loading ? (
                <p className="small-note">Loading classes...</p>
              ) : classes.length ? (
                classes.map((item) => (
                  <article className="class-row" key={item.id}>
                    <div className="class-row-main">
                      <h3>{item.name}</h3>
                      <p>{memberCount(item.id)} members{activeClassId === item.id ? ' · open now' : ''}</p>
                    </div>
                    <div className="class-row-actions">
                      <button className="btn btn-soft btn-sm" type="button" onClick={() => openClass(item.id)}>
                        Open
                      </button>
                      <button
                        className="btn btn-ghost btn-sm"
                        type="button"
                        onClick={() => {
                          setRenameId(item.id);
                          setRenameName(item.name);
                        }}
                      >
                        Rename
                      </button>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => handleDelete(item.id)}>
                        Delete
                      </button>
                    </div>
                  </article>
                ))
              ) : (
                <p className="small-note">No classes yet. Create your first class in Admin.</p>
              )}
            </div>
          </section>

          {renameId ? (
            <section className="panel page-panel" aria-labelledby="renameTitle">
              <h2 id="renameTitle">Rename class</h2>
              <form onSubmit={handleRename}>
                <input
                  type="text"
                  value={renameName}
                  onChange={(event) => setRenameName(event.target.value)}
                  autoFocus
                />
                <div className="form-actions">
                  <button className="btn btn-primary" type="submit">Save</button>
                  <button className="btn btn-ghost" type="button" onClick={() => { setRenameId(''); setRenameName(''); }}>
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          ) : null}
        </main>
      </div>
    </div>
  );
}
