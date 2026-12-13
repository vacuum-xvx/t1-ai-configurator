// Режим обучения: при первом входе – короткий тур по главному, дальше – по кнопке «Обучение».
// Шаг подсвечивает элемент с data-tour; если его нет на странице, карточка просто по центру.
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { GraduationCap, X } from 'lucide-react';
import { Button } from './button';

const DONE_KEY = 'aic-tour-done';

const steps: { target?: string; path?: string; title: string; text: string }[] = [
  {
    title: 'Как здесь работать',
    text: 'Пять шагов: ТЗ заказчика → сборка в каталоге → расчёт → тест на стенде → сравнение и КП. Покажем, где что.',
  },
  {
    target: 'tasks',
    path: '/',
    title: 'Выберите задачу',
    text: '«Новая сборка» – подобрать сервер и GPU под модель. «Своё оборудование» – хватит ли сборки заказчика и что докупить. «Что потянет сборка» – какие модели запустятся на ней.',
  },
  {
    target: 'tz',
    path: '/',
    title: 'Перенесите ТЗ',
    text: 'Поля как в ТЗ заказчика: пользователи, токены в секунду, TTFT, контекст. Сервис сам переведёт их в параметры расчёта.',
  },
  {
    target: 'nav-catalog',
    title: 'Каталог: модели, GPU и сборки',
    text: 'Сборку заказчика заведите по шагам во вкладке «Сборки». Если карты в ней уже стоят, она сразу появится в конфигурациях LLM.',
  },
  {
    target: 'nav-stands',
    title: 'Стенды и тесты',
    text: 'Из результата расчёта вариант отправляется на свободный стенд. Замеры уточняют прогноз скорости в следующих расчётах.',
  },
  {
    target: 'nav-compare',
    title: 'Сравнение и КП',
    text: 'Отметьте два варианта в результате, сравните их и отдайте заказчику ссылку или КП. Тур можно пройти снова кнопкой «Обучение».',
  },
];

type Box = { top: number; left: number; width: number; height: number };

function findTarget(name?: string): HTMLElement | null {
  if (!name) return null;
  // Одинаковые метки бывают в двух меню (боковое и мобильное) – берём видимую
  return (
    [...document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)].find(
      (element) => element.getClientRects().length > 0
    ) ?? null
  );
}

export default function Tour() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [step, setStep] = useState<number | null>(() =>
    localStorage.getItem(DONE_KEY) ? null : 0
  );
  const [box, setBox] = useState<Box | null>(null);
  const current = step == null ? null : steps[step];

  const measure = useCallback(() => {
    const element = findTarget(current?.target);
    if (!element) return setBox(null);
    const rect = element.getBoundingClientRect();
    setBox({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
  }, [current?.target]);

  useEffect(() => {
    if (current?.path && current.path !== pathname) navigate(current.path);
  }, [current?.path, navigate, pathname]);

  useLayoutEffect(() => {
    if (!current) return;
    findTarget(current.target)?.scrollIntoView({ block: 'nearest' });
    const frame = window.requestAnimationFrame(measure);
    // Страница могла ещё догружаться: перемеряем, пока тур открыт
    const timer = window.setInterval(measure, 400);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [current, measure, pathname]);

  function finish() {
    localStorage.setItem(DONE_KEY, '1');
    setStep(null);
  }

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

  // Карточка – под подсвеченным элементом, если влезает, иначе над ним; без цели – по центру
  const cardWidth = Math.min(360, window.innerWidth - 32);
  const below = box ? box.top + box.height + 12 : 0;
  const cardStyle = box
    ? {
        top: below + 220 < window.innerHeight ? below : Math.max(16, box.top - 232),
        left: Math.min(Math.max(16, box.left), window.innerWidth - cardWidth - 16),
        width: cardWidth,
      }
    : { top: '50%', left: '50%', width: cardWidth, transform: 'translate(-50%, -50%)' };

  return (
    <>
      {restart}
      <div className="fixed inset-0 z-[60]" aria-hidden onClick={finish}>
        {box ? (
          <div
            className="pointer-events-none absolute rounded-xl ring-2 ring-primary transition-all"
            style={{
              top: box.top - 6,
              left: box.left - 6,
              width: box.width + 12,
              height: box.height + 12,
              boxShadow: '0 0 0 9999px rgb(15 23 42 / 0.45)',
            }}
          />
        ) : (
          <div className="absolute inset-0 bg-slate-900/45" />
        )}
      </div>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        className="fixed z-[61] rounded-xl border bg-background p-4 shadow-xl"
        style={cardStyle}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="tour-title" className="font-semibold">
            {current.title}
          </h2>
          <button
            type="button"
            aria-label="Закрыть обучение"
            className="text-muted-foreground hover:text-foreground"
            onClick={finish}
          >
            <X className="size-4" />
          </button>
        </div>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{current.text}</p>
        <div className="mt-4 flex items-center gap-2">
          <span className="mr-auto text-xs text-muted-foreground tabular-nums">
            {step + 1} из {steps.length}
          </span>
          {step > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={() => setStep(step - 1)}>
              Назад
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={() => (step === steps.length - 1 ? finish() : setStep(step + 1))}
          >
            {step === steps.length - 1 ? 'Понятно' : 'Дальше'}
          </Button>
        </div>
      </div>
    </>
  );
}
