import { TableCell, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';

export function ResultVariantCard({
  variant,
}: {
  variant: {
    isBest?: boolean;
    name: string;
    precision: string;
    speedSource: string;
    cards: string | number;
    servers: string | number;
    power: { value: string | number };
    ttft: string | number;
    tpot: string | number;
    rps: string | number;
    capex: string | number;
    tco: string | number;
  };
}) {
  return (
    <TableRow className={variant.isBest ? 'bg-success/5' : ''}>
      <TableCell className="px-3">
        <div className="font-semibold">{variant.name}</div>
        <div className="text-xs text-muted-foreground">
          {variant.precision} · {variant.speedSource}
        </div>
        {variant.isBest && (
          <Badge className="mt-1 bg-success text-foreground">Лучший вариант</Badge>
        )}
      </TableCell>

      <TableCell className="text-right tabular-nums">{variant.cards}</TableCell>

      <TableCell className="text-right tabular-nums">{variant.servers}</TableCell>

      <TableCell className="text-right tabular-nums">{variant.power.value} кВт</TableCell>

      <TableCell className="text-right tabular-nums">{variant.ttft}</TableCell>

      <TableCell className="text-right tabular-nums">{variant.tpot}</TableCell>

      <TableCell className="text-right tabular-nums">{variant.rps}</TableCell>

      <TableCell className="text-right tabular-nums">{variant.capex}</TableCell>

      <TableCell className="text-right font-bold tabular-nums">{variant.tco}</TableCell>
    </TableRow>
  );
}
