// Какой стенд может выполнить заявку на тест (мок той логики, что должна жить в бэкенде).
//
// Правила:
// 1. Доступ: общий стенд (scope = shared, добавил админ) берёт заявки всех; личный (scope = personal) – только владельца.
// 2. Возможности агента: тот же GPU, карт не меньше, чем в заявке, модель есть в списке обслуживаемых.
//    CPU-симулятор берёт любую обслуживаемую модель, но результат помечается как оценка, а не реальный замер.
// 3. Состояние: агент на связи и принимает заявки.
// 4. Из подходящих – наименее загруженный (меньше заявок в работе). В пулл-модели это реализуется на бэкенде:
//    при GET /api/stand/jobs/next заявку отдают агенту, только если он в списке кандидатов и среди свежих
//    (опрашивали API < 15 с) кандидатов у него минимальная загрузка; иначе 204 и ждём его соседа ≤ 10 с.

const norm = (v) =>
  String(v || '')
    .toLowerCase()
    .replace(/instruct|\(moe\)|[\s\-_.()]/g, '');

// «Llama 3.3 70B · 4 карты MetaX C500» → { model, gpu, cards }
export function parseTarget(target = '') {
  const [modelPart = '', gpuPart = ''] = String(target).split(' · ');
  const m = /(\d+)\s+карт\S*\s+(.+)/i.exec(gpuPart);
  return {
    model: modelPart.trim(),
    cards: m ? Number(m[1]) : 1,
    gpu: (m ? m[2] : gpuPart).trim(),
  };
}

export function standLoad(stand, requests) {
  return requests.filter((r) => r.status === 'running' && r.standName === stand.name).length;
}

// Проверка одного стенда; возвращает { ok, simulated, reason }
export function checkStand(stand, req, authorId) {
  const cap = stand.capability || {};
  if (stand.scope === 'personal' && stand.ownerId !== authorId) {
    return { ok: false, reason: 'личный стенд другого пользователя' };
  }
  if (stand.status !== 'active' || !stand.acceptingJobs) {
    return {
      ok: false,
      reason: stand.status === 'connecting' ? 'агент ещё не на связи' : 'не принимает заявки',
    };
  }
  const modelOk = (stand.models || []).some(
    (m) => norm(m).includes(norm(req.model)) || norm(req.model).includes(norm(m))
  );
  if (!modelOk) return { ok: false, reason: `нет модели ${req.model}` };
  if (cap.simulator)
    return { ok: true, simulated: true, reason: 'симулятор: оценка без реального GPU' };
  if (
    !norm(cap.gpu) ||
    !(norm(req.gpu).includes(norm(cap.gpu)) || norm(cap.gpu).includes(norm(req.gpu)))
  ) {
    return { ok: false, reason: `другой GPU (${cap.gpu || 'не указан'})` };
  }
  if ((cap.gpuCount || 0) < req.cards) {
    return { ok: false, reason: `мало карт: ${cap.gpuCount} из ${req.cards}` };
  }
  return { ok: true, simulated: false, reason: `${cap.gpuCount}× ${cap.gpu}` };
}

// Все стенды с вердиктом; подходящие – первыми, внутри – реальные GPU раньше симулятора, затем по загрузке
export function rankStands(stands, request, authorId, requests) {
  const req = parseTarget(request.target);
  return stands
    .map((s) => ({ stand: s, ...checkStand(s, req, authorId), load: standLoad(s, requests) }))
    .sort((a, b) => {
      if (a.ok !== b.ok) return a.ok ? -1 : 1;
      if (a.simulated !== b.simulated) return a.simulated ? 1 : -1;
      return a.load - b.load;
    });
}

// Видит ли пользователь стенд в списке
export function canSeeStand(stand, user) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  return stand.scope !== 'personal' || stand.ownerId === user.id;
}
