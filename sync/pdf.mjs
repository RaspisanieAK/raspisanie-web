// Достаёт из PDF отдельные символы с координатами и ориентацией — как PDFTextStripper в Android-приложении.
// Помечает вертикальный текст (названия дней в расписании АК нарисованы вертикально),
// чтобы парсер никогда не путал их с цифрами времени в соседней колонке.
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

export async function extractPages(data) {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(data),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
  }).promise;

  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const H = viewport.height;
    const content = await page.getTextContent();
    const chars = [];
    let id = 0;

    for (const item of content.items) {
      const str = item.str;
      if (!str) continue;
      const [a, b, c, d, e, f] = item.transform;

      // Направление строки и направление «вверх» глифа в координатах страницы
      const len = Math.hypot(a, b) || 1;
      const dx = a / len;
      const dy = b / len;
      const plen = Math.hypot(c, d) || 1;
      const ux = c / plen;
      const uy = d / plen;
      const isVertical = Math.abs(dy) > Math.abs(dx);

      const h = Math.max(item.height || plen, 4);
      const w = Math.max(item.width || len * str.length * 0.5, 1);
      const per = w / Math.max(str.length, 1);

      for (let k = 0; k < str.length; k++) {
        const s0 = per * k;
        const s1 = per * (k + 1);
        const ax = e + dx * s0;
        const ay = f + dy * s0;
        const bx = e + dx * s1;
        const by = f + dy * s1;

        const corners = [
          [ax, ay],
          [bx, by],
          [ax + ux * h, ay + uy * h],
          [bx + ux * h, by + uy * h],
        ].map(([x, y]) => [x, H - y]);

        const xs = corners.map((q) => q[0]);
        const ys = corners.map((q) => q[1]);
        const x0 = Math.min(...xs);
        const x1 = Math.max(...xs);
        const top = Math.min(...ys);
        const bottom = Math.max(...ys);

        chars.push({
          id: id++,
          x0,
          x1,
          top,
          bottom,
          xMid: (x0 + x1) / 2,
          yMid: (top + bottom) / 2,
          isVertical,
          text: str[k],
        });
      }
    }
    pages.push(chars);
    page.cleanup();
  }
  await doc.destroy();
  return pages;
}
