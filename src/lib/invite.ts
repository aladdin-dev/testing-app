import type { SignalServer, Test } from './types';

export function encodeSignal(signal: SignalServer): string {
  const json = JSON.stringify(signal);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSignal(encoded: string | null): SignalServer | null {
  if (!encoded) return null;
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<SignalServer>;
    if (!parsed || typeof parsed.host !== 'string' || !parsed.host) return null;
    return {
      host: parsed.host,
      port: typeof parsed.port === 'number' ? parsed.port : 443,
      path: typeof parsed.path === 'string' ? parsed.path : '/',
      secure: parsed.secure !== false,
      key: typeof parsed.key === 'string' ? parsed.key : 'peerjs',
      iceServers: Array.isArray(parsed.iceServers) ? parsed.iceServers : undefined,
    };
  } catch {
    return null;
  }
}

/** Ссылка для учеников: код комнаты + (при необходимости) адрес своего сигнального сервера. */
export function buildInviteLink(code: string, signal: SignalServer | null): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  const query = signal ? `?s=${encodeSignal(signal)}` : '';
  return `${base}#/join/${code}${query}`;
}

export function inviteCodeFromUrl(hash: string): string | null {
  const match = /^#\/join\/([A-Za-z0-9-]{4,12})/.exec(hash);
  return match ? match[1].toUpperCase() : null;
}

export function testQuestionCount(test: Test | null): number {
  return test?.questions.length ?? 0;
}
