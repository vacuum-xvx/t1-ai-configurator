import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { api } from '@/api';
import {
  TableHeader,
  TableHead,
  Table,
  TableBody,
  TableRow,
  TableCell,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { useState, useRef, useEffect } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { useForm } from 'react-hook-form';
import { Field, FieldLabel, FieldError } from '@/components/ui/field';
import { toast } from 'sonner';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog';
import { useSearchParams } from 'react-router';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export default function CatalogPage() {
  const [data, setData] = useState([]);
  const [importType, setImportType] = useState('models');
  const [activeTab, setActiveTab] = useState('all');
  const [editingItem, setEditingItem] = useState(null);
  const [search, setSearch] = useState('');
  const [deletedId, setDeletedId] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();

  const isAddModalOpen = searchParams.get('add') === 'true';
  const isImportModalOpen = searchParams.get('import') === 'true';
  const fileInputRef = useRef(null);

  const closeModal = () => setSearchParams({});

  const loadData = () => {
    Promise.all([api.getModels(), api.getGpus(), api.getConfigurations()])
      .then(([models, gpus, configs]) => {
        const mappedModels = models.map((m) => ({
          id: `model-${m.id}`,
          rawId: m.id,
          type: 'model',
          name: m.name,
          source: m.source || 'Нет источника',
          date: m.sourceDate || '',
          specs: {
            vendor: m.developer,
            params: m.paramsMrd ? `${m.paramsMrd} млрд` : null,
            context: m.maxContextTokens ? `${m.maxContextTokens} токенов` : null,
            modality: m.modality,
            precision: m.precisions,
            layers: m.layersCount,
            heads: m.attentionHeads,
            kv_heads: m.kvHeads,
            head_dim: m.headSize,
          },
        }));

        const mappedGpus = gpus.map((g) => ({
          id: `gpu-${g.id}`,
          rawId: g.id,
          type: 'gpu',
          name: g.name,
          source: g.source || 'Нет источника',
          date: g.sourceDate || '',
          specs: {
            memory: g.vramGb ? `${g.vramGb} ГБ` : null,
            bandwidth: g.memoryBandwidthTbS ? `${g.memoryBandwidthTbS} ТБ/с` : null,
            tflops_fp16: g.tflopsFp16 ? `${g.tflopsFp16} TFLOPS` : null,
            tflops_fp8: g.tflopsFp8 ? `${g.tflopsFp8} TFLOPS` : null,
            power: g.powerW ? `${g.powerW} Вт` : null,
            form_factor: g.formFactor,
            price: g.priceRub ? `${g.priceRub.toLocaleString('ru-RU')} ₽` : null,
            precisions: g.supportedPrecisions,
          },
        }));

        const mappedConfigs = configs.map((c) => ({
          id: `config-${c.id}`,
          rawId: c.id,
          type: 'config',
          name: c.name,
          source: c.source || 'Нет источника',
          date: c.sourceDate || '',
          specs: {
            gpu: c.gpuName || 'GPU',
            cards: c.cardsPerServer ? `${c.cardsPerServer} карт` : 'нет данных',
            servers: c.servers ? `${c.servers} серверов` : 'нет данных',
            rack_limit: c.rackLimitKw ? `${c.rackLimitKw} кВт` : 'нет данных',
            power: 'нет данных',
            load_type: c.loadType,
          },
        }));

        setData([...mappedModels, ...mappedGpus, ...mappedConfigs]);
      })
      .catch((err) => {
        console.error(err);
        toast.error('Не удалось загрузить каталог. Сервер недоступен.');
      });
  };

  useEffect(() => {
    loadData();
  }, []);

  let filteredData = data.filter((item) => {
    const matchesTab = activeTab === 'all' || item.type === activeTab;
    const matchesSearch = item.name.toLowerCase().includes(search.toLowerCase());
    return matchesSearch && matchesTab;
  });

  const addForm = useForm({
    defaultValues: {
      type: 'model',
      name: '',
      source: '',
      link: '',
      date: new Date().toISOString().split('T')[0],
      vendor: '',
      params: '',
      context: '',
      modality: '',
      precision: '',
      layers: '',
      heads: '',
      kv_heads: '',
      head_dim: '',
      memory: '',
      bandwidth: '',
      tflops_fp16: '',
      tflops_fp8: '',
      power: '',
      form_factor: '',
      price: '',
      precisions: '',
      gpu: '',
      cards: '',
      servers: '',
      load_type: '',
      rack_limit: '',
    },
    mode: 'onTouched',
    shouldUnregister: true,
  });

  const onSubmit = async (formData) => {
    const payload = {
      name: formData.name,
      source: formData.source,
      sourceDate: formData.date,

      ...(formData.type === 'model' && {
        developer: formData.vendor,
        paramsMrd: Number(formData.params) || null,
        maxContextTokens: Number(formData.context) || null,
        modality: formData.modality,
        precisions: formData.precision,
        layersCount: Number(formData.layers) || null,
        attentionHeads: Number(formData.heads) || null,
        kvHeads: Number(formData.kv_heads) || null,
        headSize: Number(formData.head_dim) || null,
      }),

      ...(formData.type === 'gpu' && {
        vramGb: Number(formData.memory) || null,
        memoryBandwidthTbS: Number(formData.bandwidth) || null,
        tflopsFp16: Number(formData.tflops_fp16) || null,
        tflopsFp8: Number(formData.tflops_fp8) || null,
        powerW: Number(formData.power) || null,
        formFactor: formData.form_factor,
        priceRub: Number(formData.price) || null,
        supportedPrecisions: formData.precisions,
      }),

      ...(formData.type === 'config' && {
        gpuName: formData.gpu,
        cardsPerServer: Number(formData.cards) || null,
        servers: Number(formData.servers) || null,
        loadType: formData.load_type,
        rackLimitKw: Number(formData.rack_limit) || null,
      }),
    };

    try {
      if (editingItem) {
        await api.updateItem(editingItem.type, editingItem.rawId, payload);
        toast.success('Запись обновлена');
      } else {
        await api.createItem(formData.type, payload);
        toast.success('Запись создана');
      }

      closeModal();
      setEditingItem(null);
      addForm.reset();
      loadData();
    } catch (error) {
      console.error('Ошибка сохранения:', error);
      toast.error('Не удалось сохранить запись. Проверьте поля.');
    }
  };

  const handleDelete = async (id) => {
    const itemToDelete = data.find((item) => item.id === id);
    if (!itemToDelete) return;

    try {
      await api.deleteItem(itemToDelete.type, itemToDelete.rawId);
      toast.success('Запись удалена');
      loadData();
      setDeletedId(null);
    } catch (error) {
      console.error('Ошибка удаления:', error);
      toast.error('Не удалось удалить запись. Возможно, она используется в других конфигурациях.');
    }
  };

  const handleEdit = (item) => {
    setEditingItem(item);

    const cleanNumber = (str) => (str ? String(str).replace(/[^0-9.]/g, '') : '');

    addForm.reset({
      type: item.type,
      name: item.name,
      source: item.source,
      link: item.link || '',
      date: item.date,
      vendor: item.specs?.vendor || '',
      params: cleanNumber(item.specs?.params),
      context: cleanNumber(item.specs?.context),
      modality: item.specs?.modality || '',
      precision: item.specs?.precision || '',
      layers: cleanNumber(item.specs?.layers),
      heads: cleanNumber(item.specs?.heads),
      kv_heads: cleanNumber(item.specs?.kv_heads),
      head_dim: cleanNumber(item.specs?.head_dim),

      memory: cleanNumber(item.specs?.memory),
      bandwidth: cleanNumber(item.specs?.bandwidth),
      tflops_fp16: cleanNumber(item.specs?.tflops_fp16),
      tflops_fp8: cleanNumber(item.specs?.tflops_fp8),
      power: cleanNumber(item.specs?.power),
      form_factor: item.specs?.form_factor || '',
      price: cleanNumber(item.specs?.price),
      precisions: item.specs?.precisions || '',

      gpu: item.specs?.gpu || '',
      cards: cleanNumber(item.specs?.cards),
      servers: cleanNumber(item.specs?.servers),
      load_type: item.specs?.load_type || '',
      rack_limit: cleanNumber(item.specs?.rack_limit),
    });
    setSearchParams({});
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    toast.promise(api.importCsv(importType, file), {
      loading: 'Загрузка и импорт файла...',
      success: (data) => {
        let msg = `Импорт завершен. Всего: ${data.totalRows || 0}, Создано: ${data.created || 0}, Обновлено: ${data.updated || 0}.`;

        if (data.errors && data.errors.length > 0) {
          const firstErrors = data.errors
            .slice(0, 3)
            .map((err) => `стр. ${err.row}: ${err.message}`)
            .join(' | ');
          msg += ` Ошибки (${data.errors.length}): ${firstErrors}`;
          if (data.errors.length > 3) msg += '...';
        }
        return msg;
      },
      error: (err) => `Ошибка импорта: ${err.message || 'Сервер недоступен'}`,
    });
    closeModal();
    e.target.value = '';
  };

  return (
    <>
      <div className="flex flex-col gap-6 p-6">
        <section>
          <div className="border border-border rounded-xl p-4">
            <div className="flex items-center justify-between">
              <Tabs value={activeTab} onValueChange={setActiveTab} className="flex flex-col gap-4">
                <TabsList>
                  <TabsTrigger
                    value="all"
                    className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 px-6 py-1"
                  >
                    Все
                  </TabsTrigger>
                  <TabsTrigger
                    value="model"
                    className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 px-6 py-1"
                  >
                    Модели
                  </TabsTrigger>
                  <TabsTrigger
                    value="gpu"
                    className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 px-6 py-1"
                  >
                    GPU
                  </TabsTrigger>
                  <TabsTrigger
                    value="config"
                    className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 px-6 py-1"
                  >
                    Конфигурации
                  </TabsTrigger>
                </TabsList>
              </Tabs>
              <Input
                className="w-1/4"
                placeholder="Поиск..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </section>

        <div className="border border-border rounded-xl bg-background overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="border-b border-navy hover:bg-transparent">
                <TableHead className="text-brand font-bold py-3 px-4 w-[120px]">Тип</TableHead>
                <TableHead className="text-brand font-bold py-3 px-4">Название</TableHead>
                <TableHead className="text-brand font-bold py-3 px-4">Характеристики</TableHead>
                <TableHead className="text-brand font-bold py-3 px-4 max-w-[200px]">
                  Источник · дата
                </TableHead>
                <TableHead className="w-[80px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredData.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    Ничего не найдено
                  </TableCell>
                </TableRow>
              )}
              {filteredData.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="py-3 px-4">
                    <Badge
                      className={
                        item.type === 'model'
                          ? 'bg-brand/20 text-brand-deep border-0'
                          : item.type === 'gpu'
                            ? 'bg-success text-foreground border-0'
                            : 'bg-transparent text-muted-foreground border border-border'
                      }
                    >
                      {item.type === 'model' ? 'модель' : item.type === 'gpu' ? 'GPU' : 'сборка'}
                    </Badge>
                  </TableCell>
                  <TableCell className="py-3 px-4">{item.name}</TableCell>
                  <TableCell className="py-3 px-4 text-sm text-muted-foreground">
                    {item.specs ? (
                      item.type === 'model' ? (
                        `${item.specs.vendor} · ${item.specs.params} · ${item.specs.context}`
                      ) : item.type === 'gpu' ? (
                        `${item.specs.memory} · ${item.specs.tflops_fp16 || 'нет данных'} · ${item.specs.power || 'нет данных'}`
                      ) : (
                        `${item.specs.gpu} · ${item.specs.cards} · ${item.specs.servers} · лимит ${item.specs.rack_limit}`
                      )
                    ) : (
                      <span className="text-muted-foreground">нет данных</span>
                    )}
                  </TableCell>
                  <TableCell className="py-3 px-4 text-sm text-muted-foreground max-w-[200px] truncate">
                    {item.source} · {item.date}
                  </TableCell>
                  <TableCell className="py-3 px-4 flex gap-2 items-center">
                    <Icon
                      icon="solar:pen-linear"
                      className="text-muted-foreground hover:text-primary cursor-pointer transition-colors"
                      onClick={() => handleEdit(item)}
                    />
                    <Icon
                      icon="solar:trash-bin-trash-linear"
                      className="text-muted-foreground hover:text-destructive cursor-pointer transition-colors"
                      onClick={() => setDeletedId(item.id)}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog
        open={isAddModalOpen || !!editingItem}
        onOpenChange={(open) => {
          if (!open) {
            closeModal();
            setEditingItem(null);
            addForm.reset();
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          <DialogHeader>
            <DialogTitle>{editingItem ? 'Редактировать запись' : 'Добавить запись'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={addForm.handleSubmit(onSubmit)} className="space-y-4">
            <Field>
              <FieldLabel>Тип записи</FieldLabel>
              <Select
                onValueChange={(val) => addForm.setValue('type', val)}
                value={addForm.watch('type')}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="model">Модель</SelectItem>
                  <SelectItem value="gpu">GPU</SelectItem>
                  <SelectItem value="config">Конфигурация</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Название</FieldLabel>
              <Input {...addForm.register('name', { required: 'Введите название' })} />
              {addForm.formState.errors.name && (
                <FieldError>{addForm.formState.errors.name.message}</FieldError>
              )}
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel>Источник</FieldLabel>
                <Input {...addForm.register('source')} placeholder="Например, Lenovo Press" />
              </Field>
              <Field>
                <FieldLabel>Ссылка (URL)</FieldLabel>
                <Input {...addForm.register('link')} placeholder="https://..." />
              </Field>
            </div>
            <Field>
              <FieldLabel>Дата сверки</FieldLabel>
              <Input type="date" {...addForm.register('date')} />
            </Field>

            <div className="grid grid-cols-2 gap-4 border-t border-border pt-4 mt-4">
              {addForm.watch('type') === 'model' && (
                <>
                  <Field>
                    <FieldLabel>Разработчик</FieldLabel>
                    <Input {...addForm.register('vendor', { required: 'Обязательное поле' })} />
                    {addForm.formState.errors.vendor && (
                      <FieldError>{addForm.formState.errors.vendor.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel>Параметры (млрд)</FieldLabel>
                    <Input
                      type="number"
                      step="0.01"
                      {...addForm.register('params', {
                        required: 'Обязательное поле',
                        min: { value: 0.1, message: 'Значение должно быть больше 0.1' },
                      })}
                    />
                    {addForm.formState.errors.params && (
                      <FieldError>{addForm.formState.errors.params.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel>Контекст</FieldLabel>
                    <Input
                      type="number"
                      {...addForm.register('context', {
                        required: 'Обязательное поле',
                        min: { value: 1, message: 'Значение должно быть больше 0' },
                        validate: (v) => Number.isInteger(Number(v)) || 'Только целое',
                      })}
                    />
                    {addForm.formState.errors.context && (
                      <FieldError>{addForm.formState.errors.context.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel>Модальность</FieldLabel>
                    <Input {...addForm.register('modality')} />
                  </Field>
                  <Field>
                    <FieldLabel>Точность</FieldLabel>
                    <Input {...addForm.register('precision')} />
                  </Field>
                  <Field>
                    <FieldLabel>Слои</FieldLabel>
                    <Input
                      type="number"
                      {...addForm.register('layers', {
                        required: 'Обязательное поле',
                        min: { value: 1, message: 'Значение должно быть больше 0' },
                        validate: (v) => Number.isInteger(Number(v)) || 'Только целое',
                      })}
                    />
                    {addForm.formState.errors.layers && (
                      <FieldError>{addForm.formState.errors.layers.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel>Головы</FieldLabel>
                    <Input
                      type="number"
                      {...addForm.register('heads', {
                        required: 'Обязательное поле',
                        min: { value: 1, message: 'Значение должно быть больше 0' },
                        validate: (v) => Number.isInteger(Number(v)) || 'Только целое',
                      })}
                    />
                    {addForm.formState.errors.heads && (
                      <FieldError>{addForm.formState.errors.heads.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel>KV-головы</FieldLabel>
                    <Input
                      type="number"
                      {...addForm.register('kv_heads', {
                        required: 'Обязательное поле',
                        min: { value: 1, message: 'Значение должно быть больше 0' },
                        validate: (v) => Number.isInteger(Number(v)) || 'Только целое',
                      })}
                    />
                    {addForm.formState.errors.kv_heads && (
                      <FieldError>{addForm.formState.errors.kv_heads.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel>Размер головы</FieldLabel>
                    <Input
                      type="number"
                      {...addForm.register('head_dim', {
                        required: 'Обязательное поле',
                        min: { value: 1, message: 'Значение должно быть больше 0' },
                        validate: (v) => Number.isInteger(Number(v)) || 'Только целое',
                      })}
                    />
                    {addForm.formState.errors.head_dim && (
                      <FieldError>{addForm.formState.errors.head_dim.message}</FieldError>
                    )}
                  </Field>
                </>
              )}

              {addForm.watch('type') === 'gpu' && (
                <>
                  <Field>
                    <FieldLabel>Память (ГБ)</FieldLabel>
                    <Input
                      type="number"
                      {...addForm.register('memory', {
                        required: 'Обязательное поле',
                        min: { value: 1, message: 'Значение должно быть больше 0' },
                        validate: (v) => Number.isInteger(Number(v)) || 'Только целое',
                      })}
                    />
                    {addForm.formState.errors.memory && (
                      <FieldError>{addForm.formState.errors.memory.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel>Пропускная (ТБ/с)</FieldLabel>
                    <Input {...addForm.register('bandwidth')} />
                  </Field>
                  <Field>
                    <FieldLabel>TFLOPS FP16</FieldLabel>
                    <Input
                      type="number"
                      step="0.01"
                      {...addForm.register('tflops_fp16', {
                        min: { value: 0.01, message: 'Значение должно быть больше 0' },
                      })}
                    />
                    {addForm.formState.errors.tflops_fp16 && (
                      <FieldError>{addForm.formState.errors.tflops_fp16.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel>TFLOPS FP8</FieldLabel>
                    <Input {...addForm.register('tflops_fp8')} />
                  </Field>
                  <Field>
                    <FieldLabel>Мощность (Вт)</FieldLabel>
                    <Input
                      type="number"
                      {...addForm.register('power', {
                        required: 'Обязательное поле',
                        min: { value: 1, message: 'Значение должно быть больше 0' },
                        validate: (v) => Number.isInteger(Number(v)) || 'Только целое',
                      })}
                    />
                    {addForm.formState.errors.power && (
                      <FieldError>{addForm.formState.errors.power.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel>Форм-фактор</FieldLabel>
                    <Input {...addForm.register('form_factor')} />
                  </Field>
                  <Field>
                    <FieldLabel>Цена (₽)</FieldLabel>
                    <Input
                      type="number"
                      {...addForm.register('price', {
                        required: 'Обязательное поле',
                        min: { value: 1, message: 'Значение должно быть больше 0' },
                        validate: (v) => Number.isInteger(Number(v)) || 'Только целое',
                      })}
                    />
                    {addForm.formState.errors.price && (
                      <FieldError>{addForm.formState.errors.price.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel>Точности</FieldLabel>
                    <Input {...addForm.register('precisions')} />
                  </Field>
                </>
              )}

              {addForm.watch('type') === 'config' && (
                <>
                  <Field>
                    <FieldLabel>GPU</FieldLabel>
                    <Input {...addForm.register('gpu')} />
                  </Field>
                  <Field>
                    <FieldLabel>Карт</FieldLabel>
                    <Input
                      type="number"
                      {...addForm.register('cards', {
                        required: 'Обязательное поле',
                        min: { value: 1, message: 'Значение должно быть больше 0' },
                        validate: (v) => Number.isInteger(Number(v)) || 'Только целое',
                      })}
                    />
                    {addForm.formState.errors.cards && (
                      <FieldError>{addForm.formState.errors.cards.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel>Серверов</FieldLabel>
                    <Input
                      type="number"
                      {...addForm.register('servers', {
                        required: 'Обязательное поле',
                        min: { value: 1, message: 'Значение должно быть больше 0' },
                        validate: (v) => Number.isInteger(Number(v)) || 'Только целое',
                      })}
                    />
                    {addForm.formState.errors.servers && (
                      <FieldError>{addForm.formState.errors.servers.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel>Тип нагрузки</FieldLabel>
                    <Input {...addForm.register('load_type')} />
                  </Field>
                  <Field>
                    <FieldLabel>Лимит стойки</FieldLabel>
                    <Input {...addForm.register('rack_limit')} />
                  </Field>
                </>
              )}
            </div>

            <Button type="submit" className="w-full mt-4">
              {editingItem ? 'Сохранить изменения' : 'Создать'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={isImportModalOpen} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Импорт CSV</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Выберите тип данных и файл в формате CSV.
            </p>
            <Select value={importType} onValueChange={setImportType}>
              <SelectTrigger>
                <SelectValue placeholder="Что импортируем?" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="models">Модели</SelectItem>
                <SelectItem value="gpus">GPU</SelectItem>
                <SelectItem value="configurations">Конфигурации</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={() => fileInputRef.current.click()} className="w-full">
              <Icon icon="solar:upload-linear" className="mr-2 text-[18px]" />
              Выбрать файл
            </Button>
            <input
              type="file"
              accept=".csv"
              ref={fileInputRef}
              className="hidden"
              onChange={handleFileChange}
            />
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deletedId} onOpenChange={(open) => !open && setDeletedId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить запись?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => handleDelete(deletedId)}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
