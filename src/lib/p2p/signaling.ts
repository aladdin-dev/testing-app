import type { SignalServer } from '../types';

/**
 * Сигнальные серверы PeerJS.
 *
 * Облако 0.peerjs.com в российских сетях отдаёт 403 и практически не работает,
 * поэтому оно исключено из схемы. Хост начинает с xfenix.ru, при сетевой ошибке
 * переходит на резервный брокер. Выбранный сервер кодируется в коде комнаты
 * (X-/W-), чтобы ученик автоматически подключился туда же.
 */
export type ServerKey = 'x' | 'w';

export type SignalingEntry = {
  key: ServerKey;
  /** Полное название для интерфейса */
  label: string;
  /** Короткая подпись */
  shortLabel: string;
  signal: SignalServer;
};

const ICE_SERVERS = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];

export const SIGNALING_SERVERS: SignalingEntry[] = [
  {
    key: 'x',
    label: 'PeerJS-сервер xfenix.ru',
    shortLabel: 'xfenix.ru',
    signal: {
      host: 'xfenix.ru',
      port: 443,
      path: '/',
      secure: true,
      key: 'peerjs',
      iceServers: ICE_SERVERS,
    },
  },
  {
    key: 'w',
    label: 'резервный брокер xfenix',
    shortLabel: 'резервный брокер',
    signal: {
      host: 'slidemachina-broker.xfenix.workers.dev',
      port: 443,
      path: '/',
      secure: true,
      key: 'peerjs',
      iceServers: ICE_SERVERS,
    },
  },
];

export function signalingEntry(key: ServerKey): SignalingEntry {
  return SIGNALING_SERVERS.find((entry) => entry.key === key) ?? SIGNALING_SERVERS[0];
}

/**
 * Ключ сервера из кода комнаты: X-… / W-…
 * Старые коды (в том числе C-…) работают через основной сервер xfenix.ru.
 */
export function serverKeyOf(code: string): ServerKey {
  const match = /^([XW])-/i.exec(String(code ?? '').trim());
  return match ? (match[1].toLowerCase() as ServerKey) : 'x';
}

export function nextServerKey(key: ServerKey): ServerKey | null {
  const index = SIGNALING_SERVERS.findIndex((entry) => entry.key === key);
  if (index < 0 || index + 1 >= SIGNALING_SERVERS.length) return null;
  return SIGNALING_SERVERS[index + 1].key;
}

export function serverSignal(key: ServerKey): SignalServer {
  return signalingEntry(key).signal;
}

export function serverLabel(key: ServerKey): string {
  return signalingEntry(key).label;
}

export function serverShortLabel(key: ServerKey): string {
  return signalingEntry(key).shortLabel;
}
