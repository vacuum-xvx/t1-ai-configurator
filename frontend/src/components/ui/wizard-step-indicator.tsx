import { Icon } from '@iconify/react';
import { cn } from '@/lib/utils';

export function WizardStepIndicator<Step extends number>({
  label,
  panelIdPrefix,
  steps,
  step,
  onStep,
  busy,
}: {
  label: string;
  panelIdPrefix: string;
  steps: readonly { id: Step; title: string }[];
  step: Step;
  onStep: (step: Step) => void;
  busy: boolean;
}) {
  return (
    <nav aria-label={label} className="flex items-center">
      {steps.map(({ id: item, title }, index) => (
        <div key={item} className="contents">
          <button
            type="button"
            aria-current={step === item ? 'step' : undefined}
            aria-controls={`${panelIdPrefix}-${item}`}
            aria-label={title}
            disabled={busy}
            onClick={() => onStep(item)}
            className="group inline-flex shrink-0 items-center gap-2.5 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-70"
          >
            <span
              aria-hidden="true"
              className={cn(
                'grid size-9 place-items-center rounded-xl border text-sm font-bold transition-colors',
                step === item && 'border-foreground bg-foreground text-background',
                step > item &&
                  'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
                step < item &&
                  'border-border bg-background text-muted-foreground group-hover:border-foreground/50'
              )}
            >
              {step > item ? <Icon icon="solar:check-read-linear" className="size-4" /> : item}
            </span>
            <span
              className={cn(
                'text-sm',
                step === item && 'font-bold',
                step > item && 'hidden font-medium sm:inline',
                step < item && 'hidden font-medium text-muted-foreground sm:inline'
              )}
            >
              {title}
            </span>
          </button>
          {index < steps.length - 1 && (
            <span
              aria-hidden="true"
              className={cn(
                'mx-1.5 h-px flex-1 sm:mx-4',
                step > item ? 'bg-foreground' : 'bg-border'
              )}
            />
          )}
        </div>
      ))}
    </nav>
  );
}
