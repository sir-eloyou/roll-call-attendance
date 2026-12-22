'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import {
  rpc,
  readMemberSession,
  clearMemberSession
} from '../lib/supabase-client.js';
import { buildMemberCardPdf } from '../lib/member-card-pdf.js';

const STATUSES = ['present', 'late', 'absent'];
const STATUS_LABELS = { present: 'Present', late: 'Late', absent: 'Absent' };

function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return Array.from(parts[0]).slice(0, 2).join('').toUpperCase();
  const first = Array.from(parts[0])[0];
  const last = Array.from(parts[parts.length - 1])[0];
  return `${first}${last}`.toUpperCase();
}

function isSafePhoto(value) {
  return typeof value === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}

function resizeImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) { reject(new Error('Choose a photo first.')); return; }
    if (!/^image\/(jpeg|png|webp)$/.test(file.type || '')) { reject(new Error('Choose a JPEG, PNG, or WebP photo.')); return; }
    if (file.size > 12 * 1024 * 1024) { reject(new Error('That photo is too large. Choose one under 12 MB.')); return; }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that photo. Try another one.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not open that photo. Try another one.'));
      img.onload = () => {
        const maxSide = 480;
        const sourceWidth = img.naturalWidth || img.width;
        const sourceHeight = img.naturalHeight || img.height;
        const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight, 1));
        const width = Math.max(1, Math.round(sourceWidth * scale));
        const height = Math.max(1, Math.round(sourceHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) { reject(new Error('Could not prepare that photo.')); return; }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const data = canvas.toDataURL('image/jpeg', 0.82);
        if (!isSafePhoto(data) || data.length > 650000) { reject(new Error('Photo is too large. Choose a smaller image.')); return; }
        resolve(data);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function todayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function isDateStr(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function memberDateFmt() {
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

export default function MemberPortal({ view }) {
  const router = useRouter();
  const [memberSession, setMemberSession] = useState(null);
  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // edit menu
  const [editMenuOpen, setEditMenuOpen] = useState(false);
  // dialogs
  const [editOpen, setEditOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanTitle, setScanTitle] = useState('');
  const [scanText, setScanText] = useState('');
  const [scanState, setScanState] = useState('');

  // edit form
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editPhoto, setEditPhoto] = useState('');
  const [editPhotoTouched, setEditPhotoTouched] = useState(false);
  const [editError, setEditError] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  // password form
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confPw, setConfPw] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  // history
  const [selectedClassId, setSelectedClassId] = useState('');
  const [calendarMonth, setCalendarMonth] = useState('');

  const qrCanvasRef = useRef(null);
  const editDialogRef = useRef(null);
  const passwordDialogRef = useRef(null);
  const scanDialogRef = useRef(null);
  const qrRenderedIdRef = useRef('');
  const scanSeenRef = useRef(new Map());
  const scanSeededRef = useRef(false);
  const pollBusyRef = useRef(false);
  const pollTimerRef = useRef(null);

  const token = memberSession ? memberSession.token : '';

  const signOut = useCallback((message) => {
    if (pollTimerRef.current) { clearInterval(pollTimerRef.current); pollTimerRef.current = null; }
    clearMemberSession();
    setMemberSession(null);
    setProfileData(null);
    router.replace('/login');
    if (message) {
      // store notice? login page doesn't read. skip
    }
  }, [router]);

  const loadProfile = useCallback(async (silent = false) => {
    if (!token) return false;
    try {
      const data = await rpc('member_profile', { p_token: token });
      if (!data || data.error) {
        const message = (data && data.error) || 'Could not open your member record.';
        if (!silent || /expired|missing|sign in|not found/i.test(message)) signOut(message);
        return false;
      }
      setProfileData(data);
      return true;
    } catch (e) {
      if (!silent) setError((e && e.message) || 'Could not load your record. Check your connection.');
      return false;
    }
  }, [token, signOut]);

  // init session
  useEffect(() => {
    const s = readMemberSession();
    if (!s) { router.replace('/login'); return; }
    setMemberSession(s);
  }, [router]);

  // load profile when session ready
  useEffect(() => {
    if (!memberSession) return;
    setLoading(true);
    setError('');
    loadProfile(false).finally(() => setLoading(false));
  }, [memberSession, loadProfile]);

  useEffect(() => {
    const d = editDialogRef.current;
    if (!d) return;
    if (editOpen && !d.open) { try { d.showModal(); } catch (e) {} document.body.classList.add('modal-open'); }
    else if (!editOpen && d.open) { try { d.close(); } catch (e) {} document.body.classList.remove('modal-open'); }
  }, [editOpen]);
  useEffect(() => {
    const d = passwordDialogRef.current;
    if (!d) return;
    if (passwordOpen && !d.open) { try { d.showModal(); } catch (e) {} document.body.classList.add('modal-open'); }
    else if (!passwordOpen && d.open) { try { d.close(); } catch (e) {} document.body.classList.remove('modal-open'); }
  }, [passwordOpen]);
  useEffect(() => {
    const d = scanDialogRef.current;
    if (!d) return;
    if (scanOpen && !d.open) { try { d.showModal(); } catch (e) {} document.body.classList.add('modal-open'); }
    else if (!scanOpen && d.open) { try { d.close(); } catch (e) {} document.body.classList.remove('modal-open'); }
  }, [scanOpen]);

  // render QR when profile loads
  useEffect(() => {
    const member = profileData && profileData.member;
    const memberId = member && member.id;
    if (!memberId || !qrCanvasRef.current) return;
    if (memberId === qrRenderedIdRef.current) return;
    qrRenderedIdRef.current = memberId;
    const canvas = qrCanvasRef.current;
    try {
      QRCode.toCanvas(canvas, String(memberId), { width: 320, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#0b2a4a', light: '#ffffff' } }, (err) => {
        if (err) { qrRenderedIdRef.current = ''; }
      });
    } catch (e) { qrRenderedIdRef.current = ''; }
  }, [profileData]);

  // reset selected class and calendar month when profile changes
  useEffect(() => {
    const classes = (profileData && profileData.classes) || [];
    const nextClassId =
      selectedClassId && classes.some((c) => c.id === selectedClassId)
        ? selectedClassId
        : classes.length
        ? classes[0].id
        : '';
    if (nextClassId !== selectedClassId) setSelectedClassId(nextClassId);

    const attendance = (profileData && profileData.attendance) || [];
    const visible = nextClassId ? attendance.filter((a) => a.class_id === nextClassId) : [];
    const keys = Array.from(
      new Set(visible.map((a) => (isDateStr(a.date) ? a.date.slice(0, 7) : '')).filter(Boolean))
    ).sort();
    if (!calendarMonth) {
      setCalendarMonth(keys.length ? keys[keys.length - 1] : todayStr().slice(0, 7));
    }
  }, [profileData, selectedClassId]);

  const fetchScanItems = useCallback(async () => {
    const data = await rpc('member_today_attendance', { p_token: token, p_date: todayStr() });
    if (!data || data.error) {
      if (data && data.error && /expired|missing|sign in|not found/i.test(data.error)) signOut(data.error);
      return null;
    }
    return (Array.isArray(data.items) ? data.items : []).filter(
      (item) => item && item.date && (item.status === 'present' || item.status === 'late' || item.status === 'absent')
    );
  }, [token, signOut]);

  // scan polling
  const pollScan = useCallback(async () => {
    if (pollBusyRef.current || !token) return;
    pollBusyRef.current = true;
    try {
      const items = await fetchScanItems();
      if (items === null) return;
      if (!items.length) return;
      let fresh = null;
      let rescan = null;
      items.forEach((item) => {
        const key = `${String(item.date || '').slice(0, 10)}|${item.class_id || ''}|${item.status}`;
        const stamp = item.scanned_at ? String(item.scanned_at) : '';
        const seen = scanSeenRef.current;
        if (!seen.has(key)) {
          if (!fresh) fresh = item;
        } else {
          const prev = seen.get(key);
          if (prev !== null && stamp && prev !== stamp && !rescan) rescan = item;
        }
        seen.set(key, stamp);
      });
      if (!scanSeededRef.current) {
        scanSeededRef.current = true;
        return;
      }
      if (fresh) {
        const item = fresh;
        const status = (item.status === 'late' || item.status === 'absent') ? item.status : 'present';
        const itemDate = String(item.date || '').slice(0, 10);
        const isToday = !itemDate || itemDate === todayStr();
        const when = isToday ? 'today' : `on ${memberDateFmt().format(new Date(itemDate + 'T00:00:00'))}`;
        const className = item.class_name ? ` for ${item.class_name} ${when}` : (isToday ? " for today's meeting" : ` for the meeting ${when}`);
        setScanTitle(`You are marked ${status}`);
        setScanText(`Your teacher scanned your QR code. You are now marked ${status}${className}.`);
        setScanState(status);
        setScanOpen(true);
        loadProfile(true);
      } else if (rescan) {
        const item = rescan;
        const status = (item.status === 'late' || item.status === 'absent') ? item.status : 'present';
        const itemDate = String(item.date || '').slice(0, 10);
        const isToday = !itemDate || itemDate === todayStr();
        const when = isToday ? 'today' : `on ${memberDateFmt().format(new Date(itemDate + 'T00:00:00'))}`;
        const className = item.class_name ? ` for ${item.class_name} ${when}` : (isToday ? " for today's meeting" : ` for the meeting ${when}`);
        setScanTitle(`Already marked ${status}`);
        setScanText(`Your teacher scanned your QR code again. You were already marked ${status}${className}.`);
        setScanState('already');
        setScanOpen(true);
      }
    } catch (e) {
      // keep polling
    } finally {
      pollBusyRef.current = false;
    }
  }, [token, signOut, loadProfile]);

  useEffect(() => {
    if (!memberSession) return;
    // seed
    scanSeededRef.current = false;
    scanSeenRef.current = new Map();
    const seed = async () => {
      try {
        const items = await fetchScanItems();
        (items || []).forEach((item) => {
          const key = `${String(item.date || '').slice(0, 10)}|${item.class_id || ''}|${item.status}`;
          scanSeenRef.current.set(key, item.scanned_at ? String(item.scanned_at) : '');
        });
        scanSeededRef.current = true;
      } catch (e) {}
    };
    seed();
    pollTimerRef.current = setInterval(() => {
      if (document.hidden) return;
      pollScan();
    }, 2000);
    return () => { if (pollTimerRef.current) { clearInterval(pollTimerRef.current); pollTimerRef.current = null; } };
  }, [memberSession, token, pollScan]);

  // edit profile
  function openEditDialog() {
    if (!profileData) return;
    const member = profileData.member || {};
    setEditName(member.name || '');
    setEditUsername(member.username || '');
    setEditAddress(member.address || '');
    setEditPhoto(isSafePhoto(member.photo) ? member.photo : '');
    setEditPhotoTouched(false);
    setEditError('');
    setEditOpen(true);
    setEditMenuOpen(false);
  }

  async function handlePhotoPick(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    setEditError('');
    try {
      const data = await resizeImageFile(file);
      setEditPhoto(data);
      setEditPhotoTouched(true);
    } catch (e) {
      setEditError((e && e.message) || 'Could not use that photo.');
    }
  }

  async function saveEdit(event) {
    if (event) event.preventDefault();
    if (editBusy || !token || !profileData) return;
    const member = profileData.member || {};
    const name = editName.trim().replace(/\s+/g, ' ');
    const username = editUsername.trim().toLowerCase();
    const address = editAddress.trim();
    setEditError('');
    if (!name) { setEditError('Enter your full name.'); return; }
    if (name.length > 60) { setEditError('Name must be 60 characters or less.'); return; }
    if (username && !/^[a-z0-9._-]{3,30}$/.test(username)) { setEditError('Username must be 3 to 30 characters using letters, numbers, dots, dashes, or underscores.'); return; }
    if (address.length > 300) { setEditError('Address must be 300 characters or less.'); return; }
    const updates = { name, username, address };
    if (editPhotoTouched) updates.photo = editPhoto || '';
    const unchanged = name === (member.name || '') && username === (member.username || '') && address === (member.address || '') && !editPhotoTouched;
    if (unchanged) { setEditOpen(false); return; }
    setEditBusy(true);
    try {
      const data = await rpc('member_update_profile', { p_token: token, p_updates: updates });
      if (!data || data.error || !data.member) {
        const message = (data && data.error) || 'Could not save your profile. Try again.';
        if (/expired|missing|sign in/i.test(message)) { setEditOpen(false); signOut(message); return; }
        setEditError(message);
        return;
      }
      setProfileData((prev) => ({ ...prev, member: { ...(prev && prev.member), ...data.member } }));
      setEditOpen(false);
      setNotice('Profile saved.');
    } catch (e) {
      setEditError((e && e.message) || 'Could not save your profile. Check your connection and try again.');
    } finally {
      setEditBusy(false);
    }
  }

  function openPasswordDialog() {
    setCurPw(''); setNewPw(''); setConfPw(''); setPwError('');
    setPasswordOpen(true);
    setEditMenuOpen(false);
  }

  async function savePassword(event) {
    if (event) event.preventDefault();
    if (pwBusy || !token) return;
    setPwError('');
    if (!curPw) { setPwError('Enter your current password.'); return; }
    if (newPw.length < 6) { setPwError('Use at least 6 characters for your new password.'); return; }
    if (newPw.length > 72) { setPwError('Use 72 characters or less for your new password.'); return; }
    if (newPw !== confPw) { setPwError('The new passwords do not match.'); return; }
    if (newPw === curPw) { setPwError('Choose a different password from your current one.'); return; }
    setPwBusy(true);
    try {
      const data = await rpc('member_change_password', { p_token: token, p_current_password: curPw, p_new_password: newPw });
      if (!data || data.error || !data.ok) {
        const message = (data && data.error) || 'Could not change your password. Try again.';
        if (/expired|missing|sign in/i.test(message)) { setPasswordOpen(false); signOut(message); return; }
        setPwError(message);
        return;
      }
      setPasswordOpen(false);
      setNotice('Password changed.');
    } catch (e) {
      const message = (e && e.message) || 'Could not change your password. Check your connection and try again.';
      if (/expired|missing|sign in/i.test(message)) { setPasswordOpen(false); signOut(message); return; }
      setPwError(message);
    } finally {
      setPwBusy(false);
    }
  }

  async function downloadCard() {
    const member = profileData && profileData.member;
    if (!token || !member) { setNotice('Sign in to download your card.'); return; }
    const canvas = qrCanvasRef.current;
    if (!canvas || !member.id) { setNotice('Your QR code is not ready yet. Sign in again.'); return; }
    if (qrRenderedIdRef.current !== member.id) { setNotice('The QR code is still loading. Try again in a moment.'); return; }
    const shortId = String(member.id).replace(/-/g, '').slice(-10).toUpperCase();
    try {
      const bytes = await buildMemberCardPdf({
        name: member.name || 'Member',
        username: member.username || '',
        address: member.address || '',
        code: shortId,
        qrCanvas: canvas,
        photo: isSafePhoto(member.photo) ? member.photo : '',
        printed: `Printed ${todayStr()}`
      });
      const slug = (member.name || 'member').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'member';
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `rollcall-card-${slug}-${shortId.toLowerCase()}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('Card PDF downloaded. Print it at 100% size.');
    } catch (e) {
      setNotice('Could not make the card PDF. Try again.');
    }
  }

  if (!memberSession) return null;

  const member = (profileData && profileData.member) || {};
  const summary = (profileData && profileData.summary) || {};
  const classes = (profileData && profileData.classes) || [];
  const attendance = (profileData && profileData.attendance) || [];

  // history calendar logic
  const selected = selectedClassId || (classes.length ? classes[0].id : '');
  const visibleAttendance = selected ? attendance.filter((a) => a.class_id === selected) : [];
  const statusByDate = new Map();
  visibleAttendance.forEach((item) => {
    const status = STATUSES.includes(item.status) ? item.status : 'unmarked';
    if (isDateStr(item.date)) statusByDate.set(item.date, status);
  });
  const monthKeys = Array.from(new Set(Array.from(statusByDate.keys()).map((d) => d.slice(0, 7)))).sort();
  const cm = calendarMonth || todayStr().slice(0, 7);
  const [year, month] = cm.split('-').map(Number);
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const weekdayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const firstDay = new Date(year, month - 1, 1);
  const startWeekday = firstDay.getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  const monthCounts = { present: 0, late: 0, absent: 0 };
  statusByDate.forEach((status, date) => {
    if (date.startsWith(cm) && monthCounts[status] !== undefined) monthCounts[status] += 1;
  });
  const summaryParts = [];
  if (monthCounts.present) summaryParts.push(`${monthCounts.present} present`);
  if (monthCounts.late) summaryParts.push(`${monthCounts.late} late`);
  if (monthCounts.absent) summaryParts.push(`${monthCounts.absent} absent`);
  const monthSummary = summaryParts.length ? summaryParts.join(' · ') : 'No records this month';
  const ts = todayStr();

  const jumpMonths = Array.from(new Set(monthKeys.concat(ts.slice(0, 7)))).sort().reverse();

  function shiftCalendar(delta) {
    const d = new Date(year, month - 1 + delta, 1);
    setCalendarMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  const name = member.name || 'Member';
  const username = member.username || '';
  const address = member.address || '';
  const photo = isSafePhoto(member.photo) ? member.photo : '';

  return (
    <div className="page">
      <div className="page-inner">
        <main>
          {loading ? <p className="small-note">Loading your record…</p> : null}
          {error ? <p className="small-note is-error" role="alert">{error}</p> : null}
          {notice ? <p className="small-note" role="status">{notice}</p> : null}

          <nav className="page-nav member-nav" aria-label="Pages">
            <a className={'tab' + (view === 'home' ? ' is-active' : '')} href="/me">My pass</a>
            <a className={'tab' + (view === 'history' ? ' is-active' : '')} href="/me/history">History</a>
            <a className={'tab' + (view === 'profile' ? ' is-active' : '')} href="/me/profile">Profile</a>
          </nav>

          {view === 'home' ? (
            <>
              <section className="intro member-intro">
                <div className="intro-copy">
                  <p className="eyebrow">My attendance record</p>
                  <h1>Welcome, {name}</h1>
                  <p className="lede">Show your pass to your teacher or leader at your class or quorum meeting.</p>
                </div>
              </section>
              <section className="stats member-stats" aria-label="Attendance summary">
                <article className="stat stat-present"><span className="stat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg></span><div><span className="stat-label">Present</span><strong>{Number(summary.present) || 0}</strong></div></article>
                <article className="stat stat-late"><span className="stat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span><div><span className="stat-label">Late</span><strong>{Number(summary.late) || 0}</strong></div></article>
                <article className="stat stat-absent"><span className="stat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></svg></span><div><span className="stat-label">Absent</span><strong>{Number(summary.absent) || 0}</strong></div></article>
                <article className="stat stat-total"><span className="stat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="9"/></svg></span><div><span className="stat-label">Meetings recorded</span><strong>{Number(summary.total) || 0}</strong></div></article>
              </section>
              <div className="member-grid">
                <section className="panel member-id-card">
                  <div className="panel-head">
                    <div>
                      <p className="eyebrow">Member ID card</p>
                      <h2>My Attendance Pass</h2>
                      <p>Show this card to your teacher or leader.</p>
                    </div>
                    <div className="member-id-menu-wrap">
                      <button className="class-bar-toggle member-menu-toggle" type="button" aria-label="Profile options" aria-expanded={editMenuOpen} onClick={() => setEditMenuOpen((v) => !v)}>
                        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
                      </button>
                      {editMenuOpen ? (
                        <div className="class-menu member-edit-menu">
                          <button className="class-menu-item member-edit-option" type="button" onClick={openEditDialog}>Edit profile</button>
                          <button className="class-menu-item member-edit-option" type="button" onClick={openPasswordDialog}>Change password</button>
                          <button className="class-menu-item member-edit-option" type="button" onClick={() => { setEditMenuOpen(false); downloadCard(); }}>Download card PDF</button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div className="id-card-body">
                    <article className="id-card">
                      <div className="id-card-top">
                        <button className="profile-photo-btn id-photo" type="button" aria-label="View my photo larger" disabled={!photo}>
                          {photo ? <img className="profile-photo" src={photo} alt="My profile photo" /> : <span className="avatar avatar-sky profile-photo-fallback">{getInitials(name)}</span>}
                        </button>
                        <div className="id-card-info">
                          <p className="id-card-name">{name}</p>
                          {username ? <p className="id-card-role">@{username}</p> : null}
                          {address ? <p className="id-card-address">{address}</p> : null}
                        </div>
                      </div>
                      <div className="id-card-bottom">
                        <div className="pass-stage">
                          <canvas ref={qrCanvasRef} width={320} height={320} aria-label="Attendance QR code"></canvas>
                        </div>
                        <div className="id-card-code">ID: {member.id ? String(member.id).replace(/-/g, '').slice(-10).toUpperCase() : '—'}</div>
                      </div>
                      <div className="id-card-footer">
                        <img className="id-card-footer-icon" src="icon.png" alt="" aria-hidden="true" />
                        <span>Roll Call</span>
                      </div>
                    </article>
                  </div>
                </section>
              </div>
            </>
          ) : null}

          {view === 'history' ? (
            <>
              <section className="intro member-intro">
                <div className="intro-copy">
                  <p className="eyebrow">My record</p>
                  <h1>My <em>attendance history</em></h1>
                  <p className="lede">Choose a class or quorum. Then look at your recorded meetings by month.</p>
                </div>
              </section>
              <div className="member-grid">
                <section className="panel member-record-panel">
                  <div className="panel-head">
                    <div>
                      <p className="eyebrow">My record</p>
                      <h2>My Classes and Quorums</h2>
                    </div>
                  </div>
                  <div className="member-class-picker">
                    <label htmlFor="memberClassSelect">Choose a class or quorum</label>
                    <select id="memberClassSelect" value={selected} onChange={(e) => { setSelectedClassId(e.target.value); setCalendarMonth(''); }} disabled={!classes.length}>
                      {classes.length === 0 ? <option value="">No class or quorum yet</option> : classes.map((c) => <option key={c.id} value={c.id}>{c.name || 'Class or quorum'}</option>)}
                    </select>
                  </div>
                  <div className="panel-head member-history-head">
                    <div>
                      <h2>Attendance History</h2>
                      <p>Your recorded meetings and status.</p>
                    </div>
                  </div>
                  <div className="member-attendance-list">
                    {!classes.length ? (
                      <p className="member-empty">You are not in a class or quorum yet. Ask your teacher or leader for help.</p>
                    ) : (
                      <div className="member-calendar">
                        <div className="mc-header">
                          <button type="button" className="mc-nav" aria-label="Previous month" onClick={() => shiftCalendar(-1)}>&#8249;</button>
                          <div className="mc-heading">
                            <div className="mc-title">{monthNames[month - 1]} {year}</div>
                            <div className="mc-summary">{monthSummary}</div>
                          </div>
                          <button type="button" className="mc-nav" aria-label="Next month" onClick={() => shiftCalendar(1)}>&#8250;</button>
                        </div>
                        <div className="mc-grid">
                          {weekdayLabels.map((w) => <div className="mc-weekday" key={w}>{w}</div>)}
                          {cells.map((day, idx) => {
                            if (day === null) return <div className="mc-day mc-out" key={'e' + idx} aria-hidden="true"></div>;
                            const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                            const status = statusByDate.get(dateStr);
                            const label = `${monthNames[month - 1]} ${day}${status ? `, ${STATUS_LABELS[status] || status}` : ''}${dateStr === ts ? ', today' : ''}`;
                            const cls = ['mc-day'];
                            if (status) cls.push(`is-${status}`);
                            if (dateStr === ts) cls.push('is-today');
                            if (!status && dateStr > ts) cls.push('is-future');
                            return <div className={cls.join(' ')} key={dateStr} role="img" aria-label={label}><span className="mc-num">{day}</span>{status ? <span className="mc-dot"></span> : null}</div>;
                          })}
                        </div>
                        {statusByDate.size === 0 ? <p className="mc-note">No attendance recorded yet. It will show here after your teacher or leader records your pass.</p> : null}
                        <div className="mc-footer">
                          <div className="mc-legend">
                            <span className="mc-legend-item"><span className="mc-swatch is-present"></span>Present</span>
                            <span className="mc-legend-item"><span className="mc-swatch is-late"></span>Late</span>
                            <span className="mc-legend-item"><span className="mc-swatch is-absent"></span>Absent</span>
                          </div>
                          <div className="mc-actions">
                            <select className="mc-jump" aria-label="Jump to month" value={cm} onChange={(e) => setCalendarMonth(e.target.value)}>
                              {jumpMonths.map((key) => {
                                const [y, m] = key.split('-').map(Number);
                                return <option key={key} value={key}>{monthNames[m - 1]} {y}</option>;
                              })}
                            </select>
                            <button type="button" className="mc-today" onClick={() => setCalendarMonth(ts.slice(0, 7))}>Today</button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </>
          ) : null}

          {view === 'profile' ? (
            <>
              <section className="intro member-intro">
                <div className="intro-copy">
                  <p className="eyebrow">My profile</p>
                  <h1>My <em>profile</em></h1>
                  <p className="lede">See your details. Edit your name, username, address, or photo.</p>
                </div>
              </section>
              <section className="panel member-profile-summary">
                <div className="panel-head">
                  <div>
                    <h2>Profile details</h2>
                    <p>Your teacher or leader sees these details.</p>
                  </div>
                </div>
                <div className="member-profile-summary-body">
                  <div className="member-profile-summary-photo">
                    {photo ? <img className="profile-photo" src={photo} alt="My photo" /> : <span className="avatar avatar-sky profile-photo-fallback">{getInitials(name)}</span>}
                  </div>
                  <div className="member-profile-summary-info">
                    <p>{name}</p>
                    {username ? <p>@{username}</p> : null}
                    {address ? <p>{address}</p> : null}
                    <p className="member-profile-id">ID: {member.id ? String(member.id).replace(/-/g, '').slice(-10).toUpperCase() : '—'}</p>
                  </div>
                </div>
                <div className="member-profile-actions">
                  <button className="btn btn-primary" type="button" onClick={openEditDialog}>Edit profile</button>
                  <button className="btn btn-soft" type="button" onClick={openPasswordDialog}>Change password</button>
                  <button className="btn btn-ghost" type="button" onClick={() => signOut()}>Sign out</button>
                </div>
              </section>
            </>
          ) : null}
        </main>
      </div>

      {/* Edit profile dialog */}
      <dialog ref={editDialogRef} className="modal" aria-labelledby="editTitle" onClose={() => setEditOpen(false)}>
        <h2 id="editTitle">Edit profile</h2>
        <form onSubmit={saveEdit} noValidate>
          <div className="field">
            <label>Name</label>
            <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={60} />
          </div>
          <div className="field">
            <label>Username</label>
            <input type="text" value={editUsername} onChange={(e) => setEditUsername(e.target.value)} />
          </div>
          <div className="field">
            <label>Address</label>
            <textarea rows={2} value={editAddress} onChange={(e) => setEditAddress(e.target.value)} maxLength={300} />
          </div>
          <div className="field">
            <label>Photo</label>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoPick} />
            {editPhoto ? <img src={editPhoto} alt="preview" style={{ width: 80, height: 80, objectFit: 'cover', borderRadius: 8 }} /> : <span className="avatar avatar-sky">{getInitials(editName)}</span>}
          </div>
          {editError ? <p className="form-error" role="alert">{editError}</p> : null}
          <div className="modal-actions">
            <button className="btn btn-modal-cancel" type="button" onClick={() => setEditOpen(false)}>Cancel</button>
            <button className="btn btn-primary" type="submit" disabled={editBusy}>{editBusy ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      </dialog>

      {/* Password dialog */}
      <dialog ref={passwordDialogRef} className="modal" aria-labelledby="pwTitle" onClose={() => setPasswordOpen(false)}>
        <h2 id="pwTitle">Change password</h2>
        <form onSubmit={savePassword} noValidate>
          <div className="field">
            <label>Current password</label>
            <input type="password" value={curPw} onChange={(e) => setCurPw(e.target.value)} />
          </div>
          <div className="field">
            <label>New password</label>
            <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
          </div>
          <div className="field">
            <label>Confirm new password</label>
            <input type="password" value={confPw} onChange={(e) => setConfPw(e.target.value)} />
          </div>
          {pwError ? <p className="form-error" role="alert">{pwError}</p> : null}
          <div className="modal-actions">
            <button className="btn btn-modal-cancel" type="button" onClick={() => setPasswordOpen(false)}>Cancel</button>
            <button className="btn btn-primary" type="submit" disabled={pwBusy}>{pwBusy ? 'Saving…' : 'Save new password'}</button>
          </div>
        </form>
      </dialog>

      {/* Scan confirmation dialog */}
      <dialog ref={scanDialogRef} className="modal" aria-labelledby="scanTitle" onClose={() => setScanOpen(false)}>
        <h2 id="scanTitle">{scanTitle}</h2>
        <p>{scanText}</p>
        <div className="modal-actions">
          <button className="btn btn-primary" type="button" onClick={() => setScanOpen(false)}>OK</button>
        </div>
      </dialog>
    </div>
  );
}
