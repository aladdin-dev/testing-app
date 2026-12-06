import { parseHash, type Route } from './route';

export type NavigationGuard = {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Куда уйти, если нажата кнопка «назад» без смены hash. */
  exitPath?: string;
  /** Действие перед уходом (например, завершить тест). */
  onConfirm?: () => void;
};

function normalizePath(path: string): string {
  const raw = path.startsWith('#') ? path.slice(1) : path;
  return raw.startsWith('/') ? raw : `/${raw}`;
}

class Router {
  hash = $state('');
  parsed = $derived(parseHash(this.hash));
  guard = $state<NavigationGuard | null>(null);
  pendingPath = $state<string | null>(null);

  constructor() {
    if (typeof window === 'undefined') return;
    if (!window.location.hash) {
      window.history.replaceState(null, '', '#/');
    }
    this.hash = window.location.hash;
    window.addEventListener('hashchange', () => this.#handleHashChange());
    window.addEventListener('popstate', () => this.#handlePopState());
  }

  get route(): Route {
    return this.parsed.route;
  }

  get query(): URLSearchParams {
    return this.parsed.query;
  }

  setGuard(guard: NavigationGuard): void {
    if (!this.guard) {
      // Дублирующая запись в истории: даже при открытии ссылки в новой вкладке
      // кнопка «назад» сначала приводит сюда, а не сразу уводит со страницы.
      try {
        const state = window.history.state;
        const base = typeof state === 'object' && state !== null ? state : {};
        window.history.pushState({ ...base, testGuard: true }, '', window.location.href);
      } catch {
        /* history может быть недоступна */
      }
    }
    this.guard = guard;
  }

  clearGuard(): void {
    this.guard = null;
    this.pendingPath = null;
  }

  /** Отмена ухода: остаёмся на текущем экране. */
  cancelGuard(): void {
    this.pendingPath = null;
  }

  /** Подтверждение ухода: выполняем действие и переходим. */
  confirmGuard(): void {
    const guard = this.guard;
    const target = this.pendingPath;
    this.guard = null;
    this.pendingPath = null;
    try {
      guard?.onConfirm?.();
    } finally {
      if (target) this.navigate(target, { bypass: true });
    }
  }

  /** Проблема: браузер уже поменял hash, поэтому возвращаем URL и спрашиваем. */
  #handleHashChange(): void {
    const next = window.location.hash;
    if (next === this.hash) return;
    if (this.guard) {
      const previous = this.hash || '#/';
      window.history.replaceState(null, '', previous);
      this.pendingPath = next;
      return;
    }
    this.hash = next;
  }

  /** Нажатие «назад» без смены hash: остаёмся и показываем предупреждение. */
  #handlePopState(): void {
    if (!this.guard) return;
    if (window.location.hash !== this.hash) return;
    try {
      const state = window.history.state;
      const base = typeof state === 'object' && state !== null ? state : {};
      window.history.pushState({ ...base, testGuard: true }, '', window.location.href);
    } catch {
      /* ignore */
    }
    this.pendingPath = this.guard.exitPath ?? this.hash;
  }

  navigate(path: string, options: { replace?: boolean; bypass?: boolean } = {}): void {
    const normalized = normalizePath(path);
    const target = `#${normalized}`;

    if (this.guard && !options.bypass && target !== this.hash) {
      this.pendingPath = target;
      return;
    }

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

  /** Уход из приложения, минуя guard (например, после завершения теста). */
  reset(): void {
    this.clearGuard();
  }
}

export const router = new Router();
