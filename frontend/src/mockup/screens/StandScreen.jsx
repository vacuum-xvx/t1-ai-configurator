// Экран 7 «Стенд» — макет дашборда Grafana нагрузочного стенда
import { Icon } from '@iconify/react';
import { Panel } from '../components/Panel';
import { LineChart } from '../components/Charts';
import { alerts, inWork, queued, tiles, timeLabels, ttft } from '../data/stand';

export default function StandScreen() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">Стенд тестов · дашборд</h1>
        <span className="text-sm text-muted-foreground">
          макет панели Grafana · последние 30 минут
        </span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {tiles.map((t) => (
          <div key={t.label} className="bg-card rounded-xl p-4 min-w-0">
            <div className="text-xs text-muted-foreground min-h-8">{t.label}</div>
            <div className="text-3xl font-bold tabular mt-1">{t.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_340px] gap-5">
        <Panel title="TTFT p99, мс">
          <LineChart
            title="TTFT p99 за 30 минут"
            labels={timeLabels}
            tickEvery={5}
            yMin={300}
            height={200}
            series={[{ name: 'TTFT p99', color: 'var(--primary)', values: ttft }]}
          />
        </Panel>
        <Panel title="Запросы">
          <LineChart
            title="Запросы в работе и в очереди за 30 минут"
            labels={timeLabels}
            tickEvery={5}
            yMin={0}
            height={200}
            series={[
              { name: 'в работе', color: 'var(--primary)', values: inWork },
              { name: 'в очереди', color: 'var(--destructive)', values: queued },
            ]}
          />
        </Panel>
        <Panel title={`Алерты: ${alerts.length}`}>
          <ul className="flex flex-col gap-2">
            {alerts.map((a) => (
              <li key={a} className="flex items-center justify-between gap-2 text-sm">
                <span className="font-mono font-medium">{a}</span>
                <span className="inline-flex items-center gap-1 text-green-700 whitespace-nowrap">
                  <Icon icon="solar:check-circle-bold" />в норме · проверен
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
