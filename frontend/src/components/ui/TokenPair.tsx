import { ArrowRight } from 'lucide-react';

export default function TokenPair({ input, output }: { input: string; output: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
      <span>
        <span className="sr-only">Запрос </span>
        {input}
      </span>
      <ArrowRight aria-hidden className="size-[1em] shrink-0" />
      <span>
        <span className="sr-only">Ответ </span>
        {output}
      </span>
    </span>
  );
}
