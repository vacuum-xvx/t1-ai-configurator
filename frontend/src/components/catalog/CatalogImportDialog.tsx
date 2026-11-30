import { useRef, useState, type ChangeEvent } from 'react';
import { Icon } from '@iconify/react';
import { api, getApiError } from '@/api';
import type { ImportReport } from '@/api-types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export default function CatalogImportDialog({
  types,
  initialType,
  onImported,
  onClose,
}: {
  types: Record<string, { label: string; importKey: string }>;
  initialType: string;
  onImported: () => void;
  onClose: () => void;
}) {
  const [type, setType] = useState(initialType);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setUploading(true);
    setReport(null);
    setError('');

    try {
      const report = await api.importCsv(types[type].importKey, file);
      setReport(report);
      onImported();
    } catch (cause) {
      const error = getApiError(cause);
      setError(error.message || 'Не удалось импортировать файл');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !uploading && onClose()}>
      <DialogContent className="sm:max-w-xl" showCloseButton={!uploading}>
        <DialogHeader>
          <DialogTitle>Импорт CSV</DialogTitle>
          <DialogDescription>Выберите справочник и файл CSV.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <FieldLabel htmlFor="catalog-import-type">Справочник</FieldLabel>
          <Select
            value={type}
            disabled={uploading}
            onValueChange={(value) => {
              setType(value);
              setReport(null);
              setError('');
            }}
          >
            <SelectTrigger id="catalog-import-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(types).map(([value, { label }]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            onClick={() => fileInput.current?.click()}
            className="w-full"
            disabled={uploading}
          >
            <Icon icon="solar:upload-linear" className="mr-2 text-[18px]" />
            {uploading ? 'Импортируем…' : 'Выбрать файл'}
          </Button>
          <input type="file" accept=".csv" ref={fileInput} hidden onChange={importFile} />

          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {report && (
            <section className="space-y-2 rounded-lg border border-border p-3">
              <h3 className="font-medium">Отчёт об импорте</h3>
              <p role="status">
                Строк: {report.totalRows} · Создано: {report.created} · Обновлено: {report.updated}{' '}
                · Пропущено: {report.skipped}
              </p>
              {report.errors.length > 0 && (
                <ul className="max-h-56 list-disc space-y-1 overflow-y-auto pl-5 text-destructive">
                  {report.errors.map(({ row, message }, index) => (
                    <li key={index}>
                      Строка {row}: {message}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
