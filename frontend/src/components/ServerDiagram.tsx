// Схема сборки сверху: из чего состоит сервер и что из этого учитывает расчёт.
// Свой SVG без рамки – лежит прямо на фоне секции и не зависит от темы картинки.
import { Plus } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const components = [
  {
    label: 'GPU',
    position: 'top-[6%] left-[38%]',
    title: 'Сколько копий модели поместится?',
    text: 'Если одной копии нужны две карты, на четырёх GPU запустятся две копии, и запросы делятся между ними. Расчёт проверяет, как это влияет на память и задержки.',
  },
  {
    label: 'CPU и ОЗУ',
    position: 'top-[52%] left-[4%]',
    title: 'Хватит ли памяти для загрузки?',
    text: 'Веса модели грузятся через оперативную память. Расчёт предупредит, если ОЗУ меньше видеопамяти карт или диска не хватит под веса.',
  },
  {
    label: 'Сеть',
    position: 'top-[52%] right-[2%]',
    title: 'Нужна ли быстрая связь?',
    text: 'Модель, разделённая на несколько карт, упирается в обмен данными. Для таких вариантов сервис учитывает связь карт внутри сервера и сеть между серверами.',
  },
  {
    label: 'Питание',
    position: 'bottom-[4%] left-[40%]',
    title: 'Сколько серверов войдёт в стойку?',
    text: 'Мощность сервера считается по картам, процессорам и остальным компонентам. Число серверов в стойке ограничивают лимит мощности и высота.',
  },
];

const gpus = [0, 1, 2, 3];
const dimms = [0, 1, 2, 3, 4, 5];

export default function ServerDiagram() {
  return (
    <div className="relative mx-auto w-full max-w-[560px]">
      <svg
        viewBox="0 0 560 400"
        role="img"
        aria-label="Схема сервера сверху: четыре GPU, два процессора с памятью, сетевые карты и блоки питания"
        className="w-full"
      >
        <defs>
          <linearGradient id="srv-gpu" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#1f6fe5" />
            <stop offset="1" stopColor="#0a4fb8" />
          </linearGradient>
        </defs>
        {/* Шасси */}
        <rect
          x="20"
          y="20"
          width="520"
          height="360"
          rx="18"
          fill="#fff"
          stroke="#c9d6e6"
          strokeWidth="2"
        />
        <rect x="20" y="20" width="520" height="28" rx="14" fill="#eef3f9" />
        {gpus.map((i) => (
          <circle key={i} cx={56 + i * 16} cy="34" r="4" fill="#9fb3c8" />
        ))}
        {/* GPU */}
        {gpus.map((i) => (
          <g key={i} transform={`translate(${52 + i * 118} 66)`}>
            <rect width="104" height="128" rx="10" fill="url(#srv-gpu)" />
            <rect x="12" y="14" width="80" height="58" rx="6" fill="#ffffff22" />
            {[0, 1, 2, 3, 4].map((line) => (
              <rect
                key={line}
                x="18"
                y={22 + line * 10}
                width="68"
                height="3"
                rx="1.5"
                fill="#ffffff55"
              />
            ))}
            <rect x="12" y="86" width="80" height="10" rx="5" fill="#ffffff33" />
            <text x="52" y="116" textAnchor="middle" fontSize="13" fontWeight="600" fill="#fff">
              GPU {i + 1}
            </text>
          </g>
        ))}
        {/* Связь карт */}
        <rect x="52" y="202" width="458" height="8" rx="4" fill="#9cc2f5" />
        {/* CPU и память */}
        {[0, 1].map((cpu) => (
          <g key={cpu} transform={`translate(${70 + cpu * 170} 228)`}>
            {dimms.map((d) => (
              <rect key={d} x={d * 9} y="0" width="5" height="76" rx="2" fill="#7c8da3" />
            ))}
            <rect
              x="62"
              y="12"
              width="56"
              height="52"
              rx="8"
              fill="#e5ebf3"
              stroke="#9fb3c8"
              strokeWidth="2"
            />
            <text x="90" y="43" textAnchor="middle" fontSize="12" fontWeight="600" fill="#41526a">
              CPU
            </text>
          </g>
        ))}
        {/* Сеть */}
        {[0, 1].map((nic) => (
          <g key={nic} transform={`translate(${430 + nic * 44} 228)`}>
            <rect width="34" height="76" rx="6" fill="#e8f1ff" stroke="#7aa7e8" strokeWidth="2" />
            {[0, 1, 2].map((port) => (
              <rect
                key={port}
                x="9"
                y={12 + port * 20}
                width="16"
                height="10"
                rx="2"
                fill="#7aa7e8"
              />
            ))}
          </g>
        ))}
        {/* Питание */}
        {[0, 1].map((psu) => (
          <g key={psu} transform={`translate(${160 + psu * 130} 322)`}>
            <rect width="110" height="40" rx="8" fill="#f3f6fa" stroke="#b4c3d4" strokeWidth="2" />
            {[0, 1, 2, 3, 4, 5].map((slot) => (
              <rect
                key={slot}
                x={12 + slot * 15}
                y="12"
                width="8"
                height="16"
                rx="2"
                fill="#c9d6e6"
              />
            ))}
          </g>
        ))}
      </svg>
      {components.map(({ label, position, title, text }) => (
        <Popover key={label}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={`group absolute flex items-center gap-1.5 rounded-full border bg-white p-1 pr-3 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:border-primary hover:text-link focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-[state=open]:border-primary sm:text-sm ${position}`}
            >
              <span className="grid size-6 place-items-center rounded-full bg-primary text-primary-foreground">
                <Plus
                  aria-hidden
                  className="size-4 transition-transform group-data-[state=open]:rotate-45"
                />
              </span>
              {label}
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="center"
            collisionPadding={16}
            sideOffset={8}
            className="w-[min(21rem,calc(100vw-2rem))] p-4"
            aria-label={label}
          >
            <h3 className="text-sm leading-snug font-semibold">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
          </PopoverContent>
        </Popover>
      ))}
    </div>
  );
}
