// Разбор PDF расписания Академического колледжа.
// Порт логики Android-приложения (SchedulePdfParser.kt), версия парсера 3.

export const PARSER_VERSION = 3;
export const DEFAULT_COLLEGE_ADDRESS = "Академический колледж";

const TIME_PREFIX_REGEX = /^(\d{1,2})[.:](\d{2})\s*[-–—]\s*(\d{1,2})[.:](\d{2})/;
const DATE_REGEX = /(\d{2})\.(\d{2})/;
const EXAM_NOTE_REGEX = /\(([^)]*(?:зач[её]т|экзамен|консультац|практик|дифф|контроль|пересдач|аттестац)[^)]*)\)/i;
const SUBGROUP_REGEX = /\(([^)]*(?:подгрупп\S*|п\/г|группа\s*\d)[^)]*)\)/i;

const AUD_CAB_REGEX = /(?<![А-Яа-яЁёA-Za-z])(?:ауд\.?|каб\.?)\s*([0-9А-Яа-яЁёA-Za-z/-]+)/i;
const K_DOT_ROOM_REGEX = /(?<![А-Яа-яЁёA-Za-z])к\.\s*([0-9][0-9А-Яа-яЁёA-Za-z/-]*)/i;
const SPECIAL_ROOM_REGEX = /(?<![А-Яа-яЁёA-Za-z])(спорт\.?\s*зал|акт\.?\s*зал|читальн\S*\s*зал|тир|стадион|библиотек\S*|дистант\S*|онлайн|эиос|полигон|манеж)/i;
const ROOM_LOOK_REGEX = /(?:^\d{2,4}[А-Яа-яЁёA-Za-z/-]*$|(?:ауд|каб|ул|пр|корп|спорт|акт|зал|тир|дистант|онлайн|эиос|библиотек|стадион|полигон|манеж))/i;
const REMOTE_ROOM_REGEX = /(дистант|онлайн|эиос|сдо|удален|удал[её]н)/i;

const WEEKDAYS = [
  ["понедельник", "Понедельник", "Пн"],
  ["вторник", "Вторник", "Вт"],
  ["среда", "Среда", "Ср"],
  ["четверг", "Четверг", "Чт"],
  ["пятница", "Пятница", "Пт"],
  ["суббота", "Суббота", "Сб"],
  ["воскресенье", "Воскресенье", "Вс"],
];

const norm = (s) => s.replace(/\s+/g, " ").trim();

// ───────────────────────── вспомогательные ─────────────────────────

function emitWord(seg) {
  const text = seg.map((c) => c.text).join("").trim();
  if (!text) return null;
  return {
    x0: seg[0].x0,
    x1: seg[seg.length - 1].x1,
    top: Math.min(...seg.map((c) => c.top)),
    bottom: Math.max(...seg.map((c) => c.bottom)),
    y: seg.reduce((a, c) => a + c.yMid, 0) / seg.length,
    text,
  };
}

function joinLines(parts) {
  if (!parts.length) return null;
  const text = norm(parts.map((p) => p.text).join(" "));
  if (!text) return null;
  return {
    x0: Math.min(...parts.map((p) => p.x0)),
    x1: Math.max(...parts.map((p) => p.x1)),
    top: Math.min(...parts.map((p) => p.top)),
    bottom: Math.max(...parts.map((p) => p.bottom)),
    y: parts.reduce((a, p) => a + p.y, 0) / parts.length,
    text,
  };
}

function clusterRows(chars, yTol) {
  if (!chars.length) return [];
  const sorted = [...chars].sort((a, b) => a.yMid - b.yMid || a.x0 - b.x0);
  const rows = [];
  for (const c of sorted) {
    const last = rows[rows.length - 1];
    if (!last || Math.abs(c.yMid - last.y) > yTol) {
      rows.push({ y: c.yMid, chars: [c] });
    } else {
      last.chars.push(c);
      last.y = last.chars.reduce((a, cc) => a + cc.yMid, 0) / last.chars.length;
    }
  }
  return rows.map((r) => r.chars);
}

