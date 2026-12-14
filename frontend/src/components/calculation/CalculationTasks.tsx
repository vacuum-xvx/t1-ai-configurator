import { Server, ServerCog, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

const tasks = [
  { id: 'new', title: 'Новая сборка', note: 'Сервер и GPU под модель и нагрузку', icon: Server },
  {
    id: 'check',
    title: 'Своё оборудование',
    note: 'Хватит ли сборки и что докупить',
    icon: ServerCog,
  },
  {
    id: 'models',
    title: 'Что потянет сборка',
    note: 'Какие LLM и с какой скоростью',
    icon: Sparkles,
  },
] as const;

export type Task = (typeof tasks)[number]['id'];

export function CalculationTasks({
  task,
  onChange,
  disabled,
}: {
  task: Task;
  onChange: (task: Task) => void;
  disabled: boolean;
}) {
  return (
    <div
      role="group"
      data-tour="tasks"
      aria-label="Задача расчёта"
      className="grid grid-cols-3 gap-1.5 sm:gap-3"
    >
      {tasks.map(({ id, title, note, icon: Icon }) => (
        <button
          type="button"
          key={id}
          disabled={disabled}
          aria-pressed={task === id}
          aria-label={title}
          onClick={() => onChange(id)}
          className={cn(
            'flex min-w-0 flex-col items-center gap-1.5 rounded-xl border px-1 py-3 text-center outline-offset-2 transition-colors sm:flex-row sm:gap-3 sm:p-4 sm:text-left',
            task === id
              ? 'border-primary bg-blue-50/60 text-link ring-1 ring-primary'
              : 'bg-background hover:border-primary/50 hover:bg-muted/50'
          )}
        >
          <Icon aria-hidden className="size-5 shrink-0" />
          <span>
            <span className="block text-xs leading-4 font-semibold sm:text-sm">{title}</span>
            <span className="mt-1 hidden text-xs leading-4 text-muted-foreground sm:block">
              {note}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
