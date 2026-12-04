# Расписание АК — веб-версия

Сайт-приложение с расписанием занятий Академического колледжа.
Открывается в браузере, на iPhone добавляется на экран Домой и работает как обычное приложение.

## Как это устроено

- `index.html`, `styles.css`, `app.js` — сам сайт (GitHub Pages).
- `data/index.json` — список групп.
- `data/s/<группа>.json` — расписание конкретной группы.
- `sync/` — программа, которая раз в час скачивает PDF с сайта колледжа,
  разбирает их и обновляет файлы в `data/`.
- `.github/workflows/sync.yml` — запускает эту программу по расписанию.

## Что нужно один раз сделать в настройках репозитория

1. Settings → Pages → Source: Deploy from a branch, ветка `main`, папка `/ (root)`.
2. Settings → Actions → General → Workflow permissions → **Read and write permissions**.
   Без этого GitHub не сможет сохранять обновлённое расписание.

## Обновить расписание вручную

Actions → «Обновление расписания» → Run workflow.

## Автор

@CleanSZ — https://t.me/CleanSZ
Канал обновлений — https://t.me/raspisanieAK
