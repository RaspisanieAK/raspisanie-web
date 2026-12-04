/* Расписание АК — веб-версия, вид iOS. Чистый JS без сборки. */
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
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z"/></svg>',
    note: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5a2 2 0 0 1 2-2h9l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5zm10 1v5h5l-5-5zM7 13h10v1.6H7V13zm0 3.4h7V18H7v-1.6z"/></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l4.5 4.5-1.4 1.4L13 6.8V15h-2V6.8L8.9 8.9 7.5 7.5 12 3zM5 12h2v7h10v-7h2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7z"/></svg>',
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
    }, 1800);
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

  async function loadSchedule(slug) {
    const cacheKey = "ak.schedule." + slug;
    try {
      const data = await fetchJson(`data/s/${slug}.json`);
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
    const ongoing = day.lessons.filter(subgroupVisible).find((l) => l.startMinutes <= now && now < l.endMinutes);
    if (!ongoing) return "";

    const total = ongoing.endMinutes - ongoing.startMinutes;
    const left = ongoing.endMinutes - now;
    const pct = Math.max(2, Math.min(100, Math.round(((now - ongoing.startMinutes) / total) * 100)));
    const room = roomLabel(ongoing);
    const tick = total > 10 ? Math.max(4, Math.min(96, Math.round(((total - 5) / total) * 100))) : null;

    return `
      <section class="live">
        <div class="live-top">
          <span class="left"><i class="live-dot"></i><span>Идёт • ${ongoing.pairNumber} пара</span></span>
          <span class="live-left">До конца: ${left} мин</span>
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
        return `<button type="button" class="day-chip${isToday ? " today" : ""}${sel ? " selected" : ""}" data-iso="${esc(d.isoDate)}">
          <span class="dow">${esc(letter)}</span>
          <span class="num">${esc(num)}</span>
          <span class="dot" style="visibility:${d.lessons.length ? "visible" : "hidden"}"></span>
        </button>`;
      })
      .join("");
    return `<div class="week" id="week">${chips}</div>`;
  }

  const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

  // «Пятница, 4 декабря» — как в iOS
  function humanDate(day) {
    const m = /^(\d{1,2})\.(\d{1,2})/.exec(day.dateStr || "");
    if (!m) return day.dateStr ? `${day.dayName}, ${day.dateStr}` : day.dayName;
    return `${day.dayName}, ${parseInt(m[1], 10)} ${MONTHS_GEN[parseInt(m[2], 10) - 1] || ""}`.trim();
  }

  function renderDayHead(day) {
    const lessons = day.lessons.filter(subgroupVisible);
    const times = lessons.length ? `${lessons[0].startTime} – ${lessons[lessons.length - 1].endTime}` : "";
    const isToday = day.isoDate === todayIso();
    return `
      <div class="day-head">
        <div>
          ${isToday ? '<div class="kicker today">Сегодня</div>' : ""}
          <h1>${esc(humanDate(day))}</h1>
          <div class="sub">${esc(times)}${times ? " • " : ""}тап по паре для заметки</div>
        </div>
        <button class="share-btn" id="shareDay" type="button" aria-label="Поделиться">${ICON.share}</button>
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
    if (lesson.changeBadge) chips.push(`<span class="chip blue">⚡ ${esc(lesson.changeBadge)}</span>`);
    if (hasExam) chips.push(`<span class="chip orange">★ ${esc(lesson.examNote)}</span>`);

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
    // Добавляем перемены между парами (5-45 минут)
    const items = (() => {
      const out = [];
      let prevEnd = null;
      for (const l of lessons) {
        if (prevEnd && l.startMin - prevEnd >= 5 && l.startMin - prevEnd <= 45) {
          const mins = l.startMin - prevEnd;
          out.push({ type: "break", minutes: mins, startMin: prevEnd, endMin: l.startMin });
        }
        out.push(l);
        prevEnd = l.endMin;
      }
      return out;
    })();
    if (!items.length) {
      return `<div class="empty">В этот день пар нет — можно выспаться</div>`;
    }

    // Группируем только уроки (игнорируя перемены) для карточек
    const blocks = [];
    let current = [];
    let gapBefore = 0;
    let inBlock = false;
    for (const item of items) {
      if (item.type === "break") {
        // Перемена — не прерывает блок, просто добавим её отдельно
        if (current.length) {
          blocks.push({ lessons: current, gapBefore, breakAfter: item });
          current = [];
          gapBefore = 0;
        } else {
          // Перемена перед первой парой
          gapBefore = item.minutes;
        }
        continue;
      }
      // Урок
      if (!inBlock) {
        inBlock = true;
      }
      current.push(item);
    }
    if (current.length) {
      blocks.push({ lessons: current, gapBefore, breakAfter: null });
    }

    let out = "";
    blocks.forEach((block) => {
      if (block.gapBefore) {
        out += `<div class="gap-row"><span>Перемена • ${block.gapBefore} мин</span></div>`;
      }
      out += `<div class="card-group">${block.lessons.map((l) => renderLesson(l, day)).join("")}</div>`;
      if (block.breakAfter) {
        out += `<div class="gap-row break"><span>Перемена • ${block.breakAfter.minutes} мин</span></div>`;
      }
    });
    return out;
  }

  function vibrate(ms = 5) {
    if (navigator.vibrate) navigator.vibrate(ms);
  }

  function shareDay(day) {
    const lessons = day.lessons.filter(subgroupVisible);
    const title = `${day.dayName}${day.dateStr ? ", " + day.dateStr : ""}`;
    const text =
      `${S.schedule?.groupName || "Расписание"} — ${title}\n` +
      lessons.map((l) => `${l.startTime}–${l.endTime} ${l.subject}${roomLabel(l) ? " (" + roomLabel(l) + ")" : ""}`).join("\n");
    if (navigator.share) {
      navigator.share({ title: "Расписание АК", text }).catch(() => {});
      return;
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => toast("Расписание скопировано"), () => toast("Не удалось скопировать"));
    } else {
      toast("Поделиться нельзя");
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
    content.innerHTML = renderLive(day) + renderWeek() + renderDayHead(day) + `<div class="list">${renderList(day)}</div>`;

    content.querySelectorAll(".day-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        S.selectedIso = chip.dataset.iso;
        render();
      });
    });
    content.querySelectorAll(".lesson").forEach((row) => {
      row.addEventListener("click", () => openNote(day, Number(row.dataset.pair)));
    });
    const share = $("shareDay");
    if (share) share.addEventListener("click", () => shareDay(day));

    const week = $("week");
    const sel = week ? week.querySelector(".day-chip.selected") : null;
    if (week && sel) {
      // Прокручиваем только полосу дней, не трогая страницу
      week.scrollTo({ left: sel.offsetLeft - week.clientWidth / 2 + sel.clientWidth / 2, behavior: "smooth" });
    }
  }

  // ─────────────── группы ───────────────

  function renderGroups() {
    const q = $("groupSearch").value.trim().toLowerCase();
    const groups = (S.index?.groups || [])
      .filter((g) => !q || g.name.toLowerCase().includes(q))
      .sort((a, b) => {
        const fa = S.favorites.includes(a.slug) ? 0 : 1;
        const fb = S.favorites.includes(b.slug) ? 0 : 1;
        return fa - fb || a.name.localeCompare(b.name, "ru");
      });

    $("groupList").innerHTML = groups
      .map(
        (g) => `<div class="group-row${g.slug === S.slug ? " current" : ""}">
          <button class="g-pick" data-slug="${esc(g.slug)}" type="button">
            <span class="g-name">${esc(g.name)}</span>
            ${g.slug === S.slug ? `<svg class="g-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 16.2 5.3 12a1 1 0 1 0-1.4 1.4l4.9 4.9a1 1 0 0 0 1.4 0L20.1 8.4A1 1 0 1 0 18.7 7z"/></svg>` : ""}
          </button>
          <button class="star${S.favorites.includes(g.slug) ? " on" : ""}" data-fav="${esc(g.slug)}" type="button" aria-label="В избранное">${S.favorites.includes(g.slug) ? "★" : "☆"}</button>
        </div>`
      )
      .join("");

    $("groupList").querySelectorAll("[data-fav]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const slug = btn.dataset.fav;
        S.favorites = S.favorites.includes(slug) ? S.favorites.filter((s) => s !== slug) : [...S.favorites, slug];
        LS.set("ak.fav", S.favorites);
        renderGroups();
      });
    });
    $("groupList").querySelectorAll(".g-pick").forEach((btn) => {
      btn.addEventListener("click", () => selectGroup(btn.dataset.slug));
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
    setTimeout(() => $("noteText").focus(), 260);
  }

  function saveNote() {
    if (!S.noteTarget) return;
    const { iso, lesson } = S.noteTarget;
    const key = noteKey(lesson, iso);
    const text = $("noteText").value.trim();
    if (text) notes[key] = text;
    else delete notes[key];
    LS.set(notesKey, notes);
    closeSheets();
    render();
  }

  function deleteNote() {
    if (!S.noteTarget) return;
    const { iso, lesson } = S.noteTarget;
    delete notes[noteKey(lesson, iso)];
    LS.set(notesKey, notes);
    closeSheets();
    render();
  }

  // ─────────────── нижние листы ───────────────

  let openSheetId = null;

  function openSheet(id) {
    const sheet = $(id);
    if (!sheet) return;
    if (openSheetId && openSheetId !== id) hideSheet(openSheetId);
    sheet.hidden = false;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        sheet.classList.add("show");
        $("backdrop").classList.add("show");
      });
    });
    $("backdrop").hidden = false;
    document.body.style.overflow = "hidden";
    openSheetId = id;
  }

  function hideSheet(id) {
    const sheet = $(id);
    if (!sheet) return;
    sheet.classList.remove("show");
    setTimeout(() => {
      sheet.hidden = true;
    }, 280);
  }

  function closeSheets() {
    if (openSheetId) hideSheet(openSheetId);
    openSheetId = null;
    $("backdrop").classList.remove("show");
    setTimeout(() => {
      $("backdrop").hidden = true;
    }, 220);
    document.body.style.overflow = "";
  }

  function syncSeg() {
    $$("#segTheme button").forEach((b) => b.classList.toggle("on", b.dataset.themeVal === S.theme));
    $$("#segSub button").forEach((b) => b.classList.toggle("on", b.dataset.subVal === S.subgroup));
  }

  function applyTheme() {
    html.dataset.theme = S.theme;
  }

  // ─────────────── запуск ───────────────

  async function boot(force = false) {
    $("content").innerHTML = `<div class="loading"><div class="spinner"></div><p>Загружаю расписание…</p></div>`;
    try {
      const index = await loadIndex(force);
      if (!index?.groups?.length) throw new Error("нет групп");
      S.slug = defaultSlug();
      LS.set("ak.group", S.slug);
      await loadSchedule(S.slug);
      pickSelectedDay();
      render();
    } catch (e) {
      if (S.schedule?.days?.length) {
        render();
        return;
      }
      showError("Не удалось получить расписание. Проверь подключение к интернету.");
    }
  }

  async function refresh() {
    $$(".js-refresh").forEach((b) => (b.style.opacity = "0.45"));
    try {
      await loadIndex(true);
      await loadSchedule(S.slug);
      render();
      toast("Расписание обновлено");
    } catch {
      toast("Не удалось обновить");
    } finally {
      $$(".js-refresh").forEach((b) => (b.style.opacity = ""));
    }
  }

  function updateCompact() {
    const visible = window.scrollY > 96;
    $("compact").classList.toggle("visible", visible);
  }

  function bindUi() {
    $("btnGroups").addEventListener("click", () => {
      vibrate(6);
      $("groupSearch").value = "";
      renderGroups();
      openSheet("sheetGroups");
    });
    $$(".js-groups").forEach((b) =>
      b.addEventListener("click", () => {
        vibrate(6);
        $("groupSearch").value = "";
        renderGroups();
        openSheet("sheetGroups");
      })
    );
    $("groupSearch").addEventListener("input", renderGroups);
    $$(".js-menu").forEach((b) =>
      b.addEventListener("click", () => {
        syncSeg();
        openSheet("sheetMenu");
      })
    );
    $$(".js-refresh").forEach((b) =>
      b.addEventListener("click", () => {
        if (openSheetId === "sheetMenu") closeSheets();
        refresh();
      })
    );
    $("backdrop").addEventListener("click", closeSheets);
    $$("[data-close]").forEach((b) => b.addEventListener("click", closeSheets));
    // «Готово» в листе заметки сохраняет текст, чтобы он не потерялся
    $$("#sheetNote [data-close]").forEach((b) => b.addEventListener("click", saveNote));

    $$("#segTheme button").forEach((b) =>
      b.addEventListener("click", () => {
        S.theme = b.dataset.themeVal;
        LS.set("ak.theme", S.theme);
        applyTheme();
        syncSeg();
      })
    );
    $$("#segSub button").forEach((b) =>
      b.addEventListener("click", () => {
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
  }

  function maybeShowInstallHint() {
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = window.navigator.standalone === true;
    if (isIos && !standalone && !LS.get("ak.hint", false)) {
      setTimeout(() => {
        $("installHint").hidden = false;
      }, 2500);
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
