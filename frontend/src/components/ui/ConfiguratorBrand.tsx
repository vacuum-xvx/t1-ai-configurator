import { cn } from 'cn';

export default function ConfiguratorBrand({
  className,
  collapseText = false,
}: {
  className?: string;
  collapseText?: boolean;
}) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div className="grid w-9 shrink-0 place-items-center" title="Т1">
        <svg viewBox="0 0 182.349 130" role="img" aria-label="Т1" className="h-auto w-[34px]">
          <path
            fill="#1DAFF7"
            d="M78.049 51.894L129.78 51.894L129.78 78.236L78.049 78.236L78.049 130L51.732 130L51.732 78.236L0 78.236L0 51.894L51.732 51.894L51.732 0.13L78.049 0.13L78.049 51.894ZM156.032 0L156.032 130L182.349 130L182.349 0L156.032 0Z"
          />
        </svg>
      </div>
      <div
        className={cn('flex-col leading-tight', collapseText ? 'flex md:hidden lg:flex' : 'flex')}
      >
        <b className="text-[15px]">ИИ-конфигуратор</b>
        <small className="text-[12px] text-muted-foreground">подбор GPU и TCO</small>
      </div>
    </div>
  );
}
