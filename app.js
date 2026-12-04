/* Расписание АК — iOS 27 Liquid Glass. Чистый JS без сборки. */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const html = document.documentElement;

  const LS = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(key);
        return v === null ? fallback : JSON.parse(v);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* приватный режим */
      }
    },
  };

  const S = {
    index: LS.get("ak.index", null),
    slug: LS.get("ak.group", null),
    schedule: null,
    selectedIso: null,
    subgroup: LS.get("ak.sub", "all"),
    theme: LS.get("ak.theme", "auto"),
    favorites: LS.get("ak.fav", []),
    noteTarget: null,
    fakeNow: null,
  };

  const notesKey = "ak.notes";
  const notes = LS.get(notesKey, {});

  // Ручной выбор через ссылку: ?theme=light&now=12:30 (удобно для проверки)
  const params = new URLSearchParams(location.search);
  if (["auto", "light", "dark"].includes(params.get("theme"))) S.theme = params.get("theme");
  S.fakeNow = /^\d{1,2}:\d{2}$/.test(params.get("now") || "")
    ? Number(params.get("now").split(":")[0]) * 60 + Number(params.get("now").split(":")[1])
    : null;

  const ICON = {
    pin: '<svg class="sf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s6.5-5.6 6.5-10.8a6.5 6.5 0 1 0-13 0c0 5.2 6.5 10.8 6.5 10.8z"/><circle cx="12" cy="9.7" r="2.2"/></svg>',
    note: '<svg class="sf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.5h8.5L19 9v10.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-13A2 2 0 0 1 6 4.5z"/><path d="M14 4.5V9h5"/><path d="M8.5 13h7"/><path d="M8.5 16.5h4.5"/></svg>',
    share: '<svg class="sf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4"/><path d="m8 8 4-4 4 4"/><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>',
    check: '<svg class="sf-icon g-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5.5 12.5 4.2 4.2L18.5 7.8"/></svg>',
    star: '<svg class="sf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.8 2.5 5.1 5.6.8-4.1 4 1 5.6-5-2.7-5 2.7 1-5.6-4.1-4 5.6-.8L12 3.8z"/></svg>',
    moon: '<svg class="sf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.2A7.5 7.5 0 0 1 9.8 4.5a7.5 7.5 0 1 0 9.7 9.7z"/></svg>',
  };

  const pad = (n) => String(n).padStart(2, "0");
  const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const nowMinutes = () => {
    if (S.fakeNow !== null) return S.fakeNow;
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  };
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function pluralPairs(n) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return `${n} пара`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} пары`;
    return `${n} пар`;
  }

  function formatDuration(mins) {
    if (mins < 60) return `${mins} мин`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h} ч ${m} мин` : `${h} ч`;
  }

  function updatedLabel(iso) {
    if (!iso) return "не обновлялось";
    const d = new Date(iso);
    const now = new Date();
    const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    if (d.toDateString() === now.toDateString()) return `Обновлено сегодня в ${time}`;
    return `Обновлено ${pad(d.getDate())}.${pad(d.getMonth() + 1)} в ${time}`;
  }

  function noteKey(lesson, iso) {
    return `${S.slug}|${iso}|${lesson.pairNumber}`;
  }

  function subgroupVisible(lesson) {
    if (S.subgroup === "all") return true;
    if (!lesson.subgroupNote) return true;
    const nums = lesson.subgroupNote.match(/(?<!\d)[12](?!\d)/g);
    if (!nums) return true;
    return nums.includes(S.subgroup);
  }

  function roomLabel(lesson) {
    const raw = (lesson.roomNumber || lesson.rawRoom || "").trim();
    if (!raw) return "";
    return /^\d/.test(raw) ? `ауд. ${raw}` : raw;
  }

  function toast(text) {
    const el = $("toast");
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => {
      el.hidden = true;
    }, 2000);
  }

  function vibrate(ms = 6) {
    if (navigator.vibrate) navigator.vibrate(ms);
  }

  // ─────────────── данные ───────────────

  async function fetchJson(url) {
    const resp = await fetch(url, { cache: "no-cache" });
    if (!resp.ok) throw new Error("HTTP " + resp.status);
    return resp.json();
  }

  async function loadIndex(force) {
    try {
      const index = await fetchJson("data/index.json" + (force ? "?t=" + Date.now() : ""));
      S.index = index;
      LS.set("ak.index", index);
    } catch (e) {
      if (!S.index) throw e;
    }
    return S.index;
  }

  async function loadSchedule(slug, force = false) {
    const cacheKey = "ak.schedule." + slug;
    try {
      const data = await fetchJson(`data/s/${slug}.json` + (force ? "?t=" + Date.now() : ""));
      S.schedule = data;
      LS.set(cacheKey, data);
    } catch (e) {
      const cached = LS.get(cacheKey, null);
      if (!cached) throw e;
      S.schedule = cached;
    }
    return S.schedule;
  }

  function defaultSlug() {
    const groups = S.index?.groups || [];
    if (S.slug && groups.some((g) => g.slug === S.slug)) return S.slug;
    const pd = groups.find((g) => g.name === "ПД-314/6");
    return pd ? pd.slug : groups[0]?.slug || null;
  }

  // ─────────────── шапка ───────────────

  function renderTopbar() {
    const group = S.schedule?.groupName || "Расписание";
    $("groupName").textContent = group;
    $("compactName").textContent = group;
    $("updatedAt").textContent = updatedLabel(S.index?.generatedAt);
  }

  // ─────────────── отрисовка ───────────────

  function currentDay() {
    const days = S.schedule?.days || [];
    return days.find((d) => d.isoDate === S.selectedIso) || days[0] || null;
  }

  function renderLive(day) {
    if (!day || day.isoDate !== todayIso()) return "";
    const now = nowMinutes();
    const visible = day.lessons.filter(subgroupVisible);

    // 1. Идущая сейчас пара
    const ongoing = visible.find((l) => l.startMinutes <= now && now < l.endMinutes);
    if (ongoing) {
      const total = ongoing.endMinutes - ongoing.startMinutes;
      const left = ongoing.endMinutes - now;
      const pct = Math.max(3, Math.min(100, Math.round(((now - ongoing.startMinutes) / total) * 100)));
      const room = roomLabel(ongoing);
      const tick = total > 10 ? Math.max(4, Math.min(96, Math.round(((total - 5) / total) * 100))) : null;

      return `
        <section class="live" aria-label="Текущая пара">
          <div class="live-top">
            <span class="live-status"><i class="live-dot"></i><span>Идёт • ${ongoing.pairNumber} пара</span></span>
            <span class="live-left">Осталось ${formatDuration(left)}</span>
          </div>
          <div class="live-subject">${esc(ongoing.subject)}</div>
          <div class="live-chips">
            <span class="live-chip time">${esc(ongoing.startTime)} – ${esc(ongoing.endTime)}</span>
            ${room ? `<span class="live-chip room">${esc(room)}</span>` : ""}
          </div>
          <div class="live-bar">
            <i style="width:${pct}%"></i>
            ${tick ? `<span class="live-tick" style="left:${tick}%"></span>` : ""}
          </div>
        </section>`;
    }

    // 2. Ближайшая пара (если начнётся через 1–30 минут)
    const upcoming = visible.find((l) => l.startMinutes > now && l.startMinutes - now <= 30);
    if (upcoming) {
      const until = upcoming.startMinutes - now;
      const room = roomLabel(upcoming);
      return `
        <section class="live upcoming" aria-label="Скоро начнётся">
          <div class="live-top">
            <span class="live-status"><i class="live-dot"></i><span>Скоро • ${upcoming.pairNumber} пара</span></span>
            <span class="live-left">Через ${until} мин</span>
          </div>
          <div class="live-subject">${esc(upcoming.subject)}</div>
          <div class="live-chips">
            <span class="live-chip time">${esc(upcoming.startTime)} – ${esc(upcoming.endTime)}</span>
            ${room ? `<span class="live-chip room">${esc(room)}</span>` : ""}
          </div>
        </section>`;
    }

    return "";
  }

  function renderWeek() {
    const days = S.schedule?.days || [];
    if (!days.length) return "";
    const chips = days
      .map((d) => {
        const isToday = d.isoDate === todayIso();
        const sel = d.isoDate === S.selectedIso;
        const letter = (d.shortDayName || "").slice(0, 2);
        const rawNum = d.dateStr
          ? d.dateStr.split(".")[0]
          : d.isoDate
          ? d.isoDate.slice(8, 10)
          : "";
        const num = rawNum ? String(parseInt(rawNum, 10)) : d.shortDayName;
        const hasLessons = d.lessons.filter(subgroupVisible).length > 0;
        return `<button type="button" class="day-chip${isToday ? " today" : ""}${sel ? " selected" : ""}" data-iso="${esc(d.isoDate)}">
          <span class="dow">${esc(letter)}</span>
          <span class="num">${esc(num)}</span>
          <span class="dot" style="visibility:${hasLessons ? "visible" : "hidden"}"></span>
        </button>`;
      })
      .join("");
    return `<div class="week-dock"><div class="week" id="week">${chips}</div></div>`;
  }

  const MONTHS_GEN = [
    "января", "февраля", "марта", "апреля", "мая", "июня",
    "июля", "августа", "сентября", "октября", "ноября", "декабря",
  ];

  // «Пятница, 4 декабря» — нативный формат iOS
  function humanDate(day) {
    const m = /^(\d{1,2})\.(\d{1,2})/.exec(day.dateStr || "");
    if (!m) return day.dateStr ? `${day.dayName}, ${day.dateStr}` : day.dayName;
    return `${day.dayName}, ${parseInt(m[1], 10)} ${MONTHS_GEN[parseInt(m[2], 10) - 1] || ""}`.trim();
  }

  function renderDayHead(day) {
    const lessons = day.lessons.filter(subgroupVisible);
    const span = lessons.length
      ? `${pluralPairs(lessons.length)} • ${lessons[0].startTime} – ${lessons[lessons.length - 1].endTime}`
      : "Выходной";
    const isToday = day.isoDate === todayIso();
    return `
      <div class="day-head">
        <div class="day-head-info">
          ${isToday ? '<div class="kicker">Сегодня</div>' : ""}
          <h1>${esc(humanDate(day))}</h1>
          <div class="sub">${esc(span)}${lessons.length ? " • тап для заметки" : ""}</div>
        </div>
        ${
          lessons.length
            ? `<button class="share-btn" id="shareDay" type="button" aria-label="Поделиться расписанием">${ICON.share}</button>`
            : ""
        }
      </div>`;
  }

  function renderLesson(lesson, day) {
    const now = nowMinutes();
    const isToday = day.isoDate === todayIso();
    const ongoing = isToday && lesson.startMinutes <= now && now < lesson.endMinutes;
    const finished = isToday && now >= lesson.endMinutes;
    const hasExam = !!(lesson.examNote && lesson.examNote.trim());
    const tone = ongoing ? "green" : hasExam ? "orange" : "";
    const room = roomLabel(lesson);
    const note = notes[noteKey(lesson, day.isoDate)];

    const chips = [];
    if (lesson.subgroupNote) chips.push(`<span class="chip">${esc(lesson.subgroupNote)}</span>`);
    if (lesson.changeBadge) chips.push(`<span class="chip blue">${esc(lesson.changeBadge)}</span>`);
    if (hasExam) chips.push(`<span class="chip orange">${esc(lesson.examNote)}</span>`);

    return `
      <button type="button" class="lesson ${tone}${finished ? " finished" : ""}" data-pair="${lesson.pairNumber}">
        <span class="lesson-time">
          <span class="start">${esc(lesson.startTime)}</span>
          <span class="end">${esc(lesson.endTime)}</span>
        </span>
        <span class="lesson-bar"></span>
        <span class="lesson-main">
          <span class="lesson-top">
            <span class="lesson-label">${ongoing ? `Сейчас • ${lesson.pairNumber} пара` : `${lesson.pairNumber} пара`}</span>
            ${room ? `<span class="lesson-room">${esc(room)}</span>` : ""}
          </span>
          <span class="lesson-subject">${esc(lesson.subject)}</span>
          ${
            note
              ? `<span class="lesson-note">${ICON.note}<span>${esc(note)}</span></span>`
              : ""
          }
          ${
            lesson.address || chips.length
              ? `<span class="lesson-meta">
                   ${lesson.address ? `<span class="lesson-addr">${ICON.pin}<span>${esc(lesson.address)}</span></span>` : ""}
                   ${chips.join("")}
                 </span>`
              : ""
          }
        </span>
      </button>`;
  }

  function renderList(day) {
    const lessons = day.lessons.filter(subgroupVisible);
    if (!lessons.length) {
      return `
        <div class="empty">
          <div class="empty-ico">${ICON.moon}</div>
          В этот день пар нет — можно выспаться
        </div>`;
    }

    // Короткие перемены (5–15 мин) внутри карточки; большие перемены (16–45) и окна (> 45) — отдельные капсулы
    const groups = [];
    let current = [];

    for (let i = 0; i < lessons.length; i++) {
      const l = lessons[i];
      if (i > 0) {
        const prev = lessons[i - 1];
        const startM = l.startMinutes ?? l.startMin;
        const prevEndM = prev.endMinutes ?? prev.endMin;
        const gap = Number.isFinite(startM) && Number.isFinite(prevEndM) ? startM - prevEndM : 0;

        if (gap >= 16) {
          groups.push({
            items: current,
            gapAfter: {
              minutes: gap,
              kind: gap > 45 ? "window" : "break",
              label: gap > 45 ? `Окно • ${formatDuration(gap)}` : `Большая перемена • ${gap} мин`,
            },
          });
          current = [{ type: "lesson", data: l }];
          continue;
        } else if (gap >= 5) {
          current.push({ type: "inline-break", minutes: gap });
        }
      }
      current.push({ type: "lesson", data: l });
    }

    if (current.length) {
      groups.push({ items: current, gapAfter: null });
    }

    let htmlOut = "";
    for (const group of groups) {
      htmlOut += `<div class="card-group">`;
      for (const item of group.items) {
        if (item.type === "inline-break") {
          htmlOut += `<div class="inline-break">Перемена • ${item.minutes} мин</div>`;
        } else {
          htmlOut += renderLesson(item.data, day);
        }
      }
      htmlOut += `</div>`;
      if (group.gapAfter) {
        htmlOut += `<div class="gap-row ${group.gapAfter.kind}"><span>${esc(group.gapAfter.label)}</span></div>`;
      }
    }

    return htmlOut;
  }

  function shareDay(day) {
    const lessons = day.lessons.filter(subgroupVisible);
    const title = humanDate(day);
    const text =
      `${S.schedule?.groupName || "Расписание"} — ${title}\n` +
      lessons
        .map((l) => `${l.startTime}–${l.endTime} ${l.subject}${roomLabel(l) ? " (" + roomLabel(l) + ")" : ""}`)
        .join("\n");
    if (navigator.share) {
      navigator.share({ title: "Расписание АК", text }).catch(() => {});
      return;
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(
        () => toast("Расписание скопировано"),
        () => toast("Не удалось скопировать")
      );
    } else {
      toast("Поделиться недоступно");
    }
  }

  function render() {
    renderTopbar();
    const day = currentDay();
    const content = $("content");
    if (!day) {
      content.innerHTML = `<div class="empty">Расписание не найдено</div>`;
      return;
    }
    content.innerHTML =
      renderLive(day) +
      renderWeek() +
      renderDayHead(day) +
      `<div class="list">${renderList(day)}</div>`;

    content.querySelectorAll(".day-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        if (chip.dataset.iso === S.selectedIso) return;
        vibrate(5);
        S.selectedIso = chip.dataset.iso;
        render();
      });
    });

    content.querySelectorAll(".lesson").forEach((row) => {
      row.addEventListener("click", () => {
        vibrate(5);
        openNote(day, Number(row.dataset.pair));
      });
    });

    const share = $("shareDay");
    if (share) {
      share.addEventListener("click", () => {
        vibrate(6);
        shareDay(day);
      });
    }

    const week = $("week");
    const sel = week ? week.querySelector(".day-chip.selected") : null;
    if (week && sel) {
      week.scrollTo({
        left: sel.offsetLeft - week.clientWidth / 2 + sel.clientWidth / 2,
        behavior: "smooth",
      });
    }
  }

  // ─────────────── группы ───────────────

  function renderGroups() {
    const q = $("groupSearch").value.trim().toLowerCase();
    const clearBtn = $("searchClear");
    if (clearBtn) clearBtn.hidden = !q;

    const groups = (S.index?.groups || [])
      .filter((g) => !q || g.name.toLowerCase().includes(q))
      .sort((a, b) => {
        const fa = S.favorites.includes(a.slug) ? 0 : 1;
        const fb = S.favorites.includes(b.slug) ? 0 : 1;
        return fa - fb || a.name.localeCompare(b.name, "ru");
      });

    if (!groups.length) {
      $("groupList").innerHTML = `<div class="group-empty">Ничего не найдено</div>`;
      return;
    }

    $("groupList").innerHTML = `<div class="group-card">${groups
      .map(
        (g) => `<div class="group-row${g.slug === S.slug ? " current" : ""}">
          <button class="g-pick" data-slug="${esc(g.slug)}" type="button">
            <span class="g-name">${esc(g.name)}</span>
            ${g.slug === S.slug ? ICON.check : ""}
          </button>
          <button class="star${S.favorites.includes(g.slug) ? " on" : ""}" data-fav="${esc(g.slug)}" type="button" aria-label="В избранное">${ICON.star}</button>
        </div>`
      )
      .join("")}</div>`;

    $("groupList").querySelectorAll("[data-fav]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        vibrate(5);
        const slug = btn.dataset.fav;
        S.favorites = S.favorites.includes(slug)
          ? S.favorites.filter((s) => s !== slug)
          : [...S.favorites, slug];
        LS.set("ak.fav", S.favorites);
        renderGroups();
      });
    });

    $("groupList").querySelectorAll(".g-pick").forEach((btn) => {
      btn.addEventListener("click", () => {
        vibrate(6);
        selectGroup(btn.dataset.slug);
      });
    });
  }

  async function selectGroup(slug) {
    if (!slug || slug === S.slug) {
      closeSheets();
      return;
    }
    S.slug = slug;
    LS.set("ak.group", slug);
    S.selectedIso = null;
    closeSheets();
    $("content").innerHTML = `<div class="loading"><div class="spinner"></div><p>Загружаю расписание…</p></div>`;
    try {
      await loadSchedule(slug);
      pickSelectedDay();
      render();
    } catch {
      showError("Не удалось загрузить расписание этой группы. Проверь интернет и попробуй ещё раз.");
    }
  }

  function pickSelectedDay() {
    const days = S.schedule?.days || [];
    const today = days.find((d) => d.isoDate === todayIso());
    S.selectedIso = today ? today.isoDate : days[0]?.isoDate || null;
  }

  function showError(message) {
    $("content").innerHTML = `
      <div class="error-card">
        <h3>Нет связи</h3>
        <p>${esc(message)}</p>
        <button class="btn-primary" id="retryBtn" type="button">Повторить</button>
      </div>`;
    $("retryBtn").addEventListener("click", () => boot(true));
  }

  // ─────────────── заметки ───────────────

  function openNote(day, pairNumber) {
    const lesson = day.lessons.find((l) => l.pairNumber === pairNumber);
    if (!lesson) return;
    S.noteTarget = { iso: day.isoDate, lesson };
    const key = noteKey(lesson, day.isoDate);
    $("noteTitle").textContent = `${pairNumber} пара`;
    $("noteSubject").textContent = `${lesson.startTime}–${lesson.endTime} • ${lesson.subject}`;
    $("noteText").value = notes[key] || "";
    $("noteDelete").hidden = !notes[key];
    openSheet("sheetNote");
    setTimeout(() => $("noteText").focus(), 320);
  }

  function saveNote() {
    if (!S.noteTarget) {
      closeSheets();
      return;
    }
    const { iso, lesson } = S.noteTarget;
    const key = noteKey(lesson, iso);
    const text = $("noteText").value.trim();
    if (text) notes[key] = text;
    else delete notes[key];
    LS.set(notesKey, notes);
    S.noteTarget = null;
    closeSheets();
    render();
  }

  function deleteNote() {
    if (!S.noteTarget) return;
    const { iso, lesson } = S.noteTarget;
    delete notes[noteKey(lesson, iso)];
    LS.set(notesKey, notes);
    S.noteTarget = null;
    closeSheets();
    render();
    toast("Заметка удалена");
  }

  // ─────────────── нижние листы ───────────────

  let openSheetId = null;

  function openSheet(id) {
    const sheet = $(id);
    if (!sheet) return;
    if (openSheetId && openSheetId !== id) hideSheet(openSheetId);
    sheet.hidden = false;
    $("backdrop").hidden = false;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        sheet.classList.add("show");
        $("backdrop").classList.add("show");
        if (id === "sheetMenu") updateSegThumbs();
      });
    });
    document.body.style.overflow = "hidden";
    openSheetId = id;
  }

  function hideSheet(id) {
    const sheet = $(id);
    if (!sheet) return;
    sheet.classList.remove("show");
    setTimeout(() => {
      if (!sheet.classList.contains("show")) sheet.hidden = true;
    }, 380);
  }

  function closeSheets() {
    if (openSheetId) hideSheet(openSheetId);
    openSheetId = null;
    $("backdrop").classList.remove("show");
    setTimeout(() => {
      if (!$("backdrop").classList.contains("show")) $("backdrop").hidden = true;
    }, 280);
    document.body.style.overflow = "";
  }

  // ─────────────── сегмент-контролы и тема ───────────────

  function positionThumb(containerId) {
    const seg = $(containerId);
    if (!seg) return;
    const thumb = seg.querySelector(".seg-thumb");
    const active = seg.querySelector("button.on");
    if (!thumb || !active) return;
    const width = active.offsetWidth;
    const left = active.offsetLeft - 3.5;
    if (width > 0) {
      thumb.style.width = `${width}px`;
      thumb.style.transform = `translateX(${left}px)`;
    }
  }

  function updateSegThumbs() {
    positionThumb("segTheme");
    positionThumb("segSub");
  }

  function syncSeg() {
    $$("#segTheme button").forEach((b) => {
      const on = b.dataset.themeVal === S.theme;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
    });
    $$("#segSub button").forEach((b) => {
      const on = b.dataset.subVal === S.subgroup;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
    });
    requestAnimationFrame(updateSegThumbs);
  }

  const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");

  function syncMetaThemeColor() {
    const meta = $("metaThemeColor");
    if (!meta) return;
    const isDark = S.theme === "dark" || (S.theme === "auto" && darkMedia.matches);
    meta.setAttribute("content", isDark ? "#05070B" : "#F2F4F8");
  }

  function applyTheme() {
    html.dataset.theme = S.theme;
    syncMetaThemeColor();
  }

  // ─────────────── свайп между днями ───────────────

  function bindSwipe() {
    let startX = 0;
    let startY = 0;
    let tracking = false;

    const content = $("content");
    content.addEventListener(
      "touchstart",
      (e) => {
        if (openSheetId || e.touches.length !== 1) return;
        if (e.target.closest(".week-dock")) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        tracking = true;
      },
      { passive: true }
    );

    content.addEventListener(
      "touchend",
      (e) => {
        if (!tracking) return;
        tracking = false;
        const touch = e.changedTouches[0];
        const dx = touch.clientX - startX;
        const dy = touch.clientY - startY;
        if (Math.abs(dx) < 58 || Math.abs(dx) < Math.abs(dy) * 1.65) return;

        const days = S.schedule?.days || [];
        if (days.length < 2) return;
        const idx = days.findIndex((d) => d.isoDate === S.selectedIso);
        if (idx === -1) return;
        const nextIdx = dx < 0 ? idx + 1 : idx - 1;
        if (nextIdx >= 0 && nextIdx < days.length) {
          vibrate(5);
          S.selectedIso = days[nextIdx].isoDate;
          render();
        }
      },
      { passive: true }
    );
  }

  // ─────────────── запуск ───────────────

  async function boot(force = false) {
    $("content").innerHTML = `<div class="loading"><div class="spinner"></div><p>Загружаю расписание…</p></div>`;
    try {
      const index = await loadIndex(force);
      if (!index?.groups?.length) throw new Error("нет групп");
      S.slug = defaultSlug();
      LS.set("ak.group", S.slug);
      await loadSchedule(S.slug, force);
      pickSelectedDay();
      render();
    } catch {
      if (S.schedule?.days?.length) {
        render();
        return;
      }
      showError("Не удалось получить расписание. Проверь подключение к интернету.");
    }
  }

  async function refresh() {
    $$(".js-refresh").forEach((b) => b.classList.add("spinning"));
    try {
      await loadIndex(true);
      await loadSchedule(S.slug, true);
      render();
      toast("Расписание обновлено");
    } catch {
      toast("Не удалось обновить");
    } finally {
      setTimeout(() => {
        $$(".js-refresh").forEach((b) => b.classList.remove("spinning"));
      }, 360);
    }
  }

  function updateCompact() {
    const visible = window.scrollY > 74;
    const compact = $("compact");
    compact.classList.toggle("visible", visible);
    compact.setAttribute("aria-hidden", String(!visible));
  }

  function openGroupPicker() {
    vibrate(6);
    $("groupSearch").value = "";
    renderGroups();
    openSheet("sheetGroups");
  }

  function bindUi() {
    $("btnGroups").addEventListener("click", openGroupPicker);
    $$(".js-groups").forEach((b) => b.addEventListener("click", openGroupPicker));

    $("groupSearch").addEventListener("input", renderGroups);
    $("searchClear").addEventListener("click", () => {
      $("groupSearch").value = "";
      renderGroups();
      $("groupSearch").focus();
    });

    $$(".js-menu").forEach((b) =>
      b.addEventListener("click", () => {
        vibrate(6);
        syncSeg();
        openSheet("sheetMenu");
      })
    );

    $$(".js-refresh").forEach((b) =>
      b.addEventListener("click", () => {
        vibrate(6);
        if (openSheetId === "sheetMenu") closeSheets();
        refresh();
      })
    );

    $("backdrop").addEventListener("click", closeSheets);

    $$("[data-close]").forEach((b) => {
      if (b.closest("#sheetNote")) {
        b.addEventListener("click", saveNote);
      } else {
        b.addEventListener("click", closeSheets);
      }
    });

    $$("#segTheme button").forEach((b) =>
      b.addEventListener("click", () => {
        vibrate(5);
        S.theme = b.dataset.themeVal;
        LS.set("ak.theme", S.theme);
        applyTheme();
        syncSeg();
      })
    );

    $$("#segSub button").forEach((b) =>
      b.addEventListener("click", () => {
        vibrate(5);
        S.subgroup = b.dataset.subVal;
        LS.set("ak.sub", S.subgroup);
        syncSeg();
        render();
      })
    );

    $("noteSave").addEventListener("click", saveNote);
    $("noteDelete").addEventListener("click", deleteNote);

    $("installClose").addEventListener("click", () => {
      $("installHint").hidden = true;
      LS.set("ak.hint", true);
    });

    window.addEventListener("scroll", updateCompact, { passive: true });
    window.addEventListener("resize", () => {
      if (openSheetId === "sheetMenu") updateSegThumbs();
    });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && openSheetId) closeSheets();
    });

    if (darkMedia.addEventListener) {
      darkMedia.addEventListener("change", syncMetaThemeColor);
    }

    bindSwipe();

    // Автообновление прогресса текущей пары каждые 30 секунд
    setInterval(() => {
      const day = currentDay();
      if (day && day.isoDate === todayIso() && !openSheetId) {
        render();
      }
    }, 30000);
  }

  function maybeShowInstallHint() {
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = window.navigator.standalone === true;
    if (isIos && !standalone && !LS.get("ak.hint", false)) {
      setTimeout(() => {
        $("installHint").hidden = false;
      }, 2400);
    }
  }

  applyTheme();
  bindUi();
  boot();
  updateCompact();
  maybeShowInstallHint();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
})();
