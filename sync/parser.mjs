// Разбор PDF расписания Академического колледжа (версия 4).
// Полный порт SchedulePdfParser.kt из Android-приложения + улучшения:
// 1) Разделение вертикальных дней и горизонтальных времён по ориентации глифов (не обрезает «10.15» → «00.15»).
// 2) Склейка разорванных на 2–3 строки времён вида «09.20-\n10.05» (не утекают в название предмета).
// 3) Сохранение обеих половин пары и перерыва внутри пары (breakStartTime, breakEndTime, breakMinutes, halves).

export const PARSER_VERSION = 5;
export const DEFAULT_COLLEGE_ADDRESS = "Академический колледж";

const TIME_PREFIX_REGEX = /^(\d{1,2})[.:](\d{2})\s*[-–—]\s*(\d{1,2})[.:](\d{2})/;
const TIME_START_DASH_PREFIX = /^(\d{1,2})[.:](\d{2})\s*[-–—]/;
const TIME_SINGLE_PREFIX = /^(\d{1,2})[.:](\d{2})(?![0-9.:])/;
const TIME_END_CONT_REGEX = /^[-–—]?\s*(\d{1,2})[.:](\d{2})(?![0-9.:])/;
const ONLY_DASH_REGEX = /^[-–—]+$/;
const STRAY_TIME_ONLY_REGEX = /^(?:\d{1,2}[.:]\d{2}|[-–—]|\s)+$/;

const DATE_REGEX = /(\d{2})\.(\d{2})/;
const EXAM_NOTE_REGEX = /\(([^)]*(?:зач[её]т|экзамен|консультац|практик|дифф|контроль|пересдач|аттестац)[^)]*)\)/i;
const SUBGROUP_REGEX = /\(([^)]*(?:подгрупп\S*|п\/г|группа\s*\d|\d\s*(?:-?я\s*)?групп\S*)[^)]*)\)/i;
const SUBGROUP_INLINE_REGEX = /(\d\s*(?:-?я\s*)?(?:подгрупп[А-Яа-яЁё]*|п\/г|групп[А-Яа-яЁё]*)|(?:подгрупп[А-Яа-яЁё]*|п\/г|группа)\s*\d)/i;
const LEAKED_ADDR_REGEX = /(?:^|\s)((?:ул\.|пр\.|пр-т|просп\.|пер\.|бул\.|пл\.|наб\.|ш\.|шоссе)\s*[А-ЯЁ][А-Яа-яЁё0-9.\-,\s]*)$/;
const ADDR_WORD_START_REGEX = /^(?:ул\.|пр\.|пр-т|просп\.|пер\.|бул\.|пл\.|наб\.|ш\.|шоссе)$/i;
const STRAY_TIME_TOKEN_REGEX = /(?:^|\s)\d{1,2}[.:]\d{2}(?:\s*[-–—](?:\s*\d{1,2}[.:]\d{2})?)?(?=\s|$)/g;

const AUD_CAB_REGEX = /(?<![А-Яа-яЁёA-Za-z])(?:ауд\.?|каб\.?)\s*([0-9А-Яа-яЁёA-Za-z-]+(?:\s*\/\s*[0-9А-Яа-яЁёA-Za-z-]+)?)/i;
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
const toMinutes = (hh, mm) => (parseInt(hh, 10) || 0) * 60 + (parseInt(mm, 10) || 0);
const fmtTime = (hh, mm) => String(parseInt(hh, 10)).padStart(2, "0") + ":" + String(parseInt(mm, 10)).padStart(2, "0");

function isValidLessonTime(hh, mm) {
  const h = parseInt(hh, 10);
  const m = parseInt(mm, 10);
  return h >= 7 && h <= 22 && m >= 0 && m <= 59;
}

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

function clusterColumns(chars, xTol) {
  if (!chars.length) return [];
  const sorted = [...chars].sort((a, b) => a.xMid - b.xMid || a.yMid - b.yMid);
  const cols = [];
  for (const c of sorted) {
    const last = cols[cols.length - 1];
    if (!last || Math.abs(c.xMid - last.x) > xTol) {
      cols.push({ x: c.xMid, chars: [c] });
    } else {
      last.chars.push(c);
      last.x = last.chars.reduce((a, cc) => a + cc.xMid, 0) / last.chars.length;
    }
  }
  return cols.map((c) => c.chars);
}

