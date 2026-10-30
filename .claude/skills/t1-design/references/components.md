# Компоненты и раскладки Т1

Все паттерны сняты с шаблонов «Презентация_блоки_с_текстом» и «Презентация_доп_1/2» (2026) и переведены в веб. Классы Tailwind рассчитаны на тему `tokens/shadcn-globals.css` (`bg-brand`, `bg-card`, `text-navy` и т. д.). Для чистого CSS используйте переменные из `tokens/t1-tokens.css`.

## Сетка страницы
- Белый фон. Поля страницы `clamp(16px, 3.5vw, 52px)`, контейнер до 1440px.
- Шапка страницы как у слайда: **заголовок слева сверху** (bold, navy, 32–40px, допускается в 2 строки, line-height 1.05), **знак «+|» справа сверху** (или логотип в хедере приложения).
- Под заголовком — сетка плашек 2/3/4/5 колонок с зазором **24px**. Плашки в ряду одной высоты.
- Ритм: заголовок → 48–64px → контент. Внутри плашки — padding 20px, между заголовком и текстом 8–12px.

```html
<header class="flex items-start justify-between gap-6 px-[clamp(16px,3.5vw,52px)] pt-12">
  <h1 class="text-[40px] font-bold leading-[1.05] text-navy">Подбор GPU<br>и расчёт TCO</h1>
  <img src="/logo/t1-sign-blue.svg" alt="Т1" class="h-10 w-auto">
</header>
```

## Плашки (карточки) — основной блок
| Вариант | Фон | Заголовок | Текст | Когда |
|---|---|---|---|---|
| Светлая | `#ECF2F9` | `#1DAFF7`, bold 18–20px | navy 16px | по умолчанию, списки задач/фич |
| Бренд | `#1DAFF7` | white, bold 18–24px | white 16px | главная мысль, цель, итог, выбранный вариант |
| Глубокая | `#0059AA` | white, bold | white | акцент №2 (одна на экран), контраст к бренд-плашкам |
| С шапкой | шапка `#1DAFF7` + тело `#ECF2F9` | white bold в шапке | navy | этапы, результаты с цифрой внизу |

Общее: радиус 12px, **без тени и без рамки**, иконка 32px линейная в правом верхнем углу (на светлой — `#1DAFF7`, на бренд/глубокой — белая).

```html
<!-- светлая плашка -->
<article class="rounded-xl bg-card p-5 flex flex-col gap-2">
  <div class="flex items-start justify-between gap-4">
    <h3 class="text-[20px] font-bold leading-tight text-brand">Подбор конфигурации<br>за минуту</h3>
    <svg class="size-8 shrink-0 text-brand" ...stroke="currentColor" stroke-width="2"></svg>
  </div>
  <p class="text-base text-navy">Сравниваем GPU по цене, памяти и скорости инференса</p>
</article>

<!-- бренд-плашка (главная мысль) — во всю ширину над сеткой -->
<section class="rounded-xl bg-brand p-6 text-white flex gap-4 items-start">
  <svg class="size-10 shrink-0" ...></svg>
  <div><h2 class="text-[24px] font-bold leading-tight">Цель — снизить TCO кластера на 30%</h2>
  <p class="mt-1 text-base">Сюда — одна-две строки пояснения</p></div>
</section>
```
⚠️ Белый текст на `#1DAFF7` — контраст 2.5:1. Это фирменный приём, но используйте его только для заголовков ≥ 20px bold и коротких строк. Мелкий текст, подписи и формы на голубом не размещать.

## Метрики (крупные цифры)
Как «850+ клиентов», «26 000 сотрудников»: число 40–56px bold (navy на белом/светлой плашке, белое на бренд-плашке), «+», «%» или единица — тем же размером или 60%, подпись под ним 14px muted, до 2 строк.
```html
<div class="rounded-xl bg-card p-5">
  <div class="text-[48px] font-bold leading-none text-navy tabular-nums">−32<span class="text-[28px]">%</span></div>
  <p class="mt-2 text-sm text-muted-foreground">TCO за 3 года против текущей<br>конфигурации</p>
</div>
```
С иконкой (вариант из шаблона «Текст и данные»): иконка-кошелёк 32px `#1DAFF7` + «XX» 32px bold `#1DAFF7` + «млн руб.» 20px bold `#1DAFF7`.

## Таблицы
- Без вертикальных линий и зебры. Заголовки столбцов — `#1DAFF7`, bold 14–16px.
- Под шапкой — линия 1px navy; между строками — 1px `#D5DFEA`. Высота строки 44–48px, padding по горизонтали 8–12px.
- Цифры — bold, `tabular-nums`, по левому краю колонки (как в шаблоне) или по правому для денег.
- **Выделенный столбец** (рекомендованный вариант, итог) — фон `#ECF2F9` и цифры `#1DAFF7`.
- Hover строки — `#C7F1FF` на 40% непрозрачности.

```html
<table class="w-full text-sm">
  <thead><tr class="border-b border-navy text-left text-brand font-bold">
    <th class="py-3 px-3">Конфигурация</th><th class="px-3">CAPEX</th><th class="px-3 bg-card">TCO, 3 года</th></tr></thead>
  <tbody class="[&_tr]:border-b [&_tr]:border-border">
    <tr><td class="py-3 px-3">8× H100 80 ГБ</td><td class="px-3 font-bold tabular-nums">42,1 млн руб.</td><td class="px-3 bg-card font-bold text-brand tabular-nums">71,4 млн руб.</td></tr>
  </tbody>
</table>
```

