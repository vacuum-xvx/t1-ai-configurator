// Режим обучения: при первом входе – короткий тур по главному, дальше – по кнопке «Обучение».
// Шаг подсвечивает элемент с data-tour; если его нет на странице, карточка просто по центру.
// Подсветка и карточка не прыгают, а плавно переезжают от шага к шагу.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ArrowLeft, ArrowRight, GraduationCap, X } from 'lucide-react';
import { Button } from './button';

const DONE_KEY = 'aic-tour-done';

const allSteps: { target?: string; path?: string; title: string; text: string }[] = [
  {
    title: 'Что умеет сервис',
    text: 'Подсказывает, какой сервер нужен под нейросеть заказчика, сколько он стоит и как быстро будет отвечать. Покажем главное за минуту.',
  },
  {
    target: 'tasks',
    path: '/',
    title: 'Что нужно сделать?',
    text: '«Новая сборка» – подобрать сервер под модель.\n«Своё оборудование» – проверить, хватит ли сервера заказчика.\n«Что потянет сборка» – подобрать модели для сервера.',
  },
  {
    target: 'wizard',
    path: '/',
    title: 'Перенесите требования по шагам',
    text: 'Модель, нагрузка, нужная скорость – три шага, как в ТЗ. Пишите цифры как есть, остальное сервис посчитает сам.',
  },
  {
    target: 'nav-catalog',
    title: 'Каталог',
    text: 'Здесь нейросети, видеокарты и сборки. Сервер заказчика добавьте во вкладке «Сборки»: процессор, память и диски можно найти в прайсах поставщиков – цена посчитается сама.',
  },
  {
    target: 'nav-stands',
    title: 'Проверка на настоящем сервере',
    text: 'Расчёт можно проверить на стенде – это живой сервер с видеокартами. Результаты проверок делают следующие расчёты точнее.',
  },
  {
    target: 'nav-compare',
    title: 'Сравнение и предложение',
    text: 'Отметьте два варианта, сравните их и отправьте заказчику ссылку или готовое коммерческое предложение. Обучение можно пройти снова кнопкой «Обучение» вверху.',
  },
];

type Box = { top: number; left: number; width: number; height: number };

const GAP = 16;
const PAD = 8;
// Мягкое торможение в конце: переезд читается, но не тянется
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
const MOVE_MS = 650;

function findTarget(name?: string): HTMLElement | null {
  if (!name) return null;
  // Одинаковые метки бывают в двух меню (боковое и мобильное) – берём видимую
  return (
    [...document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)].find(
      (element) => element.getClientRects().length > 0
    ) ?? null
  );
}

