import { parseHash, type Route } from './route';

class Router {
  hash = $state('');
  parsed = $derived(parseHash(this.hash));

  constructor() {
    if (typeof window === 'undefined') return;
    if (!window.location.hash) {
      window.history.replaceState(null, '', '#/');
    }
    this.hash = window.location.hash;
    window.addEventListener('hashchange', () => {
      this.hash = window.location.hash;
    });
  }

  get route(): Route {
    return this.parsed.route;
  }

  get query(): URLSearchParams {
    return this.parsed.query;
  }

  navigate(path: string, options: { replace?: boolean } = {}): void {
    const normalized = path.startsWith('/') ? path : `/${path}`;
    const target = `#${normalized}`;
    if (window.location.hash === target) {
      this.hash = target;
      return;
    }
    if (options.replace) {
      window.history.replaceState(null, '', target);
      this.hash = target;
    } else {
      window.location.hash = target;
    }
  }
}

export const router = new Router();
