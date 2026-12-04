// Перемены между парами: 5-45 минут
export function addBreaks(lessons) {
  if (!lessons || !lessons.length) return [];
  const out = [];
  let prevEnd = null;
  for (let i = 0; i < lessons.length; i++) {
    const l = lessons[i];
    // Добавляем перемену, если разрыв 5–45 минут
    if (prevEnd && l.startMin - prevEnd >= 5 && l.startMin - prevEnd <= 45) {
      const mins = l.startMin - prevEnd;
      out.push({ type: "break", minutes: mins, startMin: prevEnd, endMin: l.startMin });
    }
    out.push(l);
    prevEnd = l.endMin;
  }
  return out;
}

export function hexToRgba(hex, alpha) {
  const m = hex.match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return `rgba(0,122,255,${alpha})`;
  return `rgba(${parseInt(m[1],16)},${parseInt(m[2],16)},${parseInt(m[3],16)},${alpha})`;
}