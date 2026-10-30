# t1-design — скилл для вёрстки в стиле Т1

## Установка
- **Claude Code / Claude**: положить папку в репозиторий как `.claude/skills/t1-design/` (вся папка, с assets). Агент сам подхватит скилл, когда речь о UI в стиле Т1; можно вызвать явно: «используй скилл t1-design».
- **Cursor**: скопировать папку в `docs/t1-design/` и создать `.cursor/rules/t1-design.mdc` с текстом:
  `Для любого UI следуй docs/t1-design/SKILL.md; перед вёрсткой читай docs/t1-design/references/components.md, перед текстами — references/copy.md.`
- **shadcn/ui-проект**: `tokens/shadcn-globals.css` → `app/globals.css`; `assets/fonts/*` → `public/fonts/`; `assets/logo/*` → `public/logo/`. В `components/ui/card.tsx` убрать `border` и `shadow-sm` у Card.

## Важно
- Шрифт ALS Hauss и логотипы — материалы Т1. Держать репозиторий приватным или исключить `assets/fonts` из публичного репо (фолбэк — Arial).
- Цвета и сетка сняты с шаблонов презентаций Т1 2026; официального логобука в источниках не было. Значения с пометкой [derived] — инженерные допущения для UI.
- `examples/mockups/` — эталон вида: концепты экранов со слайдов 11–13 презентации и дизайн-система со слайда 29.
- `examples/components.html` — экран «Новый расчёт» по макету слайда 11 в нашей палитре и с иконками Solar, плюс все статусы и кнопки: открыть в браузере.

## ИИ-конфигуратор (Vite + React на JavaScript)
- Начать с `references/ai-configurator.md`.
- `tokens/ai-configurator-theme.css` → `src/index.css`; шрифт Inter подключается из Google Fonts в самой теме, ALS Hauss не нужен.
- `assets/logo/*` → `public/logo/`, нужные иллюстрации из `assets/illustrations/` → `public/illustrations/`.
- В `src/components/ui/card.jsx` убрать `border` и `shadow-sm`.
- Репозиторий публичный? Папку `assets/fonts/` не коммитить (лицензия Т1) — в проекте она и не используется.