function splitWords(chars, yTol, xGap) {
  const words = [];
  for (const row of clusterRows(chars, yTol)) {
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

// Выделяет из строки только левый «временной» кластер символов (до первого большого зазора к предмету)
function extractLeadingTimeCluster(sortedNonBlankChars, gapThreshold = 11.0) {
  if (!sortedNonBlankChars.length) return [];
  const out = [sortedNonBlankChars[0]];
  for (let i = 1; i < sortedNonBlankChars.length; i++) {
    const prev = out[out.length - 1];
    const cur = sortedNonBlankChars[i];
    if (cur.x0 - prev.x1 > gapThreshold) break;
    out.push(cur);
  }
  return out;
}

function charsToIndexedString(chars) {
  let joined = "";
  const indexToChar = [];
  for (const c of chars) {
    for (const ch of c.text) {
      joined += ch;
      indexToChar.push(c);
    }
  }
  return { joined, indexToChar };
}

function collectMatchedChars(indexToChar, startIdx, length) {
  const matched = [];
  const seen = new Set();
  for (let i = startIdx; i < startIdx + length; i++) {
    const c = indexToChar[i];
    if (c && !seen.has(c.id)) {
      seen.add(c.id);
      matched.push(c);
    }
  }
  return matched;
}

function makeTimeEntry(chars, mStartH, mStartM, mEndH, mEndM) {
  const startMin = toMinutes(mStartH, mStartM);
  const endMin = toMinutes(mEndH, mEndM);
  return {
    x0: Math.min(...chars.map((c) => c.x0)),
    x1: Math.max(...chars.map((c) => c.x1)),
    top: Math.min(...chars.map((c) => c.top)),
    bottom: Math.max(...chars.map((c) => c.bottom)),
    y: chars.reduce((a, c) => a + c.yMid, 0) / chars.length,
    start: fmtTime(mStartH, mStartM),
    end: fmtTime(mEndH, mEndM),
    startMin,
    endMin,
    chars,
  };
}

// ───────────────────────── разбор колонок ─────────────────────────

function repairSplitParenthesis(subj, room) {
  const open = (subj.match(/\(/g) || []).length;
  const close = (subj.match(/\)/g) || []).length;
  if (open > close && room.includes(")")) {
    const closeIdx = room.indexOf(")");
    const leaked = room.slice(0, closeIdx + 1).trim();
    const rest = room.slice(closeIdx + 1).trim();
    const joinNoSpace =
      subj &&
      leaked &&
      /[A-Za-zА-Яа-яЁё]/.test(subj.slice(-1)) &&
      /[A-Za-zА-Яа-яЁё]/.test(leaked[0]);
    return [joinNoSpace ? subj + leaked : norm(subj + " " + leaked), rest];
  }
  return [subj, room];
}

function repairLeakedAddress(subj, room) {
  const match = subj.match(LEAKED_ADDR_REGEX);
  if (!match) return [subj, room];
  const leaked = match[1].trim().replace(/,+$/, "");
  const fixedSubj = subj.slice(0, match.index).trim();
  if (!fixedSubj || !leaked) return [subj, room];
  const fixedRoom = !room
    ? leaked
    : /^\d/.test(room)
    ? `${leaked} ${room}`
    : `${leaked}, ${room}`;
  return [fixedSubj, fixedRoom];
}

function splitCombinedExamAndSubgroup(exam, subgroup) {
  if (!exam || subgroup) return [exam, subgroup];
  const m = exam.match(SUBGROUP_INLINE_REGEX);
  if (!m) return [exam, subgroup];
  const extractedSub = m[1].trim().replace(/[,;:.]+$/, "");
  const remainingExam = norm(
    (exam.slice(0, m.index) + exam.slice(m.index + m[0].length)).replace(/^[\s,;:\-/]+|[\s,;:\-/]+$/g, "")
  );
  return [remainingExam || null, extractedSub || null];
}

function cleanRoomText(s) {
  return norm(s)
    .replace(/Спортплощадк\s+а\b/gi, "Спортплощадка")
    .replace(/\s*\/\s*/g, "/");
}

function parseDayLabel(dChars, dayIndex) {
  // Группируем по вертикальным столбцам, чтобы многострочные вертикальные подписи
  // («Понедельник» + «30.11» в соседних столбцах) не перемешивались при сортировке по Y.
  const cols = clusterColumns(dChars, 5.5);
  const bottomToTop = cols
    .map((col) => [...col].sort((a, b) => b.yMid - a.yMid).map((c) => c.text).join("").trim())
    .filter(Boolean)
    .join(" ");
  const topToBottom = cols
    .map((col) => [...col].sort((a, b) => a.yMid - b.yMid).map((c) => c.text).join("").trim())
    .filter(Boolean)
    .join(" ");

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
      const addr = norm(
        (raw.slice(0, match.index) + raw.slice(match.index + match[0].length)).replace(
          /^[\s,;]+|[\s,;]+$/g,
          ""
        )
      );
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

// ───────────────────────── разбор колонки времени (1-строчные и 2–3-строчные интервалы) ─────────────────────────

function extractTimeLines(timeCandidates) {
  const timeCharIds = new Set();
  const timeLines = [];

  const rawRows = clusterRows(timeCandidates, 3.2)
    .map((row) => {
      const sorted = [...row].filter((c) => c.text.trim()).sort((a, b) => a.x0 - b.x0);
      if (!sorted.length) return null;
      const lead = extractLeadingTimeCluster(sorted, 11.0);
      const { joined: fullJoined, indexToChar: fullMap } = charsToIndexedString(sorted);
      const { joined: leadJoined, indexToChar: leadMap } = charsToIndexedString(lead);
      return {
        sorted,
        lead,
        fullJoined,
        fullMap,
        leadJoined,
        leadMap,
        x0: lead[0].x0,
        y: lead.reduce((a, c) => a + c.yMid, 0) / lead.length,
        top: Math.min(...lead.map((c) => c.top)),
        bottom: Math.max(...lead.map((c) => c.bottom)),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.y - b.y);

  const usedRows = new Set();

  // Проход 1: классические однострочные интервалы «08.30-09.15» / «17.35-18.55»
  for (let rIdx = 0; rIdx < rawRows.length; rIdx++) {
    const r = rawRows[rIdx];
    const m = r.fullJoined.match(TIME_PREFIX_REGEX);
    if (!m) continue;
    if (!isValidLessonTime(m[1], m[2]) || !isValidLessonTime(m[3], m[4])) continue;
    const sMin = toMinutes(m[1], m[2]);
    const eMin = toMinutes(m[3], m[4]);
    if (eMin <= sMin || eMin - sMin > 130) continue;

    const matched = collectMatchedChars(r.fullMap, m.index, m[0].length);
    if (!matched.length) continue;

    matched.forEach((c) => timeCharIds.add(c.id));
    timeLines.push(makeTimeEntry(matched, m[1], m[2], m[3], m[4]));
    usedRows.add(rIdx);
  }

  // Якорная X-координата колонки времени (чтобы не цеплять случайные цифры из предмета)
  const timeAnchorX0 = timeLines.length
    ? Math.min(...timeLines.map((t) => t.x0))
    : rawRows.length
    ? Math.min(...rawRows.map((r) => r.x0))
    : 30;

  // Проход 2: перенесённые на 2–3 строки интервалы вида «09.20-\n10.05» (в т.ч. без зазора до слова предмета)
  for (let rIdx = 0; rIdx < rawRows.length; rIdx++) {
    if (usedRows.has(rIdx)) continue;
    const r1 = rawRows[rIdx];
    if (Math.abs(r1.x0 - timeAnchorX0) > 22) continue;

    const mStart = r1.fullJoined.match(TIME_START_DASH_PREFIX) || r1.fullJoined.match(TIME_SINGLE_PREFIX);
    if (!mStart || !isValidLessonTime(mStart[1], mStart[2])) continue;
    const sMin = toMinutes(mStart[1], mStart[2]);

    // Ищем окончание интервала на следующей строке (или через строку с одиночным дефисом)
    let matchedEndIdx = -1;
    let dashRowIdx = -1;
    let mEnd = null;

    for (let nextIdx = rIdx + 1; nextIdx < Math.min(rawRows.length, rIdx + 7); nextIdx++) {
      if (usedRows.has(nextIdx)) continue;
      const rNext = rawRows[nextIdx];
      if (rNext.y - r1.y > 44) break;
      if (Math.abs(rNext.x0 - r1.x0) > 22) continue;

      if (dashRowIdx === -1 && ONLY_DASH_REGEX.test(rNext.leadJoined)) {
        dashRowIdx = nextIdx;
        continue;
      }

      const cand = rNext.fullJoined.match(TIME_END_CONT_REGEX);
      if (cand && isValidLessonTime(cand[1], cand[2])) {
        const eMin = toMinutes(cand[1], cand[2]);
        const dur = eMin - sMin;
        if (dur >= 25 && dur <= 120) {
          matchedEndIdx = nextIdx;
          mEnd = cand;
          break;
        }
      }
    }

    if (matchedEndIdx !== -1 && mEnd) {
      const r2 = rawRows[matchedEndIdx];
      const chars1 = collectMatchedChars(r1.fullMap, mStart.index, mStart[0].length);
      const chars2 = collectMatchedChars(r2.fullMap, mEnd.index, mEnd[0].length);
      const allChars = [...chars1, ...chars2];
      if (dashRowIdx !== -1) {
        allChars.push(...rawRows[dashRowIdx].lead);
        usedRows.add(dashRowIdx);
      }
      allChars.forEach((c) => timeCharIds.add(c.id));
      timeLines.push(makeTimeEntry(allChars, mStart[1], mStart[2], mEnd[1], mEnd[2]));
      usedRows.add(rIdx);
      usedRows.add(matchedEndIdx);
    }
  }

  timeLines.sort((a, b) => a.y - b.y);
  return { timeLines, timeCharIds };
}

// ───────────────────────── разбор страницы ─────────────────────────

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

  // Разделение колонки дней и колонки времени:
  // Приоритет — ориентация глифов (вертикальные названия дней слева никогда не съедают «1» у «10.15»).
  const leftZoneLimit = timeHeader ? Math.min(68, Math.max(36, timeHeader.x0 + 12)) : 52;
  const verticalDayChars = bodyChars.filter((c) => c.isVertical && c.xMid < leftZoneLimit);

  let dayColChars;
  let dayCharIds;
  let xTimeMin;

  if (verticalDayChars.length >= 3) {
    dayColChars = verticalDayChars;
    dayCharIds = new Set(verticalDayChars.map((c) => c.id));
    const maxDayX = Math.max(...verticalDayChars.map((c) => c.x1));
    xTimeMin = Math.max(0, maxDayX - 2);
  } else {
    const xDayEnd = timeHeader ? Math.min(38, Math.max(22, timeHeader.x0 - 18)) : 32;
    dayColChars = bodyChars.filter((c) => c.xMid < xDayEnd);
    dayCharIds = new Set(dayColChars.map((c) => c.id));
    xTimeMin = xDayEnd;
  }

  const timeScanLimitX = timeHeader ? Math.min(150, Math.max(105, timeHeader.x1 + 48)) : 125;
  const timeCandidates = bodyChars.filter(
    (c) => !dayCharIds.has(c.id) && !c.isVertical && c.xMid >= xTimeMin && c.xMid < timeScanLimitX
  );

  const { timeLines, timeCharIds } = extractTimeLines(timeCandidates);
  if (!timeLines.length) return { group: detectedGroup, days: [] };

  const maxTimeX1 = Math.max(...timeLines.map((t) => t.x1));

  const contentChars = bodyChars.filter(
    (c) => !dayCharIds.has(c.id) && !timeCharIds.has(c.id) && !c.isVertical
  );
  const contentRows = clusterRows(contentChars, 3.2);

  const rowWordLists = contentRows.map((r) => splitIntoWords(r, 2.0)).filter((w) => w.length);
  const audAnchorX = audHeader ? audHeader.x0 : 345;
  const minAllowedRoomX = Math.max(maxTimeX1 + 85, 180);

  const detectedRoomXs = [];
  for (const words of rowWordLists) {
    const segs = groupWordsIntoSegments(words, 9.0);
    const cand = segs[segs.length - 1];
    if (cand && cand.x0 >= minAllowedRoomX && cand.x0 >= audAnchorX - 62 && ROOM_LOOK_REGEX.test(cand.text)) {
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

  const subjLines = [];
  const roomLines = [];

  for (const words of rowWordLists) {
    const rowSubj = [];
    const rowRoom = [];
    let openParens = 0;
    let inRowRoom = false;
    for (const w of words) {
      const startsAddressInRightHalf =
        openParens <= 0 && w.x0 >= minAllowedRoomX && ADDR_WORD_START_REGEX.test(w.text);
      const toRoom =
        inRowRoom ||
        startsAddressInRightHalf ||
        (w.x0 >= xRoomStart && !(openParens > 0 && w.text.endsWith(")")));
      if (toRoom) {
        inRowRoom = true;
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

  // Склейка двух половин 45-минутных пар с сохранением перерыва внутри пары
  const slots = [];
  let i = 0;
  while (i < timeLines.length) {
    const t1 = timeLines[i];
    const s1 = t1.startMin;
    const e1 = t1.endMin;
    const d1 = e1 - s1;

    if (i + 1 < timeLines.length) {
      const t2 = timeLines[i + 1];
      const s2 = t2.startMin;
      const e2 = t2.endMin;
      const d2 = e2 - s2;
      const breakGap = s2 - e1;

      if (d1 >= 30 && d1 <= 52 && d2 >= 30 && d2 <= 52 && breakGap >= 0 && breakGap <= 10) {
        slots.push({
          start: t1.start,
          end: t2.end,
          startMin: s1,
          endMin: e2,
          halves: [`${t1.start}–${t1.end}`, `${t2.start}–${t2.end}`],
          breakStartTime: breakGap > 0 ? t1.end : null,
          breakEndTime: breakGap > 0 ? t2.start : null,
          breakStartMinutes: breakGap > 0 ? e1 : null,
          breakEndMinutes: breakGap > 0 ? s2 : null,
          breakMinutes: breakGap > 0 ? breakGap : 0,
          top: t1.top,
          bottom: t2.bottom,
          y: (t1.top + t2.bottom) / 2,
        });
        i += 2;
        continue;
      }
    }

    slots.push({
      start: t1.start,
      end: t1.end,
      startMin: s1,
      endMin: e1,
      halves: null,
      breakStartTime: null,
      breakEndTime: null,
      breakStartMinutes: null,
      breakEndMinutes: null,
      breakMinutes: 0,
      top: t1.top,
      bottom: t1.bottom,
      y: t1.y,
    });
    i += 1;
  }

  // Разбиение на дни: новый день начинается, когда время «прыгает» назад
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
    const prevGroup = dIdx > 0 ? daySlotGroups[dIdx - 1] : null;
    const nextGroup = dIdx + 1 < daySlotGroups.length ? daySlotGroups[dIdx + 1] : null;
    const dTop = prevGroup
      ? (prevGroup[prevGroup.length - 1].bottom + daySlots[0].top) / 2
      : daySlots[0].top - 12;
    const dBot = nextGroup
      ? (daySlots[daySlots.length - 1].bottom + nextGroup[0].top) / 2
      : daySlots[daySlots.length - 1].bottom + 12;

    const dChars = dayColChars.filter((c) => c.yMid >= dTop && c.yMid <= dBot);
    const [dayName, shortDay, dateStr] = parseDayLabel(dChars, dIdx);
    const isoDate = resolveIsoDate(dateStr, today);

    const lessons = [];
    for (let sIdx = 0; sIdx < daySlots.length; sIdx++) {
      const sl = daySlots[sIdx];
      const yLo = sIdx > 0 ? (daySlots[sIdx - 1].bottom + sl.top) / 2 : sl.top - 5;
      const yHi = sIdx + 1 < daySlots.length ? (sl.bottom + daySlots[sIdx + 1].top) / 2 : sl.bottom + 5;

      let rawSubject = norm(
        subjLines
          .filter((l) => l.y >= yLo && l.y <= yHi)
          .sort((a, b) => a.y - b.y)
          .map((l) => l.text)
          .join(" ")
      );
      let rawRoom = norm(
        roomLines
          .filter((l) => l.y >= yLo && l.y <= yHi)
          .sort((a, b) => a.y - b.y)
          .map((l) => l.text)
          .join(" ")
      );

      [rawSubject, rawRoom] = repairSplitParenthesis(rawSubject, rawRoom);
      [rawSubject, rawRoom] = repairLeakedAddress(rawSubject, rawRoom);
      rawRoom = cleanRoomText(rawRoom);

      // Отсекаем пустые строки и случайный «шум» из одних цифр времени без предмета
      if ((!rawSubject || STRAY_TIME_ONLY_REGEX.test(rawSubject)) && !rawRoom) continue;
      rawSubject = norm(rawSubject.replace(STRAY_TIME_TOKEN_REGEX, " "));
      if (!rawSubject && !rawRoom) continue;

      let examNote = null;
      let subgroupNote = null;
      [rawSubject, examNote] = extractExamNote(rawSubject);
      let cleanSubj;
      [cleanSubj, subgroupNote] = extractSubgroupNote(rawSubject);
      [examNote, subgroupNote] = splitCombinedExamAndSubgroup(examNote, subgroupNote);

      const [roomNumRaw, parsedAddress] = splitRoomAndAddress(rawRoom);
      const roomNum = cleanRoomText(roomNumRaw);
      const finalAddress = parsedAddress
        ? parsedAddress
        : REMOTE_ROOM_REGEX.test(rawRoom) || REMOTE_ROOM_REGEX.test(roomNum)
        ? ""
        : DEFAULT_COLLEGE_ADDRESS;

      const lesson = {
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
      };

      // Добавляем поля перерыва внутри пары, если пара разобрана из двух половин
      if (sl.halves) {
        lesson.halves = sl.halves;
      }
      if (sl.breakMinutes > 0) {
        lesson.breakStartTime = sl.breakStartTime;
        lesson.breakEndTime = sl.breakEndTime;
        lesson.breakStartMinutes = sl.breakStartMinutes;
        lesson.breakEndMinutes = sl.breakEndMinutes;
        lesson.breakMinutes = sl.breakMinutes;
      }

      lessons.push(lesson);
    }

    for (let li = 1; li < lessons.length; li++) {
      const prev = lessons[li - 1];
      const cur = lessons[li];
      if (/^Спортплощадк$/i.test(prev.roomNumber) && /^а\s+(.+)$/i.test(cur.roomNumber)) {
        prev.roomNumber = "Спортплощадка";
        prev.rawRoom = "Спортплощадка";
        const restRoom = cur.roomNumber.replace(/^а\s+/i, "").trim();
        cur.roomNumber = restRoom;
        cur.rawRoom = cur.rawRoom.replace(/^а\s+/i, "").trim();
      }
    }

    days.push({ dayName, shortDayName: shortDay, dateStr, isoDate, lessons });
  }

  return { group: detectedGroup, days };
}

/**
 * Основная точка входа: массив страниц PDF (массив массивов CharBox) -> расписание.
 */
function inferMissingDates(days) {
  const dowIndex = (name) => {
    const low = String(name || "").toLowerCase();
    return WEEKDAYS.findIndex((w) => low.includes(w[0]));
  };
  const shiftIso = (iso, deltaDays) => {
    const d = new Date(iso + "T12:00:00Z");
    if (Number.isNaN(d.getTime())) return null;
    d.setUTCDate(d.getUTCDate() + deltaDays);
    const nextIso = d.toISOString().slice(0, 10);
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    return { isoDate: nextIso, dateStr: `${dd}.${mm}` };
  };

  for (let i = 0; i < days.length; i++) {
    if (days[i].isoDate && days[i].dateStr) continue;
    const curDow = dowIndex(days[i].dayName);
    // Ищем ближайшего соседа с валидной датой
    let anchorIdx = -1;
    for (let dist = 1; dist < days.length; dist++) {
      if (i - dist >= 0 && days[i - dist].isoDate) { anchorIdx = i - dist; break; }
      if (i + dist < days.length && days[i + dist].isoDate) { anchorIdx = i + dist; break; }
    }
    if (anchorIdx === -1) continue;
    const ancDow = dowIndex(days[anchorIdx].dayName);
    let delta = i - anchorIdx;
    if (curDow !== -1 && ancDow !== -1) {
      delta = curDow - ancDow;
      if (i > anchorIdx && delta <= 0) delta += 7;
      if (i < anchorIdx && delta >= 0) delta -= 7;
    }
    const inferred = shiftIso(days[anchorIdx].isoDate, delta);
    if (inferred) {
      days[i].isoDate = inferred.isoDate;
      days[i].dateStr = inferred.dateStr;
    }
  }
  return days;
}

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
  inferMissingDates(allDays);
  return { group, days: allDays };
}
