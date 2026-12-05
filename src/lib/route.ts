import { normalizeRoomCode } from './utils';

export type Route =
  | { name: 'landing' }
  | { name: 'admin'; tab: 'tests' | 'students' }
  | { name: 'editor'; id: string | null }
  | { name: 'room'; code: string }
  | { name: 'join'; code: string }
  | { name: 'demo' }
  | { name: 'notfound' };

export type ParsedRoute = {
  route: Route;
  query: URLSearchParams;
};

/** Разбор hash-адреса. Вынесен отдельно, чтобы покрыть тестами. */
export function parseHash(hash: string): ParsedRoute {
  const raw = (hash || '').replace(/^#/, '') || '/';
  const queryIndex = raw.indexOf('?');
  const pathPart = queryIndex >= 0 ? raw.slice(0, queryIndex) : raw;
  const query = new URLSearchParams(queryIndex >= 0 ? raw.slice(queryIndex + 1) : '');
  const segments = pathPart
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });

  if (segments.length === 0) return { route: { name: 'landing' }, query };

  const [first, second, third] = segments;

  if (first === 'demo') return { route: { name: 'demo' }, query };

  if (first === 'admin') {
    if (second === 'students') return { route: { name: 'admin', tab: 'students' }, query };
    if (second === 'new') return { route: { name: 'editor', id: null }, query };
    if (second === 'edit' && third) return { route: { name: 'editor', id: third }, query };
    return { route: { name: 'admin', tab: 'tests' }, query };
  }

  if (first === 'room' && second) {
    return { route: { name: 'room', code: normalizeRoomCode(second) }, query };
  }

  if (first === 'join') {
    const rawCode = second || query.get('code') || query.get('room') || '';
    return { route: { name: 'join', code: normalizeRoomCode(rawCode) }, query };
  }

  return { route: { name: 'notfound' }, query };
}
