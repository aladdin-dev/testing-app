import { describe, expect, it } from 'vitest';
import {
  nextServerKey,
  serverKeyOf,
  serverLabel,
  serverSignal,
  signalingEntry,
} from './p2p/signaling';
import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from './utils';

describe('serverKeyOf', () => {
  it('читает префикс сервера из кода', () => {
    expect(serverKeyOf('X-A7K2Q9')).toBe('x');
    expect(serverKeyOf('W-A7K2Q9')).toBe('w');
    expect(serverKeyOf('x-a7k2q9')).toBe('x');
  });

  it('старые коды и код без префикса работают через основной сервер', () => {
    expect(serverKeyOf('C-A7K2Q9')).toBe('x');
    expect(serverKeyOf('A7K2Q9')).toBe('x');
    expect(serverKeyOf('')).toBe('x');
  });
});

describe('серверы сигнализации', () => {
  it('в схеме нет облака PeerJS', () => {
    expect(signalingEntry('x').signal.host).toBe('xfenix.ru');
    expect(signalingEntry('w').signal.host).toBe('slidemachina-broker.xfenix.workers.dev');
    expect(serverSignal('x').secure).toBe(true);
  });

  it('перебирает серверы по порядку', () => {
    expect(nextServerKey('x')).toBe('w');
    expect(nextServerKey('w')).toBeNull();
  });

  it('подписывает серверы для интерфейса', () => {
    expect(serverLabel('x')).toContain('xfenix.ru');
    expect(serverLabel('w')).toContain('резервный');
    expect(signalingEntry('w').shortLabel).toBe('резервный брокер');
  });
});

describe('коды комнат', () => {
  it('генерирует код с префиксом сервера', () => {
    expect(generateRoomCode()).toMatch(/^X-[A-Z2-9]{6}$/);
    expect(generateRoomCode('x')).toMatch(/^X-[A-Z2-9]{6}$/);
    expect(generateRoomCode('w')).toMatch(/^W-[A-Z2-9]{6}$/);
  });

  it('нормализует ввод', () => {
    expect(normalizeRoomCode(' x-a7k2q9 ')).toBe('X-A7K2Q9');
    expect(normalizeRoomCode('xa7k2q9')).toBe('X-A7K2Q9');
    expect(normalizeRoomCode('c--a7k2q9')).toBe('C-A7K2Q9');
    expect(normalizeRoomCode('a7k2q9')).toBe('A7K2Q9');
    // 6-символьный старый код с буквой X не превращается в код резервного сервера.
    expect(normalizeRoomCode('x7k2q9')).toBe('X7K2Q9');
  });

  it('проверяет код', () => {
    expect(isValidRoomCode('X-A7K2Q9')).toBe(true);
    expect(isValidRoomCode('W-234567')).toBe(true);
    expect(isValidRoomCode('C-A7K2Q9')).toBe(true);
    expect(isValidRoomCode('A7K2Q9')).toBe(true);
    expect(isValidRoomCode('Z-A7K2Q9')).toBe(false);
    expect(isValidRoomCode('X-')).toBe(false);
    expect(isValidRoomCode('X-A7K2Q9-extra')).toBe(false);
  });
});
