// Скачивает расписание с сайта колледжа, разбирает PDF и сохраняет готовые JSON в data/.
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { extractPages } from "./pdf.mjs";
import { parsePdfPages, PARSER_VERSION } from "./parser.mjs";

const PAGE_URL = "https://akcollege.ru/raspisanie-zanyatij/";
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(root, "data");
const groupsDir = join(dataDir, "s");

let cookie = "beget=begetok";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, binary = false) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const resp = await fetch(url, {
        headers: {
          "User-Agent": UA,
          Cookie: cookie,
          Referer: PAGE_URL,
          "Accept-Language": "ru-RU,ru;q=0.9",
        },
        redirect: "follow",
      });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      if (binary) return Buffer.from(await resp.arrayBuffer());
      return await resp.text();
    } catch (e) {
      if (attempt === 3) throw e;
      await sleep(1500 * attempt);
    }
  }
}

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

async function fetchGroupLinks() {
  let html = await get(PAGE_URL);
  // Сайт иногда отдаёт JS-заглушку, которая ставит cookie и перезагружает страницу
  const stub = html.match(/document\.cookie\s*=\s*['"]([^'";]+)/);
  if (stub && html.length < 4000) {
    cookie = stub[1];
    html = await get(PAGE_URL);
  }

  const links = [];
  const seen = new Set();
  const re = /<a\b[^>]*href="([^"]+\.pdf)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const rawUrl = decodeEntities(m[1]);
    const text = decodeEntities(m[2].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
    const url = new URL(rawUrl, PAGE_URL).toString();
    if (!/\.pdf$/i.test(decodeURI(url).split("?")[0])) continue;
    if (seen.has(url)) continue;
    seen.add(url);

    const fileName = decodeURI(url).split("/").pop().replace(/\.pdf$/i, "");
    const name = text && text.length <= 40 ? text : fileName.toUpperCase();
    links.push({ name, url, slug: slugify(fileName) });
  }
  return links.sort((a, b) => a.name.localeCompare(b.name, "ru"));
}

function slugify(s) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "group";
}

function uniqueSlug(link, used) {
  let slug = link.slug;
  let n = 2;
  while (used.has(slug)) slug = `${link.slug}-${n++}`;
  used.add(slug);
  return slug;
}

function writeJson(path, obj) {
  mkdirSync(dirname(path), { recursive: true });
  const next = JSON.stringify(obj);
  let prev = null;
  try {
    prev = readFileSync(path, "utf8");
  } catch {
    /* файла ещё нет */
  }
  if (prev === next) return false;
  writeFileSync(path, next);
  return true;
}

async function main() {
  mkdirSync(groupsDir, { recursive: true });

  console.log("Загружаю список групп…");
  const links = await fetchGroupLinks();
  console.log("Найдено групп:", links.length);

  const used = new Set();
  const index = [];
  const errors = [];
  let changed = false;

  for (const link of links) {
    link.slug = uniqueSlug(link, used);
    const started = Date.now();
    try {
      const pdf = await get(link.url, true);
      if (pdf.slice(0, 4).toString() !== "%PDF") throw new Error("не PDF");

      const pages = await extractPages(pdf);
      const { group, days } = parsePdfPages(pages, link.name);
      if (!days.some((d) => d.lessons.length)) throw new Error("расписание пустое");

      const payload = {
        groupName: group || link.name,
        sourceUrl: link.url,
        days,
      };
      if (writeJson(join(groupsDir, `${link.slug}.json`), payload)) changed = true;
      index.push({ name: link.name, slug: link.slug, url: link.url, days: days.length });
      console.log(
        `  ok  ${link.name} — ${days.length} дн., ${days.reduce((a, d) => a + d.lessons.length, 0)} пар (${Date.now() - started} мс)`
      );
    } catch (e) {
      console.error(`  !!  ${link.name}: ${e.message}`);
      errors.push(link.name);
      // Оставляем старый файл, если он уже был скачан раньше
      const old = join(groupsDir, `${link.slug}.json`);
      if (existsSync(old)) {
        try {
          const prev = JSON.parse(readFileSync(old, "utf8"));
          index.push({ name: link.name, slug: link.slug, url: link.url, days: prev.days?.length ?? 0 });
        } catch {
          /* ignore */
        }
      }
    }
    await sleep(150);
  }

  // Чистим устаревшие JSON (например, d-116-1.json после смены PDF на d-116.json),
  // но только если успешно разобрали большинство групп.
  if (index.length >= Math.max(10, Math.floor(links.length * 0.5))) {
    const activeFiles = new Set(index.map((g) => `${g.slug}.json`));
    for (const file of readdirSync(groupsDir)) {
      if (file.endsWith(".json") && !activeFiles.has(file)) {
        unlinkSync(join(groupsDir, file));
        changed = true;
      }
    }
  }

  // Время «обновлено» меняем только когда расписание реально поменялось,
  // иначе каждый час появлялся бы пустой коммит.
  const indexPath = join(dataDir, "index.json");
  let generatedAt = new Date().toISOString();
  if (!changed) {
    try {
      const prev = JSON.parse(readFileSync(indexPath, "utf8"));
      if (prev.generatedAt && prev.parserVersion === PARSER_VERSION) generatedAt = prev.generatedAt;
    } catch {
      /* ignore */
    }
  }

  writeJson(indexPath, {
    generatedAt,
    parserVersion: PARSER_VERSION,
    groups: index.sort((a, b) => a.name.localeCompare(b.name, "ru")),
  });

  console.log(`\nГотово: ${index.length} групп, ошибок: ${errors.length}`);
  if (errors.length) console.log("Не удалось обновить:", errors.join(", "));
  if (!index.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
