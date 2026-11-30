// Ручная настройка варианта — упрощённая модель макета. Подобрана так, чтобы исходные варианты
// давали те же числа, что в таблице результата (H200: 182,5 / 253,8 ГБ, 3 сервера, TCO 149,2).

// GPU: память, мощность карты (кВт), цена (млн руб.), скорость относительно H200; платформа под неё.
// platform: null — в каталоге нет сервера под эту карту; price: null — цены нет в каталоге
export const gpus = {
  H200: {
    mem: 141,
    kw: 0.7,
    price: 3.2,
    speed: 1,
    platform: 'HGX, 8 карт SXM',
    base: 2.2,
    basePrice: 6.3,
  },
  H100: {
    mem: 80,
    kw: 0.7,
    price: 3.0,
    speed: 0.76,
    platform: 'HGX, 8 карт SXM',
    base: 2.2,
    basePrice: 6.3,
  },
  'MetaX C500': {
    mem: 64,
    kw: 0.45,
    price: 1.2,
    speed: 0.42,
    platform: 'MetaX-сервер, 8 карт',
    base: 1.4,
    basePrice: 4.5,
  },
  MI300X: {
    mem: 192,
    kw: 0.75,
    price: null,
    speed: 0.9,
    platform: null,
    base: 2.2,
    basePrice: 6.3,
  },
  'RTX 4090': {
    mem: 24,
    kw: 0.45,
    price: 0.3,
    speed: 0.35,
    platform: 'PCIe-сервер, 8 карт',
    base: 1.6,
    basePrice: 2.1,
  },
};

// Точность весов: байт на параметр и прирост скорости
export const weights = {
  BF16: { bytes: 2, speed: 1 },
  FP8: { bytes: 1, speed: 1.6 },
  INT8: { bytes: 1, speed: 1.5 },
  INT4: { bytes: 0.5, speed: 1.8 },
};

export const kvs = { '16 бит': 1, FP8: 0.5 };

const N = 70.6; // Llama 3.3 70B, млрд параметров
const KV = 13.1; // KV-кэш экземпляра при 16 битах, батч 16, 2 500 ток., ГБ
const RPS = 10; // целевой RPS
const RACK = 8; // лимит стойки, кВт

// instances: null — авто: столько, чтобы держать RPS с запасом, плюс один запасной (N+1)
export interface TuningConfig {
  gpu: keyof typeof gpus;
  w: keyof typeof weights;
  kv: keyof typeof kvs;
  tp: number;
  instances: number | null;
  margin: number;
}

export function calc({ gpu, w, kv, tp, instances: manual, margin }: TuningConfig) {
  const g = gpus[gpu];
  const need = N * weights[w].bytes * 1.2 + KV * kvs[kv];
  const avail = tp * g.mem * 0.9;
  const boost = g.speed * weights[w].speed;
  const rpsOne = 1.31 * boost * (tp / 2) ** 0.8;
  const target = RPS * (1 + margin / 100);
  const auto = Math.ceil(target / rpsOne) + 1;
  const instances = manual ?? auto;
  const holds = (instances - 1) * rpsOne; // один экземпляр — запасной (N+1)
  const tpot = 24 / (boost * Math.sqrt(tp / 2));
  const servers = Math.ceil((instances * tp) / 8);
  const serverKw = 8 * g.kw + g.base;
  const serversPerRack = Math.floor(RACK / serverKw);
  const rackOk = serversPerRack > 0;
  const racks = rackOk ? Math.ceil(servers / serversPerRack) : null;
  const priced = g.price !== null;
  const capex = priced ? servers * (g.basePrice + 8 * g.price) : null;
  const power = servers * serverKw;
  const tco =
    capex !== null ? capex + 5 * ((power * 1.56 * 8760 * 9.5) / 1e6) + 4 * 0.1 * capex : null;
  return {
    need,
    avail,
    fits: need <= avail,
    platformOk: g.platform !== null,
    canSave: need <= avail && g.platform !== null && priced,
    holds,
    target,
    instances,
    auto,
    tpot,
    servers,
    serverKw,
    power,
    racks,
    rackOk,
    capex,
    tco,
  };
}
