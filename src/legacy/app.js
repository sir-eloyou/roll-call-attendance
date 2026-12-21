import QRCode from 'qrcode';
import jsQR from 'jsqr';
import calendarize from 'calendarize';
import { createRouter } from './router.js';
import { buildMemberCardPdf } from './member-card-pdf.js';

(() => {
  'use strict';

  const STORAGE_KEY = 'rollcall-attendance-v2';
  const SESSION_KEY = 'rollcall-session-v1';
  const MEMBER_SESSION_KEY = 'rollcall-member-session-v1';
  const THEME_KEY = 'rollcall-theme-v1';
  const OAUTH_KEY = 'rollcall-oauth-v1';
  const OAUTH_REDIRECT = 'rollcall://auth-callback';
  const DEFAULT_CLASS_NAME = 'My Class or Quorum';
  const STATUSES = ['present', 'late', 'absent'];
  const STATUS_LABELS = {
    present: 'Present',
    late: 'Late',
    absent: 'Absent',
    unmarked: 'Not marked'
  };
  const AVATAR_TONES = ['sage', 'peach', 'sky', 'lilac', 'butter', 'rose'];

  const remoteConfig = window.ROLLCALL_CONFIG || {};
  const isRemote = Boolean(remoteConfig.supabaseUrl && remoteConfig.supabaseKey);
  const supabaseUrl = isRemote ? String(remoteConfig.supabaseUrl).replace(/\/+$/, '') : '';
  const apiBase = isRemote ? `${supabaseUrl}/rest/v1` : '';
  const authBase = isRemote ? `${supabaseUrl}/auth/v1` : '';
  const apiKey = isRemote ? String(remoteConfig.supabaseKey) : '';

  const JSON_HEADERS = { 'Content-Type': 'application/json', Prefer: 'return=minimal' };
  const REP_HEADERS = { 'Content-Type': 'application/json', Prefer: 'return=representation' };
  const UPSERT_HEADERS = { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' };
  const DELETE_HEADERS = { Prefer: 'return=minimal' };
  const DELETE_REP_HEADERS = { Prefer: 'return=representation' };

  const SAVE_STATES = {
    connecting: {
      text: 'Connecting to database…',
      title: 'Connecting to your online account.'
    },
    online: {
      text: 'Synced online',
      title: 'Your classes, members, and attendance are saved online.'
    },
    offline: {
      text: 'Offline — showing saved copy',
      title: 'Cannot reach the server. You are seeing the last copy saved on this device.'
    },
    local: {
      text: 'Saved on this device',
      title: 'Your changes are saved in this browser.'
    },
    'local-error': {
      text: 'Not saved — storage is blocked',
      title: 'This browser is blocking local storage. Use Download PDF to keep a copy.'
    }
  };

  const AUTH_COPY = {
    signin: {
      eyebrow: 'Welcome back',
      title: 'Sign in to Roll Call',
      lede: 'Use your email and password to open your classes.',
      submit: 'Sign in',
      toggle: 'New to Roll Call?',
      toggleLabel: 'Create an account',
      passwordAutocomplete: 'current-password'
    },
    signup: {
      eyebrow: 'Create your account',
      title: 'Start your attendance book',
      lede: 'Use your email to make an account. Your classes stay private to you.',
      submit: 'Create account',
      toggle: 'Already have an account?',
      toggleLabel: 'Sign in',
      passwordAutocomplete: 'new-password'
    },
    reset: {
      eyebrow: 'Reset password',
      title: 'Choose a new password',
      lede: 'Enter a new password for your Roll Call account.',
      submit: 'Update password',
      toggle: '',
      toggleLabel: '',
      passwordAutocomplete: 'new-password'
    },
    member: {
      eyebrow: 'Member access',
      title: 'Open your attendance record',
      lede: 'Enter your access code. On your first visit, you will create a password.',
      submit: 'Open my record',
      toggle: 'Teacher or leader?',
      toggleLabel: 'Sign in with email',
      passwordAutocomplete: 'current-password'
    }
  };

  const svg = (body, width = 2.2) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

  const ICONS = {
    present: svg('<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>'),
    late: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    absent: svg('<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>'),
    trash: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/>', 2),
    chevronRight: svg('<path d="m9 18 6-6-6-6"/>', 2.2),
    edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>', 2),
    history: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><path d="M16.5 16.5 19 19"/>', 2)
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    authScreen: $('authScreen'),
    authEyebrow: $('authEyebrow'),
    authTitle: $('authTitle'),
    authLede: $('authLede'),
    authForm: $('authForm'),
    authEmail: $('authEmail'),
    authPassword: $('authPassword'),
    authPasswordToggle: $('authPasswordToggle'),
    authEmailField: $('authEmailField'),
    authPasswordField: $('authPasswordField'),
    authPasswordLabel: $('authPasswordLabel'),
    authConfirmField: $('authConfirmField'),
    authConfirm: $('authConfirm'),
    authForgotRow: $('authForgotRow'),
    authForgot: $('authForgot'),
    authSocial: $('authSocial'),
    authDivider: $('authDivider'),
    authSwitch: $('authSwitch'),
    authError: $('authError'),
    authMessage: $('authMessage'),
    authSubmit: $('authSubmit'),
    authSwitchText: $('authSwitchText'),
    authToggle: $('authToggle'),
    authMemberBtn: $('authMemberBtn'),
    authMemberSwitch: $('authMemberSwitch'),
    authMemberField: $('authMemberField'),
    authMemberCode: $('authMemberCode'),
    oauthGoogle: $('oauthGoogle'),
    appPage: $('appPage'),
    memberPortal: $('memberPortal'),
    memberPortalName: $('memberPortalName'),
    memberSignOutBtn: $('memberSignOutBtn'),
    memberMenuBtn: $('memberMenuBtn'),
    memberMenu: $('memberMenu'),
    memberScanDialog: $('memberScanDialog'),
    memberScanTitle: $('memberScanTitle'),
    memberScanText: $('memberScanText'),
    memberScanCloseBtn: $('memberScanCloseBtn'),
    memberGreeting: $('memberGreeting'),
    memberStatPresent: $('memberStatPresent'),
    memberStatLate: $('memberStatLate'),
    memberStatAbsent: $('memberStatAbsent'),
    memberStatTotal: $('memberStatTotal'),
    memberQrCanvas: $('memberQrCanvas'),
    memberIdCode: $('memberIdCode'),
    memberClassSelect: $('memberClassSelect'),
    memberQrError: $('memberQrError'),
    memberAttendanceList: $('memberAttendanceList'),
    memberProfilePhotoBtn: $('memberProfilePhotoBtn'),
    memberProfilePhoto: $('memberProfilePhoto'),
    memberProfileInitials: $('memberProfileInitials'),
    memberProfileName: $('memberProfileName'),
    memberProfileUsername: $('memberProfileUsername'),
    memberProfileAddress: $('memberProfileAddress'),
    memberEditBtn: $('memberEditBtn'),
    memberEditMenuBtn: $('memberEditMenuBtn'),
    memberEditMenu: $('memberEditMenu'),
    memberEditDialog: $('memberEditDialog'),
    memberEditForm: $('memberEditForm'),
    memberEditPhotoBtn: $('memberEditPhotoBtn'),
    memberEditPhotoPreview: $('memberEditPhotoPreview'),
    memberEditInitials: $('memberEditInitials'),
    memberPhotoInput: $('memberPhotoInput'),
    memberPhotoRemoveBtn: $('memberPhotoRemoveBtn'),
    memberEditName: $('memberEditName'),
    memberEditUsername: $('memberEditUsername'),
    memberEditAddress: $('memberEditAddress'),
    memberEditNameField: $('memberEditNameField'),
    memberEditUsernameField: $('memberEditUsernameField'),
    memberEditAddressField: $('memberEditAddressField'),
    memberEditError: $('memberEditError'),
    memberEditCancel: $('memberEditCancel'),
    memberEditSubmit: $('memberEditSubmit'),
    memberPasswordBtn: $('memberPasswordBtn'),
    memberPasswordDialog: $('memberPasswordDialog'),
    memberPasswordForm: $('memberPasswordForm'),
    memberCurrentPassword: $('memberCurrentPassword'),
    memberNewPassword: $('memberNewPassword'),
    memberConfirmPassword: $('memberConfirmPassword'),
    memberCurrentPasswordField: $('memberCurrentPasswordField'),
    memberNewPasswordField: $('memberNewPasswordField'),
    memberConfirmPasswordField: $('memberConfirmPasswordField'),
    memberPasswordError: $('memberPasswordError'),
    memberPasswordCancel: $('memberPasswordCancel'),
    memberPasswordSubmit: $('memberPasswordSubmit'),
    memberInfoView: $('memberInfoView'),
    photoDialog: $('photoDialog'),
    photoDialogImg: $('photoDialogImg'),
    photoDialogCaption: $('photoDialogCaption'),
    photoDialogClose: $('photoDialogClose'),
    memberCardZoomBtn: $('memberCardZoomBtn'),
    memberCardPdfBtn: $('memberCardPdfBtn'),
    cardZoomDownload: $('cardZoomDownload'),
    cardZoomDialog: $('cardZoomDialog'),
    cardZoomStage: $('cardZoomStage'),
    cardZoomClose: $('cardZoomClose'),
    classBar: $('classBar'),
    classBarToggle: $('classBarToggle'),
    classMenu: $('classMenu'),
    classSelect: $('classSelect'),
    newClassBtn: $('newClassBtn'),
    scanOpenBtn: $('scanOpenBtn'),
    memberCodesBtn: $('memberCodesBtn'),
    renameClassBtn: $('renameClassBtn'),
    deleteClassBtn: $('deleteClassBtn'),
    accountEmail: $('accountEmail'),
    accountMenuBtn: $('accountMenuBtn'),
    headerMenuBtn: $('headerMenuBtn'),
    headerMenu: $('headerMenu'),
    headerMenuEmail: $('headerMenuEmail'),
    headerMenuClass: $('headerMenuClass'),
    headerMenuAdmin: $('headerMenuAdmin'),
    headerMenuSignOut: $('headerMenuSignOut'),
    signOutBtn: $('signOutBtn'),
    saveStatus: $('saveStatus'),
    saveText: $('saveText'),
    exportTop: $('exportTop'),
    dateEyebrow: $('dateEyebrow'),
    pageTitle: $('pageTitle'),
    statTotal: $('statTotal'),
    statPresent: $('statPresent'),
    statLate: $('statLate'),
    statAbsent: $('statAbsent'),
    statUnmarked: $('statUnmarked'),
    tabAttendance: $('tabAttendance'),
    tabHistory: $('tabHistory'),
    historyCount: $('historyCount'),
    dateNav: $('dateNav'),
    prevDate: $('prevDate'),
    datePicker: $('datePicker'),
    nextDate: $('nextDate'),
    todayBtn: $('todayBtn'),
    attendanceView: $('attendanceView'),
    rollTitle: $('rollTitle'),
    rollSub: $('rollSub'),
    jumpAddBtn: $('jumpAddBtn'),
    markAllBtn: $('markAllBtn'),
    clearBtn: $('clearBtn'),
    progressWrap: $('progressWrap'),
    progressFill: $('progressFill'),
    progressLabel: $('progressLabel'),
    studentList: $('studentList'),
    emptyState: $('emptyState'),
    emptyAddBtn: $('emptyAddBtn'),
    addPanel: $('addPanel'),
    addForm: $('addForm'),
    studentName: $('studentName'),
    studentSearch: $('studentSearch'),
    studentSort: $('studentSort'),
    dayNote: $('dayNote'),
    dayNoteWrap: $('dayNoteWrap'),
    editNote: $('editNote'),
    historyDialog: $('historyDialog'),
    historyDialogSub: $('historyDialogSub'),
    memberHistoryList: $('memberHistoryList'),
    historyCloseBtn: $('historyCloseBtn'),
    nameField: $('nameField'),
    formError: $('formError'),
    historyView: $('historyView'),
    historyList: $('historyList'),
    historyEmpty: $('historyEmpty'),
    historyBackBtn: $('historyBackBtn'),
    exportHistory: $('exportHistory'),
    toast: $('toast'),
    toastMessage: $('toastMessage'),
    toastAction: $('toastAction'),
    footerClass: $('footerClass'),
    teacherNav: $('teacherNav'),
    pageAttendance: $('pageAttendance'),
    pageHistory: $('pageHistory'),
    pageMembers: $('pageMembers'),
    pageClasses: $('pageClasses'),
    pageCodes: $('pageCodes'),
    pageSettings: $('pageSettings'),
    membersPageSub: $('membersPageSub'),
    membersPageList: $('membersPageList'),
    memberAccountsSub: $('memberAccountsSub'),
    memberAccountsList: $('memberAccountsList'),
    newMemberForm: $('newMemberForm'),
    newMemberName: $('newMemberName'),
    newMemberBtn: $('newMemberBtn'),
    newMemberError: $('newMemberError'),
    membersAddBtn: $('membersAddBtn'),
    classesPageNewBtn: $('classesPageNewBtn'),
    classesPageRenameBtn: $('classesPageRenameBtn'),
    classesPageDeleteBtn: $('classesPageDeleteBtn'),
    classesPageSub: $('classesPageSub'),
    classesPageList: $('classesPageList'),
    pageAdmin: $('pageAdmin'),
    adminClassForm: $('adminClassForm'),
    adminClassName: $('adminClassName'),
    adminClassBtn: $('adminClassBtn'),
    adminClassError: $('adminClassError'),
    adminClassesSub: $('adminClassesSub'),
    adminClassList: $('adminClassList'),
    adminSelectedPanel: $('adminSelectedPanel'),
    adminSelectedTitle: $('adminSelectedTitle'),
    adminSelectedSub: $('adminSelectedSub'),
    adminMemberForm: $('adminMemberForm'),
    adminMemberName: $('adminMemberName'),
    adminMemberBtn: $('adminMemberBtn'),
    adminMemberError: $('adminMemberError'),
    adminMembersSub: $('adminMembersSub'),
    adminMemberList: $('adminMemberList'),
    codesPageCopyAllBtn: $('codesPageCopyAllBtn'),
    codesPageList: $('codesPageList'),
    settingsEmail: $('settingsEmail'),
    settingsSignOutBtn: $('settingsSignOutBtn'),
    memberNav: $('memberNav'),
    pageMemberHome: $('pageMemberHome'),
    pageMemberHistory: $('pageMemberHistory'),
    pageMemberProfile: $('pageMemberProfile'),
    memberProfileSummaryPhoto: $('memberProfileSummaryPhoto'),
    memberProfileSummaryInitials: $('memberProfileSummaryInitials'),
    memberProfileSummaryName: $('memberProfileSummaryName'),
    memberProfileSummaryUsername: $('memberProfileSummaryUsername'),
    memberProfileSummaryAddress: $('memberProfileSummaryAddress'),
    memberProfileSummaryCode: $('memberProfileSummaryCode'),
    memberProfileEditBtn: $('memberProfileEditBtn'),
    memberProfilePasswordBtn: $('memberProfilePasswordBtn'),
    memberProfileSignOutBtn: $('memberProfileSignOutBtn'),
    confirmDialog: $('confirmDialog'),
    confirmIcon: $('confirmIcon'),
    confirmTitle: $('confirmTitle'),
    confirmMessage: $('confirmMessage'),
    confirmCancel: $('confirmCancel'),
    confirmOk: $('confirmOk'),
    editDialog: $('editDialog'),
    editForm: $('editForm'),
    editName: $('editName'),
    editNameField: $('editNameField'),
    editError: $('editError'),
    editCancel: $('editCancel'),
    editSubmit: $('editSubmit'),
    classDialog: $('classDialog'),
    classDialogTitle: $('classDialogTitle'),
    classDialogLede: $('classDialogLede'),
    classForm: $('classForm'),
    classNameInput: $('classNameInput'),
    classNameField: $('classNameField'),
    classError: $('classError'),
    classCancel: $('classCancel'),
    classSubmit: $('classSubmit'),
    classCopyBox: $('classCopyBox'),
    classStartEmpty: $('classStartEmpty'),
    classStartCopy: $('classStartCopy'),
    classCopyFields: $('classCopyFields'),
    classCopySource: $('classCopySource'),
    classCopySelectAll: $('classCopySelectAll'),
    classCopyClear: $('classCopyClear'),
    classCopyCount: $('classCopyCount'),
    classCopyList: $('classCopyList'),
    classCopyHint: $('classCopyHint'),
    codesDialog: $('codesDialog'),
    codesDialogSub: $('codesDialogSub'),
    codesList: $('codesList'),
    codesCopyAllBtn: $('codesCopyAllBtn'),
    codesCloseBtn: $('codesCloseBtn'),
    scanDialog: $('scanDialog'),
    scanClass: $('scanClass'),
    scanDate: $('scanDate'),
    scanStatus: $('scanStatus'),
    scanVideo: $('scanVideo'),
    scanCanvas: $('scanCanvas'),
    scanPlaceholder: $('scanPlaceholder'),
    scanResult: $('scanResult'),
    scanResultTitle: $('scanResultTitle'),
    scanResultText: $('scanResultText'),
    scanStartBtn: $('scanStartBtn'),
    scanStopBtn: $('scanStopBtn'),
    scanCloseBtn: $('scanCloseBtn'),
    scanError: $('scanError'),
    openBulkBtn: $('openBulkBtn'),
    bulkDialog: $('bulkDialog'),
    bulkForm: $('bulkForm'),
    bulkInput: $('bulkInput'),
    bulkField: $('bulkField'),
    bulkModeNew: $('bulkModeNew'),
    bulkModeSaved: $('bulkModeSaved'),
    bulkSavedFields: $('bulkSavedFields'),
    bulkSavedList: $('bulkSavedList'),
    bulkSavedCount: $('bulkSavedCount'),
    bulkSavedSelectAll: $('bulkSavedSelectAll'),
    bulkSavedClear: $('bulkSavedClear'),
    bulkSavedHint: $('bulkSavedHint'),
    bulkNewHint: $('bulkNewHint'),
    bulkError: $('bulkError'),
    bulkCancel: $('bulkCancel'),
    bulkSubmit: $('bulkSubmit'),
    exportDialog: $('exportDialog'),
    exportForm: $('exportForm'),
    exportDay: $('exportDay'),
    exportOneFields: $('exportOneFields'),
    exportFrom: $('exportFrom'),
    exportTo: $('exportTo'),
    exportMember: $('exportMember'),
    exportMemberFields: $('exportMemberFields'),
    exportRangeFields: $('exportRangeFields'),
    exportRangeTitle: $('exportRangeTitle'),
    exportCondition: $('exportConditionFields'),
    exportError: $('exportError'),
    exportAllHint: $('exportAllHint'),
    exportHint: $('exportHint'),
    exportCancel: $('exportCancel'),
    exportSubmit: $('exportSubmit'),
    selectModeBtn: $('selectModeBtn'),
    bulkBar: $('bulkBar'),
    bulkCount: $('bulkCount'),
    bulkSelectAllBtn: $('bulkSelectAllBtn'),
    bulkClearSelBtn: $('bulkClearSelBtn'),
    bulkDoneBtn: $('bulkDoneBtn'),
    bulkUnmarkBtn: $('bulkUnmarkBtn'),
    bulkRemoveBtn: $('bulkRemoveBtn')
  };

  const exportScopeInputs = Array.from(document.querySelectorAll('input[name="exportScope"]'));

  const controlsEl = document.querySelector('.controls');
  const addSubmitBtn = els.addForm.querySelector('button[type="submit"]');
  const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Date helpers ---------- */

  const pad = (number) => String(number).padStart(2, '0');

  function toDateStr(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function getTodayStr() {
    return toDateStr(new Date());
  }

  function parseDateStr(dateStr) {
    const [year, month, day] = dateStr.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  function isDateStr(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value);
  }

  const longDateFmt = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  const weekdayShortFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short' });
  const dayMonthFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });
  const dayMonthYearFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const memberWeekdayFmt = new Intl.DateTimeFormat('en-US', { weekday: 'long' });
  const memberDateFmt = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  function formatLong(dateStr) {
    return longDateFmt.format(parseDateStr(dateStr));
  }

  function formatRollDate(dateStr) {
    const date = parseDateStr(dateStr);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return (sameYear ? dayMonthFmt : dayMonthYearFmt).format(date);
  }

  /* ---------- Local storage, session, and sync status ---------- */

  function checkStorage() {
    try {
      const testKey = '__rollcall_test__';
      localStorage.setItem(testKey, '1');
      localStorage.removeItem(testKey);
      return true;
    } catch (error) {
      return false;
    }
  }

  let storageOK = checkStorage();
  let session = null;
  let currentUser = null;
  let authMode = 'signin';
  let authBusy = false;
  let memberNeedsPassword = false;
  let memberAwaitingPassword = false;
  let oauthBusy = false;
  let refreshPromise = null;
  let state = emptyState();
  let selectedDate = getTodayStr();
  let activeView = 'attendance';
  let pendingConfirm = null;
  let toastTimer = null;
  let toastCallback = null;

  // Database mode state.
  let remoteOnline = !isRemote;
  let dbAvailable = !isRemote;
  let initialSyncDone = !isRemote;
  let pendingMarks = 0;
  let pendingBulk = false;
  let addInFlight = false;
  let bulkInFlight = false;
  let bulkMode = 'new';
  let classInFlight = false;
  let switchingClass = false;
  let syncingQueue = false;
  let classDialogMode = 'create';
  let classRenameId = '';
  let editingStudentId = null;
  let editInFlight = false;
  let memberCreateInFlight = false;
  let selectionMode = false;
  const selectedStudentIds = new Set();

  // Member portal state.
  let memberSession = null;
  let memberProfileData = null;
  let memberPollTimer = null;
  let memberQrRenderedId = '';
  let memberScanSeeded = false;
  let memberScanPollBusy = false;
  const memberScanSeen = new Map();
  let memberSelectedClassId = '';
  let memberCalendarMonth = '';
  let memberEditPhotoData = '';
  let memberEditPhotoTouched = false;
  let memberProfileBusy = false;
  let memberPasswordBusy = false;

  const router = createRouter({
    routes: [
      { path: '/login' },
      { path: '/signup' },
      { path: '/attendance' },
      { path: '/history' },
      { path: '/members' },
      { path: '/classes' },
      { path: '/codes' },
      { path: '/settings' },
      { path: '/me' },
      { path: '/me/history' },
      { path: '/me/profile' }
    ],
    onChange: handleRouteChange
  });

  // Teacher scanner state.
  let scanStream = null;
  let scanLoopTimer = null;
  let scanInFlight = false;
  let scanLastToken = '';
  let scanLastAt = 0;
  let scanLastRaw = '';
  let scanLastRawAt = 0;

  function emptyState() {
    return { classes: [], activeClassId: null, students: [], members: [], records: {}, dayNotes: {} };
  }

  function cacheKey() {
    return currentUser ? `${STORAGE_KEY}:${currentUser.id}` : STORAGE_KEY;
  }

  function sanitizeState(data) {
    const classes = [];
    const seenClasses = new Set();
    if (data && Array.isArray(data.classes)) {
      for (const item of data.classes) {
        if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
        const name = item.name.trim().slice(0, 60);
        const id = item.id.slice(0, 80);
        if (!name || !id || seenClasses.has(id)) continue;
        seenClasses.add(id);
        classes.push({ id, name });
      }
    }

    const students = [];
    const seenIds = new Set();
    if (data && Array.isArray(data.students)) {
      for (const item of data.students) {
        if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
        const name = item.name.trim().slice(0, 60);
        const id = item.id.slice(0, 80);
        const classId = typeof item.class_id === 'string' ? item.class_id : '';
        if (!name || !id || seenIds.has(id) || !seenClasses.has(classId)) continue;
        seenIds.add(id);
        students.push({
          id,
          name,
          class_id: classId,
          note: typeof item.note === 'string' ? item.note.trim().slice(0, 500) : '',
          member_id: typeof item.member_id === 'string' ? item.member_id : ''
        });
      }
    }

    const members = [];
    const seenMembers = new Set();
    if (data && Array.isArray(data.members)) {
      for (const item of data.members) {
        if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
        const id = item.id.slice(0, 80);
        const accessCode = typeof item.access_code === 'string' ? item.access_code : '';
        if (!id || !accessCode || seenMembers.has(id)) continue;
        seenMembers.add(id);
        members.push({ id, name: item.name.trim().slice(0, 60), access_code: accessCode });
      }
    }

    const records = {};
    if (data && data.records && typeof data.records === 'object' && !Array.isArray(data.records)) {
      for (const [date, record] of Object.entries(data.records)) {
        if (!isDateStr(date) || !record || typeof record !== 'object') continue;
        const clean = {};
        for (const [id, status] of Object.entries(record)) {
          if (seenIds.has(id) && STATUSES.includes(status)) clean[id] = status;
        }
        if (Object.keys(clean).length) records[date] = clean;
      }
    }

    const activeClassId =
      data && typeof data.activeClassId === 'string' && seenClasses.has(data.activeClassId)
        ? data.activeClassId
        : classes.length
          ? classes[0].id
          : null;

    const dayNotes = {};
    if (data && data.dayNotes && typeof data.dayNotes === 'object' && !Array.isArray(data.dayNotes)) {
      for (const [classId, notes] of Object.entries(data.dayNotes)) {
        if (!seenClasses.has(classId) || !notes || typeof notes !== 'object' || Array.isArray(notes)) continue;
        const clean = {};
        for (const [date, note] of Object.entries(notes)) {
          if (!isDateStr(date) || typeof note !== 'string') continue;
          clean[date] = note.trim().slice(0, 500);
        }
        if (Object.keys(clean).length) dayNotes[classId] = clean;
      }
    }

    return { classes, activeClassId, students, members, records, dayNotes };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(cacheKey());
      if (!raw) return emptyState();
      return sanitizeState(JSON.parse(raw));
    } catch (error) {
      return emptyState();
    }
  }

  function setSaveStatus(kind) {
    const meta = SAVE_STATES[kind] || SAVE_STATES.local;
    els.saveStatus.classList.toggle('is-error', kind === 'offline' || kind === 'local-error');
    els.saveStatus.classList.toggle('is-syncing', kind === 'connecting');
    els.saveText.textContent = meta.text;
    els.saveStatus.title = meta.title;
  }

  // Used in local-only mode.
  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      if (!storageOK) {
        storageOK = true;
        setSaveStatus('local');
      }
      return true;
    } catch (error) {
      storageOK = false;
      setSaveStatus('local-error');
      return false;
    }
  }

  // Used in database mode to keep a copy for quick and offline loading.
  function cacheState() {
    try {
      localStorage.setItem(cacheKey(), JSON.stringify(state));
      return true;
    } catch (error) {
      return false;
    }
  }

  function pendingQueueKey() {
    return `${STORAGE_KEY}:pending:${currentUser ? currentUser.id : 'anon'}`;
  }

  function loadPendingQueue() {
    try {
      const raw = localStorage.getItem(pendingQueueKey());
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }

  function savePendingQueue(queue) {
    try {
      localStorage.setItem(pendingQueueKey(), JSON.stringify(queue));
      return true;
    } catch (error) {
      return false;
    }
  }

  function enqueueAttendance(op) {
    const queue = loadPendingQueue();
    queue.push({ ...op, createdAt: new Date().toISOString() });
    savePendingQueue(queue);
  }

  async function syncPendingQueue() {
    if (!isRemote || !session || syncingQueue) return;
    const queue = loadPendingQueue();
    if (!queue.length) return;

    syncingQueue = true;
    let syncedAny = false;
    try {
      for (let index = 0; index < queue.length; index += 1) {
        const op = queue[index];
        try {
          if (op.type === 'upsert') {
            await apiRequest('attendance?on_conflict=attendance_date,student_id', {
              method: 'POST',
              headers: UPSERT_HEADERS,
              body: JSON.stringify(op.rows)
            });
          } else if (op.type === 'delete') {
            await apiRequest(`attendance?attendance_date=eq.${op.date}&student_id=in.(${op.ids.map(encodeURIComponent).join(',')})`, {
              method: 'DELETE',
              headers: DELETE_HEADERS
            });
          }
          syncedAny = true;
        } catch (error) {
          savePendingQueue(loadPendingQueue().slice(index));
          if (error && error.isAuth) {
            handleAuthLost();
            return;
          }
          markRemoteOffline();
          return;
        }
      }

      const leftover = loadPendingQueue().slice(queue.length);
      savePendingQueue(leftover);
      if (!leftover.length) {
        try {
          state = await fetchRemoteState();
          markRemoteOnline();
          cacheState();
          renderAll();
          renderClassBar();
        } catch (refreshError) {
          markRemoteOffline();
        }
      }
      if (syncedAny) showToast('Offline changes synced.');
    } finally {
      syncingQueue = false;
    }
  }

  function notifyStorageBlocked() {
    showToast('Changes are not saved. This browser is blocking local storage.');
  }

  function markRemoteOnline() {
    remoteOnline = true;
    dbAvailable = true;
    setSaveStatus('online');
  }

  function markRemoteOffline() {
    remoteOnline = false;
    setSaveStatus('offline');
  }

  function canWrite() {
    if (!isRemote || dbAvailable) return true;
    showToast(
      initialSyncDone
        ? 'Cannot reach the database. Check your connection, then reload the page.'
        : 'Still connecting to the database. Please try again in a moment.'
    );
    return false;
  }

  /* ---------- Supabase auth ---------- */

  function readStoredSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (
        !data ||
        typeof data.access_token !== 'string' ||
        typeof data.refresh_token !== 'string' ||
        !data.user ||
        typeof data.user.id !== 'string'
      ) {
        return null;
      }
      return {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAt: Number(data.expires_at) || 0,
        user: { id: data.user.id, email: data.user.email || '' }
      };
    } catch (error) {
      return null;
    }
  }

  function writeStoredSession() {
    if (!session) return;
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        access_token: session.accessToken,
        refresh_token: session.refreshToken,
        expires_at: session.expiresAt,
        user: { id: session.user.id, email: session.user.email }
      }));
    } catch (error) {
      // The session stays in memory.
    }
  }

  function forgetSession() {
    session = null;
    currentUser = null;
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (error) {
      // Nothing else to clear.
    }
  }

  function authError(message) {
    const error = new Error(message);
    error.isAuth = true;
    return error;
  }

  async function authRequest(path, options = {}) {
    const headers = {
      apikey: apiKey,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;

    let response;
    try {
      response = await fetch(`${authBase}/${path}`, {
        method: options.method || 'POST',
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined
      });
    } catch (error) {
      throw new Error('Could not reach the server. Check your internet connection.');
    }

    let data = null;
    try {
      const text = await response.text();
      data = text ? JSON.parse(text) : null;
    } catch (error) {
      data = null;
    }

    if (!response.ok) {
      const raw = (data && (data.error_description || data.msg || data.message || data.error)) || '';
      const error = authError(raw || `Request failed (${response.status}).`);
      error.status = response.status;
      error.code = (data && (data.error_code || data.error)) || '';
      throw error;
    }

    return data;
  }

  function setSessionFromAuth(data) {
    if (!data || typeof data.access_token !== 'string' || !data.user || typeof data.user.id !== 'string') {
      return false;
    }
    session = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || (session ? session.refreshToken : ''),
      expiresAt: Number(data.expires_at) || Math.floor(Date.now() / 1000) + (Number(data.expires_in) || 3600),
      user: { id: data.user.id, email: data.user.email || '' }
    };
    currentUser = session.user;
    writeStoredSession();
    return true;
  }

  async function refreshSession() {
    if (!session || !session.refreshToken) {
      throw authError('Your session has ended. Sign in again.');
    }
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
      try {
        const data = await authRequest('token?grant_type=refresh_token', {
          body: { refresh_token: session.refreshToken }
        });
        if (!setSessionFromAuth(data)) {
          throw authError('Your session has ended. Sign in again.');
        }
      } catch (error) {
        error.isAuth = true;
        throw error;
      } finally {
        refreshPromise = null;
      }
    })();

    return refreshPromise;
  }

  async function ensureFreshSession() {
    if (!session) throw authError('Sign in to continue.');
    const now = Math.floor(Date.now() / 1000);
    if (session.expiresAt && now > session.expiresAt - 30) {
      await refreshSession();
    }
    return session.accessToken;
  }

  function authErrorMessage(error) {
    const raw = String((error && error.message) || '').toLowerCase();
    const code = String((error && error.code) || '').toLowerCase();

    if (raw.includes('invalid login') || raw.includes('invalid credentials') || code === 'invalid_credentials') {
      return 'Email or password is wrong.';
    }
    if (raw.includes('email not confirmed') || code === 'email_not_confirmed') {
      return 'Please confirm your email first. Open the link we sent you, then sign in to Roll Call.';
    }
    if (
      (raw.includes('already') && raw.includes('registered')) ||
      code === 'user_already_exists' ||
      code === 'email_exists'
    ) {
      return 'This email already has an account. Sign in instead.';
    }
    if (raw.includes('password') && (raw.includes('6') || raw.includes('least') || raw.includes('weak') || raw.includes('short'))) {
      return 'Use a password with at least 6 characters.';
    }
    if (raw.includes('rate') || raw.includes('too many') || raw.includes('security purposes')) {
      return 'Too many tries. Wait a minute and try again.';
    }
    if (raw.includes('expired') || code === 'otp_expired') {
      return 'That link is old or already used. Request a new one.';
    }
    if (raw.includes('could not reach')) return error.message;
    if (error && error.isAuth) return 'Sign in failed. Check your email and password.';
    return 'Something went wrong. Check your connection and try again.';
  }

  /* ---------- Google sign in (OAuth with PKCE) ---------- */

  function base64Url(bytes) {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function randomVerifier() {
    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    return base64Url(bytes);
  }

  async function codeChallenge(verifier) {
    const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    return base64Url(new Uint8Array(digest));
  }

  function oauthRedirectUrl() {
    if (window.AndroidApp && typeof window.AndroidApp.startOAuth === 'function') {
      return OAUTH_REDIRECT;
    }
    return `${window.location.origin}${window.location.pathname}`;
  }

  function readOAuthParams(search) {
    const params = new URLSearchParams(search || '');
    const code = params.get('code');
    const error = params.get('error_description') || params.get('error');
    const errorCode = params.get('error_code') || '';
    return (code || error || errorCode) ? { code, error, errorCode } : null;
  }

  function readAuthRedirect() {
    const query = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const accessToken = query.get('access_token') || hash.get('access_token');
    const refreshToken = query.get('refresh_token') || hash.get('refresh_token');
    const redirectType = query.get('type') || hash.get('type') || '';
    if (accessToken && refreshToken) {
      return {
        tokens: {
          access_token: accessToken,
          refresh_token: refreshToken,
          expires_in: query.get('expires_in') || hash.get('expires_in'),
          type: redirectType
        }
      };
    }

    const params = new URLSearchParams(query);
    for (const [key, value] of hash) params.set(key, value);
    const code = params.get('code');
    const error = params.get('error_description') || params.get('error');
    const errorCode = params.get('error_code') || '';
    if (code || error || errorCode) return { params: { code, error, errorCode, type: redirectType } };
    return null;
  }

  function readPendingOAuth() {
    try {
      const raw = localStorage.getItem(OAUTH_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data.verifier !== 'string' || !data.verifier) return null;
      if (!data.createdAt || Date.now() - Number(data.createdAt) > 10 * 60 * 1000) return null;
      return data;
    } catch (error) {
      return null;
    }
  }

  function clearPendingOAuth() {
    try {
      localStorage.removeItem(OAUTH_KEY);
    } catch (error) {
      // Nothing else to clear.
    }
  }

  function resetOAuthBusy() {
    oauthBusy = false;
    if (els.oauthGoogle) els.oauthGoogle.disabled = false;
  }

  async function startOAuth(provider) {
    if (!isRemote || oauthBusy || authBusy) return;
    const label = 'Google';
    setAuthError('');
    setAuthMessage('');

    if (!window.crypto || !window.crypto.subtle || typeof TextEncoder === 'undefined') {
      setAuthError(`Could not start ${label} sign in in this browser. Use your email instead.`);
      return;
    }

    oauthBusy = true;
    els.oauthGoogle.disabled = true;

    try {
      const verifier = randomVerifier();
      const challenge = await codeChallenge(verifier);
      try {
        localStorage.setItem(OAUTH_KEY, JSON.stringify({
          provider,
          verifier,
          createdAt: Date.now()
        }));
      } catch (error) {
        // The redirect cannot finish without the verifier.
        throw new Error('storage');
      }

      const scopes = 'email profile';
      const url = `${authBase}/authorize?provider=${encodeURIComponent(provider)}`
        + `&redirect_to=${encodeURIComponent(oauthRedirectUrl())}`
        + `&scopes=${encodeURIComponent(scopes)}`
        + `&code_challenge=${encodeURIComponent(challenge)}`
        + `&code_challenge_method=s256`;

      if (window.AndroidApp && typeof window.AndroidApp.startOAuth === 'function') {
        window.AndroidApp.startOAuth(url);
        return;
      }
      window.location.href = url;
    } catch (error) {
      resetOAuthBusy();
      clearPendingOAuth();
      setAuthError(`Could not start ${label} sign in. Try again or use your email.`);
    }
  }

  async function completeOAuth(params) {
    const pending = readPendingOAuth();
    const label = 'Google';
    clearPendingOAuth();
    resetOAuthBusy();
    showAuth('signin');

    const rawError = `${params.error || ''} ${params.errorCode || ''}`.toLowerCase();
    if (rawError.trim()) {
      const cancelled = rawError.includes('denied') || rawError.includes('cancel');
      const linkProblem = rawError.includes('expired') || rawError.includes('invalid') || rawError.includes('otp');
      if (linkProblem) {
        setAuthError('That link is old or already used. Sign in, or sign up again for a new link.');
      } else if (cancelled) {
        setAuthError('Sign in was cancelled. Try again.');
      } else if (pending) {
        setAuthError(`Could not sign in with ${label}. Try again or use your email.`);
      } else {
        setAuthError('Could not confirm your email. Sign in, or sign up again for a new link.');
      }
      return false;
    }

    if (!pending || !params.code) {
      setAuthError('That sign in link expired. Click the button again.');
      return false;
    }

    setAuthMessage(`Signing you in with ${label}…`);
    try {
      const data = await authRequest('token?grant_type=pkce', {
        body: { auth_code: params.code, code_verifier: pending.verifier }
      });
      if (!setSessionFromAuth(data)) throw new Error('Could not sign in. Try again.');
      setAuthMessage('');
      await enterApp();
      showToast(`Signed in with ${label}. Welcome back.`);
      return true;
    } catch (error) {
      setAuthMessage('');
      const message = error && String(error.message || '').includes('Could not reach')
        ? error.message
        : `Could not finish ${label} sign in. Try again or use your email.`;
      setAuthError(message);
      return false;
    }
  }

  async function completeEmailConfirmation(tokens) {
    resetOAuthBusy();
    showAuth('signin');
    setAuthMessage('Checking your email confirmation…');
    try {
      const user = await authRequest('user', { method: 'GET', token: tokens.access_token });
      if (!user || typeof user.id !== 'string') throw new Error('Could not confirm your email.');
      if (!setSessionFromAuth({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_in: tokens.expires_in,
        user
      })) {
        throw new Error('Could not confirm your email.');
      }
      setAuthMessage('');
      await enterApp();
      showToast('Email confirmed. Welcome to Roll Call.');
      return true;
    } catch (error) {
      setAuthMessage('');
      setAuthError('That confirmation link is old or already used. Sign in with your email and password.');
      return false;
    }
  }

  async function completePasswordRecovery(tokens) {
    resetOAuthBusy();
    showAuth('reset');
    setAuthMessage('Checking your reset link…');
    try {
      const user = await authRequest('user', { method: 'GET', token: tokens.access_token });
      if (!user || typeof user.id !== 'string') throw new Error('Could not check the reset link.');
      if (!setSessionFromAuth({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_in: tokens.expires_in,
        user
      })) {
        throw new Error('Could not check the reset link.');
      }
      setAuthMessage('');
      els.authEmail.value = user.email || '';
      els.authPassword.focus();
      return true;
    } catch (error) {
      setAuthMessage('');
      showAuth('signin');
      setAuthError('That reset link is old or already used. Request a new one.');
      return false;
    }
  }

  window.onNativeOAuthCallback = async function (url) {
    if (session) return;
    let params = null;
    try {
      const parsed = new URL(String(url));
      if (parsed.protocol !== 'rollcall:' || parsed.hostname !== 'auth-callback') return;
      params = readOAuthParams(parsed.search);
    } catch (error) {
      params = null;
    }
    if (!params) {
      resetOAuthBusy();
      showAuth('signin');
      setAuthError('Could not finish sign in. Try again.');
      return;
    }
    await completeOAuth(params);
  };

  window.onNativeOAuthError = function (message) {
    resetOAuthBusy();
    clearPendingOAuth();
    if (!els.authScreen.hidden) setAuthError(message || 'Could not open the sign-in page.');
  };

  /* ---------- Supabase data access ---------- */

  async function apiRequest(path, options = {}) {
    const token = isRemote ? await ensureFreshSession() : apiKey;
    const headers = {
      apikey: apiKey,
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    };

    let response;
    try {
      response = await fetch(`${apiBase}/${path}`, { ...options, headers });
    } catch (error) {
      throw new Error('Could not reach the database.');
    }

    if (!response.ok) {
      let detail = '';
      try {
        detail = await response.text();
      } catch (error) {
        detail = '';
      }
      const error = new Error(`Database error ${response.status}${detail ? `: ${detail.slice(0, 240)}` : ''}`);
      error.status = response.status;
      throw error;
    }

    if (response.status === 204) return null;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  async function rpcRequest(name, body, options = {}) {
    const headers = {
      apikey: apiKey,
      'Content-Type': 'application/json'
    };
    let token = '';
    if (options.auth === 'teacher') token = await ensureFreshSession();
    else if (options.token) token = options.token;
    if (token) headers.Authorization = `Bearer ${token}`;

    let response;
    try {
      response = await fetch(`${apiBase}/rpc/${name}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body || {})
      });
    } catch (error) {
      throw new Error('Could not reach the server. Check your internet connection.');
    }

    let data = null;
    try {
      const text = await response.text();
      data = text ? JSON.parse(text) : null;
    } catch (error) {
      data = null;
    }

    if (!response.ok) {
      const raw = (data && (data.message || data.error_description || data.error || data.msg)) || '';
      const error = new Error(raw || `Request failed (${response.status}).`);
      error.status = response.status;
      if (response.status === 401 && options.auth === 'teacher') error.isAuth = true;
      throw error;
    }

    return data;
  }

  function formatMemberCode(code) {
    const clean = String(code || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
  }

  function attendanceRow(date, studentId, status) {
    return {
      attendance_date: date,
      student_id: studentId,
      status,
      updated_at: new Date().toISOString()
    };
  }

  async function fetchRemoteState() {
    const [classRows, studentRows, attendanceRows, dayNoteRows, memberRows] = await Promise.all([
      apiRequest('classes?select=id,name,created_at&order=created_at.asc,id.asc'),
      apiRequest('students?select=id,name,note,class_id,member_id,created_at&order=created_at.asc,id.asc'),
      apiRequest('attendance?select=attendance_date,student_id,status'),
      apiRequest('day_notes?select=class_id,note_date,note'),
      apiRequest('members?select=id,name,access_code,username,address,photo_url&order=created_at.asc')
    ]);

    let classes = (Array.isArray(classRows) ? classRows : []).map((row) => ({
      id: row.id,
      name: row.name
    }));

    const classIds = new Set(classes.map((item) => item.id));
    const students = (Array.isArray(studentRows) ? studentRows : [])
      .filter((row) => classIds.has(row.class_id))
      .map((row) => ({
        id: row.id,
        name: row.name,
        class_id: row.class_id,
        note: row.note || '',
        member_id: row.member_id || ''
      }));

    const members = (Array.isArray(memberRows) ? memberRows : [])
      .filter((row) => row && typeof row.id === 'string' && typeof row.access_code === 'string')
      .map((row) => ({
        id: row.id,
        name: row.name || '',
        access_code: row.access_code,
        username: row.username || '',
        address: row.address || '',
        photo: row.photo_url || ''
      }));

    const validIds = new Set(students.map((student) => student.id));
    const records = {};

    const dayNotes = {};
    if (Array.isArray(dayNoteRows)) {
      for (const row of dayNoteRows) {
        if (!classIds.has(row.class_id) || !isDateStr(row.note_date)) continue;
        if (!dayNotes[row.class_id]) dayNotes[row.class_id] = {};
        dayNotes[row.class_id][row.note_date] = row.note || '';
      }
    }

    if (Array.isArray(attendanceRows)) {
      for (const row of attendanceRows) {
        if (!validIds.has(row.student_id) || !STATUSES.includes(row.status) || !isDateStr(row.attendance_date)) continue;
        if (!records[row.attendance_date]) records[row.attendance_date] = {};
        records[row.attendance_date][row.student_id] = row.status;
      }
    }

    const previousActive = state.activeClassId;
    const activeClassId = classIds.has(previousActive)
      ? previousActive
      : (classes[0] ? classes[0].id : '');

    return { classes, activeClassId, students, members, records, dayNotes };
  }

  /* ---------- Small helpers ---------- */

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[character]));
  }

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }

    const bytes = new Uint8Array(16);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let index = 0; index < bytes.length; index += 1) {
        bytes[index] = Math.floor(Math.random() * 256);
      }
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'));
    return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
  }

  function avatarTone(name) {
    let hash = 0;
    for (const character of name) {
      hash = (hash * 31 + character.codePointAt(0)) >>> 0;
    }
    return AVATAR_TONES[hash % AVATAR_TONES.length];
  }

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

  function memberRecordForStudent(student) {
    if (!student || !student.member_id) return null;
    return state.members.find((item) => item.id === student.member_id) || null;
  }

  function studentPhoto(student) {
    const member = memberRecordForStudent(student);
    return member && isSafePhoto(member.photo) ? member.photo : '';
  }

  function avatarInnerHtml(name, photo) {
    if (isSafePhoto(photo)) {
      return `<img class="avatar-img" src="${escapeHtml(photo)}" alt="">`;
    }
    return escapeHtml(getInitials(name));
  }

  function syncModalOpenClass() {
    const hasOpen = Array.from(document.querySelectorAll('dialog[open]')).length > 0;
    document.body.classList.toggle('modal-open', hasOpen);
  }

  /* ---------- Light and dark theme ---------- */

  function currentTheme() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function syncThemeToggles() {
    const dark = currentTheme() === 'dark';
    const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.setAttribute('aria-label', label);
      button.title = label;
      button.setAttribute('aria-pressed', String(dark));
      const text = button.querySelector('.theme-toggle-label');
      if (text) text.textContent = dark ? 'Light mode' : 'Dark mode';
    });
  }

  function applyTheme(theme, persist) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? '#09090b' : '#ffffff');
    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (error) {
        // The theme still changes for this visit.
      }
    }
    syncThemeToggles();
  }

  function toggleTheme() {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark', true);
  }

  function closeDialogIfOpen(dialog) {
    if (dialog && dialog.open && typeof dialog.close === 'function') dialog.close();
  }

  function openPhotoDialog(src, caption) {
    if (!els.photoDialog || !isSafePhoto(src)) return;
    els.photoDialogImg.src = src;
    const text = String(caption || '').trim();
    if (els.photoDialogCaption) {
      els.photoDialogCaption.textContent = text;
      els.photoDialogCaption.hidden = !text;
    }
    if (els.photoDialogImg) els.photoDialogImg.alt = text ? `Photo of ${text}` : 'Member photo';
    if (typeof els.photoDialog.showModal === 'function') {
      els.photoDialog.showModal();
      document.body.classList.add('modal-open');
    }
  }

  function openCardZoom() {
    if (!els.cardZoomDialog || !els.cardZoomStage) return;
    const card = document.querySelector('.id-card');
    if (!card) return;
    els.cardZoomStage.innerHTML = '';
    const clone = card.cloneNode(true);
    // Copy the rendered QR code bitmap into the cloned canvas.
    const srcCanvas = document.getElementById('memberQrCanvas');
    const dstCanvas = clone.querySelector('canvas');
    if (srcCanvas && dstCanvas) {
      dstCanvas.width = srcCanvas.width;
      dstCanvas.height = srcCanvas.height;
      const ctx = dstCanvas.getContext('2d');
      if (ctx) ctx.drawImage(srcCanvas, 0, 0);
    }
    els.cardZoomStage.appendChild(clone);
    // Fit the card to the dialog at the card's own proportions.
    // A transform scale spills past the dialog, and a wider card clips its content.
    const baseWidth = 400;
    const modalWidth = Math.min(window.innerWidth * 0.96, 920);
    // Dialog padding (16px each side).
    const availableWidth = modalWidth - 32;
    const availableHeight = window.innerHeight * 0.55;
    const zoom = Math.min(
      availableWidth / baseWidth,
      availableHeight / (baseWidth / (85.6 / 53.98)),
      1.6
    );
    clone.style.transform = 'none';
    clone.style.margin = '0';
    clone.style.maxWidth = '100%';
    clone.style.width = `${baseWidth}px`;
    clone.style.zoom = Math.max(zoom, 0.3).toFixed(3);
    if (typeof els.cardZoomDialog.showModal === 'function') {
      els.cardZoomDialog.showModal();
      document.body.classList.add('modal-open');
    }
  }

  function closeCardZoom() {
    closeDialogIfOpen(els.cardZoomDialog);
    if (els.cardZoomStage) els.cardZoomStage.innerHTML = '';
    document.body.classList.remove('modal-open');
  }

  // Read a photo file and shrink it to a small JPEG data URL so it loads fast.
  function resizeImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error('Choose a photo first.'));
        return;
      }
      if (!/^image\/(jpeg|png|webp)$/.test(file.type || '')) {
        reject(new Error('Choose a JPEG, PNG, or WebP photo.'));
        return;
      }
      if (file.size > 12 * 1024 * 1024) {
        reject(new Error('That photo is too large. Choose one under 12 MB.'));
        return;
      }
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
          if (!ctx) {
            reject(new Error('Could not prepare that photo.'));
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const data = canvas.toDataURL('image/jpeg', 0.82);
          if (!isSafePhoto(data) || data.length > 650000) {
            reject(new Error('Photo is too large. Choose a smaller image.'));
            return;
          }
          resolve(data);
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function activeClass() {
    return state.classes.find((item) => item.id === state.activeClassId) || null;
  }

  function classStudents() {
    return state.students.filter((student) => student.class_id === state.activeClassId);
  }

  function getRecord(date) {
    return state.records[date] || {};
  }

  function countForDate(date) {
    const record = state.records[date] || {};
    const students = classStudents();
    const counts = {
      total: students.length,
      present: 0,
      late: 0,
      absent: 0,
      unmarked: 0,
      marked: 0
    };
    for (const student of students) {
      const status = record[student.id];
      if (STATUSES.includes(status)) counts[status] += 1;
      else counts.unmarked += 1;
    }
    counts.marked = counts.present + counts.late + counts.absent;
    return counts;
  }

  function getRecordDates() {
    const ids = new Set(classStudents().map((student) => student.id));
    return Object.keys(state.records)
      .filter((date) => {
        const record = state.records[date];
        return record && Object.keys(record).some((id) => ids.has(id));
      })
      .sort();
  }

  function cleanRecord(source) {
    const validIds = new Set(classStudents().map((student) => student.id));
    const clean = {};
    for (const [id, status] of Object.entries(source || {})) {
      if (validIds.has(id) && STATUSES.includes(status)) clean[id] = status;
    }
    return clean;
  }

  function setRecordLocal(date, source) {
    const clean = cleanRecord(source);
    if (Object.keys(clean).length) state.records[date] = clean;
    else delete state.records[date];
  }

  function findStudentRow(studentId) {
    return Array.from(els.studentList.querySelectorAll('.student-row'))
      .find((row) => row.dataset.id === studentId) || null;
  }

  function isBusy() {
    return pendingMarks > 0 || pendingBulk || switchingClass || editInFlight;
  }

  function handleAuthLost(message) {
    const oldUserId = currentUser ? currentUser.id : null;
    hideToast();
    if (oldUserId) {
      try {
        localStorage.removeItem(`${STORAGE_KEY}:${oldUserId}`);
      } catch (error) {
        // Nothing else to clear.
      }
    }
    forgetSession();
    state = emptyState();
    remoteOnline = false;
    dbAvailable = false;
    pendingMarks = 0;
    pendingBulk = false;
    switchingClass = false;
    clearSelectionState();
    showAuth('signin', message || 'Your session ended. Sign in again.');
  }

  /* ---------- Toast and dialog ---------- */

  function showToast(message, actionLabel, action) {
    clearTimeout(toastTimer);
    toastCallback = typeof action === 'function' ? action : null;
    els.toastMessage.textContent = message;

    if (toastCallback) {
      els.toastAction.textContent = actionLabel || 'Undo';
      els.toastAction.hidden = false;
    } else {
      els.toastAction.hidden = true;
      els.toastAction.textContent = '';
    }

    els.toast.classList.add('is-visible');
    toastTimer = setTimeout(hideToast, toastCallback ? 6500 : 3800);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    toastTimer = null;
    toastCallback = null;
    els.toast.classList.remove('is-visible');
    els.toastAction.hidden = true;
  }

  function openConfirm({ title, message, confirmLabel, onConfirm, icon = 'trash' }) {
    els.confirmTitle.textContent = title;
    els.confirmMessage.textContent = message;
    els.confirmOk.textContent = confirmLabel || 'Remove';
    els.confirmOk.className = `btn ${icon === 'key' ? 'btn-primary' : 'btn-danger'}`;
    if (els.confirmIcon) {
      els.confirmIcon.innerHTML = icon === 'key'
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M15 12v2"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>';
    }

    if (typeof els.confirmDialog.showModal === 'function') {
      pendingConfirm = onConfirm;
      els.confirmDialog.showModal();
      document.body.classList.add('modal-open');
    } else if (window.confirm(`${title}\n\n${message}`)) {
      onConfirm();
    }
  }

  /* ---------- Rendering ---------- */

  function renderDateUI(isToday) {
    const today = getTodayStr();

    els.datePicker.max = today;
    els.datePicker.value = selectedDate;
    els.nextDate.disabled = selectedDate >= today;
    els.todayBtn.disabled = isToday;

    els.dateEyebrow.textContent = `${formatLong(selectedDate)}${isToday ? ' · Today' : ''}`;
    els.pageTitle.innerHTML = isToday
      ? "Who's in class or quorum <em>today?</em>"
      : 'Attendance for <em>that day</em>';

    const cls = activeClass();
    const prefix = cls ? `${cls.name} · ` : '';
    els.rollTitle.textContent = isToday ? `${prefix}Attendance roll` : `${prefix}Roll for ${formatRollDate(selectedDate)}`;
    els.rollSub.textContent = isToday
      ? 'Tap a status for each member. Changes save automatically.'
      : 'You are viewing a past day. Changes save automatically.';
  }

  function renderFooterClass() {
    if (!els.footerClass) return;
    const cls = activeClass();
    const name = cls && cls.name ? cls.name.trim() : '';
    els.footerClass.textContent = name ? `Class or quorum: ${name}` : '';
    els.footerClass.title = name ? `Selected class or quorum: ${name}` : '';
    els.footerClass.hidden = !name;
  }

  function renderClassBar() {
    renderFooterClass();
    if (!isRemote) return;

    els.classSelect.innerHTML = state.classes.map((item) =>
      `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`
    ).join('');
    if (state.activeClassId) els.classSelect.value = state.activeClassId;

    const busy = isBusy() || classInFlight;
    els.classSelect.disabled = state.classes.length === 0 || busy;
    els.deleteClassBtn.disabled = state.classes.length === 0 || busy;
    els.renameClassBtn.disabled = state.classes.length === 0 || busy;
    els.newClassBtn.disabled = busy;
    if (els.scanOpenBtn) els.scanOpenBtn.disabled = state.classes.length === 0 || busy;
    if (els.memberCodesBtn) els.memberCodesBtn.disabled = state.classes.length === 0 || busy;
    if (els.classBar) els.classBar.hidden = !isRemote || !state.classes.length;
    const email = currentUser ? currentUser.email : '';
    els.accountEmail.textContent = email;
    els.accountEmail.title = email;
    if (els.accountMenuBtn) els.accountMenuBtn.title = email || 'Account';
    if (els.headerMenuEmail) els.headerMenuEmail.textContent = email;
  }

  function filteredStudents(record) {
    const query = (els.studentSearch ? els.studentSearch.value : '').trim().toLowerCase();
    const sort = els.studentSort ? els.studentSort.value : 'name';
    let list = classStudents().filter((student) => {
      if (!query) return true;
      return student.name.toLowerCase().includes(query);
    });

    const statusRank = { present: 0, late: 1, absent: 2, unmarked: 3 };
    list = list.slice().sort((a, b) => {
      if (sort === 'status') {
        const as = STATUSES.includes(record[a.id]) ? record[a.id] : 'unmarked';
        const bs = STATUSES.includes(record[b.id]) ? record[b.id] : 'unmarked';
        const rankDiff = statusRank[as] - statusRank[bs];
        if (rankDiff !== 0) return rankDiff;
        return a.name.localeCompare(b.name);
      }
      return a.name.localeCompare(b.name);
    });

    return list;
  }

  function renderStudentList(record) {
    const list = filteredStudents(record);
    if (!list.length && classStudents().length) {
      els.studentList.innerHTML = '<li class="empty-filter">No members match your search.</li>';
      return;
    }
    els.studentList.innerHTML = list.map((student) => {
      const status = STATUSES.includes(record[student.id]) ? record[student.id] : 'unmarked';
      const buttons = STATUSES.map((value) => {
        const active = status === value;
        return `<button type="button" class="status-btn${active ? ' is-active' : ''}" data-status="${value}" aria-pressed="${active}" title="Mark ${escapeHtml(student.name)} ${STATUS_LABELS[value].toLowerCase()}">${ICONS[value]}<span>${STATUS_LABELS[value]}</span></button>`;
      }).join('');

      const isSelected = selectionMode && selectedStudentIds.has(student.id);
      const photo = studentPhoto(student);
      return `<li class="student-row${isSelected ? ' is-selected' : ''}" data-id="${escapeHtml(student.id)}" data-status="${status}">
        <div class="student-top">
          <input type="checkbox" class="row-check" data-action="select" aria-label="Select ${escapeHtml(student.name)}"${isSelected ? ' checked' : ''}>
          <button type="button" class="avatar avatar-${avatarTone(student.name)}${photo ? ' has-photo' : ''}" data-action="profile" aria-label="View ${escapeHtml(student.name)} photo and info" title="View member photo and info">${avatarInnerHtml(student.name, photo)}</button>
          <div class="student-text">
            <p class="student-name">${escapeHtml(student.name)}</p>
            <p class="student-meta"><span class="meta-status">${STATUS_LABELS[status]}</span></p>
            ${student.note ? `<p class="student-note">${escapeHtml(student.note)}</p>` : ''}
          </div>
          <div class="row-actions">
            <button type="button" class="history-btn" data-action="history" aria-label="Attendance history for ${escapeHtml(student.name)}" title="Attendance history">${ICONS.history}</button>
            <button type="button" class="edit-btn" data-action="edit" aria-label="Edit ${escapeHtml(student.name)}" title="Edit member">${ICONS.edit}</button>
            <button type="button" class="remove-btn" data-action="remove" aria-label="Remove ${escapeHtml(student.name)}" title="Remove member">${ICONS.trash}</button>
          </div>
        </div>
        <div class="status-group" role="group" aria-label="Attendance for ${escapeHtml(student.name)}">${buttons}</div>
      </li>`;
    }).join('');
  }

  function updateRow(row, studentId) {
    const status = getRecord(selectedDate)[studentId] || 'unmarked';
    row.dataset.status = status;

    row.querySelectorAll('.status-btn').forEach((button) => {
      const active = button.dataset.status === status;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    const metaStatus = row.querySelector('.meta-status');
    if (metaStatus) metaStatus.textContent = STATUS_LABELS[status];
  }

  function renderSummary() {
    const counts = countForDate(selectedDate);
    const dates = getRecordDates();
    const busy = isBusy() || classInFlight;

    els.statTotal.textContent = counts.total;
    els.statPresent.textContent = counts.present;
    els.statLate.textContent = counts.late;
    els.statAbsent.textContent = counts.absent;
    els.statUnmarked.textContent = counts.unmarked;

    const percent = counts.total ? Math.round((counts.marked / counts.total) * 100) : 0;
    els.progressFill.style.width = `${percent}%`;
    els.progressLabel.textContent = `${counts.marked} of ${counts.total} marked`;

    els.markAllBtn.disabled = busy || counts.total === 0 || counts.present === counts.total;
    els.clearBtn.disabled = busy || counts.marked === 0;

    if (els.historyCount) els.historyCount.textContent = dates.length;
    const canExport = dates.length > 0;
    els.exportTop.disabled = !canExport;
    els.exportHistory.disabled = !canExport;
    renderBulkBar();
  }

  function handleRouteChange(route) {
    if (!route) return;
    const path = route.path;

    if (path === '/login' || path === '/signup' || path === '/reset') {
      if (authScreen.hidden) {
        showAuth(path === '/signup' ? 'signup' : (path === '/reset' ? 'reset' : 'signin'));
      } else {
        applyAuthMode(path === '/signup' ? 'signup' : (path === '/reset' ? 'reset' : 'signin'));
      }
      return;
    }

    const teacherPaths = ['/attendance', '/history', '/members', '/classes', '/codes', '/admin', '/settings'];
    if (teacherPaths.indexOf(path) !== -1) {
      if (appPage.hidden) {
        if (session) {
          enterApp().then(function () {
            handleRouteChange(route);
          });
        } else {
          router.navigate('/login', { replace: true });
        }
        return;
      }
      showTeacherPage(path, route.query || {});
      return;
    }

    if (path === '/me' || path === '/me/history' || path === '/me/profile') {
      if (els.memberPortal.hidden) {
        if (memberSession) {
          enterMemberPortal().then(function () {
            handleRouteChange(route);
          });
        } else {
          router.navigate('/login', { replace: true });
        }
        return;
      }
      showMemberPage(path);
      return;
    }

    if (session) router.navigate('/attendance', { replace: true });
    else if (memberSession) router.navigate('/me', { replace: true });
    else router.navigate('/login', { replace: true });
  }

  function showTeacherPage(path, query) {
    // These pages need an open class. Send the teacher to Admin first.
    const classPages = ['/attendance', '/history', '/members', '/codes'];
    if (classPages.indexOf(path) !== -1 && !activeClass()) {
      showToast('Select a class on the Admin page first.');
      router.navigate('/admin', { replace: true });
      return;
    }
    const pageMap = {
      '/attendance': 'pageAttendance',
      '/history': 'pageHistory',
      '/members': 'pageMembers',
      '/classes': 'pageClasses',
      '/codes': 'pageCodes',
      '/admin': 'pageAdmin',
      '/settings': 'pageSettings'
    };
    ['pageAttendance', 'pageHistory', 'pageMembers', 'pageClasses', 'pageCodes', 'pageAdmin', 'pageSettings'].forEach(function (id) {
      if (els[id]) els[id].hidden = true;
    });
    const targetId = pageMap[path];
    if (targetId && els[targetId]) els[targetId].hidden = false;

    if (els.teacherNav) {
      els.teacherNav.querySelectorAll('[data-route]').forEach(function (link) {
        const active = link.getAttribute('href') === path;
        link.classList.toggle('is-active', active);
        link.setAttribute('aria-current', active ? 'page' : 'false');
      });
    }

    if (path === '/attendance') {
      if (query && query.date && isDateStr(query.date)) {
        selectedDate = query.date;
      }
      activeView = 'attendance';
      if (els.tabAttendance) els.tabAttendance.classList.add('is-active');
      if (els.tabHistory) els.tabHistory.classList.remove('is-active');
      if (els.attendanceView) els.attendanceView.hidden = false;
      if (els.historyView) els.historyView.hidden = true;
      if (els.dateNav) els.dateNav.hidden = false;
      renderAll();
    } else if (path === '/history') {
      activeView = 'history';
      if (els.tabAttendance) els.tabAttendance.classList.remove('is-active');
      if (els.tabHistory) els.tabHistory.classList.add('is-active');
      if (els.attendanceView) els.attendanceView.hidden = true;
      if (els.historyView) els.historyView.hidden = false;
      if (els.dateNav) els.dateNav.hidden = true;
      renderHistory();
    } else if (path === '/members') {
      renderMembersPage();
    } else if (path === '/classes') {
      renderClassesPage();
    } else if (path === '/codes') {
      renderCodesPage();
    } else if (path === '/admin') {
      renderAdminPage();
    } else if (path === '/settings') {
      renderSettingsPage();
    }

    try { document.title = 'Roll Call — ' + path.replace('/', '').replace('-', ' '); } catch (error) {}
    window.scrollTo(0, 0);
  }

  function showMemberPage(path) {
    ['pageMemberHome', 'pageMemberHistory', 'pageMemberProfile'].forEach(function (id) {
      if (els[id]) els[id].hidden = true;
    });
    if (path === '/me' && els.pageMemberHome) els.pageMemberHome.hidden = false;
    if (path === '/me/history' && els.pageMemberHistory) els.pageMemberHistory.hidden = false;
    if (path === '/me/profile' && els.pageMemberProfile) els.pageMemberProfile.hidden = false;

    if (els.memberNav) {
      els.memberNav.querySelectorAll('[data-route]').forEach(function (link) {
        const active = link.getAttribute('href') === path;
        link.classList.toggle('is-active', active);
      });
    }

    if (path === '/me/profile') renderMemberProfilePage();
    window.scrollTo(0, 0);
  }

  function renderMembersPage() {
    renderMemberAccounts();
    refreshMemberAccounts();
    if (!els.membersPageList) return;
    const students = classStudents().slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (els.membersPageSub) {
      els.membersPageSub.textContent = students.length + ' member' + (students.length === 1 ? '' : 's') + ' in ' + (activeClass() ? activeClass().name : 'this class or quorum') + '.';
    }
    if (!students.length) {
      els.membersPageList.innerHTML = '<p class="page-empty">No members yet. Add them from the attendance page.</p>';
      return;
    }
    els.membersPageList.innerHTML = students.map(function (student) {
      return '<div class="page-list-row">' +
        '<div class="page-list-main"><strong>' + escapeHtml(student.name) + '</strong>' +
        (student.note ? '<span class="page-list-note">' + escapeHtml(student.note) + '</span>' : '') +
        (student.member_id ? '<span class="page-list-badge">Has code</span>' : '') +
        '</div>' +
        '<div class="page-list-actions">' +
        '<button class="btn btn-soft btn-sm" type="button" data-member-edit="' + escapeHtml(student.id) + '">Edit</button>' +
        (student.member_id ? '<button class="btn btn-ghost btn-sm" type="button" data-member-reset="' + escapeHtml(student.member_id) + '" data-member-name="' + escapeHtml(student.name) + '">Reset password</button>' : '') +
        '<button class="btn btn-ghost btn-sm" type="button" data-member-remove="' + escapeHtml(student.id) + '">Remove</button>' +
        '</div></div>';
    }).join('');
  }

  // Names of the classes and quorums that use one member account.
  function accountClassNames(memberId) {
    if (!memberId) return [];
    const used = new Set(
      (state.students || [])
        .filter(function (student) { return student.member_id === memberId; })
        .map(function (student) { return student.class_id; })
    );
    return (state.classes || [])
      .filter(function (item) { return used.has(item.id); })
      .map(function (item) { return item.name; });
  }

  function renderMemberAccounts() {
    renderAccountList(els.memberAccountsList, els.memberAccountsSub, 'No member accounts yet. Create one above.');
  }

  // Draws the admin list of member accounts.
  function renderAdminMembers() {
    renderAccountList(els.adminMemberList, els.adminMembersSub, 'No member accounts yet. Create one below.');
  }

  // Draws member accounts into one list element.
  function renderAccountList(listEl, subEl, emptyText) {
    if (!listEl) return;
    if (!isRemote) {
      listEl.innerHTML = '<p class="page-empty">Member accounts need the online database connection.</p>';
      return;
    }
    const members = (state.members || []).slice().sort(function (a, b) {
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
    if (subEl) {
      subEl.textContent = members.length + ' member account' + (members.length === 1 ? '' : 's') + '. Create one here, or delete an account.';
    }
    if (!members.length) {
      listEl.innerHTML = '<p class="page-empty">' + emptyText + '</p>';
      return;
    }
    listEl.innerHTML = members.map(function (member) {
      const classes = accountClassNames(member.id);
      const code = formatMemberCode(member.access_code);
      return '<div class="page-list-row">' +
        '<div class="page-list-main"><strong>' + escapeHtml(member.name || 'Member') + '</strong>' +
        '<span class="page-list-note">' + (classes.length
          ? 'In ' + classes.map(escapeHtml).join(', ')
          : 'No class or quorum yet') + '</span>' +
        '<span class="page-list-note">Sign-in code: ' + escapeHtml(code || 'not set') + '</span>' +
        '</div>' +
        '<div class="page-list-actions">' +
        '<button class="btn btn-ghost btn-sm" type="button" data-account-delete="' + escapeHtml(member.id) + '" data-account-name="' + escapeHtml(member.name || 'Member') + '">Delete account</button>' +
        '</div></div>';
    }).join('');
  }

  // Reads the member accounts again, so the admin list is current.
  async function refreshMemberAccounts() {
    if (!isRemote || !els.memberAccountsList) return;
    try {
      const rows = await apiRequest('members?select=id,name,access_code,username,address,photo_url&order=created_at.asc');
      if (!Array.isArray(rows)) return;
      state.members = rows.map(function (row) {
        return {
          id: row.id,
          name: row.name || '',
          access_code: row.access_code || '',
          username: row.username || '',
          address: row.address || '',
          photo: row.photo_url || ''
        };
      });
      cacheState();
      renderMemberAccounts();
      renderAdminMembers();
    } catch (error) {
      if (error && error.isAuth) handleAuthLost();
    }
  }

  // Makes an 8-character sign-in code that no other member uses.
  function makeAccessCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const bytes = new Uint8Array(8);
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        window.crypto.getRandomValues(bytes);
      } else {
        for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
      }
      let code = '';
      for (const byte of bytes) code += alphabet[byte % alphabet.length];
      const taken = (state.members || []).some(function (member) {
        return String(member.access_code || '').toUpperCase() === code;
      });
      if (!taken) return code;
    }
    return '';
  }

  function showMemberCreateError(message, errorEl) {
    const target = errorEl || els.newMemberError;
    if (!target) return;
    target.textContent = message;
    target.hidden = false;
  }

  // Creates a member account. Pass box to use another form, like the admin page.
  async function createMemberAccount(event, box) {
    if (event) event.preventDefault();
    const nameInput = (box && box.nameInput) || els.newMemberName;
    const button = (box && box.button) || els.newMemberBtn;
    const errorEl = (box && box.error) || els.newMemberError;
    if (memberCreateInFlight) return;
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }
    const name = String(nameInput ? nameInput.value : '').trim().replace(/\s+/g, ' ');
    if (!name) {
      showMemberCreateError('Enter the member name.', errorEl);
      return;
    }
    const duplicate = (state.members || []).some(function (member) {
      return String(member.name || '').trim().toLowerCase() === name.toLowerCase();
    });
    if (duplicate) {
      showMemberCreateError('A member with this name already has an account.', errorEl);
      return;
    }
    if (!canWrite()) return;
    const code = makeAccessCode();
    if (!code) {
      showMemberCreateError('Could not make a sign-in code. Try again.', errorEl);
      return;
    }

    const row = { id: makeId(), name: name, access_code: code };
    memberCreateInFlight = true;
    if (button) {
      button.disabled = true;
      button.textContent = 'Creating…';
    }

    try {
      if (isRemote) {
        const saved = await apiRequest('members', {
          method: 'POST',
          headers: REP_HEADERS,
          body: JSON.stringify(row)
        });
        const savedRow = Array.isArray(saved) ? saved[0] : saved;
        if (!savedRow || typeof savedRow.id !== 'string') {
          throw new Error('The database did not return the new member.');
        }
        state.members.push({
          id: savedRow.id,
          name: savedRow.name || name,
          access_code: savedRow.access_code || code,
          username: savedRow.username || '',
          address: savedRow.address || '',
          photo: savedRow.photo_url || ''
        });
        markRemoteOnline();
      } else {
        state.members.push({ id: row.id, name: name, access_code: code, username: '', address: '', photo: '' });
      }
      cacheState();
      if (nameInput) nameInput.value = '';
      renderMemberAccounts();
      renderAdminMembers();
      showToast(name + ' created. Sign-in code: ' + formatMemberCode(code) + '.');
    } catch (error) {
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      showMemberCreateError('Could not create the member. The database may block new member rows from the app.', errorEl);
    } finally {
      memberCreateInFlight = false;
      if (button) {
        button.disabled = false;
        button.textContent = 'Create member';
      }
    }
  }

  function requestDeleteMemberAccount(memberId) {
    if (isBusy()) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    const member = (state.members || []).find(function (item) { return item.id === memberId; });
    if (!member) return;
    const name = member.name || 'This member';
    const classes = accountClassNames(memberId);
    const message = classes.length
      ? 'This removes ' + name + ' from ' + classes.length + ' class or quorum (' + classes.join(', ') + ') and deletes the attendance marks, the sign-in code, and the photo. This cannot be undone.'
      : 'This deletes the sign-in code and the photo for ' + name + '. This cannot be undone.';
    openConfirm({
      title: 'Delete ' + name + '?',
      message: message,
      confirmLabel: 'Delete account',
      onConfirm: function () { deleteMemberAccount(memberId); }
    });
  }

  async function deleteMemberAccount(memberId) {
    if (!canWrite()) return;
    const member = (state.members || []).find(function (item) { return item.id === memberId; });
    const name = (member && member.name) || 'The member';
    const studentIds = (state.students || [])
      .filter(function (student) { return student.member_id === memberId; })
      .map(function (student) { return student.id; });

    if (isRemote) {
      try {
        if (studentIds.length) {
          const deletedRows = await deleteRows('students?id=in.(' + studentIds.map(encodeURIComponent).join(',') + ')');
          if (deletedRows && !deletedRows.length) {
            showToast('The database did not delete this member. Check the delete rule for the students table in Supabase.');
            return;
          }
        }
        const deletedMember = await deleteRows('members?id=eq.' + encodeURIComponent(memberId));
        if (deletedMember && !deletedMember.length) {
          showToast('The database did not delete this account. Check the delete rule for the members table in Supabase.');
          return;
        }
      } catch (error) {
        if (error && error.isAuth) {
          handleAuthLost();
          return;
        }
        markRemoteOffline();
        showToast('Could not delete the account. Check your connection and try again.');
        return;
      }
    }

    const removeIds = new Set(studentIds);
    state.members = (state.members || []).filter(function (item) { return item.id !== memberId; });
    state.students = (state.students || []).filter(function (student) { return !removeIds.has(student.id); });
    for (const date of Object.keys(state.records)) {
      for (const id of removeIds) delete state.records[date][id];
      if (Object.keys(state.records[date]).length === 0) delete state.records[date];
    }

    if (isRemote) markRemoteOnline();
    cacheState();
    clearSelectionState();
    renderAll();
    renderMemberAccounts();
    renderAdminMembers();
    showToast(name + ' deleted.');
  }

  function renderClassesPage() {
    if (!els.classesPageList) return;
    const classes = state.classes || [];
    if (els.classesPageSub) {
      els.classesPageSub.textContent = classes.length + ' class' + (classes.length === 1 ? '' : 'es') + ' or quorum.';
    }
    if (!classes.length) {
      els.classesPageList.innerHTML = '<p class="page-empty">No classes or quorums yet.</p>';
      return;
    }
    els.classesPageList.innerHTML = classes.map(function (item) {
      const count = (state.students || []).filter(function (s) { return s.class_id === item.id; }).length;
      const open = item.id === state.activeClassId;
      return '<div class="page-list-row' + (open ? ' is-open' : '') + '">' +
        '<div class="page-list-main"><strong>' + escapeHtml(item.name) + '</strong>' +
        '<span class="page-list-note">' + count + ' member' + (count === 1 ? '' : 's') + (open ? ' · open now' : '') + '</span></div>' +
        '<div class="page-list-actions">' +
        (open ? '' : '<button class="btn btn-soft btn-sm" type="button" data-class-open="' + escapeHtml(item.id) + '">Open</button>') +
        '</div></div>';
    }).join('');
  }

  // Admin page: classes and member accounts in one place.
  function renderAdminPage() {
    renderAdminClasses();
    renderAdminMembers();
    if (isRemote) refreshMemberAccounts();
  }

  function renderAdminClasses() {
    if (!els.adminClassList) return;
    const classes = state.classes || [];
    const selected = activeClass();
    if (els.adminSelectedPanel) els.adminSelectedPanel.hidden = !selected;
    if (selected) {
      if (els.adminSelectedTitle) els.adminSelectedTitle.textContent = selected.name;
      if (els.adminSelectedSub) {
        els.adminSelectedSub.textContent = 'Pick what to do with ' + selected.name + '.';
      }
    }
    if (els.adminClassesSub) {
      els.adminClassesSub.textContent = classes.length + ' class' + (classes.length === 1 ? '' : 'es') + ' or quorum.';
    }
    if (!classes.length) {
      els.adminClassList.innerHTML = '<p class="page-empty">No classes or quorums yet. Create one above.</p>';
      return;
    }
    els.adminClassList.innerHTML = classes.map(function (item) {
      const count = (state.students || []).filter(function (s) { return s.class_id === item.id; }).length;
      const open = item.id === state.activeClassId;
      return '<div class="page-list-row' + (open ? ' is-open' : '') + '">' +
        '<div class="page-list-main"><strong>' + escapeHtml(item.name) + '</strong>' +
        '<span class="page-list-note">' + count + ' member' + (count === 1 ? '' : 's') + (open ? ' · open now' : '') + '</span></div>' +
        '<div class="page-list-actions">' +
        (open ? '' : '<button class="btn btn-soft btn-sm" type="button" data-admin-class-open="' + escapeHtml(item.id) + '">Open</button>') +
        '<button class="btn btn-soft btn-sm" type="button" data-admin-class-rename="' + escapeHtml(item.id) + '">Rename</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-admin-class-delete="' + escapeHtml(item.id) + '">Delete</button>' +
        '</div></div>';
    }).join('');
  }

  function showAdminClassError(message) {
    if (!els.adminClassError) return;
    els.adminClassError.textContent = message;
    els.adminClassError.hidden = false;
  }

  async function createClassFromAdmin(event) {
    if (event) event.preventDefault();
    if (els.adminClassError) {
      els.adminClassError.textContent = '';
      els.adminClassError.hidden = true;
    }
    const name = String(els.adminClassName ? els.adminClassName.value : '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) {
      showAdminClassError('Enter the class or quorum name.');
      return;
    }
    if ((state.classes || []).some(function (item) { return String(item.name).toLowerCase() === name.toLowerCase(); })) {
      showAdminClassError('You already have a class or quorum with this name.');
      return;
    }
    if (classInFlight) return;
    const before = (state.classes || []).length;
    const keepActive = state.activeClassId;
    if (els.adminClassBtn) els.adminClassBtn.disabled = true;
    try {
      await createClass(name);
    } finally {
      if (els.adminClassBtn) els.adminClassBtn.disabled = false;
    }
    if ((state.classes || []).length > before) {
      // The admin page does not change the class that is open on other pages.
      if (keepActive && state.classes.some(function (item) { return item.id === keepActive; })) {
        state.activeClassId = keepActive;
        if (isRemote) cacheState();
        renderClassBar();
        renderAll();
      }
      if (els.adminClassName) els.adminClassName.value = '';
      renderAdminClasses();
    } else {
      showAdminClassError('Could not create the class or quorum. Try again.');
    }
  }

  async function renderCodesPage() {
    if (!els.codesPageList) return;
    if (!activeClass()) {
      els.codesPageList.innerHTML = '<p class="codes-empty">Create a class or quorum first.</p>';
      if (els.codesPageCopyAllBtn) els.codesPageCopyAllBtn.disabled = true;
      return;
    }
    renderCodesList(els.codesPageList);
    if (isRemote) {
      try {
        const rows = await apiRequest('members?select=id,name,access_code&order=created_at.asc');
        if (Array.isArray(rows)) {
          state.members = rows.map(function (row) { return { id: row.id, name: row.name || '', access_code: row.access_code || '' }; });
          cacheState();
        }
      } catch (error) {
        if (error && error.isAuth) { handleAuthLost(); return; }
      }
      renderCodesList(els.codesPageList);
    }
  }

  function renderSettingsPage() {
    if (els.settingsEmail) {
      els.settingsEmail.textContent = (currentUser && currentUser.email) ? currentUser.email : '—';
    }
  }

  function renderMemberProfilePage() {
    if (!els.memberProfileSummaryName || !memberProfileData) return;
    const member = memberProfileData.member || {};
    const name = member.name || 'Member';
    const username = member.username || '';
    const address = member.address || '';
    const photo = isSafePhoto(member.photo) ? member.photo : '';
    els.memberProfileSummaryName.textContent = name;
    if (els.memberProfileSummaryUsername) {
      if (username) { els.memberProfileSummaryUsername.textContent = '@' + username; els.memberProfileSummaryUsername.hidden = false; }
      else { els.memberProfileSummaryUsername.textContent = ''; els.memberProfileSummaryUsername.hidden = true; }
    }
    if (els.memberProfileSummaryAddress) {
      if (address) { els.memberProfileSummaryAddress.textContent = address; els.memberProfileSummaryAddress.hidden = false; }
      else { els.memberProfileSummaryAddress.textContent = ''; els.memberProfileSummaryAddress.hidden = true; }
    }
    if (els.memberProfileSummaryPhoto && els.memberProfileSummaryInitials) {
      if (photo) {
        els.memberProfileSummaryPhoto.src = photo;
        els.memberProfileSummaryPhoto.hidden = false;
        els.memberProfileSummaryInitials.hidden = true;
      } else {
        els.memberProfileSummaryPhoto.removeAttribute('src');
        els.memberProfileSummaryPhoto.hidden = true;
        els.memberProfileSummaryInitials.hidden = false;
        els.memberProfileSummaryInitials.textContent = getInitials(name);
      }
    }
    if (els.memberProfileSummaryCode) {
      const memberId = member.id || '';
      const shortId = memberId ? memberId.replace(/-/g, '').slice(-10).toUpperCase() : '—';
      els.memberProfileSummaryCode.textContent = 'ID: ' + shortId;
    }
  }

  function renderAll() {
    const today = getTodayStr();
    const isToday = selectedDate === today;
    const record = getRecord(selectedDate);

    renderDateUI(isToday);
    renderStudentList(record);
    renderSummary();
    renderBulkBar();

    const cls = activeClass();
    renderFooterClass();
    const dayNote = (state.dayNotes && cls && state.dayNotes[cls.id]) ? (state.dayNotes[cls.id][selectedDate] || '') : '';
    if (els.dayNote && document.activeElement !== els.dayNote) els.dayNote.value = dayNote;
    if (els.dayNoteWrap) els.dayNoteWrap.hidden = !cls;

    const hasStudents = classStudents().length > 0;
    els.studentList.hidden = !hasStudents;
    els.emptyState.hidden = hasStudents;
    els.progressWrap.hidden = !hasStudents;

    if (activeView === 'history') renderHistory();
  }

  function renderHistory() {
    const dates = getRecordDates().reverse();
    const hasHistory = dates.length > 0;
    const today = getTodayStr();

    els.historyList.hidden = !hasHistory;
    els.historyEmpty.hidden = hasHistory;

    if (!hasHistory) {
      els.historyList.innerHTML = '';
      return;
    }

    els.historyList.innerHTML = dates.map((date) => {
      const counts = countForDate(date);
      const dateObj = parseDateStr(date);
      const rate = counts.marked
        ? Math.round(((counts.present + counts.late) / counts.marked) * 100)
        : 0;
      const level = rate >= 90 ? 'high' : rate >= 75 ? 'mid' : 'low';
      const isToday = date === today;

      const parts = [
        `${counts.present} present`,
        `${counts.late} late`,
        `${counts.absent} absent`
      ];
      if (counts.unmarked > 0) parts.push(`${counts.unmarked} not marked`);

      return `<button type="button" class="history-row" data-date="${date}">
        <span class="date-tile" aria-hidden="true">
          <span class="dow">${escapeHtml(weekdayShortFmt.format(dateObj))}</span>
          <span class="day">${dateObj.getDate()}</span>
        </span>
        <span class="history-info">
          <span class="history-title">${escapeHtml(formatLong(date))}${isToday ? '<span class="today-tag">Today</span>' : ''}</span>
          <span class="history-detail">${parts.join(' · ')}</span>
        </span>
        <span class="rate-badge" data-level="${level}">${rate}% in class</span>
        <span class="history-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
      </button>`;
    }).join('');
  }

  function setView(view) {
    activeView = view === 'history' ? 'history' : 'attendance';
    if (activeView === 'history') clearSelectionState();
    const isAttendance = activeView === 'attendance';

    if (els.tabAttendance) {
      els.tabAttendance.classList.toggle('is-active', isAttendance);
      els.tabAttendance.setAttribute('aria-selected', String(isAttendance));
    }
    if (els.tabHistory) {
      els.tabHistory.classList.toggle('is-active', !isAttendance);
      els.tabHistory.setAttribute('aria-selected', String(!isAttendance));
    }

    els.attendanceView.hidden = !isAttendance;
    els.historyView.hidden = isAttendance;
    els.dateNav.hidden = !isAttendance;

    if (isAttendance) renderAll();
    else renderHistory();
  }

  /* ---------- Attendance actions ---------- */

  function markStudent(studentId, status, row) {
    if (!STATUSES.includes(status) || row.classList.contains('is-pending')) return;

    const record = state.records[selectedDate] || (state.records[selectedDate] = {});
    const previous = STATUSES.includes(record[studentId]) ? record[studentId] : null;
    if (previous === status) return;

    const date = selectedDate;
    hideToast();
    record[studentId] = status;
    updateRow(row, studentId);

    if (!isRemote) {
      const saved = persist();
      renderSummary();
      if (!saved) notifyStorageBlocked();
      return;
    }

    if (!remoteOnline || !navigator.onLine) {
      enqueueAttendance({ type: 'upsert', rows: [attendanceRow(date, studentId, status)] });
      cacheState();
      markRemoteOffline();
      renderSummary();
      showToast('Saved offline. Will sync when online.');
      return;
    }

    writeAttendanceMark(date, studentId, status, previous, row);
  }

  async function writeAttendanceMark(date, studentId, status, previous, row) {
    pendingMarks += 1;
    row.classList.add('is-pending');
    row.setAttribute('aria-busy', 'true');
    renderSummary();

    try {
      await apiRequest('attendance?on_conflict=attendance_date,student_id', {
        method: 'POST',
        headers: UPSERT_HEADERS,
        body: JSON.stringify(attendanceRow(date, studentId, status))
      });
      markRemoteOnline();
      cacheState();
      syncPendingQueue();

      const freshRow = findStudentRow(studentId);
      if (freshRow) {
        freshRow.classList.remove('is-pending');
        freshRow.removeAttribute('aria-busy');
        if (selectedDate === date) updateRow(freshRow, studentId);
      }
    } catch (error) {
      if (error && error.isAuth) {
        pendingMarks -= 1;
        renderSummary();
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      const record = state.records[date];
      if (record) {
        if (previous) {
          record[studentId] = previous;
        } else {
          delete record[studentId];
          if (Object.keys(record).length === 0) delete state.records[date];
        }
      }
      cacheState();

      if (selectedDate === date) {
        const freshRow = findStudentRow(studentId) || row;
        freshRow.classList.remove('is-pending');
        freshRow.removeAttribute('aria-busy');
        updateRow(freshRow, studentId);
      }
      showToast('Could not save that mark. Check your connection and try again.');
    } finally {
      pendingMarks -= 1;
      renderSummary();
    }
  }

  async function markAllPresent() {
    if (isBusy()) return;

    const students = classStudents();
    const total = students.length;
    if (!total) return;

    const record = state.records[selectedDate] || {};
    if (students.every((student) => record[student.id] === 'present')) return;

    const date = selectedDate;
    const snapshot = {};
    for (const student of students) {
      if (STATUSES.includes(record[student.id])) snapshot[student.id] = record[student.id];
    }
    const nextRecord = { ...record };
    for (const student of students) nextRecord[student.id] = 'present';
    state.records[date] = nextRecord;
    hideToast();

    if (!isRemote) {
      const saved = persist();
      renderAll();
      if (saved) {
        showToast(`All ${total} ${total === 1 ? 'member' : 'members'} marked present.`, 'Undo', () => {
          restoreRecord(date, snapshot, 'Previous marks restored.');
        });
      } else {
        notifyStorageBlocked();
      }
      return;
    }

    if (!remoteOnline || !navigator.onLine) {
      const rows = students.map((student) => attendanceRow(date, student.id, 'present'));
      enqueueAttendance({ type: 'upsert', rows });
      cacheState();
      markRemoteOffline();
      pendingBulk = false;
      renderAll();
      renderSummary();
      showToast(`All ${total} ${total === 1 ? 'member' : 'members'} marked present. Saved offline.`, 'Undo', () => {
        restoreRecord(date, snapshot, 'Previous marks restored.');
      });
      return;
    }

    pendingBulk = true;
    renderAll();

    try {
      const rows = students.map((student) => attendanceRow(date, student.id, 'present'));
      await apiRequest('attendance?on_conflict=attendance_date,student_id', {
        method: 'POST',
        headers: UPSERT_HEADERS,
        body: JSON.stringify(rows)
      });
      markRemoteOnline();
      cacheState();
      pendingBulk = false;
      renderSummary();
      showToast(`All ${total} ${total === 1 ? 'member' : 'members'} marked present.`, 'Undo', () => {
        restoreRecord(date, snapshot, 'Previous marks restored.');
      });
    } catch (error) {
      pendingBulk = false;
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      setRecordLocal(date, snapshot);
      cacheState();
      renderAll();
      showToast('Could not mark everyone present. Check your connection and try again.');
    }
  }

  async function restoreRecord(date, snapshot, message) {
    if (isBusy()) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    const students = classStudents();
    const target = cleanRecord(snapshot);
    const before = cleanRecord(state.records[date] || {});

    hideToast();
    setRecordLocal(date, target);

    if (!isRemote) {
      const saved = persist();
      renderAll();
      if (saved) showToast(message);
      else notifyStorageBlocked();
      return;
    }

    if (!remoteOnline || !navigator.onLine) {
      const upsertRows = [];
      const deleteIds = [];
      for (const student of students) {
        if (target[student.id]) upsertRows.push(attendanceRow(date, student.id, target[student.id]));
        else if (before[student.id]) deleteIds.push(student.id);
      }
      if (upsertRows.length) enqueueAttendance({ type: 'upsert', rows: upsertRows });
      if (deleteIds.length) enqueueAttendance({ type: 'delete', date, ids: deleteIds });
      cacheState();
      markRemoteOffline();
      pendingBulk = false;
      renderAll();
      renderSummary();
      showToast(message);
      return;
    }

    pendingBulk = true;
    renderAll();

    const upsertRows = [];
    const deleteIds = [];
    for (const student of students) {
      if (target[student.id]) upsertRows.push(attendanceRow(date, student.id, target[student.id]));
      else if (before[student.id]) deleteIds.push(student.id);
    }

    try {
      const requests = [];
      if (upsertRows.length) {
        requests.push(apiRequest('attendance?on_conflict=attendance_date,student_id', {
          method: 'POST',
          headers: UPSERT_HEADERS,
          body: JSON.stringify(upsertRows)
        }));
      }
      if (deleteIds.length) {
        requests.push(apiRequest(`attendance?attendance_date=eq.${date}&student_id=in.(${deleteIds.map(encodeURIComponent).join(',')})`, {
          method: 'DELETE',
          headers: DELETE_HEADERS
        }));
      }
      await Promise.all(requests);
      markRemoteOnline();
      cacheState();
      pendingBulk = false;
      renderSummary();
      showToast(message);
    } catch (error) {
      pendingBulk = false;
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      try {
        state = await fetchRemoteState();
        markRemoteOnline();
        cacheState();
      } catch (refreshError) {
        setRecordLocal(date, before);
        cacheState();
      }
      renderClassBar();
      renderAll();
      showToast('Could not restore the previous marks. Showing the latest saved records.');
    }
  }

  function requestClearDay() {
    if (isBusy()) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    if (countForDate(selectedDate).marked === 0) return;

    const isToday = selectedDate === getTodayStr();
    const label = isToday ? 'today' : formatRollDate(selectedDate);

    openConfirm({
      title: `Clear all marks for ${label}?`,
      message: 'Every member in this class will go back to “Not marked” for this day.',
      confirmLabel: 'Clear marks',
      onConfirm: clearDay
    });
  }

  async function clearDay() {
    if (isBusy()) return;
    if (!canWrite()) return;

    const date = selectedDate;
    const isToday = date === getTodayStr();
    const label = isToday ? 'today' : formatRollDate(date);
    const students = classStudents();
    const snapshot = {};
    const existing = state.records[date] || {};
    for (const student of students) {
      if (STATUSES.includes(existing[student.id])) snapshot[student.id] = existing[student.id];
    }

    const nextRecords = { ...(state.records[date] || {}) };
    for (const student of students) delete nextRecords[student.id];
    if (Object.keys(nextRecords).length) state.records[date] = nextRecords;
    else delete state.records[date];
    hideToast();

    if (!isRemote) {
      const saved = persist();
      renderAll();
      if (saved) showToast(`All marks cleared for ${label}.`);
      else notifyStorageBlocked();
      return;
    }

    pendingBulk = true;
    renderAll();

    try {
      const ids = students.map((student) => student.id);
      if (ids.length) {
        await apiRequest(`attendance?attendance_date=eq.${date}&student_id=in.(${ids.map(encodeURIComponent).join(',')})`, {
          method: 'DELETE',
          headers: DELETE_HEADERS
        });
      }
      markRemoteOnline();
      cacheState();
      pendingBulk = false;
      renderSummary();
      showToast(`All marks cleared for ${label}.`);
    } catch (error) {
      pendingBulk = false;
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      if (Object.keys(snapshot).length) {
        state.records[date] = { ...(state.records[date] || {}), ...snapshot };
      }
      cacheState();
      renderAll();
      showToast('Could not clear the marks. Check your connection and try again.');
    }
  }

  /* ---------- Student bulk actions ---------- */

  function selectedStudents() {
    return classStudents().filter((student) => selectedStudentIds.has(student.id));
  }

  function clearSelectionState() {
    selectionMode = false;
    selectedStudentIds.clear();
  }

  function setStudentSelected(studentId, on) {
    if (!classStudents().some((student) => student.id === studentId)) return;
    if (on) selectedStudentIds.add(studentId);
    else selectedStudentIds.delete(studentId);

    const row = findStudentRow(studentId);
    if (row) {
      row.classList.toggle('is-selected', on);
      const check = row.querySelector('.row-check');
      if (check) check.checked = on;
    }
    renderBulkBar();
  }

  function renderBulkBar() {
    const students = classStudents();
    const validIds = new Set(students.map((student) => student.id));
    for (const id of Array.from(selectedStudentIds)) {
      if (!validIds.has(id)) selectedStudentIds.delete(id);
    }

    const busy = isBusy() || classInFlight;
    if (!selectionMode || !students.length) {
      els.bulkBar.hidden = true;
      els.studentList.classList.remove('is-selecting');
      els.selectModeBtn.hidden = false;
      els.selectModeBtn.disabled = busy || !students.length;
      return;
    }

    const count = selectedStudentIds.size;
    els.bulkBar.hidden = false;
    els.selectModeBtn.hidden = true;
    els.studentList.classList.add('is-selecting');

    els.bulkCount.textContent = count === 0
      ? 'No members selected'
      : `${count} ${count === 1 ? 'member' : 'members'} selected`;
    els.bulkSelectAllBtn.hidden = count === students.length;
    els.bulkSelectAllBtn.disabled = busy;
    els.bulkClearSelBtn.disabled = busy || count === 0;
    els.bulkDoneBtn.disabled = false;
    els.bulkUnmarkBtn.disabled = busy || count === 0;
    els.bulkRemoveBtn.disabled = busy || count === 0;
    els.bulkBar.querySelectorAll('[data-bulk-status]').forEach((button) => {
      button.disabled = busy || count === 0;
    });
  }

  function enterSelectionMode() {
    if (isBusy() || classInFlight || !classStudents().length) return;
    selectionMode = true;
    selectedStudentIds.clear();
    hideToast();
    renderAll();
    const firstCheck = els.studentList.querySelector('.row-check');
    if (firstCheck) firstCheck.focus({ preventScroll: true });
  }

  function exitSelectionMode() {
    clearSelectionState();
    renderAll();
  }

  function selectAllStudents() {
    if (!selectionMode) return;
    for (const student of classStudents()) selectedStudentIds.add(student.id);
    renderAll();
  }

  function clearSelectedStudents() {
    if (!selectionMode) return;
    selectedStudentIds.clear();
    renderAll();
  }

  async function markSelectedStudents(status) {
    if (isBusy() || classInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }

    const students = selectedStudents();
    if (!students.length) return;

    const targetStatus = STATUSES.includes(status) ? status : null;
    const date = selectedDate;
    const record = state.records[date] || {};
    const changes = students.filter((student) => (record[student.id] || null) !== targetStatus);
    if (!changes.length) {
      showToast(targetStatus
        ? `Selected members are already marked ${STATUS_LABELS[targetStatus].toLowerCase()}.`
        : 'Selected members are already not marked.');
      return;
    }
    if (!canWrite()) return;

    // Keep the full day record so Undo and a failed save restore every student.
    const snapshot = cleanRecord(record);
    const before = { ...record };
    const nextRecord = { ...record };
    for (const student of changes) {
      if (targetStatus) nextRecord[student.id] = targetStatus;
      else delete nextRecord[student.id];
    }
    if (Object.keys(nextRecord).length) state.records[date] = nextRecord;
    else delete state.records[date];
    hideToast();
    clearSelectionState();
    renderAll();

    const count = changes.length;
    const message = targetStatus
      ? `${count} ${count === 1 ? 'member' : 'members'} marked ${STATUS_LABELS[targetStatus].toLowerCase()}.`
      : `Marks cleared for ${count} ${count === 1 ? 'member' : 'members'}.`;

    if (!isRemote) {
      const saved = persist();
      if (saved) {
        showToast(message, 'Undo', () => restoreRecord(date, snapshot, 'Previous marks restored.'));
      } else {
        notifyStorageBlocked();
      }
      return;
    }

    pendingBulk = true;
    renderAll();

    try {
      if (targetStatus) {
        const rows = changes.map((student) => attendanceRow(date, student.id, targetStatus));
        await apiRequest('attendance?on_conflict=attendance_date,student_id', {
          method: 'POST',
          headers: UPSERT_HEADERS,
          body: JSON.stringify(rows)
        });
      } else {
        const ids = changes.map((student) => student.id);
        await apiRequest(`attendance?attendance_date=eq.${date}&student_id=in.(${ids.map(encodeURIComponent).join(',')})`, {
          method: 'DELETE',
          headers: DELETE_HEADERS
        });
      }
      markRemoteOnline();
      cacheState();
      pendingBulk = false;
      renderAll();
      showToast(message, 'Undo', () => restoreRecord(date, snapshot, 'Previous marks restored.'));
    } catch (error) {
      pendingBulk = false;
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      setRecordLocal(date, before);
      cacheState();
      renderAll();
      showToast('Could not update the selected members. Check your connection and try again.');
    }
  }

  // Deletes rows and asks the database to return them, so a refused delete is visible.
  // Returns the deleted rows, or null when the server did not send a body.
  async function deleteRows(path) {
    const rows = await apiRequest(path, { method: 'DELETE', headers: DELETE_REP_HEADERS });
    return Array.isArray(rows) ? rows : null;
  }

  // Removes the member sign-in account when no class still uses it.
  async function deleteMemberAccountIfUnused(memberId) {
    if (!memberId) return true;
    const remaining = await apiRequest(
      `students?select=id&member_id=eq.${encodeURIComponent(memberId)}&limit=1`
    );
    if (Array.isArray(remaining) && remaining.length) return true;
    const rows = await deleteRows(`members?id=eq.${encodeURIComponent(memberId)}`);
    if (rows && !rows.length) return false;
    state.members = state.members.filter((item) => item.id !== memberId);
    return true;
  }

  function requestBulkRemove() {
    if (isBusy() || classInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }

    const students = selectedStudents();
    if (!students.length) return;
    const count = students.length;

    openConfirm({
      title: count === 1 ? `Remove ${students[0].name}?` : `Remove ${count} members?`,
      message: 'Their attendance records will also be removed. This cannot be undone.',
      confirmLabel: count === 1 ? 'Remove member' : `Remove ${count} members`,
      onConfirm: () => removeSelectedStudents(students.map((student) => student.id))
    });
  }

  async function removeSelectedStudents(ids) {
    if (!ids.length) return;
    if (isBusy() || classInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    if (!canWrite()) return;

    const memberIds = state.students
      .filter((student) => ids.indexOf(student.id) !== -1 && student.member_id)
      .map((student) => student.member_id);
    let accountWarning = false;

    if (isRemote) {
      let deleted = null;
      try {
        deleted = await deleteRows(`students?id=in.(${ids.map(encodeURIComponent).join(',')})`);
      } catch (error) {
        if (error && error.isAuth) {
          handleAuthLost();
          return;
        }
        markRemoteOffline();
        showToast('Could not remove the members. Check your connection and try again.');
        return;
      }
      if (deleted && !deleted.length) {
        showToast('The database did not delete the members. Check the delete rule for the students table in Supabase.');
        return;
      }
      for (const memberId of memberIds) {
        try {
          const done = await deleteMemberAccountIfUnused(memberId);
          if (!done) accountWarning = true;
        } catch (error) {
          accountWarning = true;
        }
      }
    }

    const removeIds = new Set(ids);
    state.students = state.students.filter((item) => !removeIds.has(item.id));
    for (const date of Object.keys(state.records)) {
      for (const id of removeIds) delete state.records[date][id];
      if (Object.keys(state.records[date]).length === 0) delete state.records[date];
    }

    hideToast();
    clearSelectionState();
    const message = removeIds.size === 1
      ? '1 member removed from the class or quorum.'
      : `${removeIds.size} members removed from the class or quorum.`;

    if (isRemote) {
      markRemoteOnline();
      cacheState();
      renderAll();
      showToast(accountWarning ? `${message} The member sign-in account could not be deleted.` : message);
      return;
    }

    const saved = persist();
    renderAll();
    if (saved) showToast(message);
    else notifyStorageBlocked();
  }

  function requestRemoveStudent(studentId) {
    if (isBusy()) {
      showToast('Please wait for the current change to finish.');
      return;
    }

    const student = state.students.find((item) => item.id === studentId);
    if (!student) return;

    openConfirm({
      title: `Remove ${student.name}?`,
      message: 'Their attendance records will also be removed. This cannot be undone.',
      confirmLabel: 'Remove member',
      onConfirm: () => removeStudent(studentId)
    });
  }

  async function removeStudent(studentId) {
    if (!canWrite()) return;

    const student = state.students.find((item) => item.id === studentId);
    if (!student) return;

    let accountWarning = false;

    if (isRemote) {
      let deleted = null;
      try {
        deleted = await deleteRows(`students?id=eq.${encodeURIComponent(studentId)}`);
      } catch (error) {
        if (error && error.isAuth) {
          handleAuthLost();
          return;
        }
        markRemoteOffline();
        showToast('Could not remove the member. Check your connection and try again.');
        return;
      }
      if (deleted && !deleted.length) {
        showToast('The database did not delete this member. Check the delete rule for the students table in Supabase.');
        return;
      }
      if (student.member_id) {
        try {
          const done = await deleteMemberAccountIfUnused(student.member_id);
          if (!done) accountWarning = true;
        } catch (error) {
          accountWarning = true;
        }
      }
    }

    state.students = state.students.filter((item) => item.id !== studentId);
    for (const date of Object.keys(state.records)) {
      delete state.records[date][studentId];
      if (Object.keys(state.records[date]).length === 0) delete state.records[date];
    }

    hideToast();

    if (isRemote) {
      markRemoteOnline();
      cacheState();
      renderAll();
      showToast(accountWarning
        ? `${student.name} removed, but their sign-in account could not be deleted.`
        : `${student.name} removed from the class or quorum.`);
      return;
    }

    const saved = persist();
    renderAll();
    if (saved) showToast(`${student.name} removed from the class or quorum.`);
    else notifyStorageBlocked();
  }

  /* ---------- Add student ---------- */

  function clearFormError() {
    els.formError.hidden = true;
    els.formError.textContent = '';
    els.nameField.classList.remove('has-error');
    els.studentName.removeAttribute('aria-invalid');
    els.studentName.removeAttribute('aria-describedby');
  }

  function showFormError(message, fieldName) {
    clearFormError();
    els.formError.textContent = message;
    els.formError.hidden = false;

    const field = els.studentName;
    const wrapper = els.nameField;
    wrapper.classList.add('has-error');
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', 'formError');
    field.focus();
  }

  async function addStudent(event) {
    event.preventDefault();
    if (addInFlight) return;

    const name = els.studentName.value.trim().replace(/\s+/g, ' ');
    clearFormError();

    if (!name) {
      showFormError('Please enter the member’s name.', 'name');
      return;
    }

    if (!state.activeClassId) {
      showFormError('Create a class or quorum first, then add members to it.', 'name');
      return;
    }

    const duplicate = classStudents().some(
      (student) => student.name.toLocaleLowerCase() === name.toLocaleLowerCase()
    );

    if (duplicate) {
      showFormError('A member with this name is already in this class or quorum.', 'name');
      return;
    }

    if (!canWrite()) return;

    const newStudent = { id: makeId(), name, class_id: state.activeClassId, member_id: '' };
    addInFlight = true;
    addSubmitBtn.disabled = true;

    if (isRemote) {
      try {
        const savedRows = await apiRequest('students', {
          method: 'POST',
          headers: REP_HEADERS,
          body: JSON.stringify({
            id: newStudent.id,
            name: newStudent.name,
            class_id: newStudent.class_id
          })
        });
        const savedRow = Array.isArray(savedRows) ? savedRows[0] : savedRows;
        if (savedRow && typeof savedRow.member_id === 'string') newStudent.member_id = savedRow.member_id;
      } catch (error) {
        addInFlight = false;
        addSubmitBtn.disabled = false;
        if (error && error.isAuth) {
          handleAuthLost();
          return;
        }
        markRemoteOffline();
        showToast('Could not add the member. Check your connection and try again.');
        return;
      } finally {
        addInFlight = false;
        addSubmitBtn.disabled = false;
      }
    } else {
      addInFlight = false;
      addSubmitBtn.disabled = false;
    }

    state.students.push(newStudent);
    hideToast();
    els.studentName.value = '';

    if (isRemote) {
      markRemoteOnline();
      cacheState();
      renderAll();
      showToast(`${name} added to the class or quorum.`);
    } else {
      const saved = persist();
      renderAll();
      if (saved) showToast(`${name} added to the class or quorum.`);
      else notifyStorageBlocked();
    }

    els.studentName.focus({ preventScroll: true });
  }

  function goToAddForm() {
    els.studentName.focus({ preventScroll: true });
    els.addPanel.scrollIntoView({
      behavior: reduceMotionQuery.matches ? 'auto' : 'smooth',
      block: 'center'
    });
  }

  /* ---------- Bulk add students ---------- */

  const BULK_MAX_STUDENTS = 200;

  function clearBulkError() {
    els.bulkError.hidden = true;
    els.bulkError.textContent = '';
    els.bulkField.classList.remove('has-error');
    els.bulkInput.removeAttribute('aria-invalid');
    els.bulkInput.removeAttribute('aria-describedby');
  }

  function showBulkError(message) {
    clearBulkError();
    els.bulkError.textContent = message;
    els.bulkError.hidden = false;
    els.bulkField.classList.add('has-error');
    els.bulkInput.setAttribute('aria-invalid', 'true');
    els.bulkInput.setAttribute('aria-describedby', 'bulkError');
    els.bulkInput.focus();
  }

  function savedMembersForClass() {
    const inClass = new Set(classStudents().map((student) => student.member_id).filter(Boolean));
    const namesInClass = new Set(classStudents().map((student) => student.name.toLocaleLowerCase()));
    const list = (Array.isArray(state.members) ? state.members : []).filter((member) => {
      if (!member || !member.id) return false;
      if (inClass.has(member.id)) return false;
      const name = String(member.name || '').trim();
      if (!name) return false;
      return !namesInClass.has(name.toLocaleLowerCase());
    });
    return list.slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }

  function renderBulkSavedList() {
    if (!els.bulkSavedList) return;
    const members = savedMembersForClass();
    if (!members.length) {
      els.bulkSavedList.innerHTML = '<p class="copy-empty">Every saved member is already in this class or quorum.</p>';
      updateBulkSavedHint();
      return;
    }
    els.bulkSavedList.innerHTML = members.map((member) => `
      <label class="copy-member-row">
        <input type="checkbox" data-member-id="${escapeHtml(member.id)}" checked>
        <span class="copy-member-name">${escapeHtml(member.name)}</span>
      </label>
    `).join('');
    updateBulkSavedHint();
  }

  function updateBulkSavedHint() {
    if (!els.bulkSavedList) return;
    const total = els.bulkSavedList.querySelectorAll('input[type="checkbox"]').length;
    const selected = els.bulkSavedList.querySelectorAll('input[type="checkbox"]:checked').length;
    if (els.bulkSavedCount) els.bulkSavedCount.textContent = `${selected} selected`;
    if (els.bulkSavedHint) {
      els.bulkSavedHint.textContent = !total
        ? 'No saved members can be copied into this class or quorum.'
        : `${selected} ${selected === 1 ? 'member' : 'members'} selected. Members keep their pass code and QR card.`;
    }
  }

  function setBulkMode(mode) {
    bulkMode = mode === 'saved' ? 'saved' : 'new';
    const saved = bulkMode === 'saved';
    if (els.bulkModeNew) els.bulkModeNew.checked = !saved;
    if (els.bulkModeSaved) els.bulkModeSaved.checked = saved;
    if (els.bulkField) els.bulkField.hidden = saved;
    if (els.bulkSavedFields) els.bulkSavedFields.hidden = !saved;
    if (els.bulkNewHint) els.bulkNewHint.hidden = saved;
    if (saved) renderBulkSavedList();
    clearBulkError();
  }

  function openBulkDialog() {
    if (isBusy() || addInFlight || bulkInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    if (!state.activeClassId) {
      showToast('Create a class or quorum first, then add members to it.');
      return;
    }
    clearBulkError();
    els.bulkInput.value = '';
    els.bulkSubmit.disabled = false;
    els.bulkSubmit.textContent = 'Add members';
    setBulkMode('new');
    if (typeof els.bulkDialog.showModal === 'function') {
      els.bulkDialog.showModal();
      document.body.classList.add('modal-open');
      setTimeout(() => els.bulkInput.focus(), 40);
    } else if (typeof window.prompt === 'function') {
      const text = window.prompt('One member per line.');
      if (text !== null) {
        els.bulkInput.value = text;
        submitBulk(new Event('submit'));
      }
    }
  }

  function parseBulkStudents(raw) {
    const lines = String(raw || '').split(/\r?\n/);
    const seen = new Set(classStudents().map((student) => student.name.toLocaleLowerCase()));
    const students = [];
    let skipped = 0;

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index].trim();
      if (!line) continue;

      const name = line.replace(/\s+/g, ' ');

      if (!name) {
        return { error: `Line ${index + 1}: add a member name.` };
      }
      if (name.length > 60) {
        return { error: `Line ${index + 1}: the name has more than 60 characters.` };
      }

      const key = name.toLocaleLowerCase();
      if (seen.has(key)) {
        skipped += 1;
        continue;
      }
      seen.add(key);
      students.push({ name });
      if (students.length > BULK_MAX_STUDENTS) {
        return { error: `Add ${BULK_MAX_STUDENTS} members or fewer at one time.` };
      }
    }

    if (!students.length && !skipped) {
      return { error: 'Type at least one member, one on each line.' };
    }
    return { students, skipped };
  }

  async function submitBulk(event) {
    event.preventDefault();
    if (bulkInFlight) return;
    clearBulkError();

    const savedMode = bulkMode === 'saved';
    let parsed = { students: [], skipped: 0 };
    let newStudents = [];

    if (!state.activeClassId) {
      showBulkError('Create a class or quorum first, then add members to it.');
      return;
    }

    if (savedMode) {
      const selected = Array.from(
        els.bulkSavedList ? els.bulkSavedList.querySelectorAll('input[type="checkbox"]:checked') : []
      );
      const byId = new Map(savedMembersForClass().map((member) => [member.id, member]));
      newStudents = selected
        .map((input) => byId.get(input.dataset.memberId))
        .filter(Boolean)
        .map((member) => ({
          id: makeId(),
          name: String(member.name || '').trim(),
          class_id: state.activeClassId,
          member_id: member.id
        }));
      if (!newStudents.length) {
        showBulkError('Select at least one saved member, or choose New members.');
        return;
      }
    } else {
      parsed = parseBulkStudents(els.bulkInput.value);
      if (parsed.error) {
        showBulkError(parsed.error);
        return;
      }

      if (!parsed.students.length) {
        const count = parsed.skipped;
        if (els.bulkDialog.open) els.bulkDialog.close();
        showToast(count === 1
          ? 'That member is already in this class or quorum.'
          : `All ${count} members are already in this class or quorum.`);
        return;
      }

      newStudents = parsed.students.map((student) => ({
        id: makeId(),
        name: student.name,
        class_id: state.activeClassId,
        member_id: ''
      }));
    }

    if (!canWrite()) return;

    bulkInFlight = true;
    els.bulkSubmit.disabled = true;
    els.bulkSubmit.textContent = 'Adding…';

    try {
      if (isRemote) {
        const savedRows = await apiRequest('students', {
          method: 'POST',
          headers: REP_HEADERS,
          body: JSON.stringify(newStudents.map((student) => ({
            id: student.id,
            name: student.name,
            class_id: student.class_id,
            ...(student.member_id ? { member_id: student.member_id } : {})
          })))
        });
        if (Array.isArray(savedRows)) {
          const byId = new Map(savedRows.map((row) => [row.id, row.member_id]));
          newStudents.forEach((student) => {
            if (typeof byId.get(student.id) === 'string') student.member_id = byId.get(student.id);
          });
        }
      }

      state.students.push(...newStudents);
      hideToast();
      els.bulkInput.value = '';
      if (els.bulkDialog.open) els.bulkDialog.close();

      if (isRemote) {
        markRemoteOnline();
        cacheState();
        renderAll();
      } else {
        const saved = persist();
        renderAll();
        if (!saved) {
          notifyStorageBlocked();
          return;
        }
      }

      const added = newStudents.length;
      const skipped = parsed.skipped;
      if (savedMode) {
        showToast(`${added} ${added === 1 ? 'member' : 'members'} copied to the class or quorum.`);
        return;
      }
      const addedText = `${added} ${added === 1 ? 'member' : 'members'} added`;
      if (!skipped) {
        showToast(`${addedText} to the class or quorum.`);
      } else {
        showToast(`${addedText}. ${skipped} ${skipped === 1 ? 'duplicate was' : 'duplicates were'} skipped.`);
      }
    } catch (error) {
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      showBulkError('Could not add the members. Check your connection and try again.');
    } finally {
      bulkInFlight = false;
      els.bulkSubmit.disabled = false;
      els.bulkSubmit.textContent = 'Add members';
    }
  }

  /* ---------- Edit student ---------- */

  function clearEditError() {
    els.editError.hidden = true;
    els.editError.textContent = '';
    els.editNameField.classList.remove('has-error');
    els.editName.removeAttribute('aria-invalid');
  }

  function showEditError(message, fieldName) {
    clearEditError();
    els.editError.textContent = message;
    els.editError.hidden = false;
    const field = els.editName;
    const wrapper = els.editNameField;
    wrapper.classList.add('has-error');
    field.setAttribute('aria-invalid', 'true');
    field.focus();
  }

  function openMemberHistory(studentId) {
    const student = state.students.find((item) => item.id === studentId);
    if (!student) return;
    if (els.historyDialogSub) els.historyDialogSub.textContent = `All recorded days for ${student.name}.`;

    const member = memberRecordForStudent(student);
    const username = member && member.username ? member.username : '';
    const address = member && member.address ? member.address : '';
    const photo = studentPhoto(student);
    if (els.memberInfoView) {
      const infoRows = [
        username ? `<div class="member-info-row"><span>Username</span><strong>@${escapeHtml(username)}</strong></div>` : '',
        address ? `<div class="member-info-row"><span>Address</span><strong>${escapeHtml(address)}</strong></div>` : '',
        student.note ? `<div class="member-info-row"><span>Note</span><strong>${escapeHtml(student.note)}</strong></div>` : ''
      ].join('');
      els.memberInfoView.innerHTML = `
        <div class="member-info-head">
          ${photo
            ? `<button type="button" class="profile-photo-btn member-info-photo" data-action="open-photo" data-photo-name="${escapeHtml(student.name)}" aria-label="View ${escapeHtml(student.name)} photo larger" title="View photo larger"><img class="profile-photo" src="${escapeHtml(photo)}" alt="Photo of ${escapeHtml(student.name)}"></button>`
            : `<span class="avatar avatar-${avatarTone(student.name)} profile-photo-fallback member-info-photo" aria-hidden="true">${escapeHtml(getInitials(student.name))}</span>`}
          <div class="member-info-copy">
            <strong class="member-info-name">${escapeHtml(student.name)}</strong>
            <span class="member-info-username">${username ? `@${escapeHtml(username)}` : 'No username yet'}</span>
            <span class="member-info-hint">${photo ? 'Tap the photo to see it larger.' : 'No photo uploaded yet.'}</span>
          </div>
        </div>
        ${infoRows ? `<div class="member-info-rows">${infoRows}</div>` : ''}
      `;
      els.memberInfoView.hidden = false;
    }
    const dates = Object.keys(state.records || {})
      .filter((date) => state.records[date] && STATUSES.includes(state.records[date][studentId]))
      .sort()
      .reverse();
    if (!dates.length) {
      els.memberHistoryList.innerHTML = '<p class="history-empty-text">No attendance recorded yet.</p>';
    } else {
      const counts = { present: 0, late: 0, absent: 0 };
      const rows = dates.map((date) => {
        const status = state.records[date][studentId];
        if (counts[status] !== undefined) counts[status] += 1;
        const dateObj = parseDateStr(date);
        return `<tr>
          <td>${escapeHtml(memberWeekdayFmt.format(dateObj))}</td>
          <td>${escapeHtml(memberDateFmt.format(dateObj))}</td>
          <td><span class="status-pill ${status}">${escapeHtml(STATUS_LABELS[status])}</span></td>
        </tr>`;
      }).join('');
      els.memberHistoryList.innerHTML = `<table class="history-table">
        <thead><tr><th>Day</th><th>Date</th><th>Status</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
      const summary = `${dates.length} days · ${counts.present} present · ${counts.late} late · ${counts.absent} absent`;
      if (els.historyDialogSub) els.historyDialogSub.textContent = `${student.name} · ${summary}`;
    }
    if (typeof els.historyDialog.showModal === 'function') {
      els.historyDialog.showModal();
      document.body.classList.add('modal-open');
    }
  }

  function openEditDialog(studentId) {
    if (isBusy()) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    const student = state.students.find((item) => item.id === studentId);
    if (!student) return;

    editingStudentId = student.id;
    clearEditError();
    els.editName.value = student.name;
    els.editNote.value = student.note || '';

    if (typeof els.editDialog.showModal === 'function') {
      els.editDialog.showModal();
      document.body.classList.add('modal-open');
      setTimeout(() => els.editName.focus(), 40);
    } else {
      const name = window.prompt('Member name', student.name);
      if (name !== null) {
        els.editName.value = name;
        applyStudentEdit();
      } else {
        editingStudentId = null;
      }
    }
  }

  async function applyStudentEdit() {
    if (editInFlight || !editingStudentId) return;
    const studentId = editingStudentId;
    const student = state.students.find((item) => item.id === studentId);
    if (!student) {
      editingStudentId = null;
      return;
    }

    const name = els.editName.value.trim().replace(/\s+/g, ' ');
    const note = els.editNote.value.trim().slice(0, 500);
    clearEditError();

    if (!name) {
      showEditError('Please enter the member’s name.', 'name');
      return;
    }

    const duplicate = classStudents().some(
      (item) =>
        item.id !== studentId &&
        item.name.toLocaleLowerCase() === name.toLocaleLowerCase()
    );
    if (duplicate) {
      showEditError('Another member in this class or quorum has this name.', 'name');
      return;
    }

    if (name === student.name && note === (student.note || '')) {
      if (typeof els.editDialog.close === 'function') els.editDialog.close();
      return;
    }

    if (!canWrite()) return;

    editInFlight = true;
    els.editSubmit.disabled = true;

    if (isRemote) {
      try {
        await apiRequest(`students?id=eq.${encodeURIComponent(studentId)}`, {
          method: 'PATCH',
          headers: JSON_HEADERS,
          body: JSON.stringify({ name, note })
        });
        if (student.member_id && name !== student.name) {
          await apiRequest(`students?member_id=eq.${encodeURIComponent(student.member_id)}&id=neq.${encodeURIComponent(studentId)}`, {
            method: 'PATCH',
            headers: JSON_HEADERS,
            body: JSON.stringify({ name })
          });
          await apiRequest(`members?id=eq.${encodeURIComponent(student.member_id)}`, {
            method: 'PATCH',
            headers: JSON_HEADERS,
            body: JSON.stringify({ name })
          });
        }
      } catch (error) {
        editInFlight = false;
        els.editSubmit.disabled = false;
        if (error && error.isAuth) {
          handleAuthLost();
          return;
        }
        markRemoteOffline();
        showEditError('Could not save the changes. Check your connection and try again.', 'name');
        return;
      }
    }

    editInFlight = false;
    els.editSubmit.disabled = false;
    const linkedMemberId = student.member_id;
    state.students.forEach((item) => {
      if (item.id === studentId || (linkedMemberId && item.member_id === linkedMemberId)) {
        item.name = name;
      }
    });
    student.name = name;
    student.note = note;
    if (linkedMemberId) {
      const memberRow = state.members.find((item) => item.id === linkedMemberId);
      if (memberRow) memberRow.name = name;
    }
    editingStudentId = null;
    if (typeof els.editDialog.close === 'function') els.editDialog.close();
    hideToast();

    if (isRemote) {
      markRemoteOnline();
      cacheState();
    } else {
      persist();
    }

    renderAll();
    if (activeView === 'history') renderHistory();
    showToast(`${name} updated.`);
  }

  function saveStudentEdit(event) {
    event.preventDefault();
    applyStudentEdit();
  }

  /* ---------- Classes ---------- */

  function clearClassError() {
    els.classError.hidden = true;
    els.classError.textContent = '';
    els.classNameField.classList.remove('has-error');
    els.classNameInput.removeAttribute('aria-invalid');
  }

  function showClassError(message) {
    els.classError.textContent = message;
    els.classError.hidden = false;
    els.classNameField.classList.add('has-error');
    els.classNameInput.setAttribute('aria-invalid', 'true');
    els.classNameInput.focus();
  }

  function renderClassCopyList() {
    if (!els.classCopyList || !els.classCopySource) return;
    const sourceId = els.classCopySource.value;
    const sourceStudents = state.students
      .filter((student) => student.class_id === sourceId)
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));

    if (!sourceStudents.length) {
      els.classCopyList.innerHTML = '<p class="copy-empty">This class or quorum has no members to copy.</p>';
      updateClassCopyHint();
      return;
    }

    els.classCopyList.innerHTML = sourceStudents.map((student) => `
      <label class="copy-member-row">
        <input type="checkbox" data-student-id="${escapeHtml(student.id)}" checked>
        <span class="copy-member-name">${escapeHtml(student.name)}</span>
      </label>
    `).join('');
    updateClassCopyHint();
  }

  function updateClassCopyHint() {
    if (!els.classCopyList) return;
    const total = els.classCopyList.querySelectorAll('input[type="checkbox"]').length;
    const selected = els.classCopyList.querySelectorAll('input[type="checkbox"]:checked').length;
    if (els.classCopyCount) els.classCopyCount.textContent = `${selected} selected`;
    if (els.classCopyHint) {
      els.classCopyHint.textContent = !total
        ? 'This class or quorum has no members to copy.'
        : `${selected} ${selected === 1 ? 'member' : 'members'} selected. Attendance will start fresh for the new class or quorum.`;
    }
  }

  function collectClassCopyMembers() {
    if (!els.classStartCopy || !els.classStartCopy.checked) return [];
    const sourceId = els.classCopySource ? els.classCopySource.value : '';
    const selected = new Set(
      Array.from(els.classCopyList.querySelectorAll('input[type="checkbox"]:checked')).map((input) => input.dataset.studentId)
    );
    return state.students.filter((student) => student.class_id === sourceId && selected.has(student.id));
  }

  function openClassDialog() {
    if (isBusy() || classInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    classDialogMode = 'create';
    classRenameId = '';
    els.classDialogTitle.textContent = 'New class or quorum';
    els.classDialogLede.textContent = 'Give this class or quorum a name, for example “Sunday School”.';
    els.classSubmit.textContent = 'Create class or quorum';
    clearClassError();
    els.classNameInput.value = '';
    if (els.classCopyBox) {
      els.classCopyBox.hidden = false;
      if (els.classStartEmpty) els.classStartEmpty.checked = true;
      if (els.classStartCopy) els.classStartCopy.disabled = state.classes.length === 0;
      if (els.classCopyFields) els.classCopyFields.hidden = true;
      if (els.classCopySource) {
        els.classCopySource.innerHTML = state.classes.map((item) =>
          `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`
        ).join('');
        const sourceId = state.activeClassId || (state.classes[0] ? state.classes[0].id : '');
        if (sourceId) els.classCopySource.value = sourceId;
      }
      renderClassCopyList();
    }
    if (typeof els.classDialog.showModal === 'function') {
      els.classDialog.showModal();
      document.body.classList.add('modal-open');
      setTimeout(() => els.classNameInput.focus(), 40);
    } else if (typeof window.prompt === 'function') {
      const name = window.prompt('Class or quorum name');
      if (name !== null) createClass(name);
    }
  }

  function openRenameDialog(classId) {
    if (isBusy() || classInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    const current = (classId && state.classes.find(function (item) { return item.id === classId; })) || activeClass();
    if (!current) return;

    classRenameId = current.id;
    classDialogMode = 'rename';
    els.classDialogTitle.textContent = 'Rename class or quorum';
    els.classDialogLede.textContent = 'Choose a new name. Members and attendance records stay the same.';
    els.classSubmit.textContent = 'Save name';
    if (els.classCopyBox) els.classCopyBox.hidden = true;
    clearClassError();
    els.classNameInput.value = current.name;
    if (typeof els.classDialog.showModal === 'function') {
      els.classDialog.showModal();
      document.body.classList.add('modal-open');
      setTimeout(() => {
        els.classNameInput.focus();
        els.classNameInput.select();
      }, 40);
    } else if (typeof window.prompt === 'function') {
      const name = window.prompt('Class name', current.name);
      if (name !== null) submitRenameClass(name);
    }
  }

  async function submitRenameClass(rawName) {
    if (classInFlight) return;
    const current = (classRenameId && state.classes.find(function (item) { return item.id === classRenameId; })) || activeClass();
    if (!current) {
      if (typeof els.classDialog.close === 'function') els.classDialog.close();
      return;
    }

    const name = String(rawName ?? els.classNameInput.value ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    clearClassError();
    if (!name) {
      showClassError('Please enter a class or quorum name.');
      return;
    }
    if (state.classes.some((item) => item.id !== current.id && item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      showClassError('You already have a class or quorum with this name.');
      return;
    }
    if (name === current.name) {
      if (typeof els.classDialog.close === 'function') els.classDialog.close();
      return;
    }
    if (!canWrite()) return;

    if (!isRemote) {
      current.name = name;
      if (typeof els.classDialog.close === 'function') els.classDialog.close();
      persist();
      renderClassBar();
      renderAll();
      renderAdminClasses();
      showToast(`Class or quorum renamed to “${name}”.`);
      return;
    }

    classInFlight = true;
    els.classSubmit.disabled = true;
    try {
      await apiRequest(`classes?id=eq.${encodeURIComponent(current.id)}`, {
        method: 'PATCH',
        headers: JSON_HEADERS,
        body: JSON.stringify({ name })
      });
    } catch (error) {
      classInFlight = false;
      els.classSubmit.disabled = false;
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      showClassError('Could not rename the class or quorum. Check your connection and try again.');
      return;
    }

    classInFlight = false;
    els.classSubmit.disabled = false;
    const target = state.classes.find((item) => item.id === current.id);
    if (target) target.name = name;
    if (typeof els.classDialog.close === 'function') els.classDialog.close();
    markRemoteOnline();
    cacheState();
    hideToast();
    renderClassBar();
    renderAll();
    renderAdminClasses();
    showToast(`Class or quorum renamed to “${name}”.`);
  }

  async function createClass(rawName) {
    if (classInFlight) return;

    const name = String(rawName || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    clearClassError();
    if (!name) {
      showClassError('Please enter a class or quorum name.');
      return;
    }
    if (state.classes.some((item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      showClassError('You already have a class or quorum with this name.');
      return;
    }

    const copySource = collectClassCopyMembers();
    const copyMode = Boolean(els.classStartCopy && els.classStartCopy.checked);
    if (copyMode && !copySource.length) {
      showClassError('Select at least one member to copy, or start with an empty class or quorum.');
      if (els.classCopyHint) els.classCopyHint.textContent = 'Select at least one member to copy.';
      return;
    }
    if (!canWrite()) return;

    if (!isRemote) {
      const created = { id: makeId(), name };
      state.classes.push(created);
      state.activeClassId = created.id;
      const copied = copySource.map((student) => ({
        id: makeId(),
        name: student.name,
        note: student.note || '',
        class_id: created.id,
        member_id: student.member_id || makeId()
      }));
      if (copied.length) state.students.push(...copied);
      els.classDialog.close();
      persist();
      renderClassBar();
      renderAll();
      showToast(copied.length
        ? `Class or quorum “${name}” created. ${copied.length} ${copied.length === 1 ? 'member' : 'members'} copied.`
        : `Class or quorum “${name}” created.`);
      return;
    }

    classInFlight = true;
    els.classSubmit.disabled = true;
    const newClass = { id: makeId(), name };
    const copiedRows = copySource.map((student) => ({
      id: makeId(),
      name: student.name,
      note: student.note || '',
      class_id: newClass.id,
      member_id: student.member_id || null
    }));
    let createdInDb = false;
    let copiedCount = 0;

    try {
      await apiRequest('classes', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ id: newClass.id, name: newClass.name })
      });
      createdInDb = true;

      if (copiedRows.length) {
        const savedRows = await apiRequest('students', {
          method: 'POST',
          headers: REP_HEADERS,
          body: JSON.stringify(copiedRows.map((row) => ({
            id: row.id,
            name: row.name,
            note: row.note,
            class_id: row.class_id,
            member_id: row.member_id
          })))
        });
        const byId = new Map((Array.isArray(savedRows) ? savedRows : []).map((row) => [row.id, row.member_id]));
        copiedRows.forEach((row) => {
          if (typeof byId.get(row.id) === 'string') row.member_id = byId.get(row.id);
        });
        copiedCount = copiedRows.length;
      }
    } catch (error) {
      classInFlight = false;
      els.classSubmit.disabled = false;
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      if (createdInDb) {
        try {
          state = await fetchRemoteState();
          state.activeClassId = newClass.id;
          if (isRemote) {
            markRemoteOnline();
            cacheState();
          }
        } catch (refreshError) {
          // The class was created, but the local copy could not refresh.
        }
        if (typeof els.classDialog.close === 'function') els.classDialog.close();
        hideToast();
        renderClassBar();
        renderAll();
        showToast('Class or quorum created, but the members could not be copied. Try adding them again.');
        return;
      }
      showClassError('Could not create the class or quorum. Check your connection and try again.');
      return;
    }

    classInFlight = false;
    els.classSubmit.disabled = false;
    state.classes.push(newClass);
    state.activeClassId = newClass.id;
    if (copiedRows.length) {
      state.students.push(...copiedRows.map((row) => ({ ...row, member_id: row.member_id || '' })));
    }
    if (typeof els.classDialog.close === 'function') els.classDialog.close();
    markRemoteOnline();
    cacheState();
    hideToast();
    renderClassBar();
    renderAll();
    showToast(copiedCount
      ? `Class or quorum “${name}” created. ${copiedCount} ${copiedCount === 1 ? 'member' : 'members'} copied.`
      : `Class or quorum “${name}” created.`);
  }

  function switchClass(classId) {
    if (!classId || classId === state.activeClassId) {
      renderClassBar();
      return;
    }
    if (isBusy() || classInFlight) {
      els.classSelect.value = state.activeClassId || '';
      showToast('Please wait for the current change to finish.');
      return;
    }
    if (!state.classes.some((item) => item.id === classId)) {
      renderClassBar();
      return;
    }

    hideToast();
    clearSelectionState();
    state.activeClassId = classId;
    cacheState();
    renderClassBar();
    renderAll();
    const current = activeClass();
    if (current) showToast(`Showing ${current.name}.`);
  }

  function requestDeleteClass(classId) {
    if (isBusy() || classInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    const target = (classId && state.classes.find(function (item) { return item.id === classId; })) || activeClass();
    if (!target) return;
    const count = (state.students || []).filter(function (student) { return student.class_id === target.id; }).length;
    openConfirm({
      title: `Delete ${target.name}?`,
      message: `This removes the class or quorum, its ${count} ${count === 1 ? 'member' : 'members'}, and all attendance marks for this class or quorum. This cannot be undone.`,
      confirmLabel: 'Delete class or quorum',
      onConfirm: () => deleteClass(target.id)
    });
  }

  async function deleteClass(classId) {
    if (isBusy() || classInFlight) return;
    const target = state.classes.find((item) => item.id === classId);
    if (!target) return;
    if (isRemote && !canWrite()) return;

    switchingClass = true;
    renderClassBar();

    const memberIds = state.students
      .filter((student) => student.class_id === classId && student.member_id)
      .map((student) => student.member_id);

    if (isRemote) {
      try {
        const deleted = await deleteRows(`classes?id=eq.${encodeURIComponent(classId)}`);
        if (deleted && !deleted.length) {
          switchingClass = false;
          renderClassBar();
          showToast('The database did not delete this class or quorum. Check the delete rule for the classes table in Supabase.');
          return;
        }
        for (const memberId of memberIds) {
          try {
            await deleteMemberAccountIfUnused(memberId);
          } catch (error) {
            // The class is already gone. Keep going so the rest of the clean-up runs.
          }
        }
      } catch (error) {
        switchingClass = false;
        if (error && error.isAuth) {
          handleAuthLost();
          return;
        }
        markRemoteOffline();
        renderClassBar();
        showToast('Could not delete the class or quorum. Check your connection and try again.');
        return;
      }
    }

    const removedIds = new Set(
      state.students.filter((student) => student.class_id === classId).map((student) => student.id)
    );
    state.classes = state.classes.filter((item) => item.id !== classId);
    state.students = state.students.filter((student) => student.class_id !== classId);
    for (const date of Object.keys(state.records)) {
      for (const id of removedIds) delete state.records[date][id];
      if (Object.keys(state.records[date]).length === 0) delete state.records[date];
    }
    if (!state.classes.some(function (item) { return item.id === state.activeClassId; })) {
      state.activeClassId = state.classes[0] ? state.classes[0].id : '';
    }
    switchingClass = false;
    hideToast();

    if (isRemote) {
      markRemoteOnline();
      cacheState();
    } else {
      persist();
    }

    renderClassBar();
    renderAll();
    renderAdminClasses();
    showToast(`${target.name} deleted.`);
  }

  /* ---------- Member access, member portal, and QR ID card ---------- */

  function readStoredMemberSession() {
    try {
      const raw = localStorage.getItem(MEMBER_SESSION_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data.token !== 'string' || !data.token) return null;
      return { token: data.token, expiresAt: data.expiresAt || '' };
    } catch (error) {
      return null;
    }
  }

  function stopMemberPortalTimers() {
    if (memberPollTimer) {
      clearInterval(memberPollTimer);
      memberPollTimer = null;
    }
  }

  function memberSignOut(message) {
    stopMemberPortalTimers();
    try {
      localStorage.removeItem(MEMBER_SESSION_KEY);
    } catch (error) {
      // Nothing else to clear.
    }
    memberSession = null;
    memberProfileData = null;
    memberQrRenderedId = '';
    memberScanSeeded = false;
    memberScanPollBusy = false;
    memberScanSeen.clear();
    memberSelectedClassId = '';
    memberEditPhotoData = '';
    memberEditPhotoTouched = false;
    memberProfileBusy = false;
    memberPasswordBusy = false;
    closeDialogIfOpen(els.memberEditDialog);
    closeDialogIfOpen(els.memberPasswordDialog);
    if (els.memberMenu) els.memberMenu.hidden = true;
    if (els.memberMenuBtn) els.memberMenuBtn.setAttribute('aria-expanded', 'false');
    if (els.memberEditMenu) els.memberEditMenu.hidden = true;
    if (els.memberEditMenuBtn) els.memberEditMenuBtn.setAttribute('aria-expanded', 'false');
    closeDialogIfOpen(els.memberScanDialog);
    closeDialogIfOpen(els.photoDialog);
    closeDialogIfOpen(els.cardZoomDialog);
    if (els.cardZoomStage) els.cardZoomStage.innerHTML = '';
    if (els.memberQrCanvas) {
      const ctx = els.memberQrCanvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, els.memberQrCanvas.width, els.memberQrCanvas.height);
    }
    if (els.memberQrError) {
      els.memberQrError.hidden = true;
      els.memberQrError.textContent = '';
    }
    if (els.memberPortal) els.memberPortal.hidden = true;
    showAuth('signin', message || 'You signed out.');
  }

  async function loginMember(rawCode, password) {
    const code = String(rawCode || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (code.length !== 8) throw new Error('Enter your 8-character member access code.');
    const data = await rpcRequest('member_login', { p_code: code, p_password: password || '' });
    if (data && !data.session_token && data.code === 'password_required') return 'password_required';
    if (data && !data.session_token && data.needs_password) {
      if (data.error) throw new Error(data.error);
      return 'needs_password';
    }
    if (!data || data.error || !data.session_token) {
      throw new Error((data && data.error) || 'Could not open your member record. Try again.');
    }
    memberSession = { token: data.session_token, expiresAt: data.expires_at || '' };
    try {
      localStorage.setItem(MEMBER_SESSION_KEY, JSON.stringify(memberSession));
    } catch (error) {
      // The session stays in memory.
    }
    await enterMemberPortal();
    return 'ok';
  }

  async function loadMemberProfile(silent = false) {
    if (!memberSession) return false;
    try {
      const data = await rpcRequest('member_profile', { p_token: memberSession.token });
      if (!data || data.error) {
        const message = (data && data.error) || 'Could not open your member record.';
        if (!silent || /expired|missing|sign in|not found/i.test(message)) memberSignOut(message);
        return false;
      }
      memberProfileData = data;
      renderMemberPortal();
      return true;
    } catch (error) {
      if (!silent) showToast((error && error.message) || 'Could not load your record. Check your connection.');
      return false;
    }
  }

  function memberScanKey(item) {
    return `${String(item.date || '').slice(0, 10)}|${item.class_id || ''}|${item.status}`;
  }

  function scanItems(list) {
    return (Array.isArray(list) ? list : []).filter(
      (item) => item && item.date && (item.status === 'present' || item.status === 'late' || item.status === 'absent')
    );
  }

  function scanStamp(item) {
    return item && item.scanned_at ? String(item.scanned_at) : '';
  }

  function seedMemberScanSeen() {
    const items = scanItems(memberProfileData && memberProfileData.attendance);
    items.forEach((item) => memberScanSeen.set(memberScanKey(item), scanStamp(item)));
    memberScanSeeded = true;
  }

  async function pollMemberScan() {
    if (memberScanPollBusy || !memberSession) return;
    if (!els.memberPortal || els.memberPortal.hidden) return;
    memberScanPollBusy = true;
    try {
      const data = await rpcRequest('member_today_attendance', {
        p_token: memberSession.token,
        p_date: getTodayStr()
      });
      if (!data || data.error) {
        if (data && data.error && /expired|missing|sign in|not found/i.test(data.error)) memberSignOut(data.error);
        return;
      }
      const items = scanItems(data.items);
      if (!items.length) return;
      let fresh = null;
      let rescan = null;
      items.forEach((item) => {
        const key = memberScanKey(item);
        const stamp = scanStamp(item);
        if (!memberScanSeen.has(key)) {
          if (!fresh) fresh = item;
        } else {
          const previous = memberScanSeen.get(key);
          if (previous !== null && stamp && previous !== stamp && !rescan) rescan = item;
        }
        memberScanSeen.set(key, stamp);
      });
      if (!memberScanSeeded) {
        memberScanSeeded = true;
        return;
      }
      if (fresh) {
        showMemberScanConfirmation(fresh);
        loadMemberProfile(true);
      } else if (rescan) {
        showMemberScanConfirmation(rescan, true);
      }
    } catch (error) {
      // Keep polling. The next try may succeed.
    } finally {
      memberScanPollBusy = false;
    }
  }

  function showMemberScanConfirmation(item, already) {
    if (!els.memberScanDialog) return;
    const status = (item.status === 'late' || item.status === 'absent') ? item.status : 'present';
    const itemDate = String(item.date || '').slice(0, 10);
    const isToday = !itemDate || itemDate === getTodayStr();
    const when = isToday ? 'today' : `on ${memberDateFmt.format(parseDateStr(itemDate))}`;
    const className = item.class_name
      ? ` for ${item.class_name} ${when}`
      : (isToday ? " for today's meeting" : ` for the meeting ${when}`);
    if (already) {
      if (els.memberScanTitle) els.memberScanTitle.textContent = `Already marked ${status}`;
      if (els.memberScanText) {
        els.memberScanText.textContent = `Your teacher scanned your QR code again. You were already marked ${status}${className}.`;
      }
      els.memberScanDialog.dataset.state = 'already';
    } else {
      if (els.memberScanTitle) els.memberScanTitle.textContent = `You are marked ${status}`;
      if (els.memberScanText) {
        els.memberScanText.textContent = `Your teacher scanned your QR code. You are now marked ${status}${className}.`;
      }
      els.memberScanDialog.dataset.state = status;
    }
    if (typeof els.memberScanDialog.showModal === 'function' && !els.memberScanDialog.open) {
      els.memberScanDialog.showModal();
      document.body.classList.add('modal-open');
    }
  }

  function renderMemberPortal() {
    if (!els.memberPortal || !memberProfileData) return;
    const member = memberProfileData.member || {};
    const name = member.name || 'Member';
    const username = member.username || '';
    const address = member.address || '';
    const photo = isSafePhoto(member.photo) ? member.photo : '';
    if (els.memberPortalName) els.memberPortalName.textContent = name;
    if (els.memberGreeting) els.memberGreeting.textContent = `Welcome, ${name}`;

    if (els.memberProfileName) els.memberProfileName.textContent = name;
    if (els.memberProfileUsername) {
      if (username) {
        els.memberProfileUsername.textContent = `@${username}`;
        els.memberProfileUsername.hidden = false;
      } else {
        els.memberProfileUsername.textContent = '';
        els.memberProfileUsername.hidden = true;
      }
    }
    if (els.memberProfileAddress) {
      if (address) {
        els.memberProfileAddress.textContent = address;
        els.memberProfileAddress.hidden = false;
      } else {
        els.memberProfileAddress.textContent = '';
        els.memberProfileAddress.hidden = true;
      }
    }
    if (els.memberProfilePhoto && els.memberProfileInitials) {
      if (photo) {
        els.memberProfilePhoto.src = photo;
        els.memberProfilePhoto.hidden = false;
        els.memberProfileInitials.hidden = true;
      } else {
        els.memberProfilePhoto.removeAttribute('src');
        els.memberProfilePhoto.hidden = true;
        els.memberProfileInitials.hidden = false;
        els.memberProfileInitials.textContent = getInitials(name);
      }
    }
    if (els.memberProfilePhotoBtn) {
      els.memberProfilePhotoBtn.disabled = !photo;
      els.memberProfilePhotoBtn.title = photo ? 'View my photo larger' : 'No photo yet. Use Edit profile to add one.';
    }

    const summary = memberProfileData.summary || {};
    if (els.memberStatPresent) els.memberStatPresent.textContent = String(Number(summary.present) || 0);
    if (els.memberStatLate) els.memberStatLate.textContent = String(Number(summary.late) || 0);
    if (els.memberStatAbsent) els.memberStatAbsent.textContent = String(Number(summary.absent) || 0);
    if (els.memberStatTotal) els.memberStatTotal.textContent = String(Number(summary.total) || 0);

    const memberId = member.id || '';
    if (els.memberIdCode) {
      const shortId = memberId ? memberId.replace(/-/g, '').slice(-10).toUpperCase() : '—';
      els.memberIdCode.textContent = `ID: ${shortId}`;
    }
    renderStaticMemberQr(memberId);

    const classes = Array.isArray(memberProfileData.classes) ? memberProfileData.classes : [];
    if (els.memberClassSelect) {
      if (!classes.length) {
        memberSelectedClassId = '';
        els.memberClassSelect.innerHTML = '<option value="">No class or quorum yet</option>';
        els.memberClassSelect.disabled = true;
      } else {
        if (!classes.some((item) => item.id === memberSelectedClassId)) {
          memberSelectedClassId = classes[0].id;
        }
        els.memberClassSelect.disabled = false;
        els.memberClassSelect.innerHTML = classes.map((item) =>
          `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name || 'Class or quorum')}</option>`
        ).join('');
        els.memberClassSelect.value = memberSelectedClassId;
      }
    }
    renderMemberAttendance(classes);
  }

  let memberAttendanceLastClass = '';

  function shiftMemberCalendar(delta) {
    if (!memberCalendarMonth) return;
    const [y, m] = memberCalendarMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    memberCalendarMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    renderMemberAttendance();
  }

  function renderMemberAttendance(classesArg) {
    if (!els.memberAttendanceList || !memberProfileData) return;
    const classes = Array.isArray(classesArg)
      ? classesArg
      : (Array.isArray(memberProfileData.classes) ? memberProfileData.classes : []);
    const attendance = Array.isArray(memberProfileData.attendance) ? memberProfileData.attendance : [];
    if (!classes.length) {
      els.memberAttendanceList.innerHTML = '<p class="member-empty">You are not in a class or quorum yet. Ask your teacher or leader for help.</p>';
      return;
    }
    const selected = memberSelectedClassId || (classes[0] && classes[0].id) || '';
    if (selected !== memberAttendanceLastClass) {
      memberAttendanceLastClass = selected;
      memberCalendarMonth = '';
    }
    const visible = selected ? attendance.filter((item) => item.class_id === selected) : [];
    const statusByDate = new Map();
    visible.forEach((item) => {
      const status = STATUSES.includes(item.status) ? item.status : 'unmarked';
      if (isDateStr(item.date)) statusByDate.set(item.date, status);
    });

    const monthKeys = Array.from(new Set(Array.from(statusByDate.keys()).map((d) => d.slice(0, 7)))).sort();
    if (!memberCalendarMonth) {
      memberCalendarMonth = monthKeys.length ? monthKeys[monthKeys.length - 1] : getTodayStr().slice(0, 7);
    }
    const [year, month] = memberCalendarMonth.split('-').map(Number);
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const weekdayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const weeks = calendarize(new Date(year, month - 1, 1));
    const todayStr = getTodayStr();
    const counts = { present: 0, late: 0, absent: 0 };
    statusByDate.forEach((status, date) => {
      if (date.startsWith(memberCalendarMonth) && counts[status] !== undefined) counts[status] += 1;
    });
    const summaryParts = [];
    if (counts.present) summaryParts.push(`${counts.present} present`);
    if (counts.late) summaryParts.push(`${counts.late} late`);
    if (counts.absent) summaryParts.push(`${counts.absent} absent`);
    const summary = summaryParts.length ? summaryParts.join(' · ') : 'No records this month';

    let cells = '';
    weeks.forEach((week) => {
      week.forEach((day) => {
        if (!day) {
          cells += '<div class="mc-day mc-out" aria-hidden="true"></div>';
          return;
        }
        const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const status = statusByDate.get(dateStr);
        const label = `${monthNames[month - 1]} ${day}${status ? `, ${STATUS_LABELS[status] || status}` : ''}${dateStr === todayStr ? ', today' : ''}`;
        const classes = ['mc-day'];
        if (status) classes.push(`is-${status}`);
        if (dateStr === todayStr) classes.push('is-today');
        if (!status && dateStr > todayStr) classes.push('is-future');
        cells += `<div class="${classes.join(' ')}" role="img" aria-label="${escapeHtml(label)}"><span class="mc-num">${day}</span>${status ? '<span class="mc-dot"></span>' : ''}</div>`;
      });
    });

    const jumpMonths = Array.from(new Set(monthKeys.concat(todayStr.slice(0, 7)))).sort().reverse();
    const jumpOptions = jumpMonths.map((key) => {
      const [y, m] = key.split('-').map(Number);
      const label = `${monthNames[m - 1]} ${y}`;
      const sel = key === memberCalendarMonth ? ' selected' : '';
      return `<option value="${key}"${sel}>${escapeHtml(label)}</option>`;
    }).join('');

    els.memberAttendanceList.innerHTML = `<div class="member-calendar">
      <div class="mc-header">
        <button type="button" class="mc-nav" id="memberCalPrev" aria-label="Previous month">&#8249;</button>
        <div class="mc-heading">
          <div class="mc-title">${escapeHtml(monthNames[month - 1])} ${year}</div>
          <div class="mc-summary">${escapeHtml(summary)}</div>
        </div>
        <button type="button" class="mc-nav" id="memberCalNext" aria-label="Next month">&#8250;</button>
      </div>
      <div class="mc-grid">
        ${weekdayLabels.map((w) => `<div class="mc-weekday">${w}</div>`).join('')}
        ${cells}
      </div>
      ${statusByDate.size ? '' : '<p class="mc-note">No attendance recorded yet. It will show here after your teacher or leader records your pass.</p>'}
      <div class="mc-footer">
        <div class="mc-legend">
          <span class="mc-legend-item"><span class="mc-swatch is-present"></span>Present</span>
          <span class="mc-legend-item"><span class="mc-swatch is-late"></span>Late</span>
          <span class="mc-legend-item"><span class="mc-swatch is-absent"></span>Absent</span>
        </div>
        <div class="mc-actions">
          <select class="mc-jump" id="memberCalJump" aria-label="Jump to month">${jumpOptions}</select>
          <button type="button" class="mc-today" id="memberCalToday">Today</button>
        </div>
      </div>
    </div>`;

    const prevBtn = document.getElementById('memberCalPrev');
    const nextBtn = document.getElementById('memberCalNext');
    if (prevBtn) prevBtn.addEventListener('click', () => shiftMemberCalendar(-1));
    if (nextBtn) nextBtn.addEventListener('click', () => shiftMemberCalendar(1));
    const jumpSelect = document.getElementById('memberCalJump');
    if (jumpSelect) jumpSelect.addEventListener('change', (event) => {
      if (event.target && event.target.value) {
        memberCalendarMonth = event.target.value;
        renderMemberAttendance();
      }
    });
    const todayBtn = document.getElementById('memberCalToday');
    if (todayBtn) todayBtn.addEventListener('click', () => {
      memberCalendarMonth = getTodayStr().slice(0, 7);
      renderMemberAttendance();
    });
  }

  /* ---------- Member profile editing ---------- */

  function clearMemberEditError() {
    if (els.memberEditError) {
      els.memberEditError.hidden = true;
      els.memberEditError.textContent = '';
    }
    [els.memberEditNameField, els.memberEditUsernameField, els.memberEditAddressField].forEach((field) => {
      if (field) field.classList.remove('has-error');
    });
    [els.memberEditName, els.memberEditUsername, els.memberEditAddress].forEach((input) => {
      if (input) input.removeAttribute('aria-invalid');
    });
  }

  function showMemberEditError(message, fieldName) {
    clearMemberEditError();
    if (els.memberEditError) {
      els.memberEditError.textContent = message;
      els.memberEditError.hidden = false;
    }
    const map = {
      name: [els.memberEditNameField, els.memberEditName],
      username: [els.memberEditUsernameField, els.memberEditUsername],
      address: [els.memberEditAddressField, els.memberEditAddress]
    };
    const pair = map[fieldName];
    if (pair && pair[0] && pair[1]) {
      pair[0].classList.add('has-error');
      pair[1].setAttribute('aria-invalid', 'true');
      pair[1].focus();
    }
  }

  function renderMemberEditPhoto() {
    const show = isSafePhoto(memberEditPhotoData);
    if (els.memberEditPhotoPreview) {
      if (show) {
        els.memberEditPhotoPreview.src = memberEditPhotoData;
        els.memberEditPhotoPreview.hidden = false;
      } else {
        els.memberEditPhotoPreview.removeAttribute('src');
        els.memberEditPhotoPreview.hidden = true;
      }
    }
    if (els.memberEditInitials) {
      els.memberEditInitials.hidden = show;
      els.memberEditInitials.textContent = getInitials(els.memberEditName ? els.memberEditName.value : '');
    }
    if (els.memberEditPhotoBtn) {
      els.memberEditPhotoBtn.disabled = !show;
      els.memberEditPhotoBtn.title = show ? 'View selected photo larger' : 'Upload a photo to see it here.';
    }
    if (els.memberPhotoRemoveBtn) els.memberPhotoRemoveBtn.hidden = !show;
  }

  function closeMemberEditDialog() {
    closeDialogIfOpen(els.memberEditDialog);
  }

  function openMemberEditDialog() {
    if (!memberProfileData || !els.memberEditDialog) return;
    const member = memberProfileData.member || {};
    memberEditPhotoData = isSafePhoto(member.photo) ? member.photo : '';
    memberEditPhotoTouched = false;
    clearMemberEditError();
    if (els.memberEditName) els.memberEditName.value = member.name || '';
    if (els.memberEditUsername) els.memberEditUsername.value = member.username || '';
    if (els.memberEditAddress) els.memberEditAddress.value = member.address || '';
    if (els.memberPhotoInput) els.memberPhotoInput.value = '';
    renderMemberEditPhoto();
    if (typeof els.memberEditDialog.showModal === 'function') {
      els.memberEditDialog.showModal();
      document.body.classList.add('modal-open');
      setTimeout(() => { if (els.memberEditName) els.memberEditName.focus(); }, 40);
    }
  }

  async function handleMemberPhotoPick() {
    if (!els.memberPhotoInput) return;
    const file = els.memberPhotoInput.files && els.memberPhotoInput.files[0];
    if (!file) return;
    clearMemberEditError();
    try {
      const data = await resizeImageFile(file);
      memberEditPhotoData = data;
      memberEditPhotoTouched = true;
      renderMemberEditPhoto();
    } catch (error) {
      els.memberPhotoInput.value = '';
      showMemberEditError((error && error.message) || 'Could not use that photo. Try another one.');
    }
  }

  async function saveMemberEdit(event) {
    if (event) event.preventDefault();
    if (memberProfileBusy || !memberSession || !memberProfileData) return;
    const member = memberProfileData.member || {};
    const name = (els.memberEditName ? els.memberEditName.value : '').trim().replace(/\s+/g, ' ');
    const username = (els.memberEditUsername ? els.memberEditUsername.value : '').trim().toLowerCase();
    const address = (els.memberEditAddress ? els.memberEditAddress.value : '').trim();
    clearMemberEditError();

    if (!name) {
      showMemberEditError('Enter your full name.', 'name');
      return;
    }
    if (name.length > 60) {
      showMemberEditError('Name must be 60 characters or less.', 'name');
      return;
    }
    if (username && !/^[a-z0-9._-]{3,30}$/.test(username)) {
      showMemberEditError('Username must be 3 to 30 characters using letters, numbers, dots, dashes, or underscores.', 'username');
      return;
    }
    if (address.length > 300) {
      showMemberEditError('Address must be 300 characters or less.', 'address');
      return;
    }

    const updates = { name, username, address };
    if (memberEditPhotoTouched) updates.photo = memberEditPhotoData || '';
    const unchanged =
      name === (member.name || '') &&
      username === (member.username || '') &&
      address === (member.address || '') &&
      !memberEditPhotoTouched;
    if (unchanged) {
      closeMemberEditDialog();
      return;
    }

    memberProfileBusy = true;
    if (els.memberEditSubmit) els.memberEditSubmit.disabled = true;
    try {
      const data = await rpcRequest('member_update_profile', { p_token: memberSession.token, p_updates: updates });
      if (!data || data.error || !data.member) {
        const message = (data && data.error) || 'Could not save your profile. Try again.';
        if (/expired|missing|sign in/i.test(message)) {
          closeMemberEditDialog();
          memberSignOut(message);
          return;
        }
        showMemberEditError(message);
        return;
      }
      memberProfileData.member = Object.assign({}, memberProfileData.member, data.member);
      closeMemberEditDialog();
      renderMemberPortal();
      showToast('Profile saved.');
    } catch (error) {
      showMemberEditError((error && error.message) || 'Could not save your profile. Check your connection and try again.');
    } finally {
      memberProfileBusy = false;
      if (els.memberEditSubmit) els.memberEditSubmit.disabled = false;
    }
  }

  function closeMemberPasswordDialog() {
    closeDialogIfOpen(els.memberPasswordDialog);
  }

  function clearMemberPasswordError() {
    if (!els.memberPasswordError) return;
    els.memberPasswordError.hidden = true;
    els.memberPasswordError.textContent = '';
    [els.memberCurrentPasswordField, els.memberNewPasswordField, els.memberConfirmPasswordField].forEach((wrapper) => {
      if (wrapper) wrapper.classList.remove('has-error');
    });
    [els.memberCurrentPassword, els.memberNewPassword, els.memberConfirmPassword].forEach((input) => {
      if (input) input.removeAttribute('aria-invalid');
    });
  }

  function showMemberPasswordError(message, fieldName) {
    clearMemberPasswordError();
    if (!els.memberPasswordError) return;
    els.memberPasswordError.textContent = message;
    els.memberPasswordError.hidden = false;
    const fields = {
      current: [els.memberCurrentPassword, els.memberCurrentPasswordField],
      new: [els.memberNewPassword, els.memberNewPasswordField],
      confirm: [els.memberConfirmPassword, els.memberConfirmPasswordField]
    };
    const [field, wrapper] = fields[fieldName] || fields.current;
    if (wrapper) wrapper.classList.add('has-error');
    if (field) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    }
  }

  function openMemberPasswordDialog() {
    if (!memberSession || !els.memberPasswordDialog) return;
    if (els.memberPasswordForm) els.memberPasswordForm.reset();
    clearMemberPasswordError();
    if (typeof els.memberPasswordDialog.showModal === 'function') {
      els.memberPasswordDialog.showModal();
      document.body.classList.add('modal-open');
      setTimeout(() => { if (els.memberCurrentPassword) els.memberCurrentPassword.focus(); }, 40);
    }
  }

  async function saveMemberPassword(event) {
    if (event) event.preventDefault();
    if (memberPasswordBusy || !memberSession) return;

    const currentPassword = els.memberCurrentPassword ? els.memberCurrentPassword.value : '';
    const newPassword = els.memberNewPassword ? els.memberNewPassword.value : '';
    const confirmPassword = els.memberConfirmPassword ? els.memberConfirmPassword.value : '';
    clearMemberPasswordError();

    if (!currentPassword) {
      showMemberPasswordError('Enter your current password.', 'current');
      return;
    }
    if (newPassword.length < 6) {
      showMemberPasswordError('Use at least 6 characters for your new password.', 'new');
      return;
    }
    if (newPassword.length > 72) {
      showMemberPasswordError('Use 72 characters or less for your new password.', 'new');
      return;
    }
    if (newPassword !== confirmPassword) {
      showMemberPasswordError('The new passwords do not match.', 'confirm');
      return;
    }
    if (newPassword === currentPassword) {
      showMemberPasswordError('Choose a different password from your current one.', 'new');
      return;
    }

    memberPasswordBusy = true;
    if (els.memberPasswordSubmit) {
      els.memberPasswordSubmit.disabled = true;
      els.memberPasswordSubmit.textContent = 'Saving…';
    }

    try {
      const data = await rpcRequest('member_change_password', {
        p_token: memberSession.token,
        p_current_password: currentPassword,
        p_new_password: newPassword
      });
      if (!data || data.error || !data.ok) {
        const message = (data && data.error) || 'Could not change your password. Try again.';
        if (/expired|missing|sign in/i.test(message)) {
          closeMemberPasswordDialog();
          memberSignOut(message);
          return;
        }
        showMemberPasswordError(message, /current password/i.test(message) ? 'current' : 'new');
        return;
      }
      closeMemberPasswordDialog();
      showToast('Password changed.');
    } catch (error) {
      const message = (error && error.message) || 'Could not change your password. Check your connection and try again.';
      if (/expired|missing|sign in/i.test(message)) {
        closeMemberPasswordDialog();
        memberSignOut(message);
        return;
      }
      showMemberPasswordError(message);
    } finally {
      memberPasswordBusy = false;
      if (els.memberPasswordSubmit) {
        els.memberPasswordSubmit.disabled = false;
        els.memberPasswordSubmit.textContent = 'Save new password';
      }
    }
  }

  function renderStaticMemberQr(memberId) {
    if (!els.memberQrCanvas) return;
    if (memberId && memberId === memberQrRenderedId) return;
    if (!memberId) {
      memberQrRenderedId = '';
      if (els.memberQrError) {
        els.memberQrError.textContent = 'Your member ID is missing. Sign in again.';
        els.memberQrError.hidden = false;
      }
      return;
    }
    memberQrRenderedId = memberId;
    if (els.memberQrError) {
      els.memberQrError.hidden = true;
      els.memberQrError.textContent = '';
    }
    try {
      QRCode.toCanvas(els.memberQrCanvas, String(memberId), {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0b2a4a', light: '#ffffff' }
      }, (error) => {
        if (error) {
          memberQrRenderedId = '';
          if (els.memberQrError) {
            els.memberQrError.textContent = 'Could not show your QR code. Reload the page.';
            els.memberQrError.hidden = false;
          }
        } else if (els.memberQrCanvas) {
          els.memberQrCanvas.style.width = '';
          els.memberQrCanvas.style.height = '';
        }
      });
    } catch (error) {
      memberQrRenderedId = '';
      if (els.memberQrError) {
        els.memberQrError.textContent = 'Could not show your QR code. Reload the page.';
        els.memberQrError.hidden = false;
      }
    }
  }

  async function downloadMemberCard() {
    const member = (memberProfileData && memberProfileData.member) || null;
    if (!memberSession || !member) {
      showToast('Sign in to download your card.');
      return;
    }
    const qr = els.memberQrCanvas;
    if (!qr || !member.id) {
      showToast('Your QR code is not ready yet. Sign in again.');
      return;
    }
    if (!memberQrRenderedId || memberQrRenderedId !== member.id) {
      showToast('The QR code is still loading. Try again in a moment.');
      return;
    }
    const shortId = String(member.id).replace(/-/g, '').slice(-10).toUpperCase();
    let bytes;
    try {
      bytes = await buildMemberCardPdf({
        name: member.name || 'Member',
        username: member.username || '',
        address: member.address || '',
        code: shortId,
        qrCanvas: qr,
        photo: isSafePhoto(member.photo) ? member.photo : '',
        printed: `Printed ${formatRollDate(getTodayStr())}`
      });
    } catch (error) {
      showToast('Could not make the card PDF. Try again.');
      return;
    }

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

    showToast('Card PDF downloaded. Print it at 100% size.');
  }

  function startMemberPortalPoll() {
    if (memberPollTimer) clearInterval(memberPollTimer);
    memberPollTimer = setInterval(() => {
      if (!memberSession || document.hidden || !els.memberPortal || els.memberPortal.hidden) return;
      pollMemberScan();
    }, 2000);
  }

  function refreshMemberPortalIfVisible() {
    if (!memberSession || !els.memberPortal || els.memberPortal.hidden) return;
    pollMemberScan();
    loadMemberProfile(true);
  }

  async function enterMemberPortal() {
    if (!isRemote || !memberSession) {
      showAuth('signin');
      return;
    }
    if (authScreen) authScreen.hidden = true;
    if (appPage) appPage.hidden = true;
    if (classBar) classBar.hidden = true;
    if (els.memberPortal) els.memberPortal.hidden = false;
    try {
      const saved = localStorage.getItem(THEME_KEY) || '';
      applyTheme(saved === 'dark' ? 'dark' : 'light', false);
    } catch (error) {
      applyTheme('light', false);
    }
    stopMemberPortalTimers();
    memberProfileData = null;
    memberQrRenderedId = '';
    memberScanSeeded = false;
    memberScanSeen.clear();
    memberScanPollBusy = false;
    memberSelectedClassId = '';
    document.body.classList.remove('modal-open');
    const ok = await loadMemberProfile();
    if (!ok) return;
    seedMemberScanSeen();
    const memberPaths = ['/me', '/me/history', '/me/profile'];
    if (memberPaths.indexOf(router.current().path) === -1) router.navigate('/me', { replace: true });
    startMemberPortalPoll();
  }

  /* ---------- Teacher member codes ---------- */

  function memberCodeForStudent(student) {
    if (!student || !student.member_id) return '';
    const member = state.members.find((item) => item.id === student.member_id);
    return member ? member.access_code : '';
  }

  function renderCodesList(target) {
    const container = target || els.codesList;
    if (!container) return;
    const cls = activeClass();
    const subText = cls
      ? `Give each member their code for ${cls.name}. They use it to open their attendance record and QR ID card.`
      : 'Give each member their code. They use it to open their attendance record and QR ID card.';
    if (els.codesDialogSub) els.codesDialogSub.textContent = subText;
    if (els.codesPageSub) els.codesPageSub.textContent = subText;
    if (!isRemote) {
      container.innerHTML = '<p class="codes-empty">Member codes need the online database connection.</p>';
      if (els.codesCopyAllBtn) els.codesCopyAllBtn.disabled = true;
      if (els.codesPageCopyAllBtn) els.codesPageCopyAllBtn.disabled = true;
      return;
    }
    const students = classStudents().slice().sort((a, b) => a.name.localeCompare(b.name));
    if (!students.length) {
      container.innerHTML = '<p class="codes-empty">Add members to this class or quorum first. Their codes will show here.</p>';
      if (els.codesCopyAllBtn) els.codesCopyAllBtn.disabled = true;
      if (els.codesPageCopyAllBtn) els.codesPageCopyAllBtn.disabled = true;
      return;
    }
    container.innerHTML = students.map((student) => {
      const code = memberCodeForStudent(student);
      return `<div class="code-row">
        <div class="code-member">
          <strong>${escapeHtml(student.name)}</strong>
        </div>
        <div class="code-value">
          ${code
            ? `<code>${escapeHtml(formatMemberCode(code))}</code><button class="btn btn-soft btn-copy-code" type="button" data-copy-code="${escapeHtml(code)}" data-copy-name="${escapeHtml(student.name)}">Copy</button>`
            : '<span class="code-pending">Code not loaded yet. Close and reopen.</span>'}
          ${student.member_id
            ? `<button class="btn btn-ghost btn-reset-password" type="button" data-reset-password="${escapeHtml(student.member_id)}" data-reset-name="${escapeHtml(student.name)}">Reset password</button>`
            : ''}
        </div>
      </div>`;
    }).join('');
    if (els.codesCopyAllBtn) els.codesCopyAllBtn.disabled = !students.some((student) => memberCodeForStudent(student));
    if (els.codesPageCopyAllBtn) els.codesPageCopyAllBtn.disabled = !students.some((student) => memberCodeForStudent(student));
  }

  function requestResetMemberPassword(memberId, memberName) {
    if (!memberId) return;
    if (!isRemote) {
      showToast('Password reset needs the online database connection.');
      return;
    }
    openConfirm({
      title: 'Reset member password?',
      message: `${memberName} will create a new password the next time they sign in with their access code. Their old password will stop working.`,
      confirmLabel: 'Reset password',
      icon: 'key',
      onConfirm: () => resetMemberPassword(memberId, memberName)
    });
  }

  async function resetMemberPassword(memberId, memberName) {
    try {
      const data = await rpcRequest('teacher_reset_member_password', { p_member_id: memberId }, { auth: 'teacher' });
      if (data && data.error) {
        showToast(data.error);
        return;
      }
      showToast(`Password reset for ${memberName}. They will create a new one at sign in.`);
    } catch (error) {
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      showToast('Could not reset the password. Check your connection and try again.');
    }
  }

  async function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return;
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (!ok) throw new Error('copy failed');
  }

  async function openCodesDialog() {
    if (!activeClass()) {
      showToast('Create a class or quorum first.');
      return;
    }
    hideToast();
    renderCodesList();
    if (typeof els.codesDialog.showModal === 'function') {
      els.codesDialog.showModal();
      document.body.classList.add('modal-open');
    }
    if (isRemote) {
      try {
        const rows = await apiRequest('members?select=id,name,access_code&order=created_at.asc');
        if (Array.isArray(rows)) {
          state.members = rows.map((row) => ({
            id: row.id,
            name: row.name || '',
            access_code: row.access_code || ''
          }));
          cacheState();
        }
      } catch (error) {
        if (error && error.isAuth) {
          handleAuthLost();
          return;
        }
      }
      renderCodesList();
    }
  }

  async function copyAllMemberCodes() {
    const students = classStudents().slice().sort((a, b) => a.name.localeCompare(b.name));
    const lines = students
      .map((student) => {
        const code = memberCodeForStudent(student);
        return code ? `${student.name}: ${formatMemberCode(code)}` : '';
      })
      .filter(Boolean);
    if (!lines.length) {
      showToast('No member codes to copy yet.');
      return;
    }
    try {
      await copyText(lines.join('\n'));
      showToast(`${lines.length} ${lines.length === 1 ? 'code' : 'codes'} copied.`);
    } catch (error) {
      showToast('Could not copy the codes. Copy them one by one.');
    }
  }

  /* ---------- Teacher scan and static QR validation ---------- */

  function setScanResult(kind, title, text) {
    if (els.scanResult) els.scanResult.dataset.state = kind || 'ready';
    if (els.scanResultTitle) els.scanResultTitle.textContent = title || '';
    if (els.scanResultText) els.scanResultText.textContent = text || '';
  }

  function showScanError(message) {
    if (!els.scanError) return;
    els.scanError.textContent = message || '';
    els.scanError.hidden = !message;
  }

  function openScanDialog() {
    const cls = activeClass();
    if (!cls) {
      showToast('Create a class or quorum first.');
      return;
    }
    hideToast();
    showScanError('');
    els.scanClass.innerHTML = state.classes.map((item) =>
      `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`
    ).join('');
    els.scanClass.value = cls.id;
    const today = getTodayStr();
    els.scanDate.max = today;
    els.scanDate.value = selectedDate <= today ? selectedDate : today;
    els.scanStatus.value = 'present';
    setScanResult('ready', 'Ready to scan', "Scan the member's permanent QR code from their ID card.");
    els.scanPlaceholder.hidden = false;
    els.scanStartBtn.hidden = false;
    els.scanStopBtn.hidden = true;
    if (typeof els.scanDialog.showModal === 'function') {
      els.scanDialog.showModal();
      document.body.classList.add('modal-open');
    }
  }

  function stopScanCamera(updateUi = true) {
    if (scanLoopTimer) {
      clearTimeout(scanLoopTimer);
      scanLoopTimer = null;
    }
    if (scanStream) {
      scanStream.getTracks().forEach((track) => track.stop());
      scanStream = null;
    }
    if (els.scanVideo) {
      try { els.scanVideo.pause(); } catch (error) { /* Pause is optional. */ }
      els.scanVideo.srcObject = null;
    }
    if (updateUi) {
      if (els.scanPlaceholder) els.scanPlaceholder.hidden = false;
      if (els.scanStartBtn) els.scanStartBtn.hidden = false;
      if (els.scanStopBtn) els.scanStopBtn.hidden = true;
    }
  }

  function scanLoop() {
    if (scanLoopTimer) clearTimeout(scanLoopTimer);
    scanLoopTimer = setTimeout(() => {
      if (!scanStream || !els.scanDialog || !els.scanDialog.open) return;
      if (!scanInFlight && els.scanVideo && els.scanVideo.readyState >= 2) {
        const video = els.scanVideo;
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (width && height) {
          const scale = Math.min(1, 720 / Math.max(width, height));
          const canvas = els.scanCanvas;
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
      scanLoop();
    }, 180);
  }

  async function startScanCamera() {
    showScanError('');
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      showScanError('The camera is not available in this browser. Open the site in a browser that allows camera access.');
      return;
    }
    try {
      stopScanCamera(false);
      scanStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      els.scanVideo.srcObject = scanStream;
      await els.scanVideo.play();
      els.scanPlaceholder.hidden = true;
      els.scanStartBtn.hidden = true;
      els.scanStopBtn.hidden = false;
      setScanResult('ready', 'Scanning…', 'Hold the member pass inside the frame.');
      scanLoop();
    } catch (error) {
      stopScanCamera();
      const denied = error && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
      showScanError(denied
        ? 'Camera access was blocked. Allow camera access in your browser and try again.'
        : 'Could not open the camera. Check that another app is not using it.');
    }
  }

  async function handleScannedPass(raw) {
    const text = String(raw || '').trim();
    if (!text) return;
    const now = Date.now();
    if (text === scanLastRaw && now - scanLastRawAt < 1500) return;
    scanLastRaw = text;
    scanLastRawAt = now;

    const match = text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    if (!match) {
      setScanResult('error', 'Not a member pass', 'Ask the member to show the QR pass from their Roll Call profile.');
      return;
    }
    const token = match[0];
    if (scanInFlight || (token === scanLastToken && now - scanLastAt < 1800)) return;
    scanLastToken = token;
    scanLastAt = now;
    scanInFlight = true;

    const classId = els.scanClass.value;
    const date = els.scanDate.value;
    const status = els.scanStatus.value === 'late' ? 'late' : 'present';
    if (!classId) {
      scanInFlight = false;
      showScanError('Choose a class or quorum first.');
      return;
    }
    if (!isDateStr(date)) {
      scanInFlight = false;
      showScanError('Choose the meeting date first.');
      return;
    }
    showScanError('');
    setScanResult('checking', 'Checking pass…', 'Please wait.');

    try {
      const data = await rpcRequest('claim_attendance_by_qr', {
        p_token: token,
        p_class_id: classId,
        p_date: date,
        p_status: status
      }, { auth: 'teacher' });

      if (data && data.ok) {
        if (!state.records[date]) state.records[date] = {};
        state.records[date][data.student_id] = data.status;
        cacheState();
        renderAll();
        setScanResult('success', data.message || 'Attendance recorded.', 'Pass accepted. You can scan the next member.');
        showToast(data.message || 'Attendance recorded.');
      } else {
        const code = data && data.code;
        const message = (data && data.message) || 'Could not record attendance.';
        if (code === 'already_marked' && data.student_id) {
          if (!state.records[date]) state.records[date] = {};
          state.records[date][data.student_id] = data.status;
          cacheState();
          renderAll();
          setScanResult('warn', message, 'No change was made.');
        } else {
          setScanResult('error', message, code === 'not_in_class' ? 'Choose the right class or quorum.' : 'No attendance was recorded.');
        }
        showToast(message);
      }
    } catch (error) {
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      setScanResult('error', 'Could not check the pass.', (error && error.message) || 'Check your connection and try again.');
    } finally {
      scanInFlight = false;
    }
  }

  /* ---------- Auth UI ---------- */

  function setAuthMessage(text) {
    els.authMessage.textContent = text || '';
    els.authMessage.hidden = !text;
  }

  function setAuthError(text) {
    els.authError.hidden = !text;
    els.authError.textContent = text || '';
    els.authEmailField.classList.toggle('has-error', Boolean(text));
    els.authPasswordField.classList.toggle('has-error', Boolean(text));
  }

  function setPasswordVisible(visible) {
    els.authPassword.type = visible ? 'text' : 'password';
    els.authPasswordToggle.textContent = visible ? 'Hide' : 'Show';
    els.authPasswordToggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    els.authPasswordToggle.setAttribute('aria-pressed', String(visible));
  }

  function applyAuthMode(mode) {
    authMode = mode === 'signup' ? 'signup' : mode === 'reset' ? 'reset' : mode === 'member' ? 'member' : 'signin';
    if (authMode !== 'member') {
      memberNeedsPassword = false;
      memberAwaitingPassword = false;
    }
    const isReset = authMode === 'reset';
    const isMember = authMode === 'member';
    setPasswordVisible(false);
    const copy = AUTH_COPY[authMode];
    els.authEyebrow.textContent = copy.eyebrow;
    els.authTitle.textContent = copy.title;
    els.authLede.textContent = copy.lede;
    els.authSubmit.textContent = copy.submit;
    els.authSwitchText.textContent = copy.toggle;
    els.authToggle.textContent = copy.toggleLabel;
    els.authPassword.setAttribute('autocomplete', copy.passwordAutocomplete);
    els.authPasswordLabel.textContent = isReset ? 'New password' : 'Password';
    els.authPassword.placeholder = isReset ? 'At least 6 characters' : 'At least 6 characters';
    els.authEmailField.hidden = isReset || isMember;
    if (els.authPasswordField) els.authPasswordField.hidden = isMember;
    if (els.authMemberField) els.authMemberField.hidden = !isMember;
    els.authConfirmField.hidden = !isReset;
    els.authForgotRow.hidden = isReset || isMember;
    els.authSocial.hidden = isReset || isMember;
    els.authDivider.hidden = isReset || isMember;
    els.authSwitch.hidden = isReset;
    if (els.authMemberSwitch) els.authMemberSwitch.hidden = isMember;
    setAuthError('');
    if (els.authMemberField) els.authMemberField.classList.remove('has-error');
  }

  function applyMemberPasswordPrompt() {
    memberAwaitingPassword = true;
    memberNeedsPassword = false;
    els.authPasswordField.hidden = false;
    els.authConfirmField.hidden = true;
    els.authPasswordLabel.textContent = 'Password';
    els.authPassword.placeholder = 'Enter your password';
    els.authPassword.setAttribute('autocomplete', 'current-password');
    setAuthError('');
    setAuthMessage('Enter your password to continue.');
    setTimeout(() => {
      try {
        els.authPassword.focus({ preventScroll: true });
      } catch (error) {
        // Focus is optional.
      }
    }, 60);
  }

  function applyMemberPasswordSetup() {
    memberNeedsPassword = true;
    memberAwaitingPassword = false;
    els.authEyebrow.textContent = 'First visit';
    els.authTitle.textContent = 'Create your password';
    els.authLede.textContent = 'Choose a password for your member record. You will use it with your access code next time.';
    els.authSubmit.textContent = 'Save password and sign in';
    els.authPasswordField.hidden = false;
    els.authConfirmField.hidden = false;
    els.authPasswordLabel.textContent = 'Create a password';
    els.authPassword.placeholder = 'At least 6 characters';
    els.authPassword.setAttribute('autocomplete', 'new-password');
    setAuthError('');
    setAuthMessage('First time here? Create a password for your account.');
    setTimeout(() => {
      try {
        els.authPassword.focus({ preventScroll: true });
      } catch (error) {
        // Focus is optional.
      }
    }, 60);
  }

  function showAuth(mode, message) {
    memberNeedsPassword = false;
    memberAwaitingPassword = false;
    appPage.hidden = true;
    classBar.hidden = true;
    if (els.memberPortal) els.memberPortal.hidden = true;
    stopMemberPortalTimers();
    authScreen.hidden = false;
    const authPath = (mode === 'signup') ? '/signup' : (mode === 'reset' ? '/reset' : '/login');
    if (router.current().path !== authPath) router.navigate(authPath, { replace: true });
    applyAuthMode(mode || 'signin');
    setAuthMessage(message || '');
    els.authForm.reset();
    document.body.classList.remove('modal-open');
    setTimeout(() => {
      try {
        if (authMode === 'member' && els.authMemberCode) els.authMemberCode.focus({ preventScroll: true });
        else els.authEmail.focus({ preventScroll: true });
      } catch (error) {
        // Focus is optional.
      }
    }, 60);
  }

  async function submitAuth(event) {
    event.preventDefault();
    if (authBusy) return;

    if (authMode === 'member') {
      const code = els.authMemberCode ? els.authMemberCode.value.trim() : '';
      const password = els.authPassword ? els.authPassword.value : '';
      const confirm = els.authConfirm ? els.authConfirm.value : '';
      setAuthError('');
      setAuthMessage('');
      if (!code) {
        setAuthError('Enter your member access code.');
        if (els.authMemberField) els.authMemberField.classList.add('has-error');
        if (els.authMemberCode) els.authMemberCode.focus();
        return;
      }
      if (memberNeedsPassword) {
        if (!password) {
          setAuthError('Create a password for your account.');
          if (els.authPassword) els.authPassword.focus();
          return;
        }
        if (password.length < 6) {
          setAuthError('Use at least 6 characters for your password.');
          if (els.authPassword) els.authPassword.focus();
          return;
        }
        if (password !== confirm) {
          setAuthError('The passwords do not match.');
          if (els.authConfirm) els.authConfirm.focus();
          return;
        }
      } else if (memberAwaitingPassword && !password) {
        setAuthError('Enter your password.');
        if (els.authPassword) els.authPassword.focus();
        return;
      }
      authBusy = true;
      els.authSubmit.disabled = true;
      els.authSubmit.textContent = memberNeedsPassword ? 'Saving your password…' : 'Opening your record…';
      try {
        const result = await loginMember(code, memberNeedsPassword || memberAwaitingPassword ? password : '');
        if (result === 'needs_password') {
          applyMemberPasswordSetup();
          if (els.authPassword) els.authPassword.value = '';
          if (els.authConfirm) els.authConfirm.value = '';
          return;
        }
        if (result === 'password_required') {
          applyMemberPasswordPrompt();
          if (els.authPassword) els.authPassword.value = '';
          return;
        }
        memberNeedsPassword = false;
        memberAwaitingPassword = false;
        if (els.authMemberCode) els.authMemberCode.value = '';
        if (els.authPassword) els.authPassword.value = '';
        if (els.authConfirm) els.authConfirm.value = '';
      } catch (error) {
        setAuthError((error && error.message) || 'Could not open your member record. Try again.');
        if (memberNeedsPassword) {
          if (els.authPassword) els.authPassword.focus();
        } else if (memberAwaitingPassword) {
          if (els.authPassword) els.authPassword.focus();
        } else {
          if (els.authMemberField) els.authMemberField.classList.add('has-error');
          if (els.authMemberCode) els.authMemberCode.focus();
        }
      } finally {
        authBusy = false;
        els.authSubmit.disabled = false;
        if (!els.authScreen.hidden) {
          els.authSubmit.textContent = memberNeedsPassword
            ? 'Save password and sign in'
            : AUTH_COPY.member.submit;
        }
      }
      return;
    }

    const isReset = authMode === 'reset';
    const email = els.authEmail.value.trim().toLowerCase();
    const password = els.authPassword.value;
    setAuthError('');
    setAuthMessage('');

    if (!isReset && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAuthError('Please enter a valid email address.');
      els.authEmail.focus();
      return;
    }
    if (password.length < 6) {
      setAuthError('Your password needs at least 6 characters.');
      els.authPassword.focus();
      return;
    }
    if (isReset && password !== els.authConfirm.value) {
      setAuthError('The two passwords do not match.');
      els.authConfirm.focus();
      return;
    }

    authBusy = true;
    els.authSubmit.disabled = true;
    els.authSubmit.textContent = authMode === 'signup' ? 'Creating account…' : isReset ? 'Updating password…' : 'Signing in…';

    try {
      if (isReset) {
        await authRequest('user', {
          method: 'PUT',
          token: session ? session.accessToken : '',
          body: { password }
        });
        els.authPassword.value = '';
        els.authConfirm.value = '';
        await enterApp();
        showToast('Password updated. You are signed in.');
      } else if (authMode === 'signup') {
        const data = await authRequest('signup', { body: { email, password } });
        if (data && data.access_token && setSessionFromAuth(data)) {
          els.authPassword.value = '';
          await enterApp();
          showToast('Account created. Welcome to Roll Call.');
        } else {
          // This project confirms email addresses before the first sign in.
          els.authPassword.value = '';
          applyAuthMode('signin');
          els.authEmail.value = email;
          setAuthMessage('Account created. Open the link in your email to confirm your Roll Call account, then sign in here.');
        }
      } else {
        const data = await authRequest('token?grant_type=password', { body: { email, password } });
        if (!setSessionFromAuth(data)) throw new Error('Could not sign in. Try again.');
        els.authPassword.value = '';
        await enterApp();
      }
    } catch (error) {
      if (error && error.isAuth) {
        els.authPassword.value = '';
      }
      setAuthError(authErrorMessage(error));
    } finally {
      authBusy = false;
      els.authSubmit.disabled = false;
      if (!els.authScreen.hidden) els.authSubmit.textContent = AUTH_COPY[authMode].submit;
    }
  }

  async function requestPasswordReset() {
    if (authBusy) return;
    const email = els.authEmail.value.trim().toLowerCase();
    setAuthError('');
    setAuthMessage('');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAuthError('Enter your email first, then choose Forgot password.');
      els.authEmail.focus();
      return;
    }

    authBusy = true;
    els.authSubmit.disabled = true;
    els.authSubmit.textContent = 'Sending…';
    try {
      const redirect = `${window.location.origin}${window.location.pathname}`;
      await authRequest(`recover?redirect_to=${encodeURIComponent(redirect)}`, { body: { email } });
      setAuthMessage('If this email has an account, a reset link is on its way. Open it to set a new password.');
    } catch (error) {
      setAuthError(authErrorMessage(error));
    } finally {
      authBusy = false;
      els.authSubmit.disabled = false;
      if (!els.authScreen.hidden) els.authSubmit.textContent = AUTH_COPY[authMode].submit;
    }
  }

  async function signOut() {
    const oldUserId = currentUser ? currentUser.id : null;
    const token = session ? session.accessToken : '';
    hideToast();

    if (token) {
      try {
        await authRequest('logout', { method: 'POST', token });
      } catch (error) {
        // Sign out on this device even if the server call fails.
      }
    }

    if (oldUserId) {
      try {
        localStorage.removeItem(`${STORAGE_KEY}:${oldUserId}`);
      } catch (error) {
        // Nothing else to clear.
      }
    }

    forgetSession();
    state = emptyState();
    remoteOnline = false;
    dbAvailable = false;
    initialSyncDone = false;
    pendingMarks = 0;
    pendingBulk = false;
    switchingClass = false;
    showAuth('signin', 'You signed out.');
  }

  async function enterApp() {
    authScreen.hidden = true;
    if (els.memberPortal) els.memberPortal.hidden = true;
    stopMemberPortalTimers();
    appPage.hidden = false;
    try {
      const saved = localStorage.getItem(THEME_KEY) || '';
      applyTheme(saved === 'dark' ? 'dark' : 'light', false);
    } catch (error) {
      applyTheme('light', false);
    }
    classBar.hidden = !isRemote;
    setSaveStatus('connecting');
    renderClassBar();
    renderAll();

    try {
      state = await fetchRemoteState();
      markRemoteOnline();
      cacheState();
      syncPendingQueue();
    } catch (error) {
      if (error && (error.isAuth || error.status === 401)) {
        handleAuthLost('Your session ended. Sign in again.');
        return;
      }
      dbAvailable = false;
      remoteOnline = false;
      state = loadState();
      setSaveStatus('offline');
      renderClassBar();
      renderAll();
      showToast('Could not reach the database. Showing the copy saved on this device.');
    } finally {
      initialSyncDone = true;
    }

    const teacherPaths = ['/attendance', '/history', '/members', '/classes', '/codes', '/admin', '/settings'];
    if (teacherPaths.indexOf(router.current().path) === -1) router.navigate('/admin', { replace: true });
    if (!authScreen.hidden) return;
    renderClassBar();
    renderAll();
  }

  /* ---------- Dates ---------- */

  function setSelectedDate(dateStr) {
    const today = getTodayStr();
    if (!isDateStr(dateStr) || dateStr > today) return;
    if (dateStr === selectedDate) {
      renderAll();
      return;
    }

    hideToast();
    selectedDate = dateStr;
    renderAll();
  }

  function changeDateBy(days) {
    const date = parseDateStr(selectedDate);
    date.setDate(date.getDate() + days);
    const next = toDateStr(date);
    if (next > getTodayStr()) return;
    setSelectedDate(next);
  }

  function goToToday() {
    hideToast();
    selectedDate = getTodayStr();
    renderAll();
  }

  /* ---------- Attendance report (PDF) ---------- */

  // Helvetica character widths for codes 32-126, used to align PDF text.
  const PDF_WIDTHS = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584
  ];

  const PDF_COLORS = {
    forest: [0.106, 0.302, 0.243],
    ink: [0.114, 0.176, 0.161],
    muted: [0.412, 0.455, 0.435],
    light: [0.541, 0.576, 0.557],
    line: [0.894, 0.863, 0.804],
    zebra: [0.988, 0.976, 0.953],
    head: [0.949, 0.929, 0.898],
    soft: [0.98, 0.965, 0.933],
    green: [0.09, 0.384, 0.31],
    greenSoft: [0.886, 0.949, 0.922],
    amber: [0.659, 0.384, 0.039],
    amberSoft: [0.984, 0.937, 0.851],
    red: [0.722, 0.275, 0.2],
    redSoft: [0.984, 0.91, 0.886]
  };

  // Map common Unicode punctuation to Windows-1252 codes for the PDF fonts.
  const PDF_CP1252 = {
    0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
    0x2013: 0x96, 0x2014: 0x97, 0x2026: 0x85, 0x20ac: 0x80, 0x2122: 0x99
  };

  function pdfNormalize(value) {
    let out = '';
    for (const ch of String(value ?? '')) {
      const code = ch.codePointAt(0);
      if ((code >= 32 && code <= 126) || (code >= 128 && code <= 255)) {
        out += ch;
      } else if (PDF_CP1252[code]) {
        out += String.fromCharCode(PDF_CP1252[code]);
      } else if (code === 9 || code === 10 || code === 13) {
        out += ' ';
      } else {
        const plain = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        out += plain && /^[\x20-\x7e]+$/.test(plain) ? plain : '?';
      }
    }
    return out;
  }

  function pdfMeasure(text, size, bold) {
    let units = 0;
    for (let index = 0; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      units += code >= 32 && code <= 126 ? PDF_WIDTHS[code - 32] : 556;
    }
    return (units / 1000) * size * (bold ? 1.06 : 1);
  }

  function pdfFit(value, maxWidth, size, bold) {
    const text = pdfNormalize(value);
    if (pdfMeasure(text, size, bold) <= maxWidth) return text;
    const chars = Array.from(text);
    while (chars.length && pdfMeasure(`${chars.join('')}...`, size, bold) > maxWidth) chars.pop();
    return `${chars.join('').trimEnd()}...`;
  }

  function pdfString(value) {
    const text = pdfNormalize(value);
    let out = '';
    for (let index = 0; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      if (code === 40 || code === 41 || code === 92) {
        out += `\\${text[index]}`;
      } else if (code < 32 || code > 126) {
        out += `\\${code.toString(8).padStart(3, '0')}`;
      } else {
        out += text[index];
      }
    }
    return `(${out})`;
  }

  function pdfBuildReport({ className, students, dates, records }) {
    const W = 595.28;
    const H = 841.89;
    const M = 42;
    const CW = W - M * 2;
    const BOTTOM = 50;
    const C = PDF_COLORS;
    const ROW_H = 19;
    const COL_NAME = M + 10;
    const COL_STATUS = M + 424;
    const pages = [];
    let current = null;

    function statusColor(status) {
      return status === 'present' ? C.green
        : status === 'late' ? C.amber
        : status === 'absent' ? C.red
        : C.muted;
    }

    function stampPages() {
      pages.forEach((page, index) => {
        current = page;
        line(M, 41, W - M, C.line, 0.6);
        text(M, 28, `${className}  ·  Generated ${formatRollDate(getTodayStr())} by Roll Call`, 7.5, 'F1', C.light);
        rightText(W - M, 28, `Page ${index + 1} of ${pages.length}`, 7.5, 'F1', C.light);
      });
    }
    let y = 0;

    const num = (value) => (Math.round(value * 100) / 100).toString();

    function setFill(color) {
      current.ops += `${color.map(num).join(' ')} rg\n`;
    }

    function setStroke(color) {
      current.ops += `${color.map(num).join(' ')} RG\n`;
    }

    function text(x, baseline, value, size, font, color) {
      setFill(color);
      current.ops += `BT /${font} ${size} Tf 1 0 0 1 ${num(x)} ${num(baseline)} Tm ${pdfString(value)} Tj ET\n`;
    }

    function rightText(right, baseline, value, size, font, color) {
      const normalized = pdfNormalize(value);
      text(right - pdfMeasure(normalized, size, font === 'F2'), baseline, normalized, size, font, color);
    }

    function line(x1, yPos, x2, color, width) {
      current.ops += 'q\n';
      setStroke(color);
      current.ops += `${num(width)} w\n${num(x1)} ${num(yPos)} m\n${num(x2)} ${num(yPos)} l\nS\nQ\n`;
    }

    function rect(x, top, width, height, fill) {
      setFill(fill);
      current.ops += `${num(x)} ${num(top - height)} ${num(width)} ${num(height)} re f\n`;
    }

    function roundedRect(x, top, width, height, radius, fill, stroke, strokeWidth) {
      const bottom = top - height;
      const k = 0.5523 * radius;
      current.ops += 'q\n';
      setFill(fill);
      setStroke(stroke);
      current.ops += `${num(strokeWidth)} w\n`;
      current.ops += `${num(x + radius)} ${num(bottom)} m\n`;
      current.ops += `${num(x + width - radius)} ${num(bottom)} l\n`;
      current.ops += `${num(x + width - radius + k)} ${num(bottom)} ${num(x + width)} ${num(bottom + radius - k)} ${num(x + width)} ${num(bottom + radius)} c\n`;
      current.ops += `${num(x + width)} ${num(top - radius)} l\n`;
      current.ops += `${num(x + width)} ${num(top - radius + k)} ${num(x + width - radius + k)} ${num(top)} ${num(x + width - radius)} ${num(top)} c\n`;
      current.ops += `${num(x + radius)} ${num(top)} l\n`;
      current.ops += `${num(x + radius - k)} ${num(top)} ${num(x)} ${num(top - radius + k)} ${num(x)} ${num(top - radius)} c\n`;
      current.ops += `${num(x)} ${num(bottom + radius)} l\n`;
      current.ops += `${num(x)} ${num(bottom + radius - k)} ${num(x + radius - k)} ${num(bottom)} ${num(x + radius)} ${num(bottom)} c\n`;
      current.ops += `h\nB\nQ\n`;
    }

    function dot(cx, cy, radius, color) {
      const k = 0.5523 * radius;
      setFill(color);
      current.ops += `${num(cx + radius)} ${num(cy)} m\n`;
      current.ops += `${num(cx + radius)} ${num(cy + k)} ${num(cx + k)} ${num(cy + radius)} ${num(cx)} ${num(cy + radius)} c\n`;
      current.ops += `${num(cx - k)} ${num(cy + radius)} ${num(cx - radius)} ${num(cy + k)} ${num(cx - radius)} ${num(cy)} c\n`;
      current.ops += `${num(cx - radius)} ${num(cy - k)} ${num(cx - k)} ${num(cy - radius)} ${num(cx)} ${num(cy - radius)} c\n`;
      current.ops += `${num(cx + k)} ${num(cy - radius)} ${num(cx + radius)} ${num(cy - k)} ${num(cx + radius)} ${num(cy)} c\nf\n`;
    }

    function tableHeader() {
      rect(M, y, CW, 18, C.head);
      text(COL_NAME, y - 12, 'STUDENT', 7, 'F2', C.muted);
      text(COL_STATUS, y - 12, 'STATUS', 7, 'F2', C.muted);
      y -= 18;
    }

    function startPage(first) {
      current = { ops: '' };
      pages.push(current);

      if (first) {
        rect(0, H, W, 7, C.forest);
        if (students.length === 1) {
          text(M, H - 58, pdfFit(students[0].name, CW - 120, 24, true), 24, 'F2', C.forest);
          rightText(W - M, H - 58, 'MEMBER ATTENDANCE REPORT', 9, 'F2', C.muted);
        } else {
          text(M, H - 58, 'Roll Call', 24, 'F2', C.forest);
          rightText(W - M, H - 58, 'ATTENDANCE REPORT', 9, 'F2', C.muted);
        }
        text(M, H - 88, className, 17, 'F2', C.ink);
        const period = dates.length === 1
          ? formatLong(dates[0])
          : `${formatLong(dates[0])} to ${formatLong(dates[dates.length - 1])}`;
        const periodText = students.length === 1
          ? `Attendance record for ${students[0].name}: ${period} (${dates.length} ${dates.length === 1 ? 'day' : 'days'} recorded).`
          : `Attendance record for ${className}: ${period} (${dates.length} ${dates.length === 1 ? 'day' : 'days'} recorded).`;
        text(M, H - 105, periodText, 9.5, 'F1', C.muted);

        let present = 0;
        let late = 0;
        let absent = 0;
        for (const date of dates) {
          const record = records[date] || {};
          for (const student of students) {
            if (record[student.id] === 'present') present += 1;
            else if (record[student.id] === 'late') late += 1;
            else if (record[student.id] === 'absent') absent += 1;
          }
        }

        const cards = [
          [students.length === 1 ? 'MEMBER' : 'STUDENTS', students.length, C.forest, C.soft],
          ['DAYS', dates.length, C.forest, C.soft],
          ['PRESENT', present, C.green, C.greenSoft],
          ['LATE', late, C.amber, C.amberSoft],
          ['ABSENT', absent, C.red, C.redSoft]
        ];
        const gap = 8;
        const cardW = (CW - gap * (cards.length - 1)) / cards.length;
        const cardH = 46;
        const top = H - 128;
        cards.forEach((card, index) => {
          const x = M + index * (cardW + gap);
          roundedRect(x, top, cardW, cardH, 8, card[3], C.line, 0.6);
          text(x + 10, top - 16, card[0], 6.8, 'F2', C.muted);
          text(x + 10, top - 36, String(card[1]), 17, 'F2', card[2]);
        });
        y = top - cardH - 24;
      } else {
        text(M, H - 34, students.length === 1 ? pdfFit(students[0].name, 180, 9.5, true) : 'Roll Call', 9.5, 'F2', C.forest);
        rightText(W - M, H - 34, `${className}  ·  Attendance report`, 8, 'F1', C.muted);
        line(M, H - 44, W - M, C.line, 0.7);
        y = H - 64;
      }
    }

    startPage(true);

    if (students.length === 1) {
      const student = students[0];
      const COL_DATE = M + 10;
      const COL_STATUS = M + 260;

      function tableHeaderSingle() {
        rect(M, y, CW, 18, C.head);
        text(COL_DATE, y - 12, 'DATE', 7, 'F2', C.muted);
        text(COL_STATUS, y - 12, 'STATUS', 7, 'F2', C.muted);
        y -= 18;
      }

      tableHeaderSingle();
      let rowIndex = 0;
      for (const date of dates) {
        if (y - ROW_H < BOTTOM) {
          startPage(false);
          text(M, y - 9, `${student.name} (continued)`, 9, 'F2', C.muted);
          y -= 18;
          tableHeaderSingle();
        }

        const record = records[date] || {};
        const rawStatus = record[student.id];
        const status = STATUSES.includes(rawStatus) ? rawStatus : 'unmarked';
        const color = statusColor(status);
        if (rowIndex % 2 === 1) rect(M, y, CW, ROW_H, C.zebra);
        text(COL_DATE, y - 13, pdfFit(formatLong(date), 230, 9, false), 9, 'F1', C.ink);
        dot(COL_STATUS + 3.5, y - 10, 2.3, color);
        text(COL_STATUS + 12, y - 13, STATUS_LABELS[status], 9, 'F2', color);
        line(M, y - ROW_H, W - M, [0.937, 0.914, 0.863], 0.5);
        y -= ROW_H;
        rowIndex += 1;
      }
      y -= 18;
    } else {
      for (const date of dates) {
        if (y - (20 + 18 + ROW_H) < BOTTOM) startPage(false);
        const record = records[date] || {};
        let marked = 0;
        let present = 0;
        let late = 0;
        let absent = 0;
        for (const student of students) {
          const status = record[student.id];

          if (status === 'present') { marked += 1; present += 1; }
          else if (status === 'late') { marked += 1; late += 1; }
          else if (status === 'absent') { marked += 1; absent += 1; }
        }

        text(M, y - 9, formatLong(date), 11, 'F2', C.ink);
        const summary = `${present} present · ${late} late · ${absent} absent · ${students.length - marked} not marked`;
        rightText(W - M, y - 9, pdfFit(summary, 250, 8, false), 8, 'F1', C.muted);
        y -= 20;
        tableHeader();

        for (let index = 0; index < students.length; index += 1) {
          if (y - ROW_H < BOTTOM) {
            startPage(false);
            text(M, y - 9, `${formatLong(date)} (continued)`, 9, 'F2', C.muted);
            y -= 18;
            tableHeader();
          }

          const student = students[index];
          const rawStatus = record[student.id];
          const status = STATUSES.includes(rawStatus) ? rawStatus : 'unmarked';
          const color = statusColor(status);

          if (index % 2 === 1) rect(M, y, CW, ROW_H, C.zebra);
          text(COL_NAME, y - 13, pdfFit(student.name, 404, 9.5, false), 9.5, 'F1', C.ink);
          dot(COL_STATUS + 3.5, y - 10, 2.3, color);
          text(COL_STATUS + 12, y - 13, STATUS_LABELS[status], 9, 'F2', color);
          line(M, y - ROW_H, W - M, [0.937, 0.914, 0.863], 0.5);
          y -= ROW_H;
        }
        y -= 18;
      }
    }

    stampPages();

    const bodies = [];
    bodies[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    bodies[2] = `<< /Type /Pages /Kids [${pages.map((_, index) => `${5 + index * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`;
    bodies[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    bodies[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    pages.forEach((page, index) => {
      const pageId = 5 + index * 2;
      const contentId = pageId + 1;
      bodies[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
      bodies[contentId] = `<< /Length ${page.ops.length} >>\nstream\n${page.ops}endstream`;
    });

    let file = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const offsets = [0];
    for (let id = 1; id < bodies.length; id += 1) {
      offsets[id] = file.length;
      file += `${id} 0 obj\n${bodies[id]}\nendobj\n`;
    }
    const xrefStart = file.length;
    file += `xref\n0 ${bodies.length}\n0000000000 65535 f \n`;
    for (let id = 1; id < bodies.length; id += 1) {
      file += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
    }
    file += `trailer\n<< /Size ${bodies.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

    const bytes = new Uint8Array(file.length);
    for (let index = 0; index < file.length; index += 1) bytes[index] = file.charCodeAt(index) & 0xff;
    return bytes;
  }

  function csvCell(value) {
    let text = String(value ?? '');
    // Stop a spreadsheet from reading a name as a formula.
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }

  function currentExportScope() {
    const checked = exportScopeInputs.find((input) => input.checked);
    return checked ? checked.value : 'all';
  }

  function clearExportError() {
    els.exportError.hidden = true;
    els.exportError.textContent = '';
    els.exportDialog.querySelectorAll('.field.has-error').forEach((field) => field.classList.remove('has-error'));
  }

  function setExportError(message, field) {
    els.exportError.textContent = message;
    els.exportError.hidden = false;
    els.exportDialog.querySelectorAll('.field.has-error').forEach((item) => item.classList.remove('has-error'));
    if (field) field.closest('.field').classList.add('has-error');
  }

  function memberExportDates(studentId) {
    return getRecordDates().filter((date) => state.records[date] && STATUSES.includes(state.records[date][studentId]));
  }

  function fillMemberExportDates() {
    if (!els.exportMember) return;
    const dates = memberExportDates(els.exportMember.value);
    if (dates.length) {
      els.exportFrom.value = dates[0];
      els.exportTo.value = dates[dates.length - 1];
    } else {
      els.exportFrom.value = '';
      els.exportTo.value = '';
    }
  }

  function resetOverallExportDates() {
    const marked = getRecordDates();
    if (marked.length) {
      els.exportFrom.value = marked[0];
      els.exportTo.value = marked[marked.length - 1];
    }
  }

  function syncExportScopeUI() {
    const scope = currentExportScope();
    if (els.exportCondition) els.exportCondition.hidden = scope === 'all';
    els.exportOneFields.hidden = scope !== 'one';
    els.exportMemberFields.hidden = scope !== 'member';
    els.exportRangeFields.hidden = scope !== 'range' && scope !== 'member';
    if (els.exportRangeTitle) {
      els.exportRangeTitle.textContent = scope === 'member' ? 'Attendance dates' : 'Dates to include';
    }
    const count = getRecordDates().length;
    els.exportAllHint.textContent = count === 1 ? '1 day with attendance' : `${count} days with attendance`;
    if (scope === 'member') {
      const student = classStudents().find((item) => item.id === (els.exportMember ? els.exportMember.value : ''));
      els.exportHint.textContent = student
        ? `The report shows ${student.name} for the marked days in this date range.`
        : 'The report shows one member for the marked days in this date range.';
    } else {
      els.exportHint.textContent = scope === 'all'
        ? 'The report shows every member for each marked day.'
        : scope === 'one'
          ? 'The report shows every member for the chosen day.'
          : 'The report shows every member for each marked day in this range.';
    }
    clearExportError();
  }

  function openExportDialog() {
    const students = classStudents();
    const marked = getRecordDates();
    if (!students.length || !marked.length) {
      showToast('No attendance to download yet.');
      return;
    }

    const first = marked[0];
    const last = marked[marked.length - 1];
    const today = getTodayStr();
    [els.exportDay, els.exportFrom, els.exportTo].forEach((input) => {
      input.min = first;
      input.max = today;
    });
    els.exportDay.value = marked.includes(selectedDate) ? selectedDate : last;
    els.exportFrom.value = first;
    els.exportTo.value = last;
    const all = exportScopeInputs.find((input) => input.value === 'all');
    if (all) all.checked = true;
    if (els.exportMember) {
      const students = classStudents();
      els.exportMember.innerHTML = students.map((student) =>
        `<option value="${escapeHtml(student.id)}">${escapeHtml(student.name)}</option>`
      ).join('');
    }
    syncExportScopeUI();
    els.exportDialog.showModal();
    document.body.classList.add('modal-open');
  }

  function submitExport(event) {
    event.preventDefault();
    const students = classStudents();
    const marked = getRecordDates();
    if (!students.length || !marked.length) {
      els.exportDialog.close();
      showToast('No attendance to download yet.');
      return;
    }

    const scope = currentExportScope();
    const today = getTodayStr();
    let dates;
    let stamp = today;

    if (scope === 'one') {
      const day = els.exportDay.value;
      if (!isDateStr(day)) {
        setExportError('Choose a day for the report.', els.exportDay);
        return;
      }
      if (day > today) {
        setExportError('You cannot pick a future day.', els.exportDay);
        return;
      }
      dates = marked.filter((date) => date === day);
      if (!dates.length) {
        setExportError(`There is no attendance on ${formatLong(day)}.`, els.exportDay);
        return;
      }
      stamp = day;
    } else if (scope === 'range') {
      const from = els.exportFrom.value;
      const to = els.exportTo.value;
      if (!isDateStr(from) || !isDateStr(to)) {
        setExportError('Choose a From date and a To date.', !isDateStr(from) ? els.exportFrom : els.exportTo);
        return;
      }
      if (from > to) {
        setExportError('The From date must be on or before the To date.', els.exportFrom);
        return;
      }
      if (to > today) {
        setExportError('You cannot pick a future day.', els.exportTo);
        return;
      }
      dates = marked.filter((date) => date >= from && date <= to);
      if (!dates.length) {
        setExportError('There is no attendance in this date range.', els.exportFrom);
        return;
      }
      stamp = dates.length === 1 ? dates[0] : `${dates[0]}-to-${dates[dates.length - 1]}`;
    } else if (scope === 'all') {
      dates = marked;
      stamp = today;
    } else if (scope === 'member') {
      const studentId = els.exportMember ? els.exportMember.value : '';
      const student = classStudents().find((item) => item.id === studentId);
      if (!student) {
        setExportError('Choose a member for the report.', els.exportMember);
        return;
      }
      const memberDates = memberExportDates(studentId);
      if (!memberDates.length) {
        setExportError(`There is no attendance for ${student.name} yet.`, els.exportMember);
        return;
      }
      const from = els.exportFrom.value;
      const to = els.exportTo.value;
      if (!isDateStr(from) || !isDateStr(to)) {
        setExportError('Choose a From date and a To date.', !isDateStr(from) ? els.exportFrom : els.exportTo);
        return;
      }
      if (from > to) {
        setExportError('The From date must be on or before the To date.', els.exportFrom);
        return;
      }
      if (to > today) {
        setExportError('You cannot pick a future day.', els.exportTo);
        return;
      }
      dates = memberDates.filter((date) => date >= from && date <= to);
      if (!dates.length) {
        setExportError(`There is no attendance for ${student.name} in this date range.`, els.exportFrom);
        return;
      }
      stamp = dates.length === 1 ? dates[0] : `${dates[0]}-to-${dates[dates.length - 1]}`;
    }

    const exportStudentIds = scope === 'member' ? [els.exportMember.value] : null;
    els.exportDialog.close();
    exportAttendance(dates, stamp, exportStudentIds);
  }

  function exportAttendance(dates, stamp, studentIds) {
    const allStudents = classStudents();
    const students = studentIds && studentIds.length
      ? allStudents.filter((student) => studentIds.includes(student.id))
      : allStudents;
    if (!dates || !dates.length || !students.length) {
      showToast('No attendance to download yet.');
      return;
    }

    const cls = activeClass();
    const className = cls ? cls.name : 'Class';
    const classSlug = className.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'class';
    const memberSlug = students.length === 1
      ? (students[0].name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24)
      : '';
    const slug = memberSlug ? `${classSlug}-${memberSlug}` : classSlug;

    // Native Android builds still save CSV until the app has its own PDF saver.
    if (window.AndroidApp && typeof window.AndroidApp.saveCsv === 'function') {
      const rows = [['Date', 'Class or Quorum', 'Member', 'Status']];
      for (const date of dates) {
        const record = state.records[date] || {};
        for (const student of students) {
          const status = record[student.id];
          if (!STATUSES.includes(status)) continue;
          rows.push([date, className, student.name, STATUS_LABELS[status]]);
        }
      }
      if (rows.length === 1) {
        showToast('No attendance to download yet.');
        return;
      }
      const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
      window.AndroidApp.saveCsv(`attendance-${slug}-${stamp}.csv`, csv);
      return;
    }

    let bytes;
    try {
      bytes = pdfBuildReport({ className, students, dates, records: state.records });
    } catch (error) {
      showToast('Could not make the PDF. Try again.');
      return;
    }

    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance-${slug}-${stamp}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    showToast(`Downloaded ${className} attendance PDF for ${dates.length} ${dates.length === 1 ? 'day' : 'days'}.`);
  }

  // Called by the Android app after it saves the CSV file.
  window.onNativeCsvSaved = function (ok, message) {
    showToast(message || (ok ? 'CSV saved to your Downloads folder.' : 'Could not save the CSV file.'));
  };

  /* ---------- Events ---------- */

  function bindEvents() {
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.addEventListener('click', toggleTheme);
    });
    applyTheme(currentTheme(), false);

    els.authForm.addEventListener('submit', submitAuth);
    els.authToggle.addEventListener('click', () => {
      setAuthError('');
      setAuthMessage('');
      const nextMode = authMode === 'signin' ? 'signup' : 'signin';
      applyAuthMode(nextMode);
      els.authPassword.value = '';
      if (els.authMemberCode) els.authMemberCode.value = '';
      if (nextMode === 'member' && els.authMemberCode) els.authMemberCode.focus();
      else els.authEmail.focus();
    });
    if (els.authMemberBtn) {
      els.authMemberBtn.addEventListener('click', () => {
        setAuthError('');
        setAuthMessage('');
        memberNeedsPassword = false;
        memberAwaitingPassword = false;
        els.authForm.reset();
        applyAuthMode('member');
        if (els.authMemberCode) els.authMemberCode.focus();
      });
    }
    if (els.authMemberCode) {
      els.authMemberCode.addEventListener('input', () => {
        setAuthError('');
        if (els.authMemberField) els.authMemberField.classList.remove('has-error');
        if (memberNeedsPassword || memberAwaitingPassword) {
          memberNeedsPassword = false;
          memberAwaitingPassword = false;
          els.authPassword.value = '';
          els.authConfirm.value = '';
          applyAuthMode('member');
          if (els.authMemberCode) els.authMemberCode.focus();
        }
      });
    }
    els.authEmail.addEventListener('input', () => setAuthError(''));
    els.authPassword.addEventListener('input', () => setAuthError(''));
    els.authConfirm.addEventListener('input', () => setAuthError(''));
    els.authForgot.addEventListener('click', requestPasswordReset);
    els.authPasswordToggle.addEventListener('click', () => {
      setPasswordVisible(els.authPassword.type === 'password');
      els.authPassword.focus();
    });
    els.oauthGoogle.addEventListener('click', () => startOAuth('google'));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && oauthBusy) resetOAuthBusy();
      if (!document.hidden) refreshMemberPortalIfVisible();
    });
    window.addEventListener('pageshow', () => {
      if (oauthBusy) resetOAuthBusy();
      refreshMemberPortalIfVisible();
    });
    window.addEventListener('focus', () => refreshMemberPortalIfVisible());
    if (els.signOutBtn) els.signOutBtn.addEventListener('click', signOut);
    function toggleHeaderMenu() {
      if (!els.headerMenu) return;
      const willOpen = els.headerMenu.hidden;
      els.headerMenu.hidden = !willOpen;
      // In the phone header menu, Rename and Delete are always shown.
      if (willOpen && mobileClassQuery.matches && els.classMenu) els.classMenu.hidden = false;
      if (els.headerMenuBtn) els.headerMenuBtn.setAttribute('aria-expanded', String(willOpen));
    }
    function closeHeaderMenu() {
      if (els.headerMenu) els.headerMenu.hidden = true;
      if (els.headerMenuBtn) els.headerMenuBtn.setAttribute('aria-expanded', 'false');
    }
    function closeClassMenu() {
      // In the phone header menu, Rename and Delete are always shown.
      if (mobileClassQuery.matches) return;
      if (els.classMenu) els.classMenu.hidden = true;
      if (els.classBarToggle) els.classBarToggle.setAttribute('aria-expanded', 'false');
    }
    function closeMemberEditMenu() {
      if (els.memberEditMenu) els.memberEditMenu.hidden = true;
      if (els.memberEditMenuBtn) els.memberEditMenuBtn.setAttribute('aria-expanded', 'false');
    }
    function closeMemberMenu() {
      if (els.memberMenu) els.memberMenu.hidden = true;
      if (els.memberMenuBtn) els.memberMenuBtn.setAttribute('aria-expanded', 'false');
    }
    if (els.headerMenuBtn) els.headerMenuBtn.addEventListener('click', toggleHeaderMenu);
    if (els.accountMenuBtn) els.accountMenuBtn.addEventListener('click', toggleHeaderMenu);
    if (els.headerMenuAdmin) els.headerMenuAdmin.addEventListener('click', () => { closeHeaderMenu(); router.navigate('/admin'); });
    if (els.headerMenuSignOut) els.headerMenuSignOut.addEventListener('click', signOut);
    const headerAccountEl = els.accountMenuBtn ? els.accountMenuBtn.closest('.header-account') : null;
    const headerStripEl = headerAccountEl ? headerAccountEl.closest('.top-strip') : null;
    const mobileClassQuery = window.matchMedia('(max-width: 720px)');
    function placeClassBar() {
      if (!els.classBar) return;
      if (mobileClassQuery.matches) {
        if (els.headerMenuClass && els.classBar.parentElement !== els.headerMenuClass) {
          els.headerMenuClass.appendChild(els.classBar);
        }
        // In the teacher menu, Rename and Delete show as normal menu items.
        if (els.classMenu) els.classMenu.hidden = false;
        return;
      }
      if (els.classMenu) els.classMenu.hidden = true;
      if (headerStripEl && headerAccountEl && els.classBar.parentElement !== headerStripEl) {
        headerStripEl.insertBefore(els.classBar, headerAccountEl);
      }
    }
    placeClassBar();
    if (typeof mobileClassQuery.addEventListener === 'function') {
      mobileClassQuery.addEventListener('change', placeClassBar);
    }
    document.addEventListener('click', (event) => {
      if (!els.headerMenu || els.headerMenu.hidden) return;
      const target = event.target;
      if (els.headerMenu.contains(target)) return;
      if (els.headerMenuBtn && els.headerMenuBtn.contains(target)) return;
      if (els.accountMenuBtn && els.accountMenuBtn.contains(target)) return;
      closeHeaderMenu();
    });
    if (els.memberSignOutBtn) els.memberSignOutBtn.addEventListener('click', () => memberSignOut('You signed out.'));
    if (els.memberMenuBtn && els.memberMenu) {
      els.memberMenuBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        const willOpen = els.memberMenu.hidden;
        els.memberMenu.hidden = !willOpen;
        els.memberMenuBtn.setAttribute('aria-expanded', String(willOpen));
      });
      document.addEventListener('click', (event) => {
        if (!els.memberMenu || els.memberMenu.hidden) return;
        const target = event.target;
        if (els.memberMenu.contains(target)) return;
        if (els.memberMenuBtn.contains(target)) return;
        closeMemberMenu();
      });
    }
    if (els.memberClassSelect) {
      els.memberClassSelect.addEventListener('change', () => {
        memberSelectedClassId = els.memberClassSelect.value;
        renderMemberAttendance();
      });
    }
    if (els.memberScanCloseBtn) els.memberScanCloseBtn.addEventListener('click', () => {
      if (els.memberScanDialog) els.memberScanDialog.close();
    });
    if (els.memberScanDialog) els.memberScanDialog.addEventListener('close', syncModalOpenClass);

    if (els.memberEditMenuBtn && els.memberEditMenu) {
      els.memberEditMenuBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        const willOpen = els.memberEditMenu.hidden;
        els.memberEditMenu.hidden = !willOpen;
        els.memberEditMenuBtn.setAttribute('aria-expanded', String(willOpen));
      });
      document.addEventListener('click', (event) => {
        if (!els.memberEditMenu || els.memberEditMenu.hidden) return;
        const target = event.target;
        if (els.memberEditMenu.contains(target)) return;
        if (els.memberEditMenuBtn.contains(target)) return;
        closeMemberEditMenu();
      });
    }
    if (els.memberEditBtn) els.memberEditBtn.addEventListener('click', () => {
      closeMemberEditMenu();
      openMemberEditDialog();
    });
    if (els.memberPasswordBtn) els.memberPasswordBtn.addEventListener('click', () => {
      closeMemberEditMenu();
      openMemberPasswordDialog();
    });
    if (els.memberCardPdfBtn) els.memberCardPdfBtn.addEventListener('click', () => {
      closeMemberEditMenu();
      downloadMemberCard();
    });
    if (els.cardZoomDownload) els.cardZoomDownload.addEventListener('click', () => {
      closeCardZoom();
      downloadMemberCard();
    });
    if (els.memberPasswordForm) els.memberPasswordForm.addEventListener('submit', saveMemberPassword);
    if (els.memberPasswordCancel) els.memberPasswordCancel.addEventListener('click', closeMemberPasswordDialog);
    [els.memberCurrentPassword, els.memberNewPassword, els.memberConfirmPassword].forEach((input) => {
      if (input) input.addEventListener('input', clearMemberPasswordError);
    });
    if (els.memberPasswordDialog) {
      els.memberPasswordDialog.addEventListener('close', () => {
        if (els.memberPasswordForm) els.memberPasswordForm.reset();
        clearMemberPasswordError();
        memberPasswordBusy = false;
        if (els.memberPasswordSubmit) {
          els.memberPasswordSubmit.disabled = false;
          els.memberPasswordSubmit.textContent = 'Save new password';
        }
        syncModalOpenClass();
      });
    }
    if (els.memberProfilePhotoBtn) {
      els.memberProfilePhotoBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        const member = (memberProfileData && memberProfileData.member) || {};
        if (isSafePhoto(member.photo)) openPhotoDialog(member.photo, member.name || 'Member');
      });
    }
    if (els.memberEditPhotoBtn) {
      els.memberEditPhotoBtn.addEventListener('click', () => {
        if (isSafePhoto(memberEditPhotoData)) openPhotoDialog(memberEditPhotoData, 'Photo preview');
      });
    }
    if (els.memberEditForm) els.memberEditForm.addEventListener('submit', saveMemberEdit);
    if (els.memberEditCancel) els.memberEditCancel.addEventListener('click', closeMemberEditDialog);
    if (els.memberPhotoInput) els.memberPhotoInput.addEventListener('change', handleMemberPhotoPick);
    if (els.memberPhotoRemoveBtn) {
      els.memberPhotoRemoveBtn.addEventListener('click', () => {
        memberEditPhotoData = '';
        memberEditPhotoTouched = true;
        if (els.memberPhotoInput) els.memberPhotoInput.value = '';
        clearMemberEditError();
        renderMemberEditPhoto();
      });
    }
    if (els.memberEditName) {
      els.memberEditName.addEventListener('input', () => {
        clearMemberEditError();
        renderMemberEditPhoto();
      });
    }
    [els.memberEditUsername, els.memberEditAddress].forEach((input) => {
      if (input) input.addEventListener('input', clearMemberEditError);
    });
    if (els.memberEditDialog) {
      els.memberEditDialog.addEventListener('close', () => {
        memberEditPhotoData = '';
        memberEditPhotoTouched = false;
        clearMemberEditError();
        if (els.memberEditSubmit) els.memberEditSubmit.disabled = false;
        syncModalOpenClass();
      });
    }
    if (els.memberInfoView) {
      els.memberInfoView.addEventListener('click', (event) => {
        const button = event.target.closest('[data-action="open-photo"]');
        if (!button) return;
        const img = button.querySelector('img');
        if (img) openPhotoDialog(img.src, button.dataset.photoName || '');
      });
    }
    if (els.photoDialogClose) els.photoDialogClose.addEventListener('click', () => closeDialogIfOpen(els.photoDialog));
    const memberIdCard = document.getElementById('memberIdCard');
    if (memberIdCard) {
      memberIdCard.addEventListener('click', openCardZoom);
      memberIdCard.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openCardZoom();
        }
      });
    }
    if (els.cardZoomClose) els.cardZoomClose.addEventListener('click', closeCardZoom);
    if (els.cardZoomDialog) els.cardZoomDialog.addEventListener('close', () => document.body.classList.remove('modal-open'));
    if (els.photoDialog) {
      els.photoDialog.addEventListener('click', (event) => {
        if (event.target === els.photoDialog) closeDialogIfOpen(els.photoDialog);
      });
      els.photoDialog.addEventListener('close', () => {
        if (els.photoDialogImg) els.photoDialogImg.removeAttribute('src');
        syncModalOpenClass();
      });
    }

    els.editForm.addEventListener('submit', saveStudentEdit);
    els.editCancel.addEventListener('click', () => els.editDialog.close());
    els.editName.addEventListener('input', clearEditError);
    els.editDialog.addEventListener('close', () => {
      editingStudentId = null;
      editInFlight = false;
      els.editSubmit.disabled = false;
      document.body.classList.remove('modal-open');
      clearEditError();
    });

    if (els.classBarToggle && els.classMenu) {
      els.classBarToggle.addEventListener('click', (event) => {
        event.stopPropagation();
        const willOpen = els.classMenu.hidden;
        els.classMenu.hidden = !willOpen;
        els.classBarToggle.setAttribute('aria-expanded', String(willOpen));
      });
      document.addEventListener('click', (event) => {
        if (!els.classMenu || els.classMenu.hidden) return;
        const target = event.target;
        if (els.classMenu.contains(target)) return;
        if (els.classBarToggle.contains(target)) return;
        closeClassMenu();
      });
    }
    els.classSelect.addEventListener('change', () => switchClass(els.classSelect.value));
    els.newClassBtn.addEventListener('click', () => {
      closeHeaderMenu();
      openClassDialog();
    });
    els.renameClassBtn.addEventListener('click', () => {
      closeClassMenu();
      openRenameDialog();
    });
    els.deleteClassBtn.addEventListener('click', () => {
      closeClassMenu();
      requestDeleteClass();
    });
    els.classForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (classDialogMode === 'rename') submitRenameClass(els.classNameInput.value);
      else createClass(els.classNameInput.value);
    });
    els.classCancel.addEventListener('click', () => els.classDialog.close());
    els.classNameInput.addEventListener('input', clearClassError);
    els.classDialog.addEventListener('close', () => {
      document.body.classList.remove('modal-open');
      clearClassError();
    });
    if (els.classCopyBox) {
      [els.classStartEmpty, els.classStartCopy].forEach((input) => {
        if (!input) return;
        input.addEventListener('change', () => {
          const copy = Boolean(els.classStartCopy && els.classStartCopy.checked);
          if (els.classCopyFields) els.classCopyFields.hidden = !copy;
          if (copy) renderClassCopyList();
        });
      });
      if (els.classCopySource) els.classCopySource.addEventListener('change', renderClassCopyList);
      if (els.classCopyList) els.classCopyList.addEventListener('change', updateClassCopyHint);
      if (els.classCopySelectAll) {
        els.classCopySelectAll.addEventListener('click', () => {
          els.classCopyList.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = true; });
          updateClassCopyHint();
        });
      }
      if (els.classCopyClear) {
        els.classCopyClear.addEventListener('click', () => {
          els.classCopyList.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = false; });
          updateClassCopyHint();
        });
      }
    }

    if (els.membersPageList) {
      els.membersPageList.addEventListener('click', (event) => {
        const editBtn = event.target.closest('[data-member-edit]');
        if (editBtn) { openEditDialog(editBtn.dataset.memberEdit); return; }
        const resetBtn = event.target.closest('[data-member-reset]');
        if (resetBtn) { requestResetMemberPassword(resetBtn.dataset.memberReset, resetBtn.dataset.memberName || 'This member'); return; }
        const removeBtn = event.target.closest('[data-member-remove]');
        if (removeBtn) { requestRemoveStudent(removeBtn.dataset.memberRemove); return; }
      });
    }
    if (els.newMemberForm) els.newMemberForm.addEventListener('submit', createMemberAccount);
    if (els.memberAccountsList) {
      els.memberAccountsList.addEventListener('click', (event) => {
        const deleteBtn = event.target.closest('[data-account-delete]');
        if (deleteBtn) { requestDeleteMemberAccount(deleteBtn.dataset.accountDelete); return; }
      });
    }
    if (els.membersAddBtn) els.membersAddBtn.addEventListener('click', () => router.navigate('/attendance'));

    if (els.classesPageList) {
      els.classesPageList.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-class-open]');
        if (!btn) return;
        switchClass(btn.dataset.classOpen);
        renderClassesPage();
        router.navigate('/attendance');
      });
    }
    if (els.classesPageNewBtn) els.classesPageNewBtn.addEventListener('click', () => { closeHeaderMenu(); openClassDialog(); });
    if (els.classesPageRenameBtn) els.classesPageRenameBtn.addEventListener('click', () => { closeHeaderMenu(); openRenameDialog(); });
    if (els.classesPageDeleteBtn) els.classesPageDeleteBtn.addEventListener('click', () => { closeHeaderMenu(); requestDeleteClass(); });

    if (els.adminClassForm) els.adminClassForm.addEventListener('submit', createClassFromAdmin);
    if (els.adminClassList) {
      els.adminClassList.addEventListener('click', (event) => {
        const openBtn = event.target.closest('[data-admin-class-open]');
        if (openBtn) {
          switchClass(openBtn.dataset.adminClassOpen);
          renderAdminClasses();
          return;
        }
        const renameBtn = event.target.closest('[data-admin-class-rename]');
        if (renameBtn) { openRenameDialog(renameBtn.dataset.adminClassRename); return; }
        const deleteBtn = event.target.closest('[data-admin-class-delete]');
        if (deleteBtn) { requestDeleteClass(deleteBtn.dataset.adminClassDelete); return; }
      });
    }
    if (els.adminMemberForm) {
      els.adminMemberForm.addEventListener('submit', (event) => createMemberAccount(event, {
        nameInput: els.adminMemberName,
        button: els.adminMemberBtn,
        error: els.adminMemberError
      }));
    }
    if (els.adminMemberList) {
      els.adminMemberList.addEventListener('click', (event) => {
        const deleteBtn = event.target.closest('[data-account-delete]');
        if (deleteBtn) { requestDeleteMemberAccount(deleteBtn.dataset.accountDelete); return; }
      });
    }

    if (els.codesPageList) {
      els.codesPageList.addEventListener('click', async (event) => {
        const resetButton = event.target.closest('[data-reset-password]');
        if (resetButton) { requestResetMemberPassword(resetButton.dataset.resetPassword, resetButton.dataset.resetName || 'This member'); return; }
        const button = event.target.closest('[data-copy-code]');
        if (!button) return;
        try {
          await copyText(formatMemberCode(button.dataset.copyCode));
          showToast('Code copied for ' + (button.dataset.copyName || 'member') + '.');
        } catch (error) {
          showToast('Could not copy the code. Select it and copy it manually.');
        }
      });
    }
    if (els.codesPageCopyAllBtn) els.codesPageCopyAllBtn.addEventListener('click', copyAllMemberCodes);

    if (els.settingsSignOutBtn) els.settingsSignOutBtn.addEventListener('click', signOut);

    if (els.memberProfileEditBtn) els.memberProfileEditBtn.addEventListener('click', openMemberEditDialog);
    if (els.memberProfilePasswordBtn) els.memberProfilePasswordBtn.addEventListener('click', openMemberPasswordDialog);
    if (els.memberProfileSignOutBtn) els.memberProfileSignOutBtn.addEventListener('click', () => memberSignOut('You signed out.'));

    els.memberCodesBtn.addEventListener('click', () => {
      closeHeaderMenu();
      openCodesDialog();
    });
    els.codesCloseBtn.addEventListener('click', () => els.codesDialog.close());
    els.codesDialog.addEventListener('close', () => document.body.classList.remove('modal-open'));
    els.codesCopyAllBtn.addEventListener('click', copyAllMemberCodes);
    els.codesList.addEventListener('click', async (event) => {
      const resetButton = event.target.closest('[data-reset-password]');
      if (resetButton) {
        requestResetMemberPassword(resetButton.dataset.resetPassword, resetButton.dataset.resetName || 'This member');
        return;
      }
      const button = event.target.closest('[data-copy-code]');
      if (!button) return;
      try {
        await copyText(formatMemberCode(button.dataset.copyCode));
        showToast(`Code copied for ${button.dataset.copyName || 'member'}.`);
      } catch (error) {
        showToast('Could not copy the code. Select it and copy it manually.');
      }
    });

    els.scanOpenBtn.addEventListener('click', () => {
      closeHeaderMenu();
      openScanDialog();
    });
    els.scanStartBtn.addEventListener('click', startScanCamera);
    els.scanStopBtn.addEventListener('click', () => {
      stopScanCamera();
      setScanResult('ready', 'Camera stopped', 'Tap Start camera to scan again.');
    });
    els.scanCloseBtn.addEventListener('click', () => els.scanDialog.close());
    els.scanDialog.addEventListener('close', () => {
      stopScanCamera();
      scanLastRaw = '';
      scanLastToken = '';
      scanInFlight = false;
      document.body.classList.remove('modal-open');
    });
    [els.scanClass, els.scanDate, els.scanStatus].forEach((input) => {
      if (!input) return;
      input.addEventListener('change', () => {
        showScanError('');
        setScanResult('ready', 'Ready to scan', "Scan the member's permanent QR code from their ID card.");
      });
    });

    els.addForm.addEventListener('submit', addStudent);
    els.studentName.addEventListener('input', clearFormError);
    els.emptyAddBtn.addEventListener('click', goToAddForm);
    els.jumpAddBtn.addEventListener('click', goToAddForm);
    els.openBulkBtn.addEventListener('click', openBulkDialog);
    els.bulkForm.addEventListener('submit', submitBulk);
    els.bulkCancel.addEventListener('click', () => els.bulkDialog.close());
    els.bulkInput.addEventListener('input', clearBulkError);
    [els.bulkModeNew, els.bulkModeSaved].forEach((input) => {
      if (!input) return;
      input.addEventListener('change', () => setBulkMode(input.value));
    });
    if (els.bulkSavedList) els.bulkSavedList.addEventListener('change', updateBulkSavedHint);
    if (els.bulkSavedSelectAll) {
      els.bulkSavedSelectAll.addEventListener('click', () => {
        if (!els.bulkSavedList) return;
        els.bulkSavedList.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = true; });
        updateBulkSavedHint();
      });
    }
    if (els.bulkSavedClear) {
      els.bulkSavedClear.addEventListener('click', () => {
        if (!els.bulkSavedList) return;
        els.bulkSavedList.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = false; });
        updateBulkSavedHint();
      });
    }
    els.bulkDialog.addEventListener('close', () => {
      bulkInFlight = false;
      els.bulkSubmit.disabled = false;
      els.bulkSubmit.textContent = 'Add members';
      document.body.classList.remove('modal-open');
      clearBulkError();
    });

    els.studentList.addEventListener('change', (event) => {
      const check = event.target.closest('.row-check');
      if (!check || !selectionMode) return;
      const row = check.closest('.student-row');
      if (row) setStudentSelected(row.dataset.id, check.checked);
    });

    els.studentList.addEventListener('click', (event) => {
      const row = event.target.closest('.student-row');
      if (!row) return;

      if (selectionMode) {
        if (event.target.closest('.row-check')) return;
        setStudentSelected(row.dataset.id, !selectedStudentIds.has(row.dataset.id));
        return;
      }

      if (event.target.closest('[data-action="profile"]')) {
        openMemberHistory(row.dataset.id);
        return;
      }

      if (event.target.closest('[data-action="history"]')) {
        openMemberHistory(row.dataset.id);
        return;
      }

      if (event.target.closest('[data-action="edit"]')) {
        openEditDialog(row.dataset.id);
        return;
      }

      if (event.target.closest('[data-action="remove"]')) {
        requestRemoveStudent(row.dataset.id);
        return;
      }

      const statusButton = event.target.closest('.status-btn');
      if (statusButton) markStudent(row.dataset.id, statusButton.dataset.status, row);
    });

    if (els.studentSearch) els.studentSearch.addEventListener('input', () => renderAll());
    if (els.studentSort) els.studentSort.addEventListener('change', () => renderAll());
    if (els.historyCloseBtn) els.historyCloseBtn.addEventListener('click', () => {
      if (typeof els.historyDialog.close === 'function') els.historyDialog.close();
    });
    if (els.historyDialog) {
      els.historyDialog.addEventListener('click', (event) => {
        if (event.target === els.historyDialog) closeDialogIfOpen(els.historyDialog);
      });
      els.historyDialog.addEventListener('close', syncModalOpenClass);
    }

    if (els.dayNote) {
      let dayNoteTimer = null;
      const saveDayNote = async () => {
        const cls = activeClass();
        if (!cls || !canWrite()) return;
        const note = els.dayNote.value.trim().slice(0, 500);
        if (!state.dayNotes[cls.id]) state.dayNotes[cls.id] = {};
        if (note) state.dayNotes[cls.id][selectedDate] = note;
        else delete state.dayNotes[cls.id][selectedDate];
        if (isRemote) {
          try {
            if (note) {
              await apiRequest('day_notes?on_conflict=class_id,note_date', {
                method: 'POST',
                headers: UPSERT_HEADERS,
                body: JSON.stringify({ class_id: cls.id, note_date: selectedDate, note, updated_at: new Date().toISOString() })
              });
            } else {
              await apiRequest(`day_notes?class_id=eq.${encodeURIComponent(cls.id)}&note_date=eq.${encodeURIComponent(selectedDate)}`, {
                method: 'DELETE',
                headers: DELETE_HEADERS
              });
            }
            markRemoteOnline();
            cacheState();
          } catch (error) {
            if (error && error.isAuth) handleAuthLost();
            else markRemoteOffline();
          }
        } else {
          persist();
        }
      };
      els.dayNote.addEventListener('input', () => {
        if (dayNoteTimer) clearTimeout(dayNoteTimer);
        dayNoteTimer = setTimeout(saveDayNote, 600);
      });
      els.dayNote.addEventListener('blur', () => {
        if (dayNoteTimer) { clearTimeout(dayNoteTimer); dayNoteTimer = null; }
        saveDayNote();
      });
    }

    els.markAllBtn.addEventListener('click', markAllPresent);
    els.clearBtn.addEventListener('click', requestClearDay);
    els.selectModeBtn.addEventListener('click', enterSelectionMode);
    els.bulkDoneBtn.addEventListener('click', exitSelectionMode);
    els.bulkSelectAllBtn.addEventListener('click', selectAllStudents);
    els.bulkClearSelBtn.addEventListener('click', clearSelectedStudents);
    els.bulkUnmarkBtn.addEventListener('click', () => markSelectedStudents(null));
    els.bulkRemoveBtn.addEventListener('click', requestBulkRemove);
    els.bulkBar.querySelectorAll('[data-bulk-status]').forEach((button) => {
      button.addEventListener('click', () => markSelectedStudents(button.dataset.bulkStatus));
    });
    els.toastAction.addEventListener('click', () => {
      const action = toastCallback;
      hideToast();
      if (action) action();
    });

    els.prevDate.addEventListener('click', () => changeDateBy(-1));
    els.nextDate.addEventListener('click', () => changeDateBy(1));
    els.todayBtn.addEventListener('click', goToToday);
    els.datePicker.addEventListener('change', () => {
      const value = els.datePicker.value;
      const today = getTodayStr();

      if (!isDateStr(value)) {
        els.datePicker.value = selectedDate;
        return;
      }
      if (value > today) {
        els.datePicker.value = selectedDate;
        showToast('You cannot take attendance for a future day.');
        return;
      }

      hideToast();
      selectedDate = value;
      renderAll();
    });

    els.historyList.addEventListener('click', (event) => {
      const row = event.target.closest('.history-row');
      if (!row || !isDateStr(row.dataset.date)) return;

      hideToast();
      selectedDate = row.dataset.date;
      router.navigate('/attendance?date=' + encodeURIComponent(selectedDate));
      controlsEl.scrollIntoView({
        behavior: reduceMotionQuery.matches ? 'auto' : 'smooth',
        block: 'start'
      });
    });

    els.historyBackBtn.addEventListener('click', () => router.navigate('/attendance'));
    els.exportTop.addEventListener('click', openExportDialog);
    els.exportHistory.addEventListener('click', openExportDialog);
    exportScopeInputs.forEach((input) => input.addEventListener('change', () => {
      const scope = currentExportScope();
      if (scope === 'member') fillMemberExportDates();
      else if (scope === 'range') resetOverallExportDates();
      syncExportScopeUI();
    }));
    if (els.exportMember) {
      els.exportMember.addEventListener('change', () => {
        if (currentExportScope() === 'member') {
          fillMemberExportDates();
          syncExportScopeUI();
        }
      });
    }
    els.exportDay.addEventListener('input', clearExportError);
    els.exportFrom.addEventListener('input', clearExportError);
    els.exportTo.addEventListener('input', clearExportError);
    els.exportCancel.addEventListener('click', () => els.exportDialog.close());
    els.exportForm.addEventListener('submit', submitExport);

    window.addEventListener('online', () => {
      if (session) syncPendingQueue();
    });
    els.exportDialog.addEventListener('close', () => {
      document.body.classList.remove('modal-open');
      clearExportError();
    });
    if (window.AndroidApp && typeof window.AndroidApp.saveCsv === 'function') {
      [els.exportTop, els.exportHistory].forEach((button) => {
        const label = button.querySelector('span');
        if (label) label.textContent = 'Download CSV';
      });
      els.exportSubmit.textContent = 'Download CSV';
      const exportTitle = els.exportDialog.querySelector('h2');
      if (exportTitle) exportTitle.textContent = 'Download CSV report';
    }

    els.confirmCancel.addEventListener('click', () => els.confirmDialog.close());
    els.confirmOk.addEventListener('click', () => {
      const action = pendingConfirm;
      pendingConfirm = null;
      els.confirmDialog.close();
      if (action) action();
    });
    els.confirmDialog.addEventListener('close', () => {
      pendingConfirm = null;
      document.body.classList.remove('modal-open');
    });
  }

  /* ---------- Start ---------- */

  /* ---------- Animated quote band ---------- */

  function initQuotes() {
    const bands = Array.from(document.querySelectorAll('.quote-band'));

    bands.forEach((band) => {
      const slides = Array.from(band.querySelectorAll('.quote-slide'));
      const dots = Array.from(band.querySelectorAll('.quote-dot'));
      if (slides.length < 2) return;

      let index = 0;
      let timer = null;
      let paused = false;

      function show(next) {
        index = (next + slides.length) % slides.length;
        slides.forEach((slide, i) => {
          const active = i === index;
          slide.classList.toggle('is-active', active);
          slide.setAttribute('aria-hidden', active ? 'false' : 'true');
        });
        dots.forEach((dot, i) => {
          const active = i === index;
          dot.classList.toggle('is-active', active);
          dot.setAttribute('aria-current', active ? 'true' : 'false');
        });
      }

      function start() {
        if (reduceMotionQuery.matches || timer) return;
        timer = window.setInterval(() => {
          if (!paused && !document.hidden) show(index + 1);
        }, 6500);
      }

      dots.forEach((dot, i) => {
        dot.addEventListener('click', () => {
          show(i);
          if (timer) {
            window.clearInterval(timer);
            timer = null;
            start();
          }
        });
      });

      band.addEventListener('mouseenter', () => { paused = true; });
      band.addEventListener('mouseleave', () => { paused = false; });

      show(0);
      start();
    });
  }

  async   function init() {
    bindEvents();
    initQuotes();
    if (window.matchMedia) {
      const scheme = window.matchMedia('(prefers-color-scheme: dark)');
      const onSchemeChange = (event) => {
        let saved = '';
        try {
          saved = localStorage.getItem(THEME_KEY) || '';
        } catch (error) {
          saved = '';
        }
        if (saved !== 'dark' && saved !== 'light') applyTheme(event.matches ? 'dark' : 'light', false);
      };
      if (typeof scheme.addEventListener === 'function') scheme.addEventListener('change', onSchemeChange);
    }

    if (!isRemote) {
      authScreen.hidden = true;
      appPage.hidden = false;
      try {
        const saved = localStorage.getItem(THEME_KEY) || '';
        applyTheme(saved === 'dark' ? 'dark' : 'light', false);
      } catch (error) {
        applyTheme('light', false);
      }
      classBar.hidden = true;
      setSaveStatus(storageOK ? 'local' : 'local-error');
      state = loadState();
      renderAll();
      if (!storageOK) {
        showToast('This browser is blocking local storage. Records will not be kept after you close the page.');
      }
      router.start();
      return;
    }

    const redirect = readAuthRedirect();
    if (redirect) {
      try {
        window.history.replaceState(null, '', window.location.pathname);
      } catch (error) {
        // The tokens stay out of the address bar when the browser allows it.
      }
      if (redirect.tokens) {
        if (redirect.tokens.type === 'recovery') await completePasswordRecovery(redirect.tokens);
        else await completeEmailConfirmation(redirect.tokens);
      } else if (redirect.params.type === 'recovery') {
        showAuth('signin');
        setAuthError('That reset link is old or already used. Request a new one.');
      } else {
        await completeOAuth(redirect.params);
      }
      router.start();
      return;
    }

    const stored = readStoredSession();
    if (stored) {
      session = stored;
      currentUser = stored.user;
      await enterApp();
    } else {
      const storedMember = readStoredMemberSession();
      if (storedMember) {
        memberSession = storedMember;
        await enterMemberPortal();
      } else {
        showAuth('signin');
      }
    }
    router.start();
  }

  init();
})();
