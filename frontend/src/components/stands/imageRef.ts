/** Ссылка на Docker-образ, разобранная по правилам docker (как на бэке). */
export interface ParsedImageRef {
  domain: string;
  repository: string;
  tag: string;
}

const TAG = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/;
const REPOSITORY =
  /^[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*(?:\/[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*)*$/;

export const DOCKER_HUB = 'docker.io';

export function isDockerHub(domain: string): boolean {
  return ['docker.io', 'index.docker.io', 'registry-1.docker.io', 'hub.docker.com'].includes(
    domain.toLowerCase()
  );
}

/** Разбирает ссылку. Вместо исключения – текст ошибки, его показываем под полем. */
export function parseImageRef(raw: string): { ref: ParsedImageRef } | { error: string } {
  const value = raw.trim();
  if (!value) return { error: 'Вставьте ссылку на образ' };
  if (/\s/.test(value)) {
    return { error: 'В ссылке не может быть пробелов и переносов строки – проверьте тег' };
  }
  const withoutDigest = value.split('@')[0];
  let domain = DOCKER_HUB;
  let rest = withoutDigest;
  const slash = withoutDigest.indexOf('/');
  if (slash > 0) {
    const first = withoutDigest.slice(0, slash);
    if (first.includes('.') || first.includes(':') || first === 'localhost') {
      domain = first.toLowerCase();
      rest = withoutDigest.slice(slash + 1);
    }
  }
  let repository = rest;
  let tag = 'latest';
  const colon = rest.lastIndexOf(':');
  if (colon > rest.lastIndexOf('/')) {
    repository = rest.slice(0, colon);
    tag = rest.slice(colon + 1);
  }
  if (!TAG.test(tag)) {
    return { error: `Недопустимый тег «${tag}»: латиница, цифры, «.», «-», «_»` };
  }
  if (
    !REPOSITORY.test(
      isDockerHub(domain) && !repository.includes('/') ? `library/${repository}` : repository
    )
  ) {
    return {
      error: `Недопустимое имя образа «${repository}»: строчные латинские буквы, цифры, «.», «_», «-», «/»`,
    };
  }
  return { ref: { domain, repository, tag } };
}

/** Похоже ли введённое на полную ссылку, а не на поисковый запрос. */
export function looksLikeImageRef(raw: string): boolean {
  const value = raw.trim();
  return value.includes('/') || value.includes(':');
}
