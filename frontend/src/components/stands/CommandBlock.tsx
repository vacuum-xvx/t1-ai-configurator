import type { ReactNode } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { InfoHint } from '@/components/ui/info-hint';
import { useCopy } from './useCopy';

export interface CommandBlockProps {
  title: ReactNode;
  command: string;
  hint?: ReactNode;
}

/** Заголовок, «?»-подсказка, тёмный блок с командой и кнопка копирования. */
export default function CommandBlock({ title, command, hint }: CommandBlockProps) {
  const { copied, copy } = useCopy();
  const done = copied === 'cmd';
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          {title}
          {hint && <InfoHint>{hint}</InfoHint>}
        </span>
        <Button type="button" variant="outline" size="xs" onClick={() => copy(command, 'cmd')}>
          <Icon
            icon={done ? 'solar:check-circle-linear' : 'solar:copy-linear'}
            aria-hidden="true"
          />
          {done ? 'Скопировано' : 'Копировать'}
        </Button>
      </div>
      <pre className="overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-100">
        {command}
      </pre>
    </div>
  );
}
