// Вкладка «Образы и Registry»:
// - Чистая минималистичная таблица подключённых Docker Registry
// - Аккуратная сетка образов движков инференса с SVG-логотипами
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PaginationBar } from '../../components/PaginationBar';
import { EngineLogo } from '../../components/VendorLogo';
import { ImageKindTag } from './shared';

export function StandRegistryTab({
  registries,
  regQuery,
  onRegQueryChange,
  regPage,
  regPageSize,
  onRegPageChange,
  onRegPageSizeChange,
  onOpenAddRegistry,
  images,
  imgQuery,
  onImgQueryChange,
  imgPage,
  imgPageSize,
  onImgPageChange,
  onImgPageSizeChange,
  onOpenAddImage,
}) {
  const safeRegPage = Math.min(regPage, Math.max(1, Math.ceil(registries.length / regPageSize)));
  const pagedRegistries = registries.slice(
    (safeRegPage - 1) * regPageSize,
    safeRegPage * regPageSize
  );

  const safeImgPage = Math.min(imgPage, Math.max(1, Math.ceil(images.length / imgPageSize)));
  const pagedImages = images.slice((safeImgPage - 1) * imgPageSize, safeImgPage * imgPageSize);

  return (
    <div className="flex flex-col gap-6">
      {/* Блок 1: Таблица подключённых Docker Registry */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Docker Registry{' '}
            <span className="text-slate-400 font-normal">({registries.length})</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-52">
              <Icon
                icon="solar:magnifier-linear"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm"
              />
              <Input
                placeholder="Поиск Registry…"
                value={regQuery}
                onChange={(e) => {
                  onRegQueryChange(e.target.value);
                  onRegPageChange(1);
                }}
                className="pl-8 h-8 text-xs rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
              />
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-8 rounded-lg gap-1.5 text-xs bg-white"
              onClick={onOpenAddRegistry}
            >
              <Icon icon="solar:add-circle-linear" className="text-sm" />
              Добавить Registry
            </Button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Название</th>
                  <th className="py-2.5 px-4 font-medium">Домен</th>
                  <th className="py-2.5 px-4 font-medium">Пользователь</th>
                  <th className="py-2.5 px-4 font-medium text-right">Отклик</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedRegistries.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-400">
                      Registry не найдены
                    </td>
                  </tr>
                ) : (
                  pagedRegistries.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        <span className="inline-flex items-center gap-2">
                          <Icon
                            icon="solar:server-square-cloud-linear"
                            className="text-base text-sky-600 shrink-0"
                          />
                          <span className="truncate">{r.name}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">{r.domain}</td>
                      <td className="py-3 px-4 font-mono text-slate-500">{r.username}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold text-emerald-600">
                        {r.latencyMs} мс
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {registries.length > regPageSize && (
          <PaginationBar
            page={safeRegPage}
            pageSize={regPageSize}
            total={registries.length}
            onPageChange={onRegPageChange}
            onPageSizeChange={onRegPageSizeChange}
            pageSizes={[4, 8, 12]}
          />
        )}
      </div>

      {/* Блок 2: Каталог образов движков */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Образы движков <span className="text-slate-400 font-normal">({images.length})</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-52">
              <Icon
                icon="solar:magnifier-linear"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm"
              />
              <Input
                placeholder="Поиск образа…"
                value={imgQuery}
                onChange={(e) => {
                  onImgQueryChange(e.target.value);
                  onImgPageChange(1);
                }}
                className="pl-8 h-8 text-xs rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
              />
            </div>
            <Button
              size="sm"
              className="h-8 rounded-lg gap-1.5 text-xs bg-slate-900 text-white hover:bg-slate-800"
              onClick={onOpenAddImage}
            >
              <Icon icon="solar:add-circle-linear" className="text-sm" />
              Добавить образ
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {pagedImages.map((img) => (
            <div
              key={img.id}
              className="rounded-2xl border border-slate-200/90 bg-white p-4 flex flex-col gap-2.5 justify-between hover:border-slate-300 transition-colors"
            >
              <div className="flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <EngineLogo name={img.name} arch={img.arch} kind={img.kind} size={28} />
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">
                        {img.name}
                      </div>
                      <div className="font-mono text-xs text-slate-500 truncate">{img.tag}</div>
                    </div>
                  </div>
                  <ImageKindTag kind={img.kind} />
                </div>
                <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">{img.summary}</p>
              </div>

              <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span className="truncate mr-2">{img.arch}</span>
                <span className="tabular-nums font-medium text-slate-700 shrink-0">{img.size}</span>
              </div>
            </div>
          ))}
        </div>

        <PaginationBar
          page={safeImgPage}
          pageSize={imgPageSize}
          total={images.length}
          onPageChange={onImgPageChange}
          onPageSizeChange={onImgPageSizeChange}
          pageSizes={[6, 12, 24]}
        />
      </div>
    </div>
  );
}
