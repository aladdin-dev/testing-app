import type { SignalServer } from '../types';

/**
 * Порядок сигнальных серверов PeerJS.
 *
 * В некоторых сетях (в частности, в России) облако 0.peerjs.com отдаёт 403,
 * поэтому хост пробует серверы по очереди, а выбранный сервер кодируется
 * в коде комнаты (префикс C-/X-/W-), чтобы ученик автоматически подключился
 * к тому же серверу, что и учитель.
 */
export type ServerKey = 'c' | 'x' | 'w';

export type SignalingEntry = {
  key: ServerKey;
  /** Полное название для интерфейса */
  label: string;
  /** Короткая подпись */
  shortLabel: string;
  /** null — официальное облако PeerJS */
  signal: SignalServer | null;
};

const ICE_SERVERS = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];

export const SIGNALING_SERVERS: SignalingEntry[] = [
  {
    key: 'c',
    label: 'облако PeerJS',
    shortLabel: 'облако',
    signal: null,
  },
  {
    key: 'x',
    label: 'резервный PeerJS-сервер xfenix.ru',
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

/** Ключ сервера из кода комнаты: C-… / X-… / W-…; старые коды без префикса — облако. */
export function serverKeyOf(code: string): ServerKey {
  const match = /^([CXW])-/i.exec(String(code ?? '').trim());
  if (!match) return 'c';
  return match[1].toLowerCase() as ServerKey;
}

export function nextServerKey(key: ServerKey): ServerKey | null {
  const index = SIGNALING_SERVERS.findIndex((entry) => entry.key === key);
  if (index < 0 || index + 1 >= SIGNALING_SERVERS.length) return null;
  return SIGNALING_SERVERS[index + 1].key;
}

export function serverSignal(key: ServerKey): SignalServer | null {
  return signalingEntry(key).signal;
}

export function serverLabel(key: ServerKey): string {
  return signalingEntry(key).label;
}

export function serverShortLabel(key: ServerKey): string {
  return signalingEntry(key).shortLabel;
}

export function isReserveServer(key: ServerKey): boolean {
  return key !== 'c';
}
