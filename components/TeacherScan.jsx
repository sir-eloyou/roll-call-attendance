'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import jsQR from 'jsqr';
import {
  clearSession,
  readSession,
  rememberActiveClass,
  readActiveClassId,
  rpc
} from '../lib/supabase-client.js';
import { loadClassesData } from '../lib/classes.js';
import AppHeader from './AppHeader.jsx';

function todayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function isDateStr(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export default function TeacherScan() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [classes, setClasses] = useState([]);
  const [activeClassId, setActiveClassId] = useState('');
  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [status, setStatus] = useState('present');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [scanResult, setScanResult] = useState({ kind: 'ready', title: 'Ready to scan', text: "Scan the member's permanent QR code from their ID card." });
  const [scanError, setScanError] = useState('');

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const loopTimerRef = useRef(null);
  const inFlightRef = useRef(false);
  const lastRawRef = useRef('');
  const lastRawAtRef = useRef(0);
  const lastTokenRef = useRef('');
  const lastTokenAtRef = useRef(0);

  const load = useCallback(async () => {
    try {
      setError('');
      const data = await loadClassesData();
      setClasses(data.classes);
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

  useEffect(() => {
    if (selectedDate) {
      // keep within today
    }
  }, [selectedDate]);

  const stopCamera = useCallback((updateUi = true) => {
    if (loopTimerRef.current) {
      clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      try { videoRef.current.pause(); } catch (e) {}
      videoRef.current.srcObject = null;
    }
    if (updateUi) {
      setCameraActive(false);
    }
  }, []);

  const setScanResultState = useCallback((kind, title, text) => {
    setScanResult({ kind: kind || 'ready', title: title || '', text: text || '' });
  }, []);

  const handleScannedPass = useCallback(async (raw) => {
    const text = String(raw || '').trim();
    if (!text) return;
    const now = Date.now();
    if (text === lastRawRef.current && now - lastRawAtRef.current < 1500) return;
    lastRawRef.current = text;
    lastRawAtRef.current = now;

    const match = text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    if (!match) {
      setScanResultState('error', 'Not a member pass', "Ask the member to show the QR pass from their Roll Call profile.");
      return;
    }
    const token = match[0];
    if (inFlightRef.current || (token === lastTokenRef.current && now - lastTokenAtRef.current < 1800)) return;
    lastTokenRef.current = token;
    lastTokenAtRef.current = now;
    inFlightRef.current = true;

    const classId = activeClassId;
    const date = selectedDate;
    const statusValue = status === 'late' ? 'late' : 'present';

    if (!classId) {
      inFlightRef.current = false;
      setScanError('Choose a class or quorum first.');
      return;
    }
    if (!isDateStr(date)) {
      inFlightRef.current = false;
      setScanError('Choose the meeting date first.');
      return;
    }
    setScanError('');
    setScanResultState('checking', 'Checking pass…', 'Please wait.');

    try {
      const data = await rpc('claim_attendance_by_qr', {
        p_token: token,
        p_class_id: classId,
        p_date: date,
        p_status: statusValue
      }, { auth: 'teacher' });

      if (data && data.ok) {
        setScanResultState('success', data.message || 'Attendance recorded.', 'Pass accepted. You can scan the next member.');
      } else {
        const message = (data && data.message) || 'Could not record attendance.';
        const code = data && data.code;
        if (code === 'already_marked') {
          setScanResultState('warn', message, 'No change was made.');
        } else {
          setScanResultState('error', message, code === 'not_in_class' ? 'Choose the right class or quorum.' : 'No attendance was recorded.');
        }
      }
    } catch (error) {
      if (error && error.isAuth) {
        clearSession();
        router.replace('/login');
        return;
      }
      setScanResultState('error', 'Could not check the pass.', (error && error.message) || 'Check your connection and try again.');
    } finally {
      inFlightRef.current = false;
    }
  }, [activeClassId, selectedDate, status, router]);

  const scanLoop = useCallback(() => {
    if (loopTimerRef.current) clearTimeout(loopTimerRef.current);
    loopTimerRef.current = setTimeout(() => {
      if (!streamRef.current || !videoRef.current) return;
      if (!inFlightRef.current && videoRef.current.readyState >= 2) {
        const video = videoRef.current;
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (width && height) {
          const scale = Math.min(1, 720 / Math.max(width, height));
          const canvas = canvasRef.current;
          if (canvas) {
            canvas.width = Math.max(1, Math.round(width * scale));
            canvas.height = Math.max(1, Math.round(height * scale));
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const result = jsQR(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' });
              if (result && result.data) handleScannedPass(result.data);
            }
          }
        }
      }
      scanLoop();
    }, 180);
  }, [handleScannedPass]);

  const startCamera = useCallback(async () => {
    setScanError('');
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setScanError('The camera is not available in this browser. Open the site in a browser that allows camera access.');
      return;
    }
    try {
      stopCamera(false);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      setScanResultState('ready', 'Scanning…', 'Hold the member pass inside the frame.');
      scanLoop();
    } catch (error) {
      stopCamera();
      const denied = error && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
      setScanError(denied
        ? 'Camera access was blocked. Allow camera access in your browser and try again.'
        : 'Could not open the camera. Check that another app is not using it.');
    }
  }, [stopCamera, scanLoop]);

  useEffect(() => {
    return () => stopCamera(false);
  }, [stopCamera]);

  if (loading) {
    return <div className="page-loading">Loading…</div>;
  }

  const today = todayStr();

  return (
    <>
      <AppHeader
        classes={classes}
        activeClassId={activeClassId}
        onPickClass={setActiveClassId}
        activeTab="Teacher scan"
        email={session && session.user ? session.user.email : ''}
        onSignOut={() => { clearSession(); router.replace('/login'); }}
      />
      <main className="page-main">
        <section className="intro" aria-labelledby="scanTitle">
          <div className="intro-copy">
            <p className="eyebrow">Member pass</p>
            <h1 id="scanTitle">Teacher scan</h1>
            <p className="lede">Choose a class or quorum and meeting first, then scan a member pass.</p>
          </div>
        </section>

        <section className="scan-controls" aria-label="Scan settings">
          <div className="field">
            <label htmlFor="scanClass">Class or quorum</label>
            <select id="scanClass" value={activeClassId} onChange={(event) => setActiveClassId(event.target.value)}>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="scanDate">Meeting date</label>
            <input
              type="date"
              id="scanDate"
              max={today}
              value={selectedDate <= today ? selectedDate : today}
              onChange={(event) => setSelectedDate(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="scanStatus">Record as</label>
            <select id="scanStatus" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="present">Present</option>
              <option value="late">Late</option>
            </select>
          </div>
        </section>

        <section className="scan-stage" aria-label="Camera">
          <div className="scan-video-wrap">
            <video ref={videoRef} playsInline muted />
            <canvas ref={canvasRef} hidden />
            {!cameraActive ? (
              <div className="scan-placeholder">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <p>Camera is off. Tap Start camera to scan a pass.</p>
              </div>
            ) : null}
            <div className="scan-frame" aria-hidden="true" />
          </div>
          <div className="scan-side">
            <div className={`scan-result scan-result-${scanResult.kind}`} role="status" aria-live="polite">
              <strong>{scanResult.title}</strong>
              <span>{scanResult.text}</span>
            </div>
            <div className="scan-actions">
              {!cameraActive ? (
                <button type="button" className="btn btn-primary" onClick={startCamera}>Start camera</button>
              ) : (
                <button type="button" className="btn btn-soft" onClick={() => stopCamera(true)}>Stop camera</button>
              )}
            </div>
            <p className="scan-hint">Each member has one permanent QR code. Scan it from their ID card.</p>
          </div>
        </section>

        {scanError ? <p className="form-error" role="alert">{scanError}</p> : null}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </main>
    </>
  );
}
