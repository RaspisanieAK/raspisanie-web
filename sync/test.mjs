// Проверка разбора одного PDF: node test.mjs <файл.pdf>
import { readFileSync } from "node:fs";
import { extractPages } from "./pdf.mjs";
import { parsePdfPages, PARSER_VERSION } from "./parser.mjs";

const file = process.argv[2];
const data = readFileSync(file);
const pages = await extractPages(data);
const { group, days } = parsePdfPages(pages, "");
console.log(`Группа: ${group} (parser v${PARSER_VERSION})`);
for (const d of days) {
  console.log(`\n${d.dayName} ${d.dateStr} (${d.isoDate})`);
  for (const l of d.lessons) {
    const brk = l.breakMinutes ? ` [перерыв ${l.breakStartTime}–${l.breakEndTime}, ${l.breakMinutes} мин]` : "";
    console.log(
      `  ${l.pairNumber}. ${l.startTime}-${l.endTime}${brk} | ${l.subject}` +
        (l.subgroupNote ? ` [${l.subgroupNote}]` : "") +
        (l.examNote ? ` {${l.examNote}}` : "") +
        ` | ${l.roomNumber} | ${l.address}`
    );
  }
}