## Таймлайн и этапы
- Горизонтальная линия 2px `#1DAFF7` со стрелкой на конце, на ней — кружки 32px `#1DAFF7` с белой цифрой (bold).
- Над/под кружками — светлые плашки этапов, соединённые с линией вертикальной линией 1–2px.
- Полоса периодов — сегменты-«таблетки» (radius full) `#1DAFF7` с белым текстом 12–14px bold, первый (исходный) сегмент — `#ECF2F9` с navy-текстом; сегменты слегка перекрывают друг друга белой обводкой.
- Степпер в формах — тот же язык: пройденный шаг — кружок `#1DAFF7`, текущий — обводка 2px `#1DAFF7`, будущий — `#C3C3C3`.

## Кнопки и контролы
| Вариант | Стиль |
|---|---|
| Primary | bg `#017FAD`, text white, bold 16px, radius 8px, h 44–48px, px 20px; hover `#0059AA` |
| Brand (hero, промо, финальный CTA) | bg `#1DAFF7`, text white, bold ≥ 18px, h 52–56px |
| Secondary | bg `#ECF2F9`, text navy, hover `#C7F1FF` |
| Ghost / link | text `#017FAD`, без фона, hover — подчёркивание |
| Destructive | bg `#E5262A`, white |

- Инпуты: белый фон, рамка 1px `#D5DFEA`, radius 8px, h 44px, фокус — кольцо 2px `#1DAFF7`. Лейбл над полем 14px medium navy, подсказка под полем 12–14px muted.
- Чипы/фильтры/сегменты: таблетки radius full, невыбранный `#ECF2F9` navy, выбранный `#1DAFF7` white bold.
- Бейджи статуса: таблетка 12px bold; инфо — `#C7F1FF`/navy, ок — зелёный 10% фон, ошибка — красный 10% фон.
- Переключатели и чекбоксы — включённое состояние `#1DAFF7`.

## Обложка раздела / hero
```html
<section class="relative overflow-hidden bg-[#F4F4F4] min-h-[420px] px-[clamp(16px,3.5vw,52px)] py-12">
  <h1 class="text-[56px] font-bold leading-[1.0] text-navy max-w-[14ch]">Конфигуратор GPU-кластеров</h1>
  <!-- фирменные полосы: прозрачный → голубой, с «пиксельной» ступенькой -->
  <div aria-hidden class="absolute right-0 bottom-0 w-[70%] h-[55%]">
    <div class="absolute right-[8%] top-0 h-[22%] w-full bg-gradient-to-r from-transparent via-[#AFE0FF] to-[#1DAFF7]"></div>
    <div class="absolute right-[14%] top-[22%] h-[22%] w-[90%] bg-gradient-to-r from-transparent via-[#AFE0FF] to-[#1DAFF7]"></div>
    <div class="absolute right-[8%] top-[44%] h-[56%] w-[85%] bg-gradient-to-r from-transparent to-[#1DAFF7]"></div>
    <div class="absolute right-0 top-[-40%] h-[84%] w-[8%] bg-gradient-to-b from-transparent to-[#1DAFF7]"></div>
  </div>
</section>
```
Альтернатива — голубая обложка: `bg-brand`, белый заголовок 56–72px black/bold, `cover-plus.webp` справа, белый логотип слева снизу.

## Схемы и диаграммы
- Узлы — плашки `#1DAFF7` (основные) / `#0059AA` (ключевой) / `#ECF2F9` (второстепенные), radius 8–12px, белый или navy bold текст.
- Связи — линии 1.5–2px `#1DAFF7`, стрелки-треугольники, углы под 90°.
- Круговые — кольцо (donut) толщиной 10–14px: значение `#1DAFF7`, остаток `#AFE0FF`/`#ECF2F9`, число в центре bold navy.
- Пирамиды/воронки — ступени от `#0059AA` (верх/главное) к `#1DAFF7` и `#AFE0FF`.
- Графики: серии в порядке `#1DAFF7`, `#0059AA`, `#AFE0FF`, `#03182B`, `#C3C3C3`; сетка — только горизонтальная, 1px `#ECF2F9`; подписи осей 12px muted; без 3D, теней и градиентов в столбцах.

## Иконки
Линейные, обводка 2px, скруглённые концы (стиль Lucide / Solar Linear подходит). Цвет `#1DAFF7` на светлом, белый на голубом/тёмном. Размер 24px в UI-контролах, 32px в плашках, 40px на бренд-плашках. Без заливок и многоцветных иконок.

## Анимация
Сдержанно: 120–200ms, `cubic-bezier(.2,.8,.2,1)`. Допустимо: появление плашек снизу на 8px с fade, рост чисел в метриках, заполнение кольца/полос графика. Не использовать: bounce, параллакс-шум, неоновые «глоу»-эффекты, glassmorphism на интерфейсных элементах (стекло — только в 3D-иллюстрациях), конфетти, курсоры-эффекты из Aceternity/Magic UI.

## Чего избегать
- Фиолетово-розовые градиенты, тёмные «AI-неон» темы по умолчанию, glassmorphism-карточки.
- Тени у карточек, рамки у плашек, скругления > 16px у карточек.
- Голубой текст мелким кеглем на белом/светлом (контраст ниже нормы) — для ссылок и мелкого текста берите `#017FAD`.
- Больше двух бренд-плашек `#1DAFF7` и больше одной глубокой `#0059AA` на экране — теряется акцент.
- Шрифты кроме ALS Hauss (фолбэк — Arial). Никаких Inter/Roboto «по умолчанию», если ALS Hauss подключён.
- Капслок в заголовках, курсив для акцентов (акцент — цвет или bold).