function splitWords(chars, yTol, xGap) {
  const words = [];
  for (const row of clusterRows(chars, yTol)) {
    // Пробелы в PDF занимают всю ширину промежутка — их нельзя учитывать при поиске стыков слов
    const cs = [...row].filter((c) => c.text.trim()).sort((a, b) => a.x0 - b.x0);
    if (!cs.length) continue;
    let seg = [cs[0]];
    for (const c of cs.slice(1)) {
      if (c.x0 - seg[seg.length - 1].x1 > xGap) {
        const w = emitWord(seg);
        if (w) words.push(w);
        seg = [c];
      } else {
        seg.push(c);
      }
    }
    const w = emitWord(seg);
    if (w) words.push(w);
  }
  return words;
}

function splitIntoWords(rowChars, wordGap) {
  const cs = [...rowChars].sort((a, b) => a.x0 - b.x0);
  const words = [];
  let current = [];
  const flush = () => {
    if (current.length) {
      const w = emitWord(current);
      if (w) words.push(w);
      current = [];
    }
  };
  for (const c of cs) {
    if (!c.text.trim()) {
      flush();
      continue;
    }
    if (current.length && c.x0 - current[current.length - 1].x1 > wordGap) {
      flush();
      current = [c];
    } else {
      current.push(c);
    }
  }
  flush();
  return words;
}

function groupWordsIntoSegments(words, segGap) {
  if (!words.length) return [];
  const result = [];
  let bucket = [words[0]];
  for (const w of words.slice(1)) {
    if (w.x0 - bucket[bucket.length - 1].x1 > segGap) {
      const j = joinLines(bucket);
      if (j) result.push(j);
      bucket = [w];
    } else {
      bucket.push(w);
    }
  }
  const j = joinLines(bucket);
  if (j) result.push(j);
  return result;
}

// ───────────────────────── разбор колонок ─────────────────────────

function repairSplitParenthesis(subj, room) {
  const open = (subj.match(/\(/g) || []).length;
  const close = (subj.match(/\)/g) || []).length;
  if (open > close && room.includes(")")) {
    const closeIdx = room.indexOf(")");
    const leaked = room.slice(0, closeIdx + 1).trim();
    const rest = room.slice(closeIdx + 1).trim();
    const joinNoSpace = subj && leaked && /[A-Za-zА-Яа-яЁё]/.test(subj.slice(-1)) && /[A-Za-zА-Яа-яЁё]/.test(leaked[0]);
    return [joinNoSpace ? subj + leaked : norm(subj + " " + leaked), rest];
  }
  return [subj, room];
}

function parseDayLabel(dChars, dayIndex) {
  const bottomToTop = [...dChars].sort((a, b) => b.yMid - a.yMid).map((c) => c.text).join("").trim();
  const topToBottom = [...dChars].sort((a, b) => a.yMid - b.yMid).map((c) => c.text).join("").trim();

  const chosen =
    [bottomToTop, topToBottom].find(
      (cand) => WEEKDAYS.some((w) => cand.toLowerCase().includes(w[0])) || DATE_REGEX.test(cand)
    ) || bottomToTop;

  const lower = chosen.toLowerCase();
  const matched =
    WEEKDAYS.find((w) => lower.includes(w[0])) ||
    WEEKDAYS[dayIndex] || [`День ${dayIndex + 1}`, `День ${dayIndex + 1}`, `Д${dayIndex + 1}`];

  const dateMatch = chosen.match(DATE_REGEX);
  return [matched[1], matched[2], dateMatch ? dateMatch[0] : ""];
}

