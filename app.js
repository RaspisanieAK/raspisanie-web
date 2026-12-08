/* Расписание АК — iOS 27 Liquid Glass PWA (v1.1.0-beta). Чистый JS без сборки. */
(() => {
  "use strict";

  const APP_VERSION = "1.1.0-beta";
  const IS_DEV_HOST =
    location.hostname.endsWith(".workers.dev") ||
    location.hostname.endsWith(".pages.dev") ||
    location.hostname === "localhost" ||
    location.hostname === "127.0.0.1";
  const PROD_DATA_BASE = "https://raspisanieak.github.io/raspisanie-web/data/";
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
        /* приватный режим Safari */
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
    emblem: LS.get("ak.emblem", "subtle"),
    anim: LS.get("ak.anim", "normal"),
    favorites: LS.get("ak.fav", []),
    changes: {},
    isOffline: false,
    noteTarget: null,
    fakeNow: null,
    fakeDay: null,
    slideDir: 0,
  };

  const notesKey = "ak.notes";
  const notes = LS.get(notesKey, {});

  // Параметры для быстрой проверки в браузере: ?theme=dark&now=12:30&day=2026-12-04
  const params = new URLSearchParams(location.search);
  if (["auto", "light", "dark"].includes(params.get("theme"))) S.theme = params.get("theme");
  if (["off", "subtle", "bright"].includes(params.get("emblem"))) S.emblem = params.get("emblem");
  S.fakeNow = /^\d{1,2}:\d{2}$/.test(params.get("now") || "")
    ? Number(params.get("now").split(":")[0]) * 60 + Number(params.get("now").split(":")[1])
    : null;
  S.fakeDay = /^\d{4}-\d{2}-\d{2}$/.test(params.get("day") || "") ? params.get("day") : null;

  // Все SVG имеют явные width/height и fill="none", чтобы вёрстка никогда не ломалась
  const ICON = {
    pin: '<svg class="sf-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5s6.5-5.6 6.5-10.8a6.5 6.5 0 1 0-13 0c0 5.2 6.5 10.8 6.5 10.8z"/><circle cx="12" cy="9.7" r="2.2"/></svg>',
    note: '<svg class="sf-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 4.5h8.5L19 9v10.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-13A2 2 0 0 1 6 4.5z"/><path d="M14 4.5V9h5"/><path d="M8.5 13h7"/><path d="M8.5 16.5h4.5"/></svg>',
    share: '<svg class="sf-icon" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4"/><path d="m8 8 4-4 4 4"/><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>',
    check: '<svg class="sf-icon g-check" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5.5 12.5 4.2 4.2L18.5 7.8"/></svg>',
    star: '<svg class="sf-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.8 2.5 5.1 5.6.8-4.1 4 1 5.6-5-2.7-5 2.7 1-5.6-4.1-4 5.6-.8L12 3.8z"/></svg>',
    moon: '<svg class="sf-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 14.2A7.5 7.5 0 0 1 9.8 4.5a7.5 7.5 0 1 0 9.7 9.7z"/></svg>',
    clock: '<svg class="sf-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    chevRight: '<svg class="sf-icon row-chev" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 6.5 5.5 5.5-5.5 5.5"/></svg>',
    chevLeftSm: '<svg class="sf-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 6.5-5.5 5.5 5.5 5.5"/></svg>',
    chevRightSm: '<svg class="sf-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 6.5 5.5 5.5-5.5 5.5"/></svg>',
  };

  const MONTHS_GEN = [
    "января", "февраля", "марта", "апреля", "мая", "июня",
    "июля", "августа", "сентября", "октября", "ноября", "декабря",
  ];

  const pad = (n) => String(n).padStart(2, "0");

  const todayIso = () => {
    if (S.fakeDay) return S.fakeDay;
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
    const m = Math.max(0, Math.round(mins));
    if (m < 60) return `${m} мин`;
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} ч ${r} мин` : `${h} ч`;
  }

  function updatedLabel(iso) {
    if (!iso) return S.isOffline ? "Офлайн • кэш" : "не обновлялось";
    const d = new Date(iso);
    const now = new Date();
    const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const prefix = S.isOffline ? "Офлайн • " : "Обновлено ";
    if (d.toDateString() === now.toDateString()) return `${prefix}сегодня в ${time}`;
    return `${prefix}${pad(d.getDate())}.${pad(d.getMonth() + 1)} в ${time}`;
  }

  function humanDate(day) {
    const m = /^(\d{1,2})\.(\d{1,2})/.exec(day.dateStr || "");
    if (!m) return day.dateStr ? `${day.dayName}, ${day.dateStr}` : day.dayName;
    return `${day.dayName}, ${parseInt(m[1], 10)} ${MONTHS_GEN[parseInt(m[2], 10) - 1] || ""}`.trim();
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

  function lessonStartMin(l) {
    return l.startMinutes ?? l.startMin ?? 0;
  }

  function lessonEndMin(l) {
    return l.endMinutes ?? l.endMin ?? 0;
  }

  function fmtMinutes(totalMin) {
    const m = ((Math.round(totalMin) % 1440) + 1440) % 1440;
    return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  }

  // Перерыв внутри пары (5-минутка между двумя 45-минутными половинами).
  // Берёт точные поля из парсера v4; для старого JSON v3 использует правило APK (total >= 85 мин -> 45..50 мин).
  function lessonBreakInfo(l) {
    if (!l) return null;
    if (
      Number.isFinite(l.breakStartMinutes) &&
      Number.isFinite(l.breakEndMinutes) &&
      l.breakEndMinutes > l.breakStartMinutes
    ) {
      return {
        startMin: l.breakStartMinutes,
        endMin: l.breakEndMinutes,
        minutes: l.breakMinutes || (l.breakEndMinutes - l.breakStartMinutes),
        startTime: l.breakStartTime || fmtMinutes(l.breakStartMinutes),
        endTime: l.breakEndTime || fmtMinutes(l.breakEndMinutes),
        halves: Array.isArray(l.halves) ? l.halves : null,
      };
    }
    const start = lessonStartMin(l);
    const end = lessonEndMin(l);
    const total = end - start;
    if (total >= 85) {
      const bs = start + 45;
      const be = start + 50;
      return {
        startMin: bs,
        endMin: be,
        minutes: 5,
        startTime: fmtMinutes(bs),
        endTime: fmtMinutes(be),
        halves: [`${l.startTime}–${fmtMinutes(bs)}`, `${fmtMinutes(be)}–${l.endTime}`],
      };
    }
    return null;
  }

  function toast(text) {
    const el = $("toast");
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => {
      el.hidden = true;
    }, 2200);
  }

  function vibrate(ms = 6) {
    if (navigator.vibrate) navigator.vibrate(ms);
  }

  // ─────────────── определение замен (diff с предыдущей версией) ───────────────

  function lessonSig(l) {
    return [
      (l.subject || "").trim().toLowerCase(),
      (l.roomNumber || l.rawRoom || "").trim().toLowerCase(),
      l.startTime || "",
      l.endTime || "",
      (l.examNote || "").trim().toLowerCase(),
    ].join("|");
  }

  function buildLessonMap(schedule) {
    const map = {};
    for (const day of schedule?.days || []) {
      for (const l of day.lessons || []) {
        map[`${day.isoDate}|${l.pairNumber}`] = lessonSig(l);
      }
    }
    return map;
  }

  function detectScheduleChanges(slug, freshData) {
    const prevKey = "ak.prev." + slug;
    const changesKey = "ak.changes." + slug;
    const prevMap = LS.get(prevKey, null);
    const freshMap = buildLessonMap(freshData);

    // Первый раз открыли группу — запоминаем базу без ложных «Новое»
    if (!prevMap) {
      LS.set(prevKey, freshMap);
      S.changes = LS.get(changesKey, {});
      return false;
    }

    const prevKeys = Object.keys(prevMap);
    const freshKeys = Object.keys(freshMap);
    const sameCount = prevKeys.length === freshKeys.length;
    const identical = sameCount && freshKeys.every((k) => prevMap[k] === freshMap[k]);

    if (identical) {
      S.changes = LS.get(changesKey, {});
      return false;
    }

    // Если полностью сменилась неделя (ни одной общей даты), не помечаем всю неделю как замены
    const prevDates = new Set(prevKeys.map((k) => k.split("|")[0]));
    const freshDates = new Set(freshKeys.map((k) => k.split("|")[0]));
    const hasOverlap = [...freshDates].some((d) => prevDates.has(d));

    if (!hasOverlap) {
      LS.set(prevKey, freshMap);
      LS.set(changesKey, {});
      S.changes = {};
      return false;
    }

    const diff = {};
    for (const k of freshKeys) {
      if (!(k in prevMap)) {
        diff[k] = "Новое";
      } else if (prevMap[k] !== freshMap[k]) {
        diff[k] = "Замена";
      }
    }

    LS.set(prevKey, freshMap);
    LS.set(changesKey, diff);
    S.changes = diff;
    return Object.keys(diff).length > 0;
  }

  function changeBadgeFor(lesson, iso) {
    if (lesson.changeBadge) return lesson.changeBadge;
    return S.changes[`${iso}|${lesson.pairNumber}`] || "";
  }

  // ─────────────── загрузка данных ───────────────

  async function fetchJson(url) {
    const resp = await fetch(url, { cache: "no-cache" });
    if (!resp.ok) throw new Error("HTTP " + resp.status);
    return resp.json();
  }

  async function fetchDataJson(relPath, force) {
    const bust = force
      ? "?t=" + Date.now()
      : IS_DEV_HOST
      ? "?t=" + Math.floor(Date.now() / 60000)
      : "";
    if (IS_DEV_HOST) {
      try {
        return await fetchJson(PROD_DATA_BASE + relPath + bust);
      } catch {
        return await fetchJson("data/" + relPath + bust);
      }
    }
    return fetchJson("data/" + relPath + bust);
  }

  async function loadIndex(force) {
    try {
      const index = await fetchDataJson("index.json", force);
      S.index = index;
      S.isOffline = false;
      LS.set("ak.index", index);
    } catch (e) {
      S.isOffline = true;
      if (!S.index) throw e;
    }
    return S.index;
  }

  const WEEKDAY_ORDER = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"];

  function normalizeSchedule(data) {
    if (!data || !Array.isArray(data.days)) return data;
    const days = data.days;
    const dowIdx = (name) => {
      const low = String(name || "").toLowerCase();
      return WEEKDAY_ORDER.findIndex((w) => low.includes(w));
    };
    const shiftIso = (iso, delta) => {
      const d = new Date(iso + "T12:00:00Z");
      if (Number.isNaN(d.getTime())) return null;
      d.setUTCDate(d.getUTCDate() + delta);
      return {
        isoDate: d.toISOString().slice(0, 10),
        dateStr: `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}`,
      };
    };

    // Восстанавливаем пропущенные даты (например, пустая среда у 17 групп в старом JSON)
    for (let i = 0; i < days.length; i++) {
      if (days[i].isoDate && days[i].dateStr) continue;
      let anchor = -1;
      for (let dist = 1; dist < days.length; dist++) {
        if (i - dist >= 0 && days[i - dist].isoDate) { anchor = i - dist; break; }
        if (i + dist < days.length && days[i + dist].isoDate) { anchor = i + dist; break; }
      }
      if (anchor !== -1) {
        const curDow = dowIdx(days[i].dayName);
        const ancDow = dowIdx(days[anchor].dayName);
        let delta = i - anchor;
        if (curDow !== -1 && ancDow !== -1) {
          delta = curDow - ancDow;
          if (i > anchor && delta <= 0) delta += 7;
          if (i < anchor && delta >= 0) delta -= 7;
        }
        const fixed = shiftIso(days[anchor].isoDate, delta);
        if (fixed) {
          days[i].isoDate = fixed.isoDate;
          days[i].dateStr = fixed.dateStr;
        }
      }
      if (!days[i].isoDate) {
        days[i].isoDate = `day-${i}`;
      }
    }

    // Чистим мелкие артефакты парсинга на лету (Спортплощадк / а 501 и лишние перенесённые цифры времени)
    for (const day of days) {
      const lessons = day.lessons || [];
      for (let i = 0; i < lessons.length; i++) {
        const l = lessons[i];
        if (typeof l.roomNumber === "string") {
          l.roomNumber = l.roomNumber.replace(/Спортплощадк\s+а\b/gi, "Спортплощадка");
        }
        if (i > 0 && /^Спортплощадк$/i.test(lessons[i - 1].roomNumber || "") && /^а\s+(.+)$/i.test(l.roomNumber || "")) {
          lessons[i - 1].roomNumber = "Спортплощадка";
          l.roomNumber = l.roomNumber.replace(/^а\s+/i, "").trim();
        }
      }
    }
    return data;
  }

  async function loadSchedule(slug, force = false) {
    const cacheKey = "ak.schedule." + slug;
    try {
      const data = normalizeSchedule(await fetchDataJson(`s/${slug}.json`, force));
      const hasDiff = detectScheduleChanges(slug, data);
      S.schedule = data;
      S.isOffline = false;
      LS.set(cacheKey, data);
      return { data, hasDiff };
    } catch (e) {
      S.isOffline = true;
      const cached = normalizeSchedule(LS.get(cacheKey, null));
      if (!cached) throw e;
      S.schedule = cached;
      S.changes = LS.get("ak.changes." + slug, {});
      return { data: cached, hasDiff: false };
    }
  }

  function defaultSlug() {
    const groups = S.index?.groups || [];
    if (S.slug && groups.some((g) => g.slug === S.slug)) return S.slug;
    const pd = groups.find((g) => g.name === "ПД-314/6");
    return pd ? pd.slug : groups[0]?.slug || null;
  }

  // ─────────────── шапка и быстрые закладки групп ───────────────

  function renderFavStrip() {
    const strip = $("favStrip");
    if (!strip) return;
    const groups = S.index?.groups || [];
    const favItems = S.favorites
      .map((slug) => groups.find((g) => g.slug === slug))
      .filter(Boolean);

    const shouldShow =
      favItems.length >= 2 || (favItems.length === 1 && favItems[0].slug !== S.slug);

    if (!shouldShow) {
      strip.hidden = true;
      strip.innerHTML = "";
      return;
    }

    strip.hidden = false;
    strip.innerHTML = favItems
      .map(
        (g) =>
          `<button type="button" class="fav-pill${g.slug === S.slug ? " active" : ""}" data-fav-slug="${esc(g.slug)}">${esc(g.name)}</button>`
      )
      .join("");

    strip.querySelectorAll("[data-fav-slug]").forEach((btn) => {
      btn.addEventListener("click", () => {
        vibrate(5);
        selectGroup(btn.dataset.favSlug);
      });
    });
  }

  function renderTopbar() {
    const group = S.schedule?.groupName || "Расписание";
    $("groupName").textContent = group;
    $("compactName").textContent = group;
    $("updatedAt").textContent = updatedLabel(S.index?.generatedAt);
    const dot = $("statusDot");
    if (dot) dot.classList.toggle("offline", S.isOffline);
    renderFavStrip();
  }

  // ─────────────── Live-баннер (4 состояния + пятиминутка) ───────────────

  function computeLiveState() {
    const days = S.schedule?.days || [];
    if (!days.length) return { kind: "empty" };

    const today = todayIso();
    const now = nowMinutes();
    const todayObj = days.find((d) => d.isoDate === today);

    if (todayObj) {
      const visible = todayObj.lessons.filter(subgroupVisible);

      // 1. Пара идёт прямо сейчас
      const ongoingIdx = visible.findIndex((l) => lessonStartMin(l) <= now && now < lessonEndMin(l));
      if (ongoingIdx !== -1) {
        return {
          kind: "ongoing",
          day: todayObj,
          lesson: visible[ongoingIdx],
          nextLesson: visible[ongoingIdx + 1] || null,
        };
      }

      // 2. Следующая пара сегодня (до начала или во время перемены/окна)
      const upcoming = visible.find((l) => lessonStartMin(l) > now);
      if (upcoming) {
        return {
          kind: "upcoming",
          day: todayObj,
          lesson: upcoming,
          until: lessonStartMin(upcoming) - now,
        };
      }
    }

    // 3. Ближайший учебный день после сегодня
    const nextDay = days.find(
      (d) => d.isoDate > today && d.lessons.filter(subgroupVisible).length > 0
    );
    if (nextDay) {
      const vis = nextDay.lessons.filter(subgroupVisible);
      return {
        kind: "nextday",
        day: nextDay,
        firstLesson: vis[0],
        count: vis.length,
        todayFinished: Boolean(todayObj && todayObj.lessons.filter(subgroupVisible).length > 0),
      };
    }

    return { kind: "empty" };
  }

  function isTomorrow(isoDate) {
    const base = S.fakeDay ? new Date(S.fakeDay + "T12:00:00") : new Date();
    base.setDate(base.getDate() + 1);
    const tom = `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}`;
    return isoDate === tom;
  }

  function renderLive() {
    const st = computeLiveState();
    if (st.kind === "empty") return "";

    if (st.kind === "ongoing") {
      const l = st.lesson;
      const now = nowMinutes();
      const start = lessonStartMin(l);
      const end = lessonEndMin(l);
      const total = Math.max(1, end - start);
      const left = Math.max(1, end - now);
      const pct = Math.max(3, Math.min(100, Math.round(((now - start) / total) * 100)));
      const room = roomLabel(l);

      // Логика перерыва внутри пары (5-минутки) 1-в-1 как в APK (LiveBannerKt.computeState)
      const brk = lessonBreakInfo(l);
      const inFive = Boolean(brk && now >= brk.startMin && now < brk.endMin);
      const untilFive = brk && now < brk.startMin ? brk.startMin - now : 0;
      const breakLeft = inFive ? Math.max(1, brk.endMin - now) : 0;
      const inSecondHalf = Boolean(brk && now >= brk.endMin);
      const tick = brk
        ? Math.max(10, Math.min(90, Math.round((((brk.startMin + brk.minutes / 2) - start) / total) * 100)))
        : null;

      const statusLeft = inFive ? `Перерыв ${brk.minutes} мин` : `Идёт • ${l.pairNumber} пара`;
      const statusRight = inFive
        ? `Дальше через ${formatDuration(breakLeft)}`
        : `До конца: ${formatDuration(left)}`;

      const breakChip = inFive
        ? `<span class="live-chip five">Пятиминутка • ${esc(brk.startTime)}–${esc(brk.endTime)}</span>`
        : untilFive > 0
        ? `<span class="live-chip five">До 5-мин: ${formatDuration(untilFive)}</span>`
        : inSecondHalf
        ? `<span class="live-chip time">2-я половина</span>`
        : "";

      const footLeft = st.nextLesson
        ? `Далее: ${st.nextLesson.subject}`
        : "Последняя пара на сегодня";
      const footRight = st.nextLesson
        ? `${st.nextLesson.startTime}${roomLabel(st.nextLesson) ? " • " + roomLabel(st.nextLesson) : ""}`
        : "";

      const tileMain = inFive ? `${breakLeft}м` : (l.roomNumber || `${left}м`);
      const tileSub = inFive ? "пауза" : (l.roomNumber ? "ауд." : "ост.");
      return `
        <section class="live${inFive ? " in-break" : ""}" aria-label="Текущая пара">
          <div class="live-grid">
            <div class="live-body">
              <div class="live-top">
                <span class="live-status"><i class="live-dot"></i><span>${esc(statusLeft)}</span></span>
              </div>
              <div class="live-subject">${esc(l.subject)}</div>
              <div class="live-chips">
                <span class="live-chip time">${esc(l.startTime)} – ${esc(l.endTime)}</span>
                <span class="live-chip accent">${esc(statusRight)}</span>
                ${breakChip}
              </div>
            </div>
            <div class="live-tile" aria-hidden="true">
              <strong>${esc(tileMain)}</strong>
              <span>${esc(tileSub)}</span>
            </div>
          </div>
          <div class="live-bar${inFive ? " in-five" : ""}">
            <i style="width:${pct}%"></i>
            ${tick ? `<span class="live-tick" style="left:${tick}%"></span>` : ""}
          </div>
          <div class="live-foot">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(footLeft)}</span>
            ${footRight ? `<span style="flex:none">${esc(footRight)}</span>` : ""}
          </div>
        </section>`;
    }

    if (st.kind === "upcoming") {
      const l = st.lesson;
      const tileMain = l.roomNumber || l.startTime;
      const tileSub = l.roomNumber ? "ауд." : "старт";
      return `
        <section class="live upcoming is-clickable" data-jump-iso="${esc(st.day.isoDate)}" aria-label="Следующая пара">
          <div class="live-grid">
            <div class="live-body">
              <div class="live-top">
                <span class="live-status"><i class="live-dot"></i><span>Следующая • ${l.pairNumber} пара</span></span>
              </div>
              <div class="live-subject">${esc(l.subject)}</div>
              <div class="live-chips">
                <span class="live-chip room">Через ${formatDuration(st.until)}</span>
                <span class="live-chip time">${esc(l.startTime)} – ${esc(l.endTime)}</span>
              </div>
            </div>
            <div class="live-tile" aria-hidden="true">
              <strong>${esc(tileMain)}</strong>
              <span>${esc(tileSub)}</span>
            </div>
          </div>
        </section>`;
    }

    if (st.kind === "nextday") {
      const d = st.day;
      const l = st.firstLesson;
      const room = roomLabel(l);
      const badge = isTomorrow(d.isoDate) ? `Завтра • ${d.shortDayName}` : `${d.shortDayName}, ${d.dateStr || ""}`.trim();
      const statusText = st.todayFinished ? "На сегодня всё" : "Ближайший день";
      const pairsWord = pluralPairs(st.count).replace(/^\d+\s*/, "");
      return `
        <section class="live nextday is-clickable" data-jump-iso="${esc(d.isoDate)}" aria-label="Ближайший учебный день">
          <div class="live-grid">
            <div class="live-body">
              <div class="live-top">
                <span class="live-status"><i class="live-dot"></i><span>${esc(statusText)}</span></span>
                <span class="live-left">${esc(badge)}</span>
              </div>
              <div class="live-subject">${esc(l.subject)}</div>
              <div class="live-chips">
                <span class="live-chip time">К ${esc(l.startTime)}</span>
                ${room ? `<span class="live-chip room">${esc(room)}</span>` : ""}
              </div>
            </div>
            <div class="live-tile" aria-hidden="true">
              <strong>${esc(st.count)}</strong>
              <span>${esc(pairsWord)}</span>
            </div>
          </div>
        </section>`;
    }

    return "";
  }

  // ─────────────── неделя, заголовок дня, пары, перемены и окна ───────────────

  function currentDay() {
    const days = S.schedule?.days || [];
    return days.find((d) => d.isoDate === S.selectedIso) || days[0] || null;
  }

  function dayHasNotes(day) {
    if (!day || !S.slug) return false;
    const prefix = `${S.slug}|${day.isoDate}|`;
    return Object.keys(notes).some((k) => k.startsWith(prefix) && notes[k]);
  }

  function homeDayInfo() {
    const days = S.schedule?.days || [];
    if (!days.length) return null;
    const today = todayIso();
    const todayObj = days.find((d) => d.isoDate === today);
    if (todayObj) return { iso: todayObj.isoDate, label: "Сегодня", isToday: true };
    const nextObj = days.find((d) => d.isoDate > today && d.lessons.filter(subgroupVisible).length > 0);
    if (nextObj) return { iso: nextObj.isoDate, label: "Ближайший", isToday: false };
    return { iso: days[0].isoDate, label: "В начало", isToday: false };
  }

  function switchToDay(iso) {
    if (!iso || iso === S.selectedIso) return;
    const days = S.schedule?.days || [];
    const curIdx = days.findIndex((d) => d.isoDate === S.selectedIso);
    const nextIdx = days.findIndex((d) => d.isoDate === iso);
    S.slideDir = curIdx !== -1 && nextIdx !== -1 ? (nextIdx > curIdx ? 1 : -1) : 0;
    S.selectedIso = iso;
    render();
    S.slideDir = 0;
  }

  function renderWeek() {
    const days = S.schedule?.days || [];
    if (!days.length) return "";
    const today = todayIso();
    const chips = days
      .map((d) => {
        const isToday = d.isoDate === today;
        const sel = d.isoDate === S.selectedIso;
        const letter = (d.shortDayName || "").slice(0, 2);
        const rawNum = d.dateStr
          ? d.dateStr.split(".")[0]
          : d.isoDate
          ? d.isoDate.slice(8, 10)
          : "";
        const num = rawNum ? String(parseInt(rawNum, 10)) : d.shortDayName;
        const hasLessons = d.lessons.filter(subgroupVisible).length > 0;
        const hasNote = dayHasNotes(d);
        return `<button type="button" class="day-chip${isToday ? " today" : ""}${sel ? " selected" : ""}" data-iso="${esc(d.isoDate)}">
          <span class="dow">${esc(letter)}</span>
          <span class="num">${esc(num)}</span>
          <span class="day-dots" aria-hidden="true">
            ${hasLessons ? '<span class="dot"></span>' : ""}
            ${hasNote ? '<span class="dot note-dot"></span>' : ""}
          </span>
        </button>`;
      })
      .join("");
    return `<div class="week-dock"><div class="week" id="week">${chips}</div></div>`;
  }

  function renderDayHead(day) {
    const lessons = day.lessons.filter(subgroupVisible);
    const isToday = day.isoDate === todayIso();
    const home = homeDayInfo();
    const showHomeBtn = Boolean(home && home.iso !== day.isoDate);
    let todayBtnHtml = "";
    if (showHomeBtn) {
      const days = S.schedule?.days || [];
      const curIdx = days.findIndex((d) => d.isoDate === day.isoDate);
      const homeIdx = days.findIndex((d) => d.isoDate === home.iso);
      const isBack = homeIdx !== -1 && curIdx !== -1 ? homeIdx < curIdx : home.iso < day.isoDate;
      todayBtnHtml = `<button class="today-pill${home.isToday ? " is-today" : ""}" id="jumpToday" type="button" data-jump-iso="${esc(home.iso)}" aria-label="Перейти: ${esc(home.label)}">${isBack ? ICON.chevLeftSm : ""}<span>${esc(home.label)}</span>${!isBack ? ICON.chevRightSm : ""}</button>`;
    }
    const statsHtml = lessons.length
      ? `<div class="day-stats">
           <span class="day-stat accent">${esc(pluralPairs(lessons.length))}</span>
           <span class="day-stat">${esc(lessons[0].startTime)} – ${esc(lessons[lessons.length - 1].endTime)}</span>
         </div>`
      : `<div class="day-stats"><span class="day-stat">Выходной</span></div>`;
    return `
      <div class="day-head">
        <div class="day-head-info">
          ${isToday ? '<div class="kicker">Сегодня</div>' : ""}
          <h1>${esc(humanDate(day))}</h1>
          ${statsHtml}
        </div>
        ${
          showHomeBtn || lessons.length
            ? `<div class="day-actions">
                 ${todayBtnHtml}
                 ${lessons.length ? `<button class="share-btn" id="shareDay" type="button" aria-label="Поделиться расписанием">${ICON.share}</button>` : ""}
               </div>`
            : ""
        }
      </div>`;
  }

  function renderLesson(lesson, day) {
    const now = nowMinutes();
    const isToday = day.isoDate === todayIso();
    const ongoing = isToday && lessonStartMin(lesson) <= now && now < lessonEndMin(lesson);
    const finished = isToday && now >= lessonEndMin(lesson);
    const brk = lessonBreakInfo(lesson);
    const inBreakNow = Boolean(ongoing && brk && now >= brk.startMin && now < brk.endMin);
    const hasExam = !!(lesson.examNote && lesson.examNote.trim());
    const badge = changeBadgeFor(lesson, day.isoDate);
    const tone = inBreakNow ? "orange" : ongoing ? "green" : hasExam ? "orange" : badge ? "indigo" : "";
    const room = roomLabel(lesson);
    const note = notes[noteKey(lesson, day.isoDate)];

    const chips = [];
    if (brk) chips.push(`<span class="chip break-chip">Перерыв ${esc(brk.startTime)}–${esc(brk.endTime)}</span>`);
    if (lesson.subgroupNote) chips.push(`<span class="chip">${esc(lesson.subgroupNote)}</span>`);
    if (badge) chips.push(`<span class="chip indigo">${esc(badge)}</span>`);
    if (hasExam) chips.push(`<span class="chip orange">${esc(lesson.examNote)}</span>`);

    const topLabel = inBreakNow
      ? `Перерыв ${brk.minutes} мин • ${lesson.pairNumber} пара`
      : ongoing
      ? `Сейчас • ${lesson.pairNumber} пара`
      : `${lesson.pairNumber} пара`;

    return `
      <button type="button" class="lesson ${tone}${ongoing ? " is-ongoing" : ""}${inBreakNow ? " is-in-break" : ""}${finished ? " finished" : ""}" data-pair="${lesson.pairNumber}">
        <span class="lesson-time">
          <span class="start">${esc(lesson.startTime)}</span>
          <span class="end">${esc(lesson.endTime)}</span>
        </span>
        <span class="lesson-bar"></span>
        <span class="lesson-main">
          <span class="lesson-top">
            <span class="lesson-label${inBreakNow ? " in-break" : ""}">${esc(topLabel)}</span>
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

    const groups = [];
    let current = [];

    for (let i = 0; i < lessons.length; i++) {
      const l = lessons[i];
      if (i > 0) {
        const prev = lessons[i - 1];
        const gap = lessonStartMin(l) - lessonEndMin(prev);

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

  // Хуки для этапов 3 и 4 (Дорога, Поделиться PNG, Бета, Онбординг)
  const EXT = {
    openShare: (day) => shareDayFallback(day),
    openBeta: () => toast(`Расписание АК • ${APP_VERSION}`),
    openOnboarding: () => toast("Онбординг будет подключён на этапе 4"),
  };

  function shareDayFallback(day) {
    const lessons = day.lessons.filter(subgroupVisible);
    const text =
      `${S.schedule?.groupName || "Расписание"} — ${humanDate(day)}\n` +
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

    const slideClass = S.slideDir > 0 ? " slide-next" : S.slideDir < 0 ? " slide-prev" : "";
    content.innerHTML =
      renderLive() +
      renderWeek() +
      `<div class="day-view${slideClass}">${renderDayHead(day)}<div class="list">${renderList(day)}</div></div>`;

    // Клик по Live-карточке или кнопке «Сегодня»
    content.querySelectorAll("[data-jump-iso]").forEach((el) => {
      el.addEventListener("click", () => {
        const iso = el.dataset.jumpIso;
        if (iso && iso !== S.selectedIso) {
          vibrate(5);
          switchToDay(iso);
        }
      });
    });

    // Клик по дням недели
    content.querySelectorAll(".day-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        if (chip.dataset.iso === S.selectedIso) return;
        vibrate(5);
        switchToDay(chip.dataset.iso);
      });
    });

    // Клик по паре -> заметка
    content.querySelectorAll(".lesson").forEach((row) => {
      row.addEventListener("click", () => {
        vibrate(5);
        openNote(day, Number(row.dataset.pair));
      });
    });

    // Клик «Поделиться»
    const share = $("shareDay");
    if (share) {
      share.addEventListener("click", () => {
        vibrate(6);
        EXT.openShare(day);
      });
    }

    // Мягкая прокрутка полосы дней к выбранному дню
    const week = $("week");
    const sel = week ? week.querySelector(".day-chip.selected") : null;
    if (week && sel) {
      week.scrollTo({
        left: sel.offsetLeft - week.clientWidth / 2 + sel.clientWidth / 2,
        behavior: "smooth",
      });
    }
    syncBottomDock(day);
  }

  function syncBottomDock(day) {
    const btnToday = $("dockToday");
    const lblToday = $("dockTodayLabel");
    const btnShare = $("dockShare");
    const home = homeDayInfo();
    if (btnToday && lblToday && home) {
      const atHome = Boolean(day && day.isoDate === home.iso);
      lblToday.textContent = home.label;
      btnToday.classList.toggle("active", atHome);
      btnToday.classList.toggle("is-away", !atHome);
    }
    if (btnShare) {
      const hasLessons = Boolean(day && day.lessons.filter(subgroupVisible).length > 0);
      btnShare.disabled = !hasLessons;
    }
  }

  // ─────────────── группы и закладки ───────────────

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
          <button class="star${S.favorites.includes(g.slug) ? " on" : ""}" data-fav="${esc(g.slug)}" type="button" aria-label="В закладки">${ICON.star}</button>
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
        renderFavStrip();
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
    const today = todayIso();
    const todayObj = days.find((d) => d.isoDate === today);
    if (todayObj) {
      S.selectedIso = todayObj.isoDate;
      return;
    }
    const nextObj = days.find((d) => d.isoDate > today && d.lessons.length > 0);
    S.selectedIso = nextObj ? nextObj.isoDate : days[0]?.isoDate || null;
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
    const existed = Boolean(notes[key]);
    if (text) notes[key] = text;
    else delete notes[key];
    LS.set(notesKey, notes);
    S.noteTarget = null;
    closeSheets();
    render();
    if (text) toast("Заметка сохранена");
    else if (existed) toast("Заметка удалена");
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
        if (id === "sheetMenu") updateAllSegThumbs();
      });
    });
    document.body.style.overflow = "hidden";
    document.body.classList.add("sheet-open");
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
    document.body.classList.remove("sheet-open");
  }

  // ─────────────── сегмент-контролы, тема, герб и анимации ───────────────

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

  function updateAllSegThumbs() {
    ["segTheme", "segSub", "segEmblem", "segAnim"].forEach(positionThumb);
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
    $$("#segEmblem button").forEach((b) => {
      const on = b.dataset.emblemVal === S.emblem;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
    });
    $$("#segAnim button").forEach((b) => {
      const on = b.dataset.animVal === S.anim;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
    });
    requestAnimationFrame(updateAllSegThumbs);
  }

  const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");

  function isDarkActive() {
    return S.theme === "dark" || (S.theme === "auto" && darkMedia.matches);
  }

  function syncMetaThemeColor() {
    const meta = $("metaThemeColor");
    if (!meta) return;
    meta.setAttribute("content", isDarkActive() ? "#05070B" : "#F2F4F8");
  }

  function applyAppearance() {
    html.dataset.theme = S.theme;
    html.dataset.emblem = S.emblem;
    html.dataset.anim = S.anim;
    syncMetaThemeColor();
  }

  // ─────────────── оригинал PDF ───────────────

  function openOriginalPdf() {
    const url = S.schedule?.sourceUrl;
    if (!url) {
      toast("Ссылка на PDF для этой группы не найдена");
      return;
    }
    window.open(url, "_blank", "noopener");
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
          switchToDay(days[nextIdx].isoDate);
        }
      },
      { passive: true }
    );
  }

  // ─────────────── запуск и обновление ───────────────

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
      if (S.isOffline) toast("Нет сети — открыта сохранённая копия");
      if (!force && !LS.get("ak.onboarded", false)) {
        setTimeout(() => {
          if (!openSheetId) EXT.openOnboarding(true);
        }, 420);
      }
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
      const res = await loadSchedule(S.slug, true);
      render();
      if (res?.hasDiff) {
        toast("Расписание обновилось — изменения подсвечены");
      } else {
        toast("Расписание актуально");
      }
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

    const dockToday = $("dockToday");
    if (dockToday) {
      dockToday.addEventListener("click", () => {
        vibrate(5);
        const home = homeDayInfo();
        if (home && home.iso !== S.selectedIso) {
          switchToDay(home.iso);
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }
    const dockShare = $("dockShare");
    if (dockShare) {
      dockShare.addEventListener("click", () => {
        const d = currentDay();
        if (!d || !d.lessons.filter(subgroupVisible).length) {
          toast("В этот день пар нет");
          return;
        }
        vibrate(6);
        EXT.openShare(d);
      });
    }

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

    $("btnOpenPdf").addEventListener("click", () => {
      vibrate(6);
      closeSheets();
      openOriginalPdf();
    });

    $("btnReplayOnboarding").addEventListener("click", () => {
      vibrate(6);
      EXT.openOnboarding();
    });

    $("btnOpenBeta").addEventListener("click", () => {
      vibrate(6);
      EXT.openBeta();
    });

    $("btnBetaFooter").addEventListener("click", () => {
      vibrate(6);
      EXT.openBeta();
    });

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
        applyAppearance();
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

    $$("#segEmblem button").forEach((b) =>
      b.addEventListener("click", () => {
        vibrate(5);
        S.emblem = b.dataset.emblemVal;
        LS.set("ak.emblem", S.emblem);
        applyAppearance();
        syncSeg();
      })
    );

    $$("#segAnim button").forEach((b) =>
      b.addEventListener("click", () => {
        vibrate(5);
        S.anim = b.dataset.animVal;
        LS.set("ak.anim", S.anim);
        applyAppearance();
        syncSeg();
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
      if (openSheetId) updateAllSegThumbs();
    });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && openSheetId) closeSheets();
    });

    if (darkMedia.addEventListener) {
      darkMedia.addEventListener("change", syncMetaThemeColor);
    }

    bindSwipe();

    // Автообновление прогресса и пятиминутки каждые 30 секунд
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
    if (isIos && !standalone && !LS.get("ak.hint", false) && LS.get("ak.onboarded", false)) {
      setTimeout(() => {
        if (!openSheetId) $("installHint").hidden = false;
      }, 2800);
    }
  }


  // ─────────────── ЭТАП 4: PNG-экспорт (Canvas), Поделиться, Бета и Онбординг ───────────────

  const STAGE4_ICONS = {
    photo: '<svg class="sf-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.5"/><path d="m20.5 15.5-4.5-4.5-6.5 6.5"/></svg>',
    grid: '<svg class="sf-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M3.5 9.5h17"/><path d="M9.5 9.5v10"/></svg>',
    text: '<svg class="sf-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14"/><path d="M5 12h14"/><path d="M5 17h9"/></svg>',
    pdf: '<svg class="sf-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3.5h7.5L19 8.5v11a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-14.5A1.5 1.5 0 0 1 6.5 3.5z"/><path d="M14 3.5V8.5h5"/><path d="M8.5 13.5h7"/><path d="M8.5 17h4.5"/></svg>',
    home: '<svg class="sf-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4"/><path d="m8 8 4-4 4 4"/><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>',
    bolt: '<svg class="sf-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    spark: '<svg class="sf-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 4.5h8.5L19 9v10.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-13A2 2 0 0 1 6 4.5z"/><path d="M14 4.5V9h5"/><path d="M8.5 13h7"/></svg>',
  };

  function getCardPalette() {
    const dark = isDarkActive();
    if (dark) {
      return {
        dark: true,
        bgTop: "#080c14",
        bgBottom: "#05070b",
        orb1: "rgba(10, 132, 255, 0.24)",
        orb2: "rgba(94, 92, 230, 0.16)",
        card: "rgba(32, 35, 45, 0.88)",
        cardBorder: "rgba(255, 255, 255, 0.14)",
        cardHighlight: "rgba(255, 255, 255, 0.22)",
        text: "#f6f8fc",
        muted: "rgba(235, 240, 250, 0.58)",
        subtle: "rgba(235, 240, 250, 0.36)",
        sep: "rgba(255, 255, 255, 0.09)",
        fill: "rgba(140, 148, 168, 0.18)",
        blue: "#0a84ff",
        blueSoft: "rgba(10, 132, 255, 0.22)",
        green: "#30d158",
        greenSoft: "rgba(48, 209, 88, 0.20)",
        orange: "#ff9f0a",
        orangeSoft: "rgba(255, 159, 10, 0.20)",
        indigo: "#5e5ce6",
        indigoSoft: "rgba(94, 92, 230, 0.24)",
        red: "#ff453a",
      };
    }
    return {
      dark: false,
      bgTop: "#edf2fa",
      bgBottom: "#f5f7fb",
      orb1: "rgba(0, 122, 255, 0.14)",
      orb2: "rgba(88, 86, 214, 0.10)",
      card: "rgba(255, 255, 255, 0.88)",
      cardBorder: "rgba(15, 23, 42, 0.08)",
      cardHighlight: "rgba(255, 255, 255, 0.96)",
      text: "#0b0d12",
      muted: "rgba(24, 28, 38, 0.58)",
      subtle: "rgba(24, 28, 38, 0.38)",
      sep: "rgba(24, 28, 38, 0.09)",
      fill: "rgba(118, 124, 138, 0.12)",
      blue: "#007aff",
      blueSoft: "rgba(0, 122, 255, 0.13)",
      green: "#28c750",
      greenSoft: "rgba(40, 199, 80, 0.14)",
      orange: "#ff9500",
      orangeSoft: "rgba(255, 149, 0, 0.15)",
      indigo: "#5856d6",
      indigoSoft: "rgba(88, 86, 214, 0.14)",
      red: "#ff3b30",
    };
  }

  function loadEmblemImage() {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = "icons/emblem-ak.png";
    });
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth, maxLines = 4) {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = line + " " + words[i];
      if (ctx.measureText(test).width <= maxWidth) {
        line = test;
      } else {
        lines.push(line);
        line = words[i];
        if (lines.length === maxLines - 1) {
          // Склеиваем остаток в последнюю строку с многоточием при переполнении
          const rest = words.slice(i).join(" ");
          let clipped = rest;
          while (clipped.length > 3 && ctx.measureText(clipped + "…").width > maxWidth) {
            clipped = clipped.slice(0, -1);
          }
          lines.push(clipped === rest ? rest : clipped.trimEnd() + "…");
          return lines;
        }
      }
    }
    lines.push(line);
    return lines;
  }

  function drawCanvasBg(ctx, W, H, pal, emblemImg) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, pal.bgTop);
    grad.addColorStop(1, pal.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Световые пятна iOS Liquid Glass
    const g1 = ctx.createRadialGradient(W * 0.12, H * 0.04, 10, W * 0.12, H * 0.04, W * 0.72);
    g1.addColorStop(0, pal.orb1);
    g1.addColorStop(1, "transparent");
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, H);

    const g2 = ctx.createRadialGradient(W * 0.92, H * 0.18, 10, W * 0.92, H * 0.18, W * 0.68);
    g2.addColorStop(0, pal.orb2);
    g2.addColorStop(1, "transparent");
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, W, H);

    // Водяной знак герба АК с двойным кольцом и тонировкой в accent (как в APK EmblemWatermark)
    if (emblemImg && S.emblem !== "off") {
      ctx.save();
      ctx.globalAlpha = S.emblem === "bright" ? 0.13 : 0.065;
      const cx = W / 2;
      const cy = H / 2;
      const box = 285;
      const outerR = box * 0.48;
      const innerR = outerR - 10;

      // Внешнее градиентное кольцо
      const ringGrad = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
      ringGrad.addColorStop(0, pal.blue);
      ringGrad.addColorStop(0.5, pal.orange);
      ringGrad.addColorStop(1, pal.green);
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.strokeStyle = ringGrad;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Внутреннее тонкое кольцо (22% primary)
      ctx.save();
      ctx.globalAlpha *= 0.22;
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      ctx.strokeStyle = pal.blue;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();

      // Тонированный в primary герб (72% от 285px)
      const ew = box * 0.72;
      const eh = ew * (emblemImg.height / emblemImg.width);
      const off = document.createElement("canvas");
      off.width = Math.round(ew * 2);
      off.height = Math.round(eh * 2);
      const octx = off.getContext("2d");
      octx.drawImage(emblemImg, 0, 0, off.width, off.height);
      octx.globalCompositeOperation = "source-in";
      octx.fillStyle = pal.blue;
      octx.fillRect(0, 0, off.width, off.height);
      ctx.drawImage(off, cx - ew / 2, cy - eh / 2, ew, eh);
      ctx.restore();
    }
  }

  function drawGlassCard(ctx, x, y, w, h, r, pal) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = pal.card;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = pal.cardBorder;
    ctx.stroke();

    // Верхний блик стекла
    ctx.beginPath();
    ctx.moveTo(x + r, y + 0.75);
    ctx.lineTo(x + w - r, y + 0.75);
    ctx.strokeStyle = pal.cardHighlight;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  async function renderDayCardPng(day) {
    const pal = getCardPalette();
    const emblemImg = await loadEmblemImage();
    const lessons = day.lessons.filter(subgroupVisible);
    const W = 540;
    const SCALE = 2; // 1080px Retina
    const PAD = 24;
    const CARD_W = W - PAD * 2;
    const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif';

    // 1. Группируем пары по тем же правилам, что и на экране
    const blocks = [];
    let current = [];
    for (let i = 0; i < lessons.length; i++) {
      const l = lessons[i];
      if (i > 0) {
        const gap = lessonStartMin(l) - lessonEndMin(lessons[i - 1]);
        if (gap >= 16) {
          blocks.push({
            items: current,
            gapAfter: {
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
    if (current.length) blocks.push({ items: current, gapAfter: null });

    // 2. Измеряем высоту на временном canvas
    const mCanvas = document.createElement("canvas");
    const mCtx = mCanvas.getContext("2d");

    const MAIN_W = CARD_W - 96;
    const measuredBlocks = blocks.map((b) => {
      let blockH = 0;
      const items = b.items.map((it) => {
        if (it.type === "inline-break") {
          blockH += 26;
          return { ...it, h: 26 };
        }
        const l = it.data;
        mCtx.font = `600 17px ${FONT}`;
        const subjLines = wrapLines(mCtx, l.subject, MAIN_W, 4);
        const room = roomLabel(l);
        const note = notes[noteKey(l, day.isoDate)] || "";
        const badge = changeBadgeFor(l, day.isoDate);
        const chips = [];
        const brk = lessonBreakInfo(l);
        if (brk) chips.push({ text: `5-мин ${brk.startTime}–${brk.endTime}`, tone: "fill" });
        if (l.subgroupNote) chips.push({ text: l.subgroupNote, tone: "fill" });
        if (badge) chips.push({ text: badge, tone: "indigo" });
        if (l.examNote && l.examNote.trim()) chips.push({ text: l.examNote.trim(), tone: "orange" });

        let noteLines = [];
        if (note) {
          mCtx.font = `500 13px ${FONT}`;
          noteLines = wrapLines(mCtx, note, MAIN_W - 22, 2);
        }

        let h = 16 + 18 + subjLines.length * 22;
        if (noteLines.length) h += 10 + noteLines.length * 17 + 12;
        if (l.address || chips.length) h += 10 + 20;
        h += 14;
        blockH += h;
        return { ...it, h, subjLines, room, noteLines, chips, badge };
      });
      return { items, h: blockH, gapAfter: b.gapAfter };
    });

    const HEADER_H = 112;
    const FOOTER_H = 54;
    let bodyH = 0;
    if (!measuredBlocks.length) {
      bodyH = 120;
    } else {
      for (const b of measuredBlocks) {
        bodyH += b.h + (b.gapAfter ? 44 : 0);
      }
    }
    const H = Math.max(360, PAD + HEADER_H + bodyH + FOOTER_H + PAD);

    // 3. Рисуем финальный Retina-холст
    const canvas = document.createElement("canvas");
    canvas.width = W * SCALE;
    canvas.height = H * SCALE;
    const ctx = canvas.getContext("2d");
    ctx.scale(SCALE, SCALE);

    drawCanvasBg(ctx, W, H, pal, emblemImg);

    // Шапка карточки
    let y = PAD + 6;
    ctx.fillStyle = pal.text;
    ctx.font = `700 30px ${FONT}`;
    ctx.fillText(S.schedule?.groupName || "Расписание АК", PAD, y + 26);

    // Бейдж даты справа или под заголовком
    const isToday = day.isoDate === todayIso();
    if (isToday) {
      ctx.font = `700 11px ${FONT}`;
      const kText = "СЕГОДНЯ";
      const kw = ctx.measureText(kText).width + 18;
      roundRectPath(ctx, W - PAD - kw, y + 6, kw, 24, 12);
      ctx.fillStyle = pal.dark ? "rgba(255,69,58,0.22)" : "rgba(255,59,48,0.14)";
      ctx.fill();
      ctx.fillStyle = pal.red;
      ctx.fillText(kText, W - PAD - kw + 9, y + 22);
    }

    y += 40;
    ctx.fillStyle = pal.text;
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText(humanDate(day), PAD, y + 18);

    y += 28;
    const subInfo = lessons.length
      ? `${pluralPairs(lessons.length)}  •  ${lessons[0].startTime} – ${lessons[lessons.length - 1].endTime}${S.subgroup !== "all" ? `  •  ${S.subgroup}-я подгруппа` : ""}`
      : "Пар нет — можно выспаться";
    ctx.fillStyle = pal.muted;
    ctx.font = `500 13.5px ${FONT}`;
    ctx.fillText(subInfo, PAD, y + 14);

    y = PAD + HEADER_H;

    // Тело — карточки пар
    if (!measuredBlocks.length) {
      drawGlassCard(ctx, PAD, y, CARD_W, 110, 26, pal);
      ctx.fillStyle = pal.muted;
      ctx.font = `500 16px ${FONT}`;
      ctx.textAlign = "center";
      ctx.fillText("В этот день пар нет — отдыхаем", W / 2, y + 60);
      ctx.textAlign = "left";
      y += 120;
    } else {
      for (const b of measuredBlocks) {
        drawGlassCard(ctx, PAD, y, CARD_W, b.h, 26, pal);
        let iy = y;

        b.items.forEach((it, idx) => {
          if (it.type === "inline-break") {
            ctx.strokeStyle = pal.sep;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(PAD + 76, iy + 13);
            ctx.lineTo(PAD + 92, iy + 13);
            ctx.stroke();

            ctx.fillStyle = pal.subtle;
            ctx.font = `600 11.5px ${FONT}`;
            const bTxt = `Перемена • ${it.minutes} мин`;
            ctx.fillText(bTxt, PAD + 98, iy + 17);
            const tw = ctx.measureText(bTxt).width;

            ctx.beginPath();
            ctx.moveTo(PAD + 104 + tw, iy + 13);
            ctx.lineTo(PAD + CARD_W - 18, iy + 13);
            ctx.stroke();

            iy += it.h;
            return;
          }

          // Разделитель между подряд идущими уроками без перемены
          if (idx > 0 && b.items[idx - 1].type === "lesson") {
            ctx.strokeStyle = pal.sep;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(PAD + 76, iy + 0.5);
            ctx.lineTo(PAD + CARD_W - 16, iy + 0.5);
            ctx.stroke();
          }

          const l = it.data;
          const hasExam = Boolean(l.examNote && l.examNote.trim());
          const accentColor = hasExam ? pal.orange : it.badge ? pal.indigo : pal.blue;
          const accentSoft = hasExam ? pal.orangeSoft : it.badge ? pal.indigoSoft : pal.blueSoft;

          // Время слева
          ctx.textAlign = "right";
          ctx.fillStyle = pal.text;
          ctx.font = `600 15px ${FONT}`;
          ctx.fillText(l.startTime, PAD + 58, iy + 30);
          ctx.fillStyle = pal.muted;
          ctx.font = `500 12.5px ${FONT}`;
          ctx.fillText(l.endTime, PAD + 58, iy + 47);
          ctx.textAlign = "left";

          // Вертикальная полоска акцента
          roundRectPath(ctx, PAD + 68, iy + 16, 3.5, it.h - 32, 2);
          ctx.fillStyle = accentColor;
          ctx.fill();

          // Номер пары и капсула кабинета
          const mx = PAD + 84;
          ctx.fillStyle = pal.muted;
          ctx.font = `600 12px ${FONT}`;
          ctx.fillText(`${l.pairNumber} пара`, mx, iy + 27);

          if (it.room) {
            ctx.font = `600 12px ${FONT}`;
            const rw = ctx.measureText(it.room).width + 16;
            const rx = PAD + CARD_W - 16 - rw;
            roundRectPath(ctx, rx, iy + 13, rw, 21, 10.5);
            ctx.fillStyle = accentSoft;
            ctx.fill();
            ctx.fillStyle = accentColor;
            ctx.fillText(it.room, rx + 8, iy + 27.5);
          }

          // Предмет
          let cy = iy + 50;
          ctx.fillStyle = pal.text;
          ctx.font = `600 17px ${FONT}`;
          for (const line of it.subjLines) {
            ctx.fillText(line, mx, cy);
            cy += 22;
          }

          // Заметка к паре (если есть)
          if (it.noteLines.length) {
            const nh = it.noteLines.length * 17 + 12;
            roundRectPath(ctx, mx, cy - 10, MAIN_W, nh, 11);
            ctx.fillStyle = pal.fill;
            ctx.fill();
            ctx.fillStyle = pal.text;
            ctx.font = `500 13px ${FONT}`;
            let ny = cy + 6;
            for (const nl of it.noteLines) {
              ctx.fillText(nl, mx + 10, ny);
              ny += 17;
            }
            cy += nh + 2;
          }

          // Адрес и бейджи (экзамен, подгруппа, замена)
          if (l.address || it.chips.length) {
            let cx = mx;
            const my = cy + 6;
            if (l.address) {
              ctx.fillStyle = pal.muted;
              ctx.font = `500 12.5px ${FONT}`;
              ctx.fillText(l.address, cx, my);
              cx += ctx.measureText(l.address).width + 10;
            }
            for (const ch of it.chips) {
              ctx.font = `600 11.5px ${FONT}`;
              const cw = ctx.measureText(ch.text).width + 16;
              if (cx + cw > PAD + CARD_W - 14) break;
              roundRectPath(ctx, cx, my - 13, cw, 19, 9.5);
              ctx.fillStyle = ch.tone === "orange" ? pal.orangeSoft : ch.tone === "indigo" ? pal.indigoSoft : pal.fill;
              ctx.fill();
              ctx.fillStyle = ch.tone === "orange" ? pal.orange : ch.tone === "indigo" ? pal.indigo : pal.text;
              ctx.fillText(ch.text, cx + 8, my);
              cx += cw + 6;
            }
          }

          iy += it.h;
        });

        y += b.h;

        // Капсула большой перемены / окна
        if (b.gapAfter) {
          ctx.font = `600 12.5px ${FONT}`;
          const gw = ctx.measureText(b.gapAfter.label).width + 26;
          const gx = (W - gw) / 2;
          drawGlassCard(ctx, gx, y + 9, gw, 26, 13, pal);
          ctx.fillStyle = b.gapAfter.kind === "window" ? pal.indigo : pal.orange;
          ctx.fillText(b.gapAfter.label, gx + 13, y + 26.5);
          y += 44;
        }
      }
    }

    // Нижняя подпись
    ctx.fillStyle = pal.subtle;
    ctx.font = `500 12px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText(`Расписание АК  •  ${APP_VERSION}`, W / 2, H - 22);
    ctx.textAlign = "left";

    return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  }

  async function renderWeekCardPng() {
    const pal = getCardPalette();
    const emblemImg = await loadEmblemImage();
    const days = (S.schedule?.days || []).filter((d) => d.lessons.filter(subgroupVisible).length > 0);
    const W = 580;
    const SCALE = 2;
    const PAD = 24;
    const CARD_W = W - PAD * 2;
    const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif';

    const mCanvas = document.createElement("canvas");
    const mCtx = mCanvas.getContext("2d");

    const measuredDays = days.map((d) => {
      const vis = d.lessons.filter(subgroupVisible);
      let h = 44; // заголовок дня внутри карточки
      const rows = vis.map((l) => {
        const room = roomLabel(l);
        const roomW = room ? 82 : 0;
        mCtx.font = `600 14.5px ${FONT}`;
        const lines = wrapLines(mCtx, l.subject, CARD_W - 104 - roomW, 2);
        const rh = 14 + lines.length * 19 + (l.examNote ? 18 : 0) + 10;
        h += rh;
        return { l, room, lines, rh };
      });
      return { day: d, rows, h: h + 6 };
    });

    const HEADER_H = 82;
    const FOOTER_H = 48;
    const bodyH = measuredDays.reduce((acc, d) => acc + d.h + 12, 0) || 100;
    const H = PAD + HEADER_H + bodyH + FOOTER_H + PAD;

    const canvas = document.createElement("canvas");
    canvas.width = W * SCALE;
    canvas.height = H * SCALE;
    const ctx = canvas.getContext("2d");
    ctx.scale(SCALE, SCALE);

    drawCanvasBg(ctx, W, H, pal, emblemImg);

    let y = PAD + 6;
    ctx.fillStyle = pal.text;
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText(S.schedule?.groupName || "Расписание АК", PAD, y + 26);

    const range =
      days.length >= 2 && days[0].dateStr && days[days.length - 1].dateStr
        ? `${days[0].dateStr} – ${days[days.length - 1].dateStr}`
        : "Учебная неделя";
    ctx.fillStyle = pal.muted;
    ctx.font = `500 14px ${FONT}`;
    ctx.fillText(
      `Расписание на неделю  •  ${range}${S.subgroup !== "all" ? `  •  ${S.subgroup}-я подгруппа` : ""}`,
      PAD,
      y + 52
    );

    y = PAD + HEADER_H;

    for (const md of measuredDays) {
      drawGlassCard(ctx, PAD, y, CARD_W, md.h, 24, pal);
      ctx.fillStyle = pal.text;
      ctx.font = `700 15.5px ${FONT}`;
      ctx.fillText(humanDate(md.day), PAD + 16, y + 28);

      ctx.textAlign = "right";
      ctx.fillStyle = pal.muted;
      ctx.font = `600 12px ${FONT}`;
      ctx.fillText(pluralPairs(md.rows.length), PAD + CARD_W - 16, y + 27);
      ctx.textAlign = "left";

      let ry = y + 42;
      md.rows.forEach((r, idx) => {
        ctx.strokeStyle = pal.sep;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(PAD + 16, ry);
        ctx.lineTo(PAD + CARD_W - 16, ry);
        ctx.stroke();

        const l = r.l;
        const hasExam = Boolean(l.examNote && l.examNote.trim());
        const accent = hasExam ? pal.orange : pal.blue;

        ctx.textAlign = "right";
        ctx.fillStyle = pal.text;
        ctx.font = `600 13.5px ${FONT}`;
        ctx.fillText(l.startTime, PAD + 56, ry + 23);
        ctx.fillStyle = pal.muted;
        ctx.font = `500 11.5px ${FONT}`;
        ctx.fillText(l.endTime, PAD + 56, ry + 38);
        ctx.textAlign = "left";

        roundRectPath(ctx, PAD + 66, ry + 11, 3, r.rh - 20, 1.5);
        ctx.fillStyle = accent;
        ctx.fill();

        let ly = ry + 24;
        ctx.fillStyle = pal.text;
        ctx.font = `600 14.5px ${FONT}`;
        for (const line of r.lines) {
          ctx.fillText(line, PAD + 78, ly);
          ly += 19;
        }

        if (hasExam) {
          ctx.fillStyle = pal.orange;
          ctx.font = `600 11.5px ${FONT}`;
          ctx.fillText(l.examNote.trim(), PAD + 78, ly + 2);
        }

        if (r.room) {
          ctx.font = `600 11.5px ${FONT}`;
          const rw = ctx.measureText(r.room).width + 14;
          const rx = PAD + CARD_W - 14 - rw;
          roundRectPath(ctx, rx, ry + 11, rw, 20, 10);
          ctx.fillStyle = hasExam ? pal.orangeSoft : pal.blueSoft;
          ctx.fill();
          ctx.fillStyle = accent;
          ctx.fillText(r.room, rx + 7, ry + 25);
        }

        ry += r.rh;
      });

      y += md.h + 12;
    }

    ctx.fillStyle = pal.subtle;
    ctx.font = `500 12px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText(`Расписание АК  •  ${APP_VERSION}`, W / 2, H - 20);
    ctx.textAlign = "left";

    return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  }

  async function shareOrDownloadPng(blob, filename, title) {
    if (!blob) {
      toast("Не удалось создать фото расписания");
      return;
    }
    const file = new File([blob], filename, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    // Скачивание PNG, если браузер не поддерживает шаринг файлов
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast("Фото расписания сохранено (PNG)");
  }

  // ─────────────── Лист «Поделиться» (ShareDaySheet) ───────────────

  function openShareSheet(day) {
    const lessons = day.lessons.filter(subgroupVisible);
    const group = S.schedule?.groupName || "Расписание";
    const themeLabel = isDarkActive() ? "Тёмная тема" : "Светлая тема";

    $("shareBody").innerHTML = `
      <div class="share-preview-card">
        <span class="share-badge">${esc(group)} • ${esc(themeLabel)}</span>
        <strong>${esc(humanDate(day))}</strong>
        Отправляется чистой Retina-картинкой (PNG) в стиле твоей темы без лишнего текста.
      </div>
      <div class="menu-rows">
        <button id="btnShareDayPng" class="menu-row" type="button">
          <span class="menu-row-ico blue">${STAGE4_ICONS.photo}</span>
          <span class="menu-row-text">
            Фото этого дня (PNG)
            <span class="menu-row-sub">${esc(pluralPairs(lessons.length))} • карточка с заметками</span>
          </span>
          ${ICON.chevRight}
        </button>

        <button id="btnShareWeekPng" class="menu-row" type="button">
          <span class="menu-row-ico indigo">${STAGE4_ICONS.grid}</span>
          <span class="menu-row-text">
            Вся неделя целиком (PNG)
            <span class="menu-row-sub">Аккуратная сводка на всю учебную неделю</span>
          </span>
          ${ICON.chevRight}
        </button>

        <button id="btnShareText" class="menu-row" type="button">
          <span class="menu-row-ico green">${STAGE4_ICONS.text}</span>
          <span class="menu-row-text">
            Отправить текстом
            <span class="menu-row-sub">Удобно для пересылки в чат</span>
          </span>
          ${ICON.chevRight}
        </button>

        ${
          S.schedule?.sourceUrl
            ? `<button id="btnSharePdf" class="menu-row" type="button">
                 <span class="menu-row-ico red">${STAGE4_ICONS.pdf}</span>
                 <span class="menu-row-text">
                   Оригинал PDF с сайта
                   <span class="menu-row-sub">Открыть исходный файл колледжа</span>
                 </span>
                 ${ICON.chevRight}
               </button>`
            : ""
        }
      </div>`;

    $("btnShareDayPng").addEventListener("click", async () => {
      const btn = $("btnShareDayPng");
      btn.classList.add("is-busy");
      try {
        const blob = await renderDayCardPng(day);
        const safeName = `raspisanie-${S.slug || "ak"}-${day.isoDate}.png`;
        closeSheets();
        await shareOrDownloadPng(blob, safeName, `${group} — ${humanDate(day)}`);
      } finally {
        btn.classList.remove("is-busy");
      }
    });

    $("btnShareWeekPng").addEventListener("click", async () => {
      const btn = $("btnShareWeekPng");
      btn.classList.add("is-busy");
      try {
        const blob = await renderWeekCardPng();
        const safeName = `raspisanie-${S.slug || "ak"}-week.png`;
        closeSheets();
        await shareOrDownloadPng(blob, safeName, `${group} — расписание на неделю`);
      } finally {
        btn.classList.remove("is-busy");
      }
    });

    $("btnShareText").addEventListener("click", () => {
      closeSheets();
      shareDayFallback(day);
    });

    const pdfBtn = $("btnSharePdf");
    if (pdfBtn) {
      pdfBtn.addEventListener("click", () => {
        closeSheets();
        openOriginalPdf();
      });
    }

    openSheet("sheetShare");
  }

  // ─────────────── Лист «О бета-версии и баг-репорт» ───────────────

  function buildBugReportText() {
    const standalone = window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
    const ua = navigator.userAgent;
    const os = /iphone|ipad|ipod/i.test(ua) ? "iOS" : /android/i.test(ua) ? "Android" : "Desktop";
    return [
      `Баг-репорт / Идея (Расписание АК Web ${APP_VERSION})`,
      `Группа: ${S.schedule?.groupName || "не выбрана"} (${S.slug || "-"})`,
      `Подгруппа: ${S.subgroup} • Тема: ${S.theme} • Герб: ${S.emblem}`,
      `Экран: ${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio || 1}x • ${os} (${standalone ? "PWA" : "браузер"})`,
      `Сеть: ${S.isOffline ? "офлайн (кэш)" : "онлайн"} (${IS_DEV_HOST ? "тест → прод" : "основной"}) • Обновлено: ${S.index?.generatedAt || "-"}`,
      `Описание: `,
    ].join("\n");
  }

  function openBetaSheet() {
    const tech = buildBugReportText();
    $("betaBody").innerHTML = `
      <div class="beta-hero">
        <img src="icons/emblem-ak.png" alt="" width="58" height="34" />
        <div>
          <h3>Расписание АК • ${APP_VERSION}</h3>
          <p>Веб-версия в стиле iOS 27 для iPhone и браузера. Если заметил баг или есть идея — пиши автору напрямую.</p>
        </div>
      </div>
      <div class="section-label">Диагностика для репорта</div>
      <div class="beta-tech">${esc(tech)}</div>
      <div class="beta-actions">
        <button id="btnCopyReport" class="btn-primary btn-block" type="button">Скопировать инфу для репорта</button>
        <a class="btn-secondary btn-block" href="https://t.me/CleanSZ" target="_blank" rel="noopener">Написать @CleanSZ</a>
      </div>`;

    $("btnCopyReport").addEventListener("click", () => {
      vibrate(6);
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(tech).then(
          () => toast("Инфа для баг-репорта скопирована"),
          () => toast("Не удалось скопировать")
        );
      } else {
        toast("Копирование недоступно");
      }
    });

    openSheet("sheetBeta");
  }

  // ─────────────── Лист «Онбординг и установка на iPhone» ───────────────

  function openOnboardingSheet() {
    const group = S.schedule?.groupName || "не выбрана";
    $("onboardingBody").innerHTML = `
      <div class="onb-hero">
        <img class="onb-emblem" src="icons/emblem-ak.png" alt="Академический колледж" width="112" height="66" />
        <h2>Расписание АК</h2>
        <p>Открыл — увидел — пошёл. Свежее расписание колледжа каждый час и работа без интернета.</p>
        <span class="onb-group-chip">Выбрана группа: ${esc(group)}</span>
      </div>

      <div class="onb-features">
        <div class="onb-feat">
          <span class="menu-row-ico blue">${STAGE4_ICONS.home}</span>
          <div>
            <strong>Добавь на экран «Домой» (iPhone)</strong>
            <span>В Safari нажми «Поделиться» внизу экрана → «На экран Домой». Сайт откроется на весь экран как нативное приложение.</span>
          </div>
        </div>

        <div class="onb-feat">
          <span class="menu-row-ico green">${STAGE4_ICONS.bolt}</span>
          <div>
            <strong>Live-таймер и пятиминутка</strong>
            <span>Показывает текущую пару, отсчёт до конца и пятиминутки, а вечером — ближайший учебный день.</span>
          </div>
        </div>

        <div class="onb-feat">
          <span class="menu-row-ico indigo">${STAGE4_ICONS.spark}</span>
          <div>
            <strong>Заметки, закладки и фото дня</strong>
            <span>Тапни по любой паре для заметки, добавляй группы друзей звёздочкой и делись красивой PNG-карточкой.</span>
          </div>
        </div>
      </div>

      <div class="onb-actions">
        <button id="btnOnbDone" class="btn-primary btn-block" type="button">Поехали</button>
        <button id="btnOnbPickGroup" class="btn-secondary btn-block" type="button">Выбрать другую группу</button>
      </div>`;

    $("btnOnbDone").addEventListener("click", () => {
      vibrate(6);
      LS.set("ak.onboarded", true);
      closeSheets();
    });

    $("btnOnbPickGroup").addEventListener("click", () => {
      vibrate(6);
      LS.set("ak.onboarded", true);
      openGroupPicker();
    });

    openSheet("sheetOnboarding");
  }

  EXT.openShare = openShareSheet;
  EXT.openBeta = openBetaSheet;
  EXT.openOnboarding = openOnboardingSheet;


  applyAppearance();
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
