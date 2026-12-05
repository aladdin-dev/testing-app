import { isProtocolMessage, type Message } from './protocol';

export type LinkTransport = 'p2p' | 'local';

/** Один канал «учитель ↔ ученик». Реализации: WebRTC (PeerJS) и BroadcastChannel. */
export interface PeerLink {
  readonly remoteId: string;
  readonly transport: LinkTransport;
  readonly open: boolean;
  send(message: Message): void;
  close(): void;
  onMessage: (message: Message) => void;
  onClose: () => void;
}

const CHUNK_SIZE = 12_000;
const MAX_CHUNKS = 80;

type ChunkState = { total: number; parts: string[]; received: number };

/**
 * Базовый JSON-канал. PeerJS предупреждает о больших сообщениях (~16 КБ),
 * а JSON теста легко превышает этот размер, поэтому длинные сообщения
 * режутся на части и собираются на другой стороне.
 */
export abstract class BaseJsonLink implements PeerLink {
  abstract readonly remoteId: string;
  abstract readonly transport: LinkTransport;
  abstract readonly open: boolean;

  #messageHandler: ((message: Message) => void) | null = null;
  #closeHandler: (() => void) | null = null;
  #chunks = new Map<string, ChunkState>();
  #pending: Message[] = [];

  set onMessage(handler: (message: Message) => void) {
    this.#messageHandler = handler;
    const pending = this.#pending;
    this.#pending = [];
    for (const message of pending) handler(message);
  }

  get onMessage(): (message: Message) => void {
    return this.#messageHandler ?? (() => {});
  }

  set onClose(handler: () => void) {
    this.#closeHandler = handler;
  }

  get onClose(): () => void {
    return this.#closeHandler ?? (() => {});
  }

  protected dispatchClose(): void {
    this.#closeHandler?.();
  }

  abstract rawSend(payload: string): void;
  abstract close(): void;

  send(message: Message): void {
    if (!this.open) return;
    const json = JSON.stringify(message);
    if (json.length <= CHUNK_SIZE) {
      this.rawSend(json);
      return;
    }
    const total = Math.ceil(json.length / CHUNK_SIZE);
    if (total > MAX_CHUNKS) {
      console.warn('[link] сообщение слишком велико', json.length);
      return;
    }
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    for (let index = 0; index < total; index += 1) {
      const data = json.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE);
      this.rawSend(JSON.stringify({ type: '__chunk', id, index, total, data }));
    }
  }

  protected handleRaw(raw: unknown): void {
    if (typeof raw !== 'string') return;
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      return;
    }
    if (typeof value !== 'object' || value === null) return;
    const record = value as Record<string, unknown>;

    if (record.type === '__chunk') {
      this.#handleChunk(record);
      return;
    }
    this.#dispatch(value);
  }

  #handleChunk(record: Record<string, unknown>): void {
    const id = record.id;
    const index = record.index;
    const total = record.total;
    const data = record.data;
    if (typeof id !== 'string' || typeof index !== 'number' || typeof total !== 'number' || typeof data !== 'string') {
      return;
    }
    if (total < 1 || total > MAX_CHUNKS || index < 0 || index >= total) return;
    let state = this.#chunks.get(id);
    if (!state) {
      state = { total, parts: new Array(total).fill(''), received: 0 };
      this.#chunks.set(id, state);
    }
    if (state.total !== total || state.parts[index]) return;
    state.parts[index] = data;
    state.received += 1;
    if (state.received === total) {
      this.#chunks.delete(id);
      const assembled = state.parts.join('');
      try {
        this.#dispatch(JSON.parse(assembled));
      } catch {
        /* битый пакет игнорируем */
      }
    }
  }

  #dispatch(value: unknown): void {
    if (!isProtocolMessage(value)) return;
    const handler = this.#messageHandler;
    if (handler) handler(value);
    else this.#pending.push(value);
  }
}