function resolveIsoDate(dateStr, today = new Date()) {
  const m = dateStr.match(/^(\d{2})\.(\d{2})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  if (!day || !month) return null;
  const candidates = [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1]
    .map((yr) => {
      const d = new Date(Date.UTC(yr, month - 1, day));
      return d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? d : null;
    })
    .filter(Boolean);
  if (!candidates.length) return null;
  const base = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  candidates.sort((a, b) => Math.abs(a.getTime() - base) - Math.abs(b.getTime() - base));
  return candidates[0].toISOString().slice(0, 10);
}

function extractExamNote(rawSubject) {
  const match = rawSubject.match(EXAM_NOTE_REGEX);
  if (!match) return [rawSubject, null];
  const note = match[1].trim();
  const clean = norm(rawSubject.slice(0, match.index) + rawSubject.slice(match.index + match[0].length));
  return [clean, note || null];
}

function extractSubgroupNote(subject) {
  const match = subject.match(SUBGROUP_REGEX);
  if (!match) return [subject, null];
  const note = match[1].trim();
  const clean = norm(subject.slice(0, match.index) + subject.slice(match.index + match[0].length));
  return [clean, note || null];
}

export function splitRoomAndAddress(rawRoom) {
  const raw = (rawRoom || "").trim();
  if (!raw) return ["", ""];

  for (const regex of [AUD_CAB_REGEX, K_DOT_ROOM_REGEX, SPECIAL_ROOM_REGEX]) {
    const match = raw.match(regex);
    if (match) {
      const roomNum = match[1].trim().replace(/[,.]+$/, "");
      const addr = norm((raw.slice(0, match.index) + raw.slice(match.index + match[0].length)).replace(/^[\s,;]+|[\s,;]+$/g, ""));
      return [roomNum, addr];
    }
  }

  if (raw.includes(",")) {
    const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      return [parts[parts.length - 1], parts.slice(0, -1).join(", ")];
    }
  }
  return [raw, ""];
}

// ───────────────────────── разбор страницы ─────────────────────────

const toMinutes = (hh, mm) => (parseInt(hh, 10) || 0) * 60 + (parseInt(mm, 10) || 0);
const fmtTime = (hh, mm) => String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");

