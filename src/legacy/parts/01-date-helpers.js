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

