// Карточка платформы: полная конфигурация сервера, с которой пришёл заказчик.
// Карты к ней подбирает расчёт, поэтому GPU здесь нет – только слоты.
import { Link } from 'react-router';
import type { ReactNode } from 'react';
import { ArrowUpRight, Pencil } from 'lucide-react';
import type { CatalogRow } from '@/api-types';
import { formatMoney, formatNumber } from '@/components/result/result-data';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { parseSources } from '@/lib/sources';
import { displayText } from '@/lib/utils';

const missing = 'нет данных';

function text(value: unknown) {
  return displayText(value as string | null | undefined) ?? missing;
}

/** Источники короткими ссылками: имя сайта и значок, полный адрес – в подсказке. */
function Sources({ source }: { source?: string | null }) {
  const { links, labels } = parseSources(source);
  if (links.length + labels.length === 0) return <>{missing}</>;
  return (
    <span className="flex flex-col items-end gap-0.5">
      {links.map(({ url, host }) => (
        <a
          key={url}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          title={url}
          className="inline-flex items-center gap-0.5 font-medium text-link hover:underline"
        >
          {host}
          <ArrowUpRight aria-hidden="true" className="size-3.5" />
        </a>
      ))}
      {labels.map((label) => (
        <span key={label}>{label}</span>
      ))}
    </span>
  );
}

function cpuLine(platform: CatalogRow) {
  const model = displayText(platform.cpuModel);
  const count = platform.cpuCount;
  if (!model && count == null) return missing;
  return [count != null ? formatNumber(count) + ' ×' : null, model ?? 'CPU']
    .filter(Boolean)
    .join(' ');
}

function interconnectLine(platform: CatalogRow) {
  const name = displayText(platform.interconnect);
  if (name) return name;
  if (platform.nvlink == null) return missing;
  return platform.nvlink ? 'есть' : 'нет, только PCIe';
}

export default function PlatformDetailsDialog({
  platform,
  onClose,
  onEdit,
}: {
  platform: CatalogRow;
  onClose: () => void;
  /** Нет – редактировать нельзя (каталог меняет только администратор). */
  onEdit?: () => void;
}) {
  const ownPower =
    platform.cpuCount != null && platform.cpuTdpW != null && platform.otherPowerW != null
      ? platform.cpuCount * platform.cpuTdpW + platform.otherPowerW
      : null;
  const groups: { title: string; rows: [string, ReactNode][] }[] = [
    {
      title: 'Шасси',
      rows: [
        ['Производитель', text(platform.manufacturer)],
        ['Слоты GPU', formatNumber(platform.gpuSlots) + ', ' + text(platform.gpuFormFactor)],
        [
          'Карты в сервере',
          platform.gpuName
            ? formatNumber(platform.gpuCount ?? platform.gpuSlots) + ' × ' + platform.gpuName
            : 'нет – подбирает расчёт',
        ],
        [
          'Таких серверов',
          platform.serverCount == null ? missing : formatNumber(platform.serverCount),
        ],
        ['Быстрая связь карт', interconnectLine(platform)],
        [
          'Высота',
          platform.heightU == null
            ? 'не указана – расчёт оценит по слотам'
            : formatNumber(platform.heightU) + 'U',
        ],
      ],
    },
    {
      title: 'Процессоры и память',
      rows: [
        ['Процессоры', cpuLine(platform)],
        [
          'TDP одного CPU',
          platform.cpuTdpW == null ? missing : formatNumber(platform.cpuTdpW) + ' Вт',
        ],
        ['ОЗУ', platform.ramGb == null ? missing : formatNumber(platform.ramGb) + ' ГБ'],
      ],
    },
    {
      title: 'Диски и сеть',
      rows: [
        ['Накопители', text(platform.storage)],
        [
          'Объём дисков',
          platform.storageTb == null
            ? missing
            : formatNumber(platform.storageTb, Number.isInteger(platform.storageTb) ? 0 : 2) +
              ' ТБ',
        ],
        ['Сеть', text(platform.network)],
      ],
    },
    {
      title: 'Питание и цена',
      rows: [
        ['Мощность без GPU', ownPower == null ? missing : formatNumber(ownPower) + ' Вт'],
        [
          'Цена сервера без карт',
          platform.priceWithoutGpuRub == null ? (
            missing
          ) : (
            <span className="price-private">{formatMoney(platform.priceWithoutGpuRub)}</span>
          ),
        ],
        ...(platform.gpuName && platform.gpuPriceRub != null && platform.priceWithoutGpuRub != null
          ? ([
              [
                'С картами',
                <span className="price-private">
                  {formatMoney(
                    platform.priceWithoutGpuRub +
                      (platform.gpuCount ?? platform.gpuSlots ?? 0) * platform.gpuPriceRub
                  )}
                </span>,
              ],
            ] as [string, ReactNode][])
          : []),
        ['Источник', <Sources source={platform.source} />],
      ],
    },
  ];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{platform.name}</DialogTitle>
          <DialogDescription>
            {[
              displayText(platform.customer)
                ? 'Конфигурация заказчика: ' + platform.customer + '.'
                : 'Конфигурация сервера.',
              platform.gpuName
                ? 'Можно проверить текущие карты или подобрать замену.'
                : 'GPU к ней подбирает расчёт.',
            ].join(' ')}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          {groups.map(({ title, rows }) => (
            <section key={title} className="min-w-0">
              <h3 className="mb-1.5 text-sm font-semibold">{title}</h3>
              <dl className="grid gap-1 text-sm">
                {rows.map(([label, value]) => (
                  <div
                    key={label}
                    className="flex justify-between gap-3 border-b border-border py-1 [overflow-wrap:anywhere]"
                  >
                    <dt className="shrink-0 text-muted-foreground">{label}</dt>
                    <dd
                      className={
                        'min-w-0 text-right ' + (value === missing ? 'text-muted-foreground' : '')
                      }
                    >
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        {displayText(platform.comment) && (
          <p className="price-private text-sm whitespace-pre-line text-muted-foreground">
            {platform.comment}
          </p>
        )}
        <DialogFooter className="flex-wrap">
          {platform.gpuId != null && (
            <Button asChild variant="outline">
              <Link
                to="/?task=check"
                state={{
                  copiedForm: {
                    equipment_mode: 'manual',
                    server_platform: String(platform.id),
                    gpu: String(platform.gpuId),
                    cards_per_server: String(platform.gpuCount ?? platform.gpuSlots ?? ''),
                    existing_servers: String(platform.serverCount ?? 1),
                  },
                }}
              >
                Проверить текущие GPU
              </Link>
            </Button>
          )}
          <Button asChild>
            <Link
              to="/?task=upgrade"
              state={{
                copiedForm: {
                  equipment_mode: 'upgrade',
                  server_platform: String(platform.id),
                  existing_servers: String(platform.serverCount ?? 1),
                },
              }}
            >
              Подобрать GPU
            </Link>
          </Button>
          {onEdit && (
            <Button type="button" variant="outline" onClick={onEdit}>
              <Pencil aria-hidden="true" /> Изменить
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