export function parsePageChars(chars, fallbackGroup, today = new Date()) {
  const headerWords = splitWords(chars.filter((c) => c.yMid < 60), 3.0, 8.0);

  let detectedGroup = fallbackGroup;
  const groupLabel = headerWords.find((w) => w.text.toLowerCase().includes("группа"));
  if (groupLabel) {
    const right = headerWords
      .filter((w) => Math.abs(w.y - groupLabel.y) < 10 && w.x0 > groupLabel.x1 + 2)
      .sort((a, b) => a.x0 - b.x0)[0];
    if (right && right.text.trim()) detectedGroup = right.text.trim();
  }

  const timeHeader = headerWords.find((w) => w.text.toLowerCase().includes("время"));
  const audHeader = headerWords.find((w) => w.text.toLowerCase().includes("ауд"));

  const tableTop = (timeHeader ? timeHeader.bottom : 47) + 1.5;
  const bodyChars = chars.filter((c) => c.yMid > tableTop);
  if (!bodyChars.length) return { group: detectedGroup, days: [] };

  const xDayEnd = timeHeader ? Math.min(42, Math.max(26, timeHeader.x0 - 16)) : 34;
  const dayColChars = bodyChars.filter((c) => c.xMid < xDayEnd);

  const timeScanLimitX = timeHeader ? Math.min(145, Math.max(100, timeHeader.x1 + 45)) : 120;
  const timeCandidates = bodyChars.filter((c) => c.xMid >= xDayEnd && c.xMid < timeScanLimitX);
  const timeCharIds = new Set();
  const timeLines = [];

  for (const row of clusterRows(timeCandidates, 3.2)) {
    const sorted = [...row].sort((a, b) => a.x0 - b.x0).filter((c) => c.text.trim());
    if (!sorted.length) continue;

    let joined = "";
    const indexToChar = [];
    for (const c of sorted) {
      for (const ch of c.text) {
        joined += ch;
        indexToChar.push(c);
      }
    }
    const match = joined.match(TIME_PREFIX_REGEX);
    if (!match) continue;
    const matched = [];
    for (let i = match.index; i < match.index + match[0].length; i++) {
      const c = indexToChar[i];
      if (c && !matched.some((m) => m.id === c.id)) matched.push(c);
    }
    if (!matched.length) continue;

    matched.forEach((c) => timeCharIds.add(c.id));
    timeLines.push({
      x0: Math.min(...matched.map((c) => c.x0)),
      x1: Math.max(...matched.map((c) => c.x1)),
      top: Math.min(...matched.map((c) => c.top)),
      bottom: Math.max(...matched.map((c) => c.bottom)),
      y: matched.reduce((a, c) => a + c.yMid, 0) / matched.length,
      text: match[0],
    });
  }

  timeLines.sort((a, b) => a.y - b.y);
  if (!timeLines.length) return { group: detectedGroup, days: [] };

  const maxTimeX1 = Math.max(...timeLines.map((t) => t.x1));

  const contentChars = bodyChars.filter((c) => c.xMid >= xDayEnd && !timeCharIds.has(c.id));
  const contentRows = clusterRows(contentChars, 3.2);

  const rowWordLists = contentRows.map((r) => splitIntoWords(r, 2.0)).filter((w) => w.length);
  const audAnchorX = audHeader ? audHeader.x0 : 345;
  const minAllowedRoomX = Math.max(maxTimeX1 + 85, 180);

  const detectedRoomXs = [];
  for (const words of rowWordLists) {
    const segs = groupWordsIntoSegments(words, 9.0);
    const cand = segs[segs.length - 1];
    if (cand && cand.x0 >= minAllowedRoomX && cand.x0 >= audAnchorX - 46 && ROOM_LOOK_REGEX.test(cand.text)) {
      detectedRoomXs.push(cand.x0);
    }
  }

  let xRoomStart;
  if (detectedRoomXs.length) {
    xRoomStart = Math.min(Math.max(Math.min(...detectedRoomXs) - 2.5, minAllowedRoomX), audAnchorX + 10);
  } else if (audHeader) {
    xRoomStart = Math.max(audHeader.x0 - 12, minAllowedRoomX);
  } else {
    xRoomStart = 332;
  }

  if (process.env.DEBUG_PARSER) {
    console.error("xDayEnd", xDayEnd, "maxTimeX1", maxTimeX1, "minAllowedRoomX", minAllowedRoomX,
      "audAnchorX", audAnchorX, "xRoomStart", xRoomStart, "detectedRoomXs", detectedRoomXs.slice(0, 5),
      "timeLines", timeLines.length, "rows", rowWordLists.length);
  }

  const subjLines = [];
  const roomLines = [];

  for (const words of rowWordLists) {
    const rowSubj = [];
    const rowRoom = [];
    let openParens = 0;
    for (const w of words) {
      const toRoom = w.x0 >= xRoomStart && !(openParens > 0 && w.text.endsWith(")"));
      if (toRoom) {
        rowRoom.push(w);
      } else {
        rowSubj.push(w);
        openParens += (w.text.match(/\(/g) || []).length - (w.text.match(/\)/g) || []).length;
      }
    }
    const s = joinLines(rowSubj);
    if (s) subjLines.push(s);
    const r = joinLines(rowRoom);
    if (r) roomLines.push(r);
  }

  // Склейка половин 45-минутных пар в целые пары
  const slots = [];
  let i = 0;
  while (i < timeLines.length) {
    const t1 = timeLines[i];
    const m1 = t1.text.trim().match(TIME_PREFIX_REGEX);
    if (!m1) { i++; continue; }
    const s1 = toMinutes(m1[1], m1[2]);
    const e1 = toMinutes(m1[3], m1[4]);
    const d1 = e1 - s1;

    if (i + 1 < timeLines.length) {
      const t2 = timeLines[i + 1];
      const m2 = t2.text.trim().match(TIME_PREFIX_REGEX);
      if (m2) {
        const s2 = toMinutes(m2[1], m2[2]);
        const e2 = toMinutes(m2[3], m2[4]);
        const d2 = e2 - s2;
        const breakGap = s2 - e1;
        if (d1 >= 30 && d1 <= 52 && d2 >= 30 && d2 <= 52 && breakGap >= 0 && breakGap <= 10) {
          slots.push({
            start: fmtTime(m1[1], m1[2]),
            end: fmtTime(m2[3], m2[4]),
            startMin: s1,
            endMin: e2,
            top: t1.top,
            bottom: t2.bottom,
            y: (t1.top + t2.bottom) / 2,
          });
          i += 2;
          continue;
        }
      }
    }

    slots.push({
      start: fmtTime(m1[1], m1[2]),
      end: fmtTime(m1[3], m1[4]),
      startMin: s1,
      endMin: e1,
      top: t1.top,
      bottom: t1.bottom,
      y: t1.y,
    });
    i += 1;
  }

  // Разбиение на дни: новый день начинается, когда время "прыгает" назад
  const daySlotGroups = [];
  for (const slot of slots) {
    const lastGroup = daySlotGroups[daySlotGroups.length - 1];
    if (!lastGroup || slot.startMin <= lastGroup[lastGroup.length - 1].startMin) {
      daySlotGroups.push([slot]);
    } else {
      lastGroup.push(slot);
    }
  }

  const days = [];
  for (let dIdx = 0; dIdx < daySlotGroups.length; dIdx++) {
    const daySlots = daySlotGroups[dIdx];
    const dTop = daySlots[0].top - 4.5;
    const dBot = daySlots[daySlots.length - 1].bottom + 4.5;

    const dChars = dayColChars.filter((c) => c.yMid >= dTop && c.yMid <= dBot);
    const [dayName, shortDay, dateStr] = parseDayLabel(dChars, dIdx);
    const isoDate = resolveIsoDate(dateStr, today);

    const lessons = [];
    for (let sIdx = 0; sIdx < daySlots.length; sIdx++) {
      const sl = daySlots[sIdx];
      const yLo = sIdx > 0 ? (daySlots[sIdx - 1].bottom + sl.top) / 2 : sl.top - 5;
      const yHi = sIdx + 1 < daySlots.length ? (sl.bottom + daySlots[sIdx + 1].top) / 2 : sl.bottom + 5;

      let rawSubject = norm(
        subjLines.filter((l) => l.y >= yLo && l.y <= yHi).sort((a, b) => a.y - b.y).map((l) => l.text).join(" ")
      );
      let rawRoom = norm(
        roomLines.filter((l) => l.y >= yLo && l.y <= yHi).sort((a, b) => a.y - b.y).map((l) => l.text).join(" ")
      );

      [rawSubject, rawRoom] = repairSplitParenthesis(rawSubject, rawRoom);

      if (!rawSubject && !rawRoom) continue;

      let examNote = null;
      let subgroupNote = null;
      [rawSubject, examNote] = extractExamNote(rawSubject);
      let cleanSubj;
      [cleanSubj, subgroupNote] = extractSubgroupNote(rawSubject);

      const [roomNum, parsedAddress] = splitRoomAndAddress(rawRoom);
      const finalAddress = parsedAddress
        ? parsedAddress
        : REMOTE_ROOM_REGEX.test(rawRoom) || REMOTE_ROOM_REGEX.test(roomNum)
        ? ""
        : DEFAULT_COLLEGE_ADDRESS;

      lessons.push({
        pairNumber: sIdx + 1,
        startTime: sl.start,
        endTime: sl.end,
        startMinutes: sl.startMin,
        endMinutes: sl.endMin,
        subject: cleanSubj || rawSubject,
        examNote,
        subgroupNote,
        roomNumber: roomNum,
        address: finalAddress,
        rawRoom,
      });
    }

    days.push({ dayName, shortDayName: shortDay, dateStr, isoDate, lessons });
  }

  return { group: detectedGroup, days };
}

/**
 * Основная точка входа: текст страниц PDF (массив массивов CharBox) -> расписание.
 */
export function parsePdfPages(pagesChars, fallbackGroup = "", today = new Date()) {
  const allDays = [];
  let group = fallbackGroup;
  for (let p = 0; p < pagesChars.length; p++) {
    const chars = pagesChars[p];
    if (!chars.length) continue;
    const res = parsePageChars(chars, fallbackGroup, today);
    if (p === 0 && res.group) group = res.group;
    allDays.push(...res.days);
  }
  return { group, days: allDays };
}
