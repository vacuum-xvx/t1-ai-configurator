import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { InfoHint } from '@/components/ui/info-hint';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import CommandBlock from './CommandBlock';
import { useCopy } from './useCopy';
import {
  buildComposeCommand,
  buildDockerCommand,
  buildK3sCommand,
  defaultApiUrl,
} from './standUtils';

const K3S_INTERNAL_API = 'http://backend.dev.svc.cluster.local:8080/api';
const LOCAL_URL = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/;

export interface StandAgentCommandsProps {
  agentToken: string;
  runtime?: string | null;
  agentImage?: string;
  /** Адрес движка, который пользователь уже ввёл в мастере. */
  initialEngineUrl?: string;
}

export default function StandAgentCommands({
  agentToken,
  runtime,
  agentImage,
  initialEngineUrl,
}: StandAgentCommandsProps) {
  const [apiUrl, setApiUrl] = useState(() => defaultApiUrl());
  const [engineUrl, setEngineUrl] = useState(initialEngineUrl || 'http://127.0.0.1:8000');
  const { copied, copy } = useCopy();

  // В compose агент и движок на одной машине – localhost внутри контейнера не тот
  const composeEngineUrl = LOCAL_URL.test(engineUrl.trim())
    ? engineUrl.trim().replace(/localhost|127\.0\.0\.1/, 'host.docker.internal')
    : engineUrl;
  const k3sApiUrl = LOCAL_URL.test(apiUrl.trim()) ? K3S_INTERNAL_API : apiUrl;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2">
        <Icon
          icon="solar:key-linear"
          className="size-4 shrink-0 text-amber-700"
          aria-hidden="true"
        />
        <code
          className="min-w-0 flex-1 truncate font-mono text-xs text-foreground"
          title={agentToken}
        >
          {agentToken}
        </code>
        <InfoHint>
          Токен показывается один раз. Потеряли – перевыпустите в настройках стенда.
        </InfoHint>
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="bg-background"
          onClick={() => copy(agentToken, 'token')}
        >
          {copied === 'token' ? 'Скопировано' : 'Копировать токен'}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field>
          <span className="flex items-center gap-1.5">
            <FieldLabel htmlFor="agent-engine-url">Адрес движка</FieldLabel>
            <InfoHint>Как движок виден с машины, где запущен агент.</InfoHint>
          </span>
          <Input
            id="agent-engine-url"
            value={engineUrl}
            onChange={(event) => setEngineUrl(event.target.value)}
          />
        </Field>
        <Field>
          <span className="flex items-center gap-1.5">
            <FieldLabel htmlFor="agent-api-url">Адрес сервиса</FieldLabel>
            <InfoHint>Куда агент ходит за заявками. Должен быть доступен с машины агента.</InfoHint>
          </span>
          <Input
            id="agent-api-url"
            value={apiUrl}
            onChange={(event) => setApiUrl(event.target.value)}
          />
        </Field>
      </div>

      <Tabs defaultValue="docker" className="gap-3">
        <TabsList variant="segmented">
          <TabsTrigger value="docker">Docker</TabsTrigger>
          <TabsTrigger value="k3s">k3s</TabsTrigger>
          <TabsTrigger value="compose">Compose (локально)</TabsTrigger>
        </TabsList>
        <TabsContent value="docker">
          <CommandBlock
            title="На машине рядом со стендом"
            command={buildDockerCommand(apiUrl, agentToken, engineUrl, runtime, agentImage)}
          />
        </TabsContent>
        <TabsContent value="k3s">
          <CommandBlock
            title="Под в кластере"
            hint="Подходит, если стенд виден из кластера, но вы хотите, чтобы заявки забирал отдельный агент."
            command={buildK3sCommand(k3sApiUrl, agentToken, engineUrl, runtime, agentImage)}
          />
        </TabsContent>
        <TabsContent value="compose">
          <CommandBlock
            title="Из корня репозитория"
            hint="Для локальной разработки: агент из compose.yaml, профиль stand."
            command={buildComposeCommand(agentToken, composeEngineUrl, runtime)}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
