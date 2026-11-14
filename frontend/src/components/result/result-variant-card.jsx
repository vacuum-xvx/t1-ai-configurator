import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Icon } from '@iconify/react';

export function ResultVariantCard({ variant }) {
  return (
    <Card
      className={`p-4 rounded-xl border-0 bg-background ${variant.isBest ? 'ring-2 ring-success' : 'ring-1 ring-border'}`}
    >
      <div className="flex justify-between items-start mb-4">
        <div>
          <h3 className="text-lg font-bold flex items-center gap-2">
            {variant.name}
            {variant.precision && (
              <Badge className="bg-brand/15 text-brand-deep border-0 hover:bg-brand/25">
                {variant.precision}
              </Badge>
            )}
            {variant.isBest && (
              <Badge className="bg-success text-foreground hover:bg-success">TCO ниже</Badge>
            )}
          </h3>
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold tabular-nums">{variant.tco}</div>
          <div className="text-xs text-muted-foreground">{variant.tcoPeriod}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
        <div className="bg-card rounded-lg p-2">
          <div className="text-xs text-muted-foreground flex items-center gap-1">
            <Icon icon="solar:check-circle-bold" className="text-green-600" /> Память
          </div>
          <div className="font-bold text-sm tabular-nums">
            {variant.memory.needed} / {variant.memory.available} {variant.memory.unit}
          </div>
        </div>
        <div className="bg-card rounded-lg p-2">
          <div className="text-xs text-muted-foreground flex items-center gap-1">
            <Icon icon="solar:check-circle-bold" className="text-green-600" /> Питание стойки
          </div>
          <div className="font-bold text-sm tabular-nums">
            {variant.power.value} из {variant.power.limit} {variant.power.unit}
          </div>
        </div>
        <div className="bg-card rounded-lg p-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="text-xs text-muted-foreground flex items-center gap-1">
                <Icon icon="solar:clock-circle-linear" /> ttft
              </div>
            </TooltipTrigger>
            <TooltipContent>
              <p>Время первого токена, с</p>
            </TooltipContent>

          </Tooltip>
          <div className="font-bold text-sm tabular-nums">{variant.ttft}</div>
        </div>
        <div className="bg-card rounded-lg p-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="text-xs text-muted-foreground flex items-center gap-1">
                <Icon icon="solar:clock-circle-linear" /> tpot
              </div>
            </TooltipTrigger>
            <TooltipContent>
              <p>Время следующего токена, с</p>
            </TooltipContent>

          </Tooltip>
          <div className="font-bold text-sm tabular-nums">{variant.tpot}</div>
        </div>
      </div>

      <div className="flex flex-wrap justify-between items-center gap-2 text-sm text-muted-foreground">
        <div className="flex items-center gap-2">
          <span>
            {variant.server} · CAPEX {variant.capex}
          </span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="secondary" className="cursor-help font-normal gap-1">
                <Icon icon="solar:calculator-minimalistic-linear" />
                {variant.speedSource}
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              <p>Аналитическая оценка: расчёт по характеристикам GPU, без теста</p>
            </TooltipContent>
          </Tooltip>
        </div>

        <div className="flex gap-2">
          <Button variant="outline" size="sm">
            Настроить
          </Button>
          {variant.status === 'similar_in_test' ? (
            <Button disabled variant="secondary" size="sm">
              <Icon icon="solar:hourglass-linear" className="mr-1" /> Похожая в тесте
            </Button>
          ) : (
            <Button size="sm" className="bg-primary hover:bg-primary/90 text-primary-foreground">
              Запросить тест
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
