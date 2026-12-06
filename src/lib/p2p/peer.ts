import Peer from 'peerjs';
import type { DataConnection, PeerOptions } from 'peerjs';
import type { SignalServer } from '../types';
import { BaseJsonLink, type LinkTransport, type PeerLink } from './link';

const PEER_PREFIX = 'testclass-';
const DEFAULT_ICE = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export function peerIdFor(code: string): string {
  return `${PEER_PREFIX}${code.toUpperCase()}`;
}

function peerOptions(signal: SignalServer | null): PeerOptions {
  const iceServers = signal?.iceServers?.length
    ? signal.iceServers.map((urls) => ({ urls }))
    : DEFAULT_ICE;
  const base: Record<string, unknown> = {
    debug: 0,
    config: { iceServers },
  };
  if (signal) {
    base.host = signal.host;
    base.port = signal.port;
    base.path = signal.path;
    base.secure = signal.secure;
    base.key = signal.key;
  }
  return base as PeerOptions;
}

export function peerErrorText(type?: string): string {
  switch (type) {
    case 'peer-unavailable':
      return 'Комната не найдена. Проверьте код — возможно, учитель ещё не открыл комнату.';
    case 'network':
      return 'Нет связи с сервером сигнализации. Проверьте интернет и попробуйте снова.';
    case 'server-error':
      return 'Сервер сигнализации временно недоступен. Попробуйте через минуту.';
    case 'socket-error':
    case 'socket-closed':
      return 'Связь с сервером сигнализации прервалась. Попробуйте ещё раз.';
    case 'ssl-unavailable':
      return 'Для прямого соединения нужен HTTPS.';
    case 'unavailable-id':
      return 'Код комнаты уже занят. Создайте новую комнату.';
    case 'browser-incompatible':
      return 'Этот браузер не поддерживает WebRTC. Обновите браузер.';
    case 'webrtc':
      return 'Не удалось установить прямое соединение. Попробуйте другую сеть или отключите VPN.';
    case 'invalid-id':
      return 'Некорректный код комнаты.';
    default:
      return 'Не удалось подключиться. Проверьте интернет и код комнаты.';
  }
}

class PeerDataLink extends BaseJsonLink {
  readonly transport: LinkTransport = 'p2p';
  #closed = false;

  constructor(
    readonly remoteId: string,
    private readonly conn: DataConnection,
    private readonly onDispose: () => void,
  ) {
    super();
    conn.on('data', (data) => this.handleRaw(data));
    conn.on('close', () => {
      if (this.#closed) return;
      this.#closed = true;
      this.onClose();
      this.onDispose();
    });
    conn.on('error', (error) => {
      console.warn('[peer] connection error', error);
    });
  }

  get open(): boolean {
    return this.conn.open;
  }

  rawSend(payload: string): void {
    if (!this.conn.open) return;
    try {
      this.conn.send(payload);
    } catch (error) {
      console.warn('[peer] send failed', error);
    }
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    try {
      this.conn.close();
    } catch {
      /* ignore */
    }
    this.onDispose();
  }
}

/* ------------------------------- учитель -------------------------------- */

export class PeerHostTransport {
  #peer: Peer | null = null;
  #destroyed = false;
  #links = new Set<PeerDataLink>();

  onLink: (link: PeerLink) => void = () => {};
  onError: (message: string) => void = () => {};

  constructor(
    readonly code: string,
    readonly signal: SignalServer | null,
  ) {}

  start(timeoutMs = 8_000): Promise<void> {
    this.stop();
    this.#destroyed = false;
    const id = peerIdFor(this.code);

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const cleanup = () => {
        if (timer) clearTimeout(timer);
        timer = null;
      };

      const fail = (error: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          peer.destroy();
        } catch {
          /* ignore */
        }
        reject(error);
      };

      const peer = new Peer(id, peerOptions(this.signal));
      this.#peer = peer;

      timer = setTimeout(() => fail(new Error('Сигнальный сервер не отвечает. Проверьте интернет.')), timeoutMs);

      peer.on('open', () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      });

      peer.on('connection', (conn) => {
        if (this.#destroyed) {
          try {
            conn.close();
          } catch {
            /* ignore */
          }
          return;
        }
        const link = new PeerDataLink(conn.peer, conn, () => {
          this.#links.delete(link);
        });
        this.#links.add(link);
        const attach = () => {
          if (this.#destroyed) return;
          this.onLink(link);
        };
        if (conn.open) attach();
        else conn.on('open', attach);
        setTimeout(() => {
          if (!conn.open) {
            try {
              conn.close();
            } catch {
              /* ignore */
            }
          }
        }, 20_000);
      });

      peer.on('error', (error) => {
        const type = (error as { type?: string }).type;
        const message = peerErrorText(type);
        if (!settled) {
          fail(new Error(message));
        } else if (type !== 'peer-unavailable') {
          this.onError(message);
        }
      });

      peer.on('disconnected', () => {
        if (this.#destroyed) return;
        try {
          peer.reconnect();
        } catch {
          /* ignore */
        }
      });
    });
  }

  stop(): void {
    this.#destroyed = true;
    for (const link of this.#links) {
      try {
        link.close();
      } catch {
        /* ignore */
      }
    }
    this.#links.clear();
    const peer = this.#peer;
    this.#peer = null;
    if (peer) {
      try {
        peer.destroy();
      } catch {
        /* ignore */
      }
    }
  }
}

/* -------------------------------- ученик -------------------------------- */

export class PeerGuestTransport {
  #peer: Peer | null = null;
  #link: PeerDataLink | null = null;

  async connect(code: string, signal: SignalServer | null, timeoutMs = 20_000): Promise<PeerLink> {
    this.destroy();
    const peer = new Peer(peerOptions(signal));
    this.#peer = peer;

    return new Promise<PeerLink>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const finish = (error?: Error, link?: PeerLink) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (error) {
          this.destroy();
          reject(error);
        } else if (link) {
          resolve(link);
        }
      };

      timer = setTimeout(
        () => finish(new Error('Не удалось подключиться за 20 секунд. Проверьте код и интернет.')),
        timeoutMs,
      );

      peer.on('open', () => {
        if (settled) return;
        let conn: DataConnection;
        try {
          conn = peer.connect(peerIdFor(code), { reliable: true, serialization: 'json' });
        } catch {
          finish(new Error('Не удалось начать подключение. Проверьте код комнаты.'));
          return;
        }

        const link = new PeerDataLink(conn.peer, conn, () => {
          if (this.#link === link) this.#link = null;
        });
        this.#link = link;

        const onOpen = () => finish(undefined, link);
        if (conn.open) onOpen();
        else conn.on('open', onOpen);

        conn.on('error', (error) => {
          console.warn('[peer] guest connection error', error);
        });
      });

      peer.on('error', (error) => {
        const type = (error as { type?: string }).type;
        finish(new Error(peerErrorText(type)));
      });

      peer.on('disconnected', () => {
        if (settled) return;
        try {
          peer.reconnect();
        } catch {
          /* ignore */
        }
      });
    });
  }

  destroy(): void {
    this.#link?.close();
    this.#link = null;
    const peer = this.#peer;
    this.#peer = null;
    if (peer) {
      try {
        peer.destroy();
      } catch {
        /* ignore */
      }
    }
  }
}
