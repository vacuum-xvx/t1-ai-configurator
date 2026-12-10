import { testSourceLabel } from '@/components/tests/testFields';

/** Источник из каталога – ссылки (через «;») и подписи вроде «оценка». */
export function parseSources(source?: string | null) {
  const links: { url: string; host: string; resource?: string }[] = [];
  const labels: string[] = [];
  source?.split(/(https?:\/\/[^\s;<>"'«»]+)/gi).forEach((part, index) => {
    if (index % 2 === 1 && URL.canParse(part)) {
      const url = new URL(part);
      links.push({
        url: part,
        host: url.host.replace(/^www\./, ''),
        resource: url.pathname.split('/').filter(Boolean).at(-1),
      });
    } else {
      for (const segment of part.split(';')) {
        const label = testSourceLabel(segment);
        if (label) labels.push(label);
      }
    }
  });
  return { links, labels };
}