export default function Tour({ demo = false }: { demo?: boolean }) {
  // Демо-входу не рассказываем про стенды – их у него нет
  const steps = demo ? allSteps.filter(({ target }) => target !== 'nav-stands') : allSteps;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [step, setStep] = useState<number | null>(() =>
    localStorage.getItem(DONE_KEY) ? null : 0
  );
  const [box, setBox] = useState<Box | null>(null);
  const [cardHeight, setCardHeight] = useState(280);
  // Анимируем только переезд к новому шагу. Пока страница прокручивается или меняет размер,
  // подсветка идёт за элементом без задержки – иначе она «плавает» и догоняет его.
  const [settledStep, setSettledStep] = useState<number | null>(null);
  const animate = settledStep !== step;
  const cardRef = useRef<HTMLDivElement>(null);
  const current = step == null ? null : steps[step];

  // Высоту карточки берём сразу при каждом изменении, а не раз в 300 мс:
  // иначе карточка встаёт по высоте прошлого шага и потом подпрыгивает
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    setCardHeight(card.offsetHeight);
    const observer = new ResizeObserver(() => setCardHeight(card.offsetHeight));
    observer.observe(card);
    return () => observer.disconnect();
  }, [step]);

  useEffect(() => {
    if (step == null) return;
    const timer = window.setTimeout(() => setSettledStep(step), MOVE_MS + 80);
    return () => window.clearTimeout(timer);
  }, [step]);

  const measure = useCallback(() => {
    const element = findTarget(current?.target);
    if (!element) return setBox(null);
    const rect = element.getBoundingClientRect();
    setBox((old) =>
      old &&
      old.top === rect.top &&
      old.left === rect.left &&
      old.width === rect.width &&
      old.height === rect.height
        ? old
        : { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
    );
  }, [current?.target]);

  useEffect(() => {
    if (current?.path && current.path !== pathname) navigate(current.path);
  }, [current?.path, navigate, pathname]);

  useLayoutEffect(() => {
    if (!current) return;
    findTarget(current.target)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const frame = window.requestAnimationFrame(measure);
    // Страница могла ещё догружаться: перемеряем, пока тур открыт
    const timer = window.setInterval(measure, 300);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [current, measure, pathname]);

  const finish = useCallback(() => {
    localStorage.setItem(DONE_KEY, '1');
    setStep(null);
    setBox(null);
  }, []);

  const go = useCallback(
    (next: number) => (next >= steps.length ? finish() : setStep(Math.max(0, next))),
    [finish, steps.length]
  );

  // Стрелки листают, Esc закрывает
  useEffect(() => {
    if (step == null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish();
      if (event.key === 'ArrowRight' || event.key === 'Enter') go(step + 1);
      if (event.key === 'ArrowLeft') go(step - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish, go, step]);

  const restart = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => setStep(0)}
      title="Пройти обучение заново"
    >
      <GraduationCap aria-hidden /> <span className="hidden sm:inline">Обучение</span>
    </Button>
  );

  if (step == null || !current) return restart;

  const viewW = window.innerWidth;
  const viewH = window.innerHeight;
  const cardWidth = Math.min(540, viewW - 2 * GAP);
  // Подсветка без цели – точка в центре: тень затемняет весь экран, переезд остаётся плавным
  const spot = box
    ? {
        top: box.top - PAD,
        left: box.left - PAD,
        width: box.width + 2 * PAD,
        height: box.height + 2 * PAD,
      }
    : { top: viewH / 2, left: viewW / 2, width: 0, height: 0 };
  // Карточка – под элементом, если влезает, иначе над ним, иначе сбоку; без цели – по центру
  let cardTop: number;
  let cardLeft: number;
  if (box) {
    const below = spot.top + spot.height + GAP;
    const above = spot.top - GAP - cardHeight;
    const side = spot.left + spot.width + GAP;
    if (below + cardHeight <= viewH - GAP) {
      cardTop = below;
      cardLeft = spot.left;
    } else if (above >= GAP) {
      cardTop = above;
      cardLeft = spot.left;
    } else {
      cardTop = spot.top;
      cardLeft = side + cardWidth <= viewW - GAP ? side : spot.left - GAP - cardWidth;
    }
  } else {
    cardTop = (viewH - cardHeight) / 2;
    cardLeft = (viewW - cardWidth) / 2;
  }
  cardTop = Math.min(Math.max(GAP, cardTop), Math.max(GAP, viewH - cardHeight - GAP));
  cardLeft = Math.min(Math.max(GAP, cardLeft), viewW - cardWidth - GAP);

  const snap = (value: number) =>
    Math.round(value * window.devicePixelRatio) / window.devicePixelRatio;

  // Двигаем через transform – его анимирует видеокарта; top/left с огромной тенью-затемнением
  // перерисовывали весь экран на каждом кадре и подёргивались
  const move = animate
    ? ['transform', 'width', 'height'].map((p) => `${p} ${MOVE_MS}ms ${EASE}`).join(', ')
    : 'none';
  const last = step === steps.length - 1;

  return (
    <>
      {restart}
      <div
        className="fixed inset-0 z-[60] animate-in duration-300 fade-in"
        aria-hidden
        onClick={finish}
      >
        <div
          className="pointer-events-none absolute rounded-2xl motion-reduce:transition-none"
          style={{
            top: 0,
            left: 0,
            width: spot.width,
            height: spot.height,
            transform: `translate3d(${spot.left}px, ${spot.top}px, 0)`,
            willChange: 'transform, width, height',
            transition: move,
            boxShadow: box
              ? '0 0 0 3px var(--primary), 0 0 0 9999px rgb(3 24 43 / 0.55)'
              : '0 0 0 9999px rgb(3 24 43 / 0.55)',
          }}
        />
      </div>
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        className="fixed z-[61] overflow-hidden rounded-2xl bg-background shadow-2xl animate-in duration-500 fade-in motion-reduce:transition-none"
        style={{
          top: snap(cardTop),
          left: snap(cardLeft),
          width: cardWidth,
          maxHeight: viewH - 2 * GAP,
          overflowY: 'auto',
          transition: animate
            ? ['top', 'left'].map((prop) => prop + ' ' + MOVE_MS + 'ms ' + EASE).join(', ')
            : 'none',
        }}
      >
        <div className="h-1.5 bg-muted">
          <div
            className="h-full bg-primary"
            style={{
              width: `${((step + 1) / steps.length) * 100}%`,
              transition: `width ${MOVE_MS}ms ${EASE}`,
            }}
          />
        </div>
        <div className="p-5 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-link tabular-nums">
              Шаг {step + 1} из {steps.length}
            </span>
            <button
              type="button"
              aria-label="Закрыть обучение"
              className="-m-1 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={finish}
            >
              <X className="size-5" />
            </button>
          </div>
          {/* key – чтобы текст нового шага мягко проявлялся, а не подменялся */}
          <div key={step} className="animate-in duration-200 fade-in motion-reduce:animate-none">
            <h2 id="tour-title" className="mt-4 text-xl sm:text-2xl leading-tight font-bold">
              {current.title}
            </h2>
            <p className="mt-3 text-sm leading-6 sm:text-base sm:leading-7 whitespace-pre-line text-foreground/90">
              {current.text}
            </p>
          </div>
          <div className="mt-6 flex items-center gap-2">
            <button
              type="button"
              className="mr-auto text-sm font-medium text-muted-foreground hover:text-foreground"
              onClick={finish}
            >
              Пропустить
            </button>
            {step > 0 && (
              <Button type="button" variant="outline" onClick={() => go(step - 1)}>
                <ArrowLeft aria-hidden /> Назад
              </Button>
            )}
            <Button type="button" className="min-w-32 font-semibold" onClick={() => go(step + 1)}>
              {last ? 'Понятно' : 'Дальше'} {!last && <ArrowRight aria-hidden />}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
