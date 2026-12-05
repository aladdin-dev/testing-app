import { BaseJsonLink, type LinkTransport, type PeerLink } from './link';

/**
 * Локальный транспорт для сценария «учитель и ученик в одном браузере»
 * (две вкладки, демонстрация на одном устройстве, работа без интернета).
 * Работает через BroadcastChannel и не требует сервера сигнализации.
 */

const CHANNEL_PREFIX = 'testclass-local-';
const HOST_ID = 'host';

type LocalFrame =
  | { kind: 'hello'; studentId: string; token: string; name: string }
  | { kind: 'open'; to: string }
  | { kind: 'msg'; from: string; to: string; payload: string }
  | { kind: 'close'; from?: string; to?: string };

function channelName(code: string): string {
  return `${CHANNEL_PREFIX}${code.toUpperCase()}`;
}

export function localTransportSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.BroadcastChannel === 'function';
}

/* ------------------------------- учитель -------------------------------- */

class LocalHostLink extends BaseJsonLink {
  readonly transport: LinkTransport = 'local';
  open = true;

  constructor(
    readonly remoteId: string,
    private readonly channel: BroadcastChannel,
  ) {
    super();
  }

  rawSend(payload: string): void {
    if (!this.open) return;
    this.channel.postMessage({
      kind: 'msg',
      from: HOST_ID,
      to: this.remoteId,
      payload,
    } satisfies LocalFrame);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    try {
      this.channel.postMessage({ kind: 'close', from: HOST_ID, to: this.remoteId } satisfies LocalFrame);
    } catch {
      /* ignore */
    }
    this.onClose();
  }

  receive(payload: string): void {
    this.handleRaw(payload);
  }
}

export class LocalHostTransport {
  #channel: BroadcastChannel | null = null;
  #links = new Map<string, LocalHostLink>();
  #started = false;

  onLink: (link: PeerLink) => void = () => {};

  constructor(readonly code: string) {}

  start(): boolean {
    if (!localTransportSupported() || this.#started) return this.#started;
    try {
      this.#channel = new BroadcastChannel(channelName(this.code));
    } catch {
      return false;
    }
    this.#channel.onmessage = (event) => this.#handle(event.data as LocalFrame);
    this.#started = true;
    return true;
  }

  #handle(frame: LocalFrame): void {
    if (!frame || typeof frame !== 'object') return;
    if (frame.kind === 'hello') {
      if (!frame.studentId) return;
      let link = this.#links.get(frame.studentId);
      if (!link) {
        link = new LocalHostLink(frame.studentId, this.#channel as BroadcastChannel);
        this.#links.set(frame.studentId, link);
        this.onLink(link);
      }
      this.#channel?.postMessage({ kind: 'open', to: frame.studentId } satisfies LocalFrame);
      return;
    }
    if (frame.kind === 'msg') {
      if (typeof frame.payload !== 'string' || !frame.from) return;
      const link = this.#links.get(frame.from);
      link?.receive(frame.payload);
      return;
    }
    if (frame.kind === 'close' && frame.from) {
      const link = this.#links.get(frame.from);
      if (link) {
        link.open = false;
        this.#links.delete(frame.from);
        link.onClose();
      }
    }
  }

  sendTo(studentId: string, message: string): boolean {
    const link = this.#links.get(studentId);
    if (!link || !link.open) return false;
    try {
      this.#channel?.postMessage({
        kind: 'msg',
        from: HOST_ID,
        to: studentId,
        payload: message,
      } satisfies LocalFrame);
      return true;
    } catch {
      return false;
    }
  }

  destroy(): void {
    for (const link of this.#links.values()) {
      link.open = false;
    }
    this.#links.clear();
    try {
      this.#channel?.close();
    } catch {
      /* ignore */
    }
    this.#channel = null;
    this.#started = false;
  }
}

/* -------------------------------- ученик -------------------------------- */

class LocalGuestLink extends BaseJsonLink {
  readonly transport: LinkTransport = 'local';
  open = true;

  constructor(
    readonly remoteId: string,
    private readonly channel: BroadcastChannel,
    private readonly studentId: string,
  ) {
    super();
  }

  rawSend(payload: string): void {
    if (!this.open) return;
    this.channel.postMessage({
      kind: 'msg',
      from: this.studentId,
      to: HOST_ID,
      payload,
    } satisfies LocalFrame);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    try {
      this.channel.postMessage({ kind: 'close', from: this.studentId } satisfies LocalFrame);
      this.channel.close();
    } catch {
      /* ignore */
    }
    this.onClose();
  }

  receive(payload: string): void {
    this.handleRaw(payload);
  }

  notifyHostGone(): void {
    if (!this.open) return;
    this.open = false;
    this.onClose();
  }
}

export class LocalGuestTransport {
  #channel: BroadcastChannel | null = null;
  #link: LocalGuestLink | null = null;

  constructor(readonly code: string) {}

  /** Быстрая попытка найти учителя в этом же браузере. */
  connect(studentId: string, token: string, name: string, timeoutMs = 1400): Promise<PeerLink> {
    if (!localTransportSupported()) return Promise.reject(new Error('Локальный режим недоступен'));
    const channel = new BroadcastChannel(channelName(this.code));
    this.#channel = channel;
    const link = new LocalGuestLink(studentId, channel, studentId);
    this.#link = link;

    return new Promise<PeerLink>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        channel.close();
        this.#channel = null;
        reject(new Error('Учитель на этом устройстве не найден'));
      }, timeoutMs);

      channel.onmessage = (event) => {
        const frame = event.data as LocalFrame;
        if (!frame || typeof frame !== 'object') return;
        if (frame.kind === 'open' && frame.to === studentId) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(link);
          return;
        }
        if (frame.kind === 'msg' && frame.to === studentId && typeof frame.payload === 'string') {
          link.receive(frame.payload);
          return;
        }
        if (frame.kind === 'close' && (!frame.to || frame.to === studentId)) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(new Error('Учитель закрыл комнату'));
          } else {
            link.notifyHostGone();
          }
        }
      };

      channel.postMessage({ kind: 'hello', studentId, token, name } satisfies LocalFrame);
    });
  }

  destroy(): void {
    this.#link?.close();
    this.#link = null;
    this.#channel = null;
  }
}
