(() => {
  "use strict";

  const STORAGE_KEY = "pulse_calendar_events_v1";
  const SETTINGS_KEY = "pulse_calendar_settings_v1";
  const NOTIFIED_KEY = "pulse_calendar_notified_v1";
  const HIDDEN_AUTO_KEY = "pulse_calendar_hidden_auto_v1";
  const hiddenAuto = new Set(JSON.parse(localStorage.getItem(HIDDEN_AUTO_KEY) || "[]"));
  let pushStatus = { enabled: false };

  const CATEGORIES = [
    { id: "work", name: "Работа", color: "#3b82f6", soft: "rgba(59, 130, 246, 0.13)" },
    { id: "meeting", name: "Встречи", color: "#8b5cf6", soft: "rgba(139, 92, 246, 0.13)" },
    { id: "personal", name: "Личное", color: "#10b981", soft: "rgba(16, 185, 129, 0.13)" },
    { id: "important", name: "Важное", color: "#e11d48", soft: "rgba(225, 29, 72, 0.13)" },
    { id: "rest", name: "Отдых", color: "#f59e0b", soft: "rgba(245, 158, 11, 0.14)" },
    { id: "career", name: "Чемпионаты и стажировки", color: "#0891b2", soft: "rgba(8, 145, 178, 0.13)" },
  ];

  const WEEKDAYS_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

  const state = {
    view: "month", // month | week | agenda
    cursorDate: new Date(),
    selectedDate: new Date(),
    miniCursorDate: new Date(),
    events: [],
    activeCategories: new Set(CATEGORIES.map((c) => c.id)),
    searchQuery: "",
    settings: {
      theme: "light",
      sound: true,
    },
    notified: {},
  };

  // DOM элементы
  const el = {
    sidebar: document.getElementById("sidebar"),
    sidebarOverlay: document.getElementById("sidebarOverlay"),
    openSidebarBtn: document.getElementById("openSidebarBtn"),
    closeSidebarBtn: document.getElementById("closeSidebarBtn"),
    newEventBtn: document.getElementById("newEventBtn"),
    miniCalTitle: document.getElementById("miniCalTitle"),
    miniCalGrid: document.getElementById("miniCalGrid"),
    miniPrevBtn: document.getElementById("miniPrevBtn"),
    miniNextBtn: document.getElementById("miniNextBtn"),
    categoryFilters: document.getElementById("categoryFilters"),
    resetFiltersBtn: document.getElementById("resetFiltersBtn"),
    upcomingList: document.getElementById("upcomingList"),
    upcomingCount: document.getElementById("upcomingCount"),
    notifyDot: document.getElementById("notifyDot"),
    notifyStatusText: document.getElementById("notifyStatusText"),
    enableNotifyBtn: document.getElementById("enableNotifyBtn"),
    testNotifyBtn: document.getElementById("testNotifyBtn"),
    soundToggleBtn: document.getElementById("soundToggleBtn"),
    soundOnIcon: document.getElementById("soundOnIcon"),
    soundOffIcon: document.getElementById("soundOffIcon"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    sunIcon: document.getElementById("sunIcon"),
    moonIcon: document.getElementById("moonIcon"),
    exportIcsBtn: document.getElementById("exportIcsBtn"),
    importJsonInput: document.getElementById("importJsonInput"),
    todayBtn: document.getElementById("todayBtn"),
    prevPeriodBtn: document.getElementById("prevPeriodBtn"),
    nextPeriodBtn: document.getElementById("nextPeriodBtn"),
    currentPeriodTitle: document.getElementById("currentPeriodTitle"),
    searchInput: document.getElementById("searchInput"),
    viewTabs: document.querySelectorAll(".view-tab"),
    calendarViewContainer: document.getElementById("calendarViewContainer"),

    // Модальное окно
    modalBackdrop: document.getElementById("eventModalBackdrop"),
    modalTitle: document.getElementById("modalTitle"),
    modalCategoryDot: document.getElementById("modalCategoryDot"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    cancelModalBtn: document.getElementById("cancelModalBtn"),
    deleteEventBtn: document.getElementById("deleteEventBtn"),
    eventForm: document.getElementById("eventForm"),
    eventIdInput: document.getElementById("eventIdInput"),
    eventTitleInput: document.getElementById("eventTitleInput"),
    eventDateInput: document.getElementById("eventDateInput"),
    eventRepeatInput: document.getElementById("eventRepeatInput"),
    eventAllDayInput: document.getElementById("eventAllDayInput"),
    timeFieldsRow: document.getElementById("timeFieldsRow"),
    eventStartInput: document.getElementById("eventStartInput"),
    eventEndInput: document.getElementById("eventEndInput"),
    modalCategoryPicker: document.getElementById("modalCategoryPicker"),
    eventLocationInput: document.getElementById("eventLocationInput"),
    eventDescInput: document.getElementById("eventDescInput"),
    reminderChips: document.querySelectorAll('input[name="reminder"]'),
    toastContainer: document.getElementById("toastContainer"),
  };

  let selectedModalCategory = CATEGORIES[0].id;

  // ==================== Утилиты дат ====================
  function toISODate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseISODate(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function isSameDay(a, b) {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  function addDays(date, days) {
    const copy = new Date(date);
    copy.setDate(copy.getDate() + days);
    return copy;
  }

  function startOfWeek(date) {
    const d = new Date(date);
    const day = (d.getDay() + 6) % 7; // 0 = Пн
    d.setDate(d.getDate() - day);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function formatMonthYear(date) {
    return date.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
  }

  function formatFullDate(date) {
    return date.toLocaleDateString("ru-RU", {
      weekday: "short",
      day: "numeric",
      month: "long",
    });
  }

  function timeToMinutes(hhmm) {
    const [h, m] = (hhmm || "00:00").split(":").map(Number);
    return h * 60 + m;
  }

  function getCategory(id) {
    return CATEGORIES.find((c) => c.id === id) || CATEGORIES[0];
  }

  function generateId() {
    return "ev_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  }

  // ==================== Хранилище ====================
  function loadState() {
    try {
      const savedSettings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
      if (savedSettings) {
        state.settings = { ...state.settings, ...savedSettings };
      }

      const savedNotified = JSON.parse(localStorage.getItem(NOTIFIED_KEY) || "{}");
      state.notified = savedNotified || {};

      const rawEvents = localStorage.getItem(STORAGE_KEY);
      if (rawEvents) {
        state.events = JSON.parse(rawEvents);
      } else {
        state.events = [];
      }
      // Remove the previous manual check schedule; keep personal and automatically discovered events.
      state.events = state.events.filter(event => !event.id.startsWith("career-2027-"));
      saveEvents();
    } catch {
      state.events = [];
    }
  }

  function saveEvents() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.events));
    window.PulseBackground?.scheduleSync();
  }

  function mergeFeedEvents(events) {
    const previous = new Map(state.events.map(event => [event.id, event]));
    const incoming = events.filter(event => !hiddenAuto.has(event.id)).map(event => ({
      ...event, reminders: previous.get(event.id)?.reminders || event.reminders,
    }));
    state.events = [...state.events.filter(event => !event.managed), ...incoming];
    saveEvents();
  }

  async function refreshFeed() {
    const status = document.getElementById("monitorStatus");
    try {
      if (!window.PULSE_API_BASE) throw new Error("Сервер пока не подключён");
      const response = await fetch(`${window.PULSE_API_BASE}/api/feed`, { signal: AbortSignal.timeout(20000), cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const feed = await response.json();
      mergeFeedEvents(feed.events);
      const failed = feed.checks.filter(source => !source.ok).length;
      const checked = feed.checkedAt ? new Date(feed.checkedAt).toLocaleString("ru-RU") : "первая проверка выполняется";
      status.textContent = `Автопоиск · ${checked}${failed ? ` · недоступно источников: ${failed}` : ""}`;
      const list = document.getElementById("opportunityList");
      list.replaceChildren();
      feed.opportunities.forEach(item => {
        const card = document.createElement("article");
        card.className = "opportunity-card";
        const link = document.createElement("a");
        link.textContent = item.title; link.href = item.url; link.target = "_blank"; link.rel = "noopener noreferrer";
        card.appendChild(link);
        [item.dates.length ? item.dates.map(date => `${date.kind}: ${date.date}`).join(" · ") : "Точная дата пока не указана", item.summary, (item.signals || []).slice(0, 10).join(" · "), item.eligibility].filter(Boolean).forEach(text => {
          const paragraph = document.createElement("p"); paragraph.textContent = text; card.appendChild(paragraph);
        });
        list.appendChild(card);
      });
      if (!feed.opportunities.length) list.textContent = "Подходящих анонсов пока не найдено. Следующая проверка — автоматически.";
      const sources = document.getElementById("sourceStatus");
      sources.replaceChildren();
      feed.checks.forEach(source => {
        const paragraph = document.createElement("p"); paragraph.className = "source-status";
        paragraph.textContent = `${source.ok ? "✓" : "!"} ${source.name}: ${source.ok ? "проверено" : source.error}`;
        sources.appendChild(paragraph);
      });
      renderAll();
    } catch (error) { status.textContent = `Автопоиск: не удалось обновить данные (${error.message}). Сохранённые события доступны.`; }
  }

  function saveSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
  }

  function saveNotified() {
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify(state.notified));
  }

  function createSeedEvents() {
    const today = new Date();
    const tomorrow = addDays(today, 1);
    const inTwoDays = addDays(today, 2);

    const nextHour = new Date(today.getTime() + 60 * 60 * 1000);
    const startH = String(nextHour.getHours()).padStart(2, "0");
    const endH = String((nextHour.getHours() + 1) % 24).padStart(2, "0");

    return [
      {
        id: generateId(),
        title: "Синхронизация по проекту",
        date: toISODate(today),
        allDay: false,
        startTime: `${startH}:00`,
        endTime: `${endH}:00`,
        category: "meeting",
        location: "Google Meet",
        description: "Обсудить ключевые задачи недели, проверить макеты и распределить приоритеты.",
        reminders: [15, 5],
        repeat: "none",
      },
      {
        id: generateId(),
        title: "Фокус-блок: глубокая работа",
        date: toISODate(tomorrow),
        allDay: false,
        startTime: "10:00",
        endTime: "12:00",
        category: "work",
        location: "Домашний офис",
        description: "Отключить лишние уведомления и закрыть основную задачу без отвлечений.",
        reminders: [15],
        repeat: "none",
      },
      {
        id: generateId(),
        title: "Вечерняя пробежка",
        date: toISODate(inTwoDays),
        allDay: false,
        startTime: "19:00",
        endTime: "20:00",
        category: "personal",
        location: "Парк у набережной",
        description: "Лёгкий темп 5 км, взять наушники и воду.",
        reminders: [30],
        repeat: "weekly",
      },
    ];
  }

  // ==================== Повторы и фильтрация ====================
  function occursOnDate(event, targetDate) {
    const startDate = parseISODate(event.date);
    const target = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    if (target < startDate) return false;

    const repeat = event.repeat || "none";
    if (repeat === "none") return isSameDay(startDate, target);
    if (repeat === "daily") return true;
    if (repeat === "weekly") return startDate.getDay() === target.getDay();
    if (repeat === "monthly") return startDate.getDate() === target.getDate();
    return false;
  }

  function matchesFilters(event) {
    if (!state.activeCategories.has(event.category)) return false;
    if (state.searchQuery.trim()) {
      const q = state.searchQuery.trim().toLowerCase();
      const haystack = `${event.title} ${event.description || ""} ${event.location || ""}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  }

  function getEventsForDate(date) {
    return state.events
      .filter((ev) => matchesFilters(ev) && occursOnDate(ev, date))
      .sort((a, b) => {
        if (a.allDay && !b.allDay) return -1;
        if (!a.allDay && b.allDay) return 1;
        return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
      });
  }

  function getUpcomingOccurrences(daysAhead = 30) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const results = [];

    for (let i = 0; i <= daysAhead; i++) {
      const d = addDays(today, i);
      const iso = toISODate(d);
      const dayEvents = getEventsForDate(d);
      for (const ev of dayEvents) {
        const startDt = ev.allDay
          ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9, 0)
          : new Date(`${iso}T${ev.startTime || "09:00"}:00`);
        if (startDt >= now || (ev.allDay && isSameDay(d, today))) {
          results.push({ event: ev, date: d, isoDate: iso, startDt });
        }
      }
    }

    return results.sort((a, b) => a.startDt - b.startDt);
  }

  // ==================== Рендеринг ====================
  function renderAll() {
    applyTheme();
    renderMiniCalendar();
    renderCategoryFilters();
    renderUpcoming();
    renderMainView();
    updateNotificationStatusUI();
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.settings.theme);
    const isDark = state.settings.theme === "dark";
    el.sunIcon.classList.toggle("hidden", !isDark);
    el.moonIcon.classList.toggle("hidden", isDark);

    el.soundOnIcon.classList.toggle("hidden", !state.settings.sound);
    el.soundOffIcon.classList.toggle("hidden", state.settings.sound);
  }

  function renderMiniCalendar() {
    const year = state.miniCursorDate.getFullYear();
    const month = state.miniCursorDate.getMonth();
    el.miniCalTitle.textContent = formatMonthYear(state.miniCursorDate);

    const firstDayOfMonth = new Date(year, month, 1);
    const offset = (firstDayOfMonth.getDay() + 6) % 7;
    const gridStart = addDays(firstDayOfMonth, -offset);

    const today = new Date();
    const frag = document.createDocumentFragment();

    for (let i = 0; i < 42; i++) {
      const d = addDays(gridStart, i);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mini-day";
      btn.textContent = d.getDate();

      if (d.getMonth() !== month) btn.classList.add("other-month");
      if (isSameDay(d, today)) btn.classList.add("today");
      if (isSameDay(d, state.selectedDate)) btn.classList.add("selected");
      if (getEventsForDate(d).length > 0) btn.classList.add("has-events");

      btn.addEventListener("click", () => {
        state.selectedDate = new Date(d);
        state.cursorDate = new Date(d);
        renderAll();
      });

      frag.appendChild(btn);
    }

    el.miniCalGrid.innerHTML = "";
    el.miniCalGrid.appendChild(frag);
  }

  function renderCategoryFilters() {
    const counts = {};
    CATEGORIES.forEach((c) => (counts[c.id] = 0));
    state.events.forEach((ev) => {
      if (counts[ev.category] !== undefined) counts[ev.category]++;
    });

    const allActive = state.activeCategories.size === CATEGORIES.length;
    el.resetFiltersBtn.classList.toggle("hidden", allActive);

    el.categoryFilters.innerHTML = "";
    CATEGORIES.forEach((cat) => {
      const isSelected = state.activeCategories.has(cat.id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `category-filter-item ${isSelected ? "active" : "muted"}`;
      btn.innerHTML = `
        <span class="cat-left">
          <span class="cat-dot" style="background:${cat.color}"></span>
          <span>${cat.name}</span>
        </span>
        <span class="cat-count">${counts[cat.id]}</span>
      `;
      btn.addEventListener("click", () => {
        if (state.activeCategories.has(cat.id)) {
          if (state.activeCategories.size > 1) {
            state.activeCategories.delete(cat.id);
          } else {
            CATEGORIES.forEach((c) => state.activeCategories.add(c.id));
          }
        } else {
          state.activeCategories.add(cat.id);
        }
        renderAll();
      });
      el.categoryFilters.appendChild(btn);
    });
  }

  function formatRelativeTime(targetDt) {
    const diffMs = targetDt - new Date();
    if (diffMs <= 0) return "сейчас";
    const mins = Math.round(diffMs / 60000);
    if (mins < 60) return `через ${mins} м`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `через ${hours} ч`;
    const days = Math.round(hours / 24);
    return `через ${days} д`;
  }

  function renderUpcoming() {
    const upcoming = getUpcomingOccurrences(14);
    el.upcomingCount.textContent = upcoming.length;
    el.upcomingList.innerHTML = "";

    if (upcoming.length === 0) {
      el.upcomingList.innerHTML = `<div class="empty-mini">Нет предстоящих событий</div>`;
      return;
    }

    upcoming.slice(0, 5).forEach(({ event, date, startDt }) => {
      const cat = getCategory(event.category);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "upcoming-card";
      card.style.setProperty("--cat-color", cat.color);

      const timeLabel = event.allDay ? "Весь день" : event.startTime;
      const dateLabel = isSameDay(date, new Date())
        ? "Сегодня"
        : date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });

      card.innerHTML = `
        <div class="upcoming-top">
          <span class="upcoming-title">${escapeHtml(event.title)}</span>
          <span class="upcoming-countdown">${formatRelativeTime(startDt)}</span>
        </div>
        <div class="upcoming-meta">
          <span>${dateLabel} · ${timeLabel}</span>
          ${event.location ? `<span>· ${escapeHtml(event.location)}</span>` : ""}
        </div>
      `;
      card.addEventListener("click", () => openEditModal(event));
      el.upcomingList.appendChild(card);
    });
  }

  function renderMainView() {
    el.viewTabs.forEach((tab) => {
      const active = tab.dataset.view === state.view;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    if (state.view === "month") {
      renderMonthView();
    } else if (state.view === "week") {
      renderWeekView();
    } else {
      renderAgendaView();
    }
  }

  function renderMonthView() {
    const year = state.cursorDate.getFullYear();
    const month = state.cursorDate.getMonth();
    el.currentPeriodTitle.textContent = formatMonthYear(state.cursorDate);

    const firstDay = new Date(year, month, 1);
    const offset = (firstDay.getDay() + 6) % 7;
    const gridStart = addDays(firstDay, -offset);
    const today = new Date();

    const wrapper = document.createElement("div");
    wrapper.className = "month-view";

    const weekdaysRow = document.createElement("div");
    weekdaysRow.className = "month-weekdays";
    WEEKDAYS_SHORT.forEach((day) => {
      const d = document.createElement("div");
      d.className = "month-weekday";
      d.textContent = day;
      weekdaysRow.appendChild(d);
    });

    const grid = document.createElement("div");
    grid.className = "month-grid";

    for (let i = 0; i < 42; i++) {
      const cellDate = addDays(gridStart, i);
      const cellIso = toISODate(cellDate);
      const cell = document.createElement("div");
      cell.className = "month-cell";
      if (cellDate.getMonth() !== month) cell.classList.add("other-month");
      if (isSameDay(cellDate, today)) cell.classList.add("today");

      // Drag and Drop перенос
      cell.addEventListener("dragover", (e) => {
        e.preventDefault();
        cell.classList.add("drag-over");
      });
      cell.addEventListener("dragleave", () => cell.classList.remove("drag-over"));
      cell.addEventListener("drop", (e) => {
        e.preventDefault();
        cell.classList.remove("drag-over");
        const evId = e.dataTransfer.getData("text/plain");
        const targetEv = state.events.find((x) => x.id === evId);
        if (targetEv && targetEv.date !== cellIso) {
          targetEv.date = cellIso;
          saveEvents();
          renderAll();
          showToast("Событие перенесено", `${targetEv.title} → ${formatFullDate(cellDate)}`);
        }
      });

      const header = document.createElement("div");
      header.className = "cell-header";
      header.innerHTML = `
        <span class="cell-date-num">${cellDate.getDate()}</span>
        <span class="cell-add-hint" title="Добавить событие">+</span>
      `;
      cell.appendChild(header);

      const eventsBox = document.createElement("div");
      eventsBox.className = "cell-events";

      const dayEvents = getEventsForDate(cellDate);
      const maxVisible = 3;
      dayEvents.slice(0, maxVisible).forEach((ev) => {
        const cat = getCategory(ev.category);
        const pill = document.createElement("div");
        pill.className = "event-pill";
        pill.draggable = true;
        pill.style.setProperty("--cat-color", cat.color);
        pill.style.setProperty("--cat-soft", cat.soft);
        pill.innerHTML = `
          ${!ev.allDay ? `<span class="event-pill-time">${ev.startTime}</span>` : ""}
          <span class="event-pill-title">${escapeHtml(ev.title)}</span>
        `;
        pill.addEventListener("dragstart", (e) => {
          e.dataTransfer.setData("text/plain", ev.id);
        });
        pill.addEventListener("click", (e) => {
          e.stopPropagation();
          openEditModal(ev);
        });
        eventsBox.appendChild(pill);
      });

      if (dayEvents.length > maxVisible) {
        const more = document.createElement("div");
        more.className = "event-more";
        more.textContent = `+ ещё ${dayEvents.length - maxVisible}`;
        more.addEventListener("click", (e) => {
          e.stopPropagation();
          state.selectedDate = cellDate;
          state.cursorDate = cellDate;
          state.view = "agenda";
          renderAll();
        });
        eventsBox.appendChild(more);
      }

      cell.appendChild(eventsBox);
      cell.addEventListener("click", () => openCreateModal(cellIso));
      grid.appendChild(cell);
    }

    wrapper.appendChild(weekdaysRow);
    wrapper.appendChild(grid);
    el.calendarViewContainer.innerHTML = "";
    el.calendarViewContainer.appendChild(wrapper);
  }

  function renderWeekView() {
    const weekStart = startOfWeek(state.cursorDate);
    const weekEnd = addDays(weekStart, 6);
    el.currentPeriodTitle.textContent = `${weekStart.toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "short",
    })} — ${weekEnd.toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "short",
      year: "numeric",
    })}`;

    const today = new Date();
    const wrapper = document.createElement("div");
    wrapper.className = "week-view";

    // Заголовок дней
    const header = document.createElement("div");
    header.className = "week-header";
    header.innerHTML = `<div class="week-time-gutter"></div>`;

    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(weekStart, i);
      days.push(d);
      const dayColHead = document.createElement("div");
      dayColHead.className = `week-day-header ${isSameDay(d, today) ? "today" : ""}`;
      dayColHead.innerHTML = `
        <span class="week-day-name">${WEEKDAYS_SHORT[i]}</span>
        <span class="week-day-num">${d.getDate()}</span>
      `;
      header.appendChild(dayColHead);
    }

    // Строка "Весь день"
    const allDayRow = document.createElement("div");
    allDayRow.className = "week-allday-row";
    allDayRow.innerHTML = `<div class="week-allday-label">Весь день</div>`;

    days.forEach((d) => {
      const cell = document.createElement("div");
      cell.className = "week-allday-cell";
      getEventsForDate(d)
        .filter((ev) => ev.allDay)
        .forEach((ev) => {
          const cat = getCategory(ev.category);
          const pill = document.createElement("div");
          pill.className = "event-pill";
          pill.style.setProperty("--cat-color", cat.color);
          pill.style.setProperty("--cat-soft", cat.soft);
          pill.innerHTML = `<span class="event-pill-title">${escapeHtml(ev.title)}</span>`;
          pill.addEventListener("click", () => openEditModal(ev));
          cell.appendChild(pill);
        });
      allDayRow.appendChild(cell);
    });

    // Почасовая сетка
    const body = document.createElement("div");
    body.className = "week-body";

    const hoursCol = document.createElement("div");
    hoursCol.className = "week-hours-col";
    for (let h = 0; h < 24; h++) {
      const lbl = document.createElement("div");
      lbl.className = "week-hour-label";
      lbl.textContent = `${String(h).padStart(2, "0")}:00`;
      hoursCol.appendChild(lbl);
    }
    body.appendChild(hoursCol);

    const HOUR_HEIGHT = 54;

    days.forEach((d) => {
      const iso = toISODate(d);
      const col = document.createElement("div");
      col.className = "week-day-col";

      for (let h = 0; h < 24; h++) {
        const slot = document.createElement("div");
        slot.className = "week-hour-slot";
        slot.addEventListener("click", () => {
          const startStr = `${String(h).padStart(2, "0")}:00`;
          const endStr = `${String((h + 1) % 24).padStart(2, "0")}:00`;
          openCreateModal(iso, startStr, endStr);
        });
        col.appendChild(slot);
      }

      // События этого дня (не весь день)
      getEventsForDate(d)
        .filter((ev) => !ev.allDay)
        .forEach((ev) => {
          const startM = timeToMinutes(ev.startTime);
          let endM = timeToMinutes(ev.endTime);
          if (endM <= startM) endM = startM + 45;

          const topPx = (startM / 60) * HOUR_HEIGHT;
          const heightPx = Math.max(24, ((endM - startM) / 60) * HOUR_HEIGHT);
          const cat = getCategory(ev.category);

          const block = document.createElement("div");
          block.className = "week-event-block";
          block.style.top = `${topPx}px`;
          block.style.height = `${heightPx}px`;
          block.style.setProperty("--cat-color", cat.color);
          block.style.setProperty("--cat-soft", cat.soft);
          block.innerHTML = `
            <div class="week-event-title">${escapeHtml(ev.title)}</div>
            <div class="week-event-time">${ev.startTime} – ${ev.endTime}</div>
          `;
          block.addEventListener("click", (e) => {
            e.stopPropagation();
            openEditModal(ev);
          });
          col.appendChild(block);
        });

      // Линия текущего времени
      if (isSameDay(d, today)) {
        const nowM = today.getHours() * 60 + today.getMinutes();
        const nowLine = document.createElement("div");
        nowLine.className = "now-line";
        nowLine.style.top = `${(nowM / 60) * HOUR_HEIGHT}px`;
        col.appendChild(nowLine);
      }

      body.appendChild(col);
    });

    wrapper.appendChild(header);
    wrapper.appendChild(allDayRow);
    wrapper.appendChild(body);
    el.calendarViewContainer.innerHTML = "";
    el.calendarViewContainer.appendChild(wrapper);

    // Прокрутка к 08:00
    el.calendarViewContainer.scrollTop = 8 * HOUR_HEIGHT - 20;
  }

  function renderAgendaView() {
    el.currentPeriodTitle.textContent = "Предстоящее расписание";
    const upcoming = getUpcomingOccurrences(45);
    const container = document.createElement("div");
    container.className = "agenda-view";

    if (upcoming.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>Расписание пока свободно</h3>
          <p>Добавьте предстоящее мероприятие с описанием и напоминаниями, чтобы ничего не упустить.</p>
          <button id="emptyCreateBtn" class="primary-btn">+ Создать событие</button>
        </div>
      `;
      el.calendarViewContainer.innerHTML = "";
      el.calendarViewContainer.appendChild(container);
      document.getElementById("emptyCreateBtn")?.addEventListener("click", () => {
        openCreateModal(toISODate(state.selectedDate));
      });
      return;
    }

    const groups = new Map();
    upcoming.forEach((item) => {
      if (!groups.has(item.isoDate)) groups.set(item.isoDate, []);
      groups.get(item.isoDate).push(item);
    });

    const today = new Date();
    const tomorrow = addDays(today, 1);

    groups.forEach((items, isoDate) => {
      const dateObj = parseISODate(isoDate);
      const groupEl = document.createElement("section");
      groupEl.className = "agenda-day-group";

      let badge = "";
      if (isSameDay(dateObj, today)) badge = `<span class="agenda-day-badge">Сегодня</span>`;
      else if (isSameDay(dateObj, tomorrow)) badge = `<span class="agenda-day-badge">Завтра</span>`;

      groupEl.innerHTML = `
        <div class="agenda-day-header">
          <span class="agenda-day-date">${formatFullDate(dateObj)}</span>
          ${badge}
        </div>
      `;

      items.forEach(({ event }) => {
        const cat = getCategory(event.category);
        const card = document.createElement("div");
        card.className = "agenda-event-card";
        card.style.setProperty("--cat-color", cat.color);
        card.style.setProperty("--cat-soft", cat.soft);

        const timeText = event.allDay ? "Весь день" : `${event.startTime} – ${event.endTime}`;
        const remindersText =
          event.reminders && event.reminders.length
            ? `Напоминания: ${event.reminders.map((m) => (m === 0 ? "в начале" : `за ${m} мин`)).join(", ")}`
            : "Без напоминаний";

        card.innerHTML = `
          <div class="agenda-time">${timeText}</div>
          <div class="agenda-main">
            <div class="agenda-title">${escapeHtml(event.title)}</div>
            ${event.description ? `<div class="agenda-desc">${escapeHtml(event.description)}</div>` : ""}
            <div class="agenda-meta-row">
              ${event.location ? `<span>📍 ${escapeHtml(event.location)}</span>` : ""}
              <span>🔔 ${remindersText}</span>
            </div>
          </div>
          <div class="agenda-tag">
            <span class="cat-dot" style="background:${cat.color}"></span>
            <span>${cat.name}</span>
          </div>
        `;
        card.addEventListener("click", () => openEditModal(event));
        groupEl.appendChild(card);
      });

      container.appendChild(groupEl);
    });

    el.calendarViewContainer.innerHTML = "";
    el.calendarViewContainer.appendChild(container);
  }

  // ==================== Модальное окно ====================
  function renderCategoryPicker() {
    el.modalCategoryPicker.innerHTML = "";
    CATEGORIES.forEach((cat) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `cat-option ${selectedModalCategory === cat.id ? "selected" : ""}`;
      btn.innerHTML = `<span class="cat-dot" style="background:${cat.color}"></span><span>${cat.name}</span>`;
      btn.addEventListener("click", () => {
        selectedModalCategory = cat.id;
        el.modalCategoryDot.style.background = cat.color;
        renderCategoryPicker();
      });
      el.modalCategoryPicker.appendChild(btn);
    });
    el.modalCategoryDot.style.background = getCategory(selectedModalCategory).color;
  }

  function openCreateModal(dateIso = toISODate(state.selectedDate), startTime = null, endTime = null) {
    if (!startTime) {
      const now = new Date();
      if (dateIso === toISODate(now)) {
        const nextH = (now.getHours() + 1) % 24;
        const afterH = (nextH + 1) % 24;
        startTime = `${String(nextH).padStart(2, "0")}:00`;
        endTime = `${String(afterH).padStart(2, "0")}:00`;
      } else {
        startTime = "10:00";
        endTime = "11:00";
      }
    }
    el.modalTitle.textContent = "Новое мероприятие";
    el.deleteEventBtn.classList.add("hidden");
    el.eventIdInput.value = "";
    el.eventTitleInput.value = "";
    el.eventDateInput.value = dateIso;
    el.eventRepeatInput.value = "none";
    el.eventAllDayInput.checked = false;
    el.timeFieldsRow.classList.remove("hidden");
    el.eventStartInput.value = startTime;
    el.eventEndInput.value = endTime;
    el.eventLocationInput.value = "";
    el.eventDescInput.value = "";

    selectedModalCategory = CATEGORIES[0].id;
    renderCategoryPicker();

    el.reminderChips.forEach((cb) => {
      cb.checked = cb.value === "15";
    });

    el.modalBackdrop.classList.remove("hidden");
    setTimeout(() => el.eventTitleInput.focus(), 40);
  }

  function openEditModal(event) {
    el.modalTitle.textContent = "Редактировать мероприятие";
    el.deleteEventBtn.classList.remove("hidden");
    el.eventIdInput.value = event.id;
    el.eventTitleInput.value = event.title;
    el.eventDateInput.value = event.date;
    el.eventRepeatInput.value = event.repeat || "none";
    el.eventAllDayInput.checked = Boolean(event.allDay);
    el.timeFieldsRow.classList.toggle("hidden", Boolean(event.allDay));
    el.eventStartInput.value = event.startTime || "10:00";
    el.eventEndInput.value = event.endTime || "11:00";
    el.eventLocationInput.value = event.location || "";
    el.eventDescInput.value = event.description || "";

    selectedModalCategory = event.category || CATEGORIES[0].id;
    renderCategoryPicker();

    const activeReminders = new Set((event.reminders || []).map(String));
    el.reminderChips.forEach((cb) => {
      cb.checked = activeReminders.has(cb.value);
    });

    el.modalBackdrop.classList.remove("hidden");
  }

  function closeModal() {
    el.modalBackdrop.classList.add("hidden");
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    const title = el.eventTitleInput.value.trim();
    if (!title) return;

    const reminders = Array.from(el.reminderChips)
      .filter((cb) => cb.checked)
      .map((cb) => Number(cb.value));

    const payload = {
      ...state.events.find(event => event.id === el.eventIdInput.value),
      id: el.eventIdInput.value || generateId(),
      title,
      date: el.eventDateInput.value,
      repeat: el.eventRepeatInput.value,
      allDay: el.eventAllDayInput.checked,
      startTime: el.eventStartInput.value || "09:00",
      endTime: el.eventEndInput.value || "10:00",
      category: selectedModalCategory,
      location: el.eventLocationInput.value.trim(),
      description: el.eventDescInput.value.trim(),
      reminders,
    };

    const existingIdx = state.events.findIndex((ev) => ev.id === payload.id);
    if (existingIdx >= 0) {
      state.events[existingIdx] = payload;
      showToast("Сохранено", `Событие «${payload.title}» обновлено.`);
    } else {
      state.events.push(payload);
      showToast("Добавлено", `Событие «${payload.title}» запланировано.`);
    }

    saveEvents();
    closeModal();
    renderAll();
  }

  function handleDeleteEvent() {
    const id = el.eventIdInput.value;
    if (!id) return;
    const ev = state.events.find((x) => x.id === id);
    if (ev?.managed) {
      hiddenAuto.add(id);
      localStorage.setItem(HIDDEN_AUTO_KEY, JSON.stringify([...hiddenAuto]));
    }
    state.events = state.events.filter((x) => x.id !== id);
    saveEvents();
    closeModal();
    renderAll();
    if (ev) showToast("Удалено", `Событие «${ev.title}» удалено.`);
  }

  // ==================== Уведомления и звук ====================
  function updateNotificationStatusUI() {
    if (window.PulseBackground) {
      el.notifyDot.className = `status-dot${pushStatus.error ? " blocked" : pushStatus.enabled ? " active" : ""}`;
      el.notifyStatusText.textContent = pushStatus.error ? "Нужна проверка связи" : pushStatus.enabled ? "Фоновые уведомления включены" : "Фоновые уведомления выключены";
      el.enableNotifyBtn.classList.toggle("hidden", pushStatus.enabled && !pushStatus.error);
      document.getElementById("disablePushBtn").classList.toggle("hidden", !pushStatus.enabled);
      document.getElementById("pushHelp").textContent = pushStatus.error || (pushStatus.enabled
        ? "Вкладку можно закрыть. Сервер пришлёт напоминания и новые анонсы. Для доставки нужен доступ устройства к интернету и разрешённые уведомления."
        : "Включите фоновые уведомления. Для напоминаний расписание личных событий сохраняется на сервере. На iPhone сначала добавьте сайт на экран «Домой».");
      return;
    }
    if (!("Notification" in window)) {
      el.notifyDot.className = "status-dot blocked";
      el.notifyStatusText.textContent = "Браузер без Push";
      el.enableNotifyBtn.classList.add("hidden");
      return;
    }

    const perm = Notification.permission;
    if (perm === "granted") {
      el.notifyDot.className = "status-dot active";
      el.notifyStatusText.textContent = "Push включены";
      el.enableNotifyBtn.classList.add("hidden");
    } else if (perm === "denied") {
      el.notifyDot.className = "status-dot blocked";
      el.notifyStatusText.textContent = "Push запрещены";
      el.enableNotifyBtn.classList.add("hidden");
    } else {
      el.notifyDot.className = "status-dot";
      el.notifyStatusText.textContent = "Push выключены";
      el.enableNotifyBtn.classList.remove("hidden");
    }
  }

  async function requestNotificationPermission() {
    if (window.PulseBackground) {
      try {
        await window.PulseBackground.enable();
        showToast("Фоновые уведомления включены", "Сервер отправил тестовое уведомление. Вкладку можно закрыть.");
      } catch (error) { showToast("Не удалось включить уведомления", error.message); }
      return;
    }
    if (!("Notification" in window)) return;
    const result = await Notification.requestPermission();
    updateNotificationStatusUI();
    if (result === "granted") {
      showToast("Уведомления включены", "Вы будете получать системные напоминания.");
    }
  }

  function playChime() {
    if (!state.settings.sound) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      [523.25, 659.25].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.12);
        gain.gain.setValueAtTime(0.001, now + idx * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.12 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.12);
        osc.stop(now + idx * 0.12 + 0.36);
      });
    } catch {
      // Игнорируем ограничения автовоспроизведения
    }
  }

  function showToast(title, desc, accentColor = null) {
    const toast = document.createElement("div");
    toast.className = "toast";
    if (accentColor) toast.style.borderLeftColor = accentColor;

    toast.innerHTML = `
      <div class="toast-body">
        <div class="toast-title">${escapeHtml(title)}</div>
        ${desc ? `<div class="toast-desc">${escapeHtml(desc)}</div>` : ""}
      </div>
      <button class="icon-btn small" aria-label="Закрыть">✕</button>
    `;

    const closeBtn = toast.querySelector("button");
    closeBtn.addEventListener("click", () => toast.remove());
    el.toastContainer.appendChild(toast);

    setTimeout(() => {
      if (toast.isConnected) toast.remove();
    }, 6500);
  }

  function fireReminder(event, minsBefore, occIso) {
    const cat = getCategory(event.category);
    const whenText = minsBefore === 0 ? "Начинается прямо сейчас" : `Начало через ${minsBefore} мин (${event.startTime})`;
    const body = event.location ? `${whenText} · ${event.location}` : whenText;

    playChime();
    showToast(`🔔 ${event.title}`, body, cat.color);

    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(event.title, {
        body: event.description ? `${body}\n${event.description}` : body,
        tag: `${event.id}_${occIso}_${minsBefore}`,
      });
    }
  }

  function checkReminders() {
    if (window.PulseBackground?.isEnabled()) return; // Server is the only sender for subscribed devices.
    const now = new Date();
    const maxReminder = Math.max(0, ...state.events.flatMap(event => event.reminders || []));
    const checkDates = Array.from({ length: Math.min(32, Math.ceil(maxReminder / 1440)) + 1 }, (_, index) => toISODate(addDays(now, index)));

    checkDates.forEach((iso) => {
      const dateObj = parseISODate(iso);
      state.events.forEach((ev) => {
        if (!occursOnDate(ev, dateObj)) return;
        if (!ev.reminders || ev.reminders.length === 0) return;

        const startDt = new Date(`${iso}T${ev.allDay ? "09:00" : ev.startTime || "09:00"}:00${ev.timeZone === "Europe/Moscow" ? "+03:00" : ""}`);

        ev.reminders.forEach((mins) => {
          const triggerAt = new Date(startDt.getTime() - mins * 60000);
          const diffMs = now - triggerAt;
          const key = `${ev.id}_${iso}_${mins}`;

          if (diffMs >= 0 && diffMs < 90000 && !state.notified[key]) {
            state.notified[key] = Date.now();
            saveNotified();
            fireReminder(ev, mins, iso);
          }
        });
      });
    });
  }

  // ==================== Экспорт / Импорт ====================
  function exportToICS() {
    const blob = new Blob([window.PulseICS.build(state.events)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pulse-schedule-${toISODate(new Date())}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Экспорт готов", "Файл .ics сохранён на устройство.");
  }

  function importFromJSON(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed)) {
          state.events = parsed;
          saveEvents();
          renderAll();
          showToast("Импорт выполнен", `Загружено событий: ${parsed.length}`);
        }
      } catch {
        showToast("Ошибка импорта", "Некорректный JSON-файл.");
      }
    };
    reader.readAsText(file);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ==================== События интерфейса ====================
  function bindEvents() {
    el.openSidebarBtn.addEventListener("click", () => {
      el.sidebar.classList.add("open");
      el.sidebarOverlay.classList.add("open");
    });

    const closeSidebar = () => {
      el.sidebar.classList.remove("open");
      el.sidebarOverlay.classList.remove("open");
    };
    el.closeSidebarBtn.addEventListener("click", closeSidebar);
    el.sidebarOverlay.addEventListener("click", closeSidebar);

    el.newEventBtn.addEventListener("click", () => openCreateModal());
    el.closeModalBtn.addEventListener("click", closeModal);
    el.cancelModalBtn.addEventListener("click", closeModal);
    el.modalBackdrop.addEventListener("click", (e) => {
      if (e.target === el.modalBackdrop) closeModal();
    });

    el.eventAllDayInput.addEventListener("change", () => {
      el.timeFieldsRow.classList.toggle("hidden", el.eventAllDayInput.checked);
    });

    el.eventForm.addEventListener("submit", handleFormSubmit);
    el.deleteEventBtn.addEventListener("click", handleDeleteEvent);

    el.todayBtn.addEventListener("click", () => {
      const now = new Date();
      state.cursorDate = now;
      state.selectedDate = now;
      state.miniCursorDate = now;
      renderAll();
    });

    el.prevPeriodBtn.addEventListener("click", () => {
      if (state.view === "month") {
        state.cursorDate = new Date(state.cursorDate.getFullYear(), state.cursorDate.getMonth() - 1, 1);
      } else {
        state.cursorDate = addDays(state.cursorDate, -7);
      }
      renderMainView();
    });

    el.nextPeriodBtn.addEventListener("click", () => {
      if (state.view === "month") {
        state.cursorDate = new Date(state.cursorDate.getFullYear(), state.cursorDate.getMonth() + 1, 1);
      } else {
        state.cursorDate = addDays(state.cursorDate, 7);
      }
      renderMainView();
    });

    el.miniPrevBtn.addEventListener("click", () => {
      state.miniCursorDate = new Date(
        state.miniCursorDate.getFullYear(),
        state.miniCursorDate.getMonth() - 1,
        1
      );
      renderMiniCalendar();
    });

    el.miniNextBtn.addEventListener("click", () => {
      state.miniCursorDate = new Date(
        state.miniCursorDate.getFullYear(),
        state.miniCursorDate.getMonth() + 1,
        1
      );
      renderMiniCalendar();
    });

    el.resetFiltersBtn.addEventListener("click", () => {
      CATEGORIES.forEach((c) => state.activeCategories.add(c.id));
      renderAll();
    });

    el.searchInput.addEventListener("input", () => {
      state.searchQuery = el.searchInput.value;
      renderMainView();
      renderUpcoming();
    });

    el.viewTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        state.view = tab.dataset.view;
        renderMainView();
      });
    });

    el.enableNotifyBtn.addEventListener("click", requestNotificationPermission);
    document.getElementById("disablePushBtn").addEventListener("click", async () => {
      try { await window.PulseBackground.disable(); }
      catch (error) { showToast("Не удалось отключить уведомления", error.message); }
    });
    el.testNotifyBtn.addEventListener("click", async () => {
      if (window.PulseBackground) {
        try {
          if (!window.PulseBackground.isEnabled()) { await requestNotificationPermission(); return; }
          await window.PulseBackground.test();
          showToast("Тест отправлен сервером", "Проверьте системные уведомления.");
        } catch (error) { showToast("Ошибка теста", error.message); }
        return;
      }
      playChime();
      showToast("🔔 Тестовое уведомление", "Напоминания работают отлично и вовремя!");
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Pulse Calendar", { body: "Тестовое системное уведомление работает!" });
      }
    });

    el.soundToggleBtn.addEventListener("click", () => {
      state.settings.sound = !state.settings.sound;
      saveSettings();
      applyTheme();
      if (state.settings.sound) playChime();
    });

    el.themeToggleBtn.addEventListener("click", () => {
      state.settings.theme = state.settings.theme === "light" ? "dark" : "light";
      saveSettings();
      applyTheme();
    });

    el.exportIcsBtn.addEventListener("click", exportToICS);
    el.importJsonInput.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file) importFromJSON(file);
      e.target.value = "";
    });

    // Горячие клавиши
    document.addEventListener("keydown", (e) => {
      const tag = document.activeElement?.tagName;
      const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "Escape" && !el.modalBackdrop.classList.contains("hidden")) {
        closeModal();
      } else if (!isTyping && (e.key === "n" || e.key === "N" || e.key === "т" || e.key === "Т")) {
        e.preventDefault();
        openCreateModal();
      }
    });
  }

  // ==================== Старт ====================
  loadState();
  bindEvents();
  renderAll();
  window.PulseBackground?.init({
    getEvents: () => state.events,
    getHidden: () => [...hiddenAuto],
    onStatus: status => { pushStatus = status; updateNotificationStatusUI(); },
    onRefresh: refreshFeed,
  });
  refreshFeed();
  setInterval(refreshFeed, 5 * 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshFeed(); });
  setInterval(checkReminders, 15000);
  setInterval(renderUpcoming, 60000);
})();
