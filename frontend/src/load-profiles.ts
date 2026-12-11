import type { LoadProfile } from './api-types';
import type { CalculationForm } from './calculation-form';

export type LoadProfileDefaults = Pick<
  CalculationForm,
  'rps' | 'sessions' | 'request' | 'response' | 'ttft_ms' | 'tpot_ms' | 'reserve_percent'
>;

export const loadProfiles = {
  CHAT: {
    label: 'Chat',
    description: 'Интерактивный диалог',
    defaults: {
      rps: '10',
      sessions: '64',
      request: '512',
      response: '256',
      ttft_ms: '450',
      tpot_ms: '40',
      reserve_percent: '20',
    },
  },
  RAG: {
    label: 'RAG',
    description: 'Ответ по найденным документам',
    defaults: {
      rps: '8',
      sessions: '64',
      request: '4096',
      response: '512',
      ttft_ms: '500',
      tpot_ms: '50',
      reserve_percent: '20',
    },
  },
  BATCH: {
    label: 'Batch',
    description: 'Пакетная обработка',
    defaults: {
      rps: '5',
      sessions: '64',
      request: '2048',
      response: '256',
      ttft_ms: '2000',
      tpot_ms: '200',
      reserve_percent: '20',
    },
  },
  MANUAL: {
    label: 'Ручной',
    description: 'Текущие параметры сохранятся',
    defaults: null,
  },
} satisfies Record<
  LoadProfile,
  { label: string; description: string; defaults: LoadProfileDefaults | null }
>;
