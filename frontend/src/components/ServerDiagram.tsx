import { Plus } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const components = [
  {
    label: '4 GPU',
    position: 'top-[17%] right-[4%]',
    title: 'Сколько копий модели поместится?',
    text: 'Если одной копии нужны две карты, на четырёх GPU можно запустить две копии и распределять между ними запросы. Конфигуратор проверяет, как на это влияют память и задержки.',
  },
  {
    label: 'Платформа',
    position: 'top-[41%] left-[0%]',
    title: 'Какие карты подойдут серверу?',
    text: 'Форм-фактор и количество слотов ограничивают выбор GPU. Укажите сервер заказчика, чтобы сравнить совместимые карты и оценить, сколько из них понадобится для вашей модели.',
  },
  {
    label: 'Питание',
    position: 'bottom-[16%] right-[0%]',
    title: 'Сколько серверов войдёт в стойку?',
    text: 'После выбора GPU сервис считает мощность сервера с учётом процессоров и остальных компонентов. Число серверов в стойке ограничивают доступная мощность и высота оборудования.',
  },
];

export default function ServerDiagram() {
  return (
    <div className="relative mx-auto w-full max-w-[600px]">
      <img
        src="/gpu-server.webp"
        width="1254"
        height="1254"
        fetchPriority="high"
        alt="Сервер в разрезе. Сверху четыре ускорителя, ниже материнская плата и шасси."
        className="w-full contrast-[1.13] mix-blend-screen"
      />
      {components.map(({ label, position, title, text }) => (
        <Popover key={label}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={`group absolute flex items-center gap-2 rounded-full border border-sky-200/40 bg-[#04142a]/90 p-1 pr-3 text-xs font-medium text-sky-50 shadow-lg backdrop-blur-md transition-colors hover:border-sky-300 hover:bg-[#093474] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-300 data-[state=open]:border-sky-200 sm:text-sm ${position}`}
            >
              <span className="relative grid size-6 place-items-center rounded-full bg-[#1378f9] text-white shadow-[0_0_16px_1px_#008aff99] sm:size-7">
                <span
                  aria-hidden
                  className="absolute inset-0 rounded-full border border-sky-300/60 motion-safe:animate-[ping_3s_ease-out_infinite] group-data-[state=open]:hidden"
                />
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
            sideOffset={10}
            className="w-[min(21rem,calc(100vw-2rem))] border-sky-200/25 bg-[#081a34]/95 p-5 text-white shadow-2xl backdrop-blur-lg"
            aria-label={label}
          >
            <h3 className="text-base leading-snug font-semibold">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-200">{text}</p>
          </PopoverContent>
        </Popover>
      ))}
    </div>
  );
}
