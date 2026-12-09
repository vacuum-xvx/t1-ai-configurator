import { useRef, type ReactNode } from 'react';
import { cn } from 'cn';
import { Popover as PopoverPrimitive } from 'radix-ui';

/**
 * Выпадающий список поля с поиском. Рисуется в портале поверх страницы, поэтому окно
 * с прокруткой его не обрезает, а у края экрана список сам открывается вверх.
 * Фокус остаётся в поле ввода: нажатия внутри списка его не забирают.
 */
export function ComboboxList({
  open,
  onClose,
  anchor,
  anchorClassName = 'relative',
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** Поле ввода с иконками – относительно него выравнивается список. */
  anchor: ReactNode;
  anchorClassName?: string;
  className?: string;
  children: ReactNode;
}) {
  const anchorRef = useRef<HTMLDivElement>(null);

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <PopoverPrimitive.Anchor asChild>
        <div ref={anchorRef} className={anchorClassName}>
          {anchor}
        </div>
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            // Клик по самому полю – не «снаружи»: список закрывает поле, а не поповер
            if (anchorRef.current?.contains(event.target as Node)) event.preventDefault();
          }}
          onMouseDown={(event) => event.preventDefault()}
          className={cn(
            'z-50 max-h-[min(24rem,var(--radix-popover-content-available-height))] w-[var(--radix-popover-trigger-width)] overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none',
            className
          )}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
