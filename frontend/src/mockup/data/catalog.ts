// Экран «Каталог» (задачи 19, Ф2.5) — модели, GPU, платформы, сборки.
// filters — только те колонки, по которым реально отбирают: совместимость GPU и платформы
// по форм-фактору, NVLink для TP > 1, тип сборки (Ф2.6). Варианты берутся из строк.
// Дата в источнике цены: старше 90 дней — предлагаем обновить или отложить проверку на 30 дней.
// null — значения нет, на экране «нет данных» (не 0). Цены сходятся с CAPEX в результате.
export interface MockCatalogRow {
  name: string;
  source?: string | null;
  [field: string]: string | number | null | undefined;
}

export interface MockCatalogTab {
  id: string;
  title: string;
  columns: [key: string, title: string, kind?: 'num'][];
  rows: MockCatalogRow[];
  filters?: string[];
}

export const tabs: MockCatalogTab[] = [
  {
    id: 'models',
    title: 'Модели',
    columns: [
      ['name', 'Модель'],
      ['n', 'N, млрд', 'num'],
      ['nAct', 'N_акт, млрд', 'num'],
      ['layers', 'Слоёв', 'num'],
      ['kvHeads', 'KV-голов', 'num'],
      ['context', 'Контекст, ток.', 'num'],
      ['precisions', 'Точности'],
      ['source', 'Источник'],
    ],
    rows: [
      {
        name: 'Llama 3.3 70B Instruct',
        n: '70,6',
        nAct: '70,6',
        layers: 80,
        kvHeads: 8,
        context: '128 000',
        precisions: 'BF16, FP8',
        source: 'models.dev · 11.2026',
      },
      {
        name: 'Llama 3.1 8B Instruct',
        n: '8,0',
        nAct: '8,0',
        layers: 32,
        kvHeads: 8,
        context: '128 000',
        precisions: 'BF16, FP8',
        source: 'models.dev · 11.2026',
      },
      {
        name: 'Qwen2.5 72B Instruct',
        n: '72,7',
        nAct: '72,7',
        layers: 80,
        kvHeads: 8,
        context: '32 768',
        precisions: 'BF16, FP8, INT4',
        source: 'models.dev · 11.2026',
      },
      {
        name: 'Qwen3 30B-A3B (MoE)',
        n: '30,5',
        nAct: '3,3',
        layers: 48,
        kvHeads: 4,
        context: '32 768',
        precisions: 'BF16, FP8',
        source: 'models.dev · 11.2026',
      },
    ],
  },
  {
    id: 'gpus',
    title: 'GPU',
    filters: ['form'],
    columns: [
      ['name', 'GPU'],
      ['memory', 'Память, ГБ', 'num'],
      ['fp8', 'FP8'],
      ['form', 'Форм-фактор'],
      ['tdp', 'Мощность, Вт', 'num'],
      ['price', 'Цена, млн руб.', 'num'],
      ['source', 'Источник'],
    ],
    rows: [
      {
        name: 'H200',
        memory: 141,
        fp8: 'да',
        form: 'SXM',
        tdp: 700,
        price: '3,20',
        source: 'serverflow · 10.11.2026',
      },
      {
        name: 'H100 SXM',
        memory: 80,
        fp8: 'да',
        form: 'SXM',
        tdp: 700,
        price: '3,00',
        source: 'serverflow · 10.11.2026',
      },
      {
        name: 'MetaX C500',
        memory: 64,
        fp8: null,
        form: null,
        tdp: null,
        price: '1,20',
        source: 'Т1 · 01.08.2026',
      },
      {
        name: 'RTX 4090',
        memory: 24,
        fp8: 'да',
        form: 'PCIe',
        tdp: 450,
        price: '0,30',
        source: 'serverflow · 10.11.2026',
      },
      { name: 'MI300X', memory: 192, fp8: 'да', form: 'OAM', tdp: 750, price: null, source: 'AMD' },
    ],
  },
  {
    id: 'platforms',
    title: 'Платформы',
    filters: ['form', 'nvlink'],
    columns: [
      ['name', 'Платформа'],
      ['slots', 'Карт', 'num'],
      ['form', 'Форм-фактор'],
      ['nvlink', 'NVLink'],
      ['base', 'Без GPU, кВт', 'num'],
      ['price', 'Цена, млн руб.', 'num'],
      ['source', 'Источник'],
    ],
    rows: [
      {
        name: 'HGX, 8 карт SXM',
        slots: 8,
        form: 'SXM',
        nvlink: 'да',
        base: '2,2',
        price: '6,30',
        source: 'serverflow · 10.11.2026',
      },
      {
        name: 'PCIe-сервер, 8 карт',
        slots: 8,
        form: 'PCIe',
        nvlink: 'нет',
        base: '1,6',
        price: '2,10',
        source: 'serverflow · 10.11.2026',
      },
      {
        name: 'MetaX-сервер, 8 карт',
        slots: 8,
        form: null,
        nvlink: 'нет',
        base: null,
        price: '4,50',
        source: 'Т1 · 01.08.2026',
      },
    ],
  },
  {
    id: 'builds',
    title: 'Сборки',
    filters: ['type'],
    columns: [
      ['name', 'Название'],
      ['type', 'Тип'],
      ['gpu', 'GPU'],
      ['servers', 'Серверов', 'num'],
      ['tests', 'Тесты'],
    ],
    rows: [
      {
        name: 'Стойка А: 2 сервера, 16 карт H100',
        type: 'сборка',
        gpu: 'H100 SXM',
        servers: 2,
        tests: '№ 1',
      },
      {
        name: 'Типовой: HGX, 8 карт H200',
        type: 'пресет',
        gpu: 'H200',
        servers: 1,
        tests: '№ 2, 4',
      },
      {
        name: 'Стенд MetaX: 4 карты C500',
        type: 'сборка',
        gpu: 'MetaX C500',
        servers: 1,
        tests: '№ 27',
      },
    ],
  },
];
