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

