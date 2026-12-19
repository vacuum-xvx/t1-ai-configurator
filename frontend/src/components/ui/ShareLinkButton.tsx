import { useState } from 'react';
import { Check, Copy, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const paths = { calculations: '/shared/result/', tests: '/shared/test/' } as const;

/**
 * «Ссылка»: открыть расчёт или бенчмарк без входа – только просмотр. Доступ можно закрыть,
 * старая ссылка тогда перестанет работать.
 */
export default function ShareLinkButton({
  kind,
  id,
}: {
  kind: keyof typeof paths;
  id: string | number;
}) {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  if (typeof document !== 'undefined' && document.documentElement.dataset.role === 'DEMO') {
    return null;
  }
  const url = token ? window.location.origin + paths[kind] + token : '';

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не получилось');
    } finally {
      setBusy(false);
    }
  }

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      toast.error('Не удалось скопировать. Ссылка: ' + link);
    }
  };

  return (
    <Popover
      onOpenChange={(open) => {
        setCopied(false);
        if (open && token === undefined)
          void run(async () => setToken((await api.getShare(kind, id)).shareToken));
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" type="button">
          <Link2 aria-hidden /> Ссылка
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[420px] space-y-3">
        <p className="font-semibold">Ссылка для заказчика</p>
        <p className="text-sm text-muted-foreground">
          Откроется без входа, только просмотр. Закроете доступ – ссылка перестанет работать.
        </p>
        {token === undefined ? (
          <p className="text-sm text-muted-foreground">Проверяем…</p>
        ) : token ? (
          <>
            <div className="flex gap-2">
              <input
                readOnly
                value={url}
                aria-label="Ссылка"
                className="h-9 min-w-0 flex-1 rounded-lg border bg-muted/40 px-2.5 text-sm"
                onFocus={(event) => event.target.select()}
              />
              <Button type="button" onClick={() => void copy(url)}>
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                {copied ? 'Скопировано' : 'Копировать'}
              </Button>
            </div>
            <button
              type="button"
              disabled={busy}
              className="text-sm text-destructive-text hover:underline"
              onClick={() =>
                void run(async () => {
                  await api.unshare(kind, id);
                  setToken(null);
                  toast.success('Доступ по ссылке закрыт');
                })
              }
            >
              Закрыть доступ
            </button>
          </>
        ) : (
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const next = (await api.share(kind, id)).shareToken;
                setToken(next);
                if (next) await copy(window.location.origin + paths[kind] + next);
              })
            }
          >
            Открыть доступ и скопировать
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
