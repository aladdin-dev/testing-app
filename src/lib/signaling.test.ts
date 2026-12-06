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
    expect(serverKeyOf('C-A7K2Q9')).toBe('c');
    expect(serverKeyOf('X-A7K2Q9')).toBe('x');
    expect(serverKeyOf('W-A7K2Q9')).toBe('w');
    expect(serverKeyOf('x-a7k2q9')).toBe('x');
  });

  it('старый код без префикса относится к облаку', () => {
    expect(serverKeyOf('A7K2Q9')).toBe('c');
    expect(serverKeyOf('')).toBe('c');
  });
});

describe('резервные серверы', () => {
  it('перебирает серверы по порядку', () => {
    expect(nextServerKey('c')).toBe('x');
    expect(nextServerKey('x')).toBe('w');
    expect(nextServerKey('w')).toBeNull();
  });

  it('содержит xfenix.ru и резервный брокер', () => {
    expect(serverSignal('c')).toBeNull();
    expect(serverSignal('x')?.host).toBe('xfenix.ru');
    expect(serverSignal('w')?.host).toBe('slidemachina-broker.xfenix.workers.dev');
    expect(serverSignal('x')?.secure).toBe(true);
    expect(serverLabel('x')).toContain('xfenix.ru');
    expect(signalingEntry('w').shortLabel).toBe('резервный брокер');
  });
});

describe('коды комнат', () => {
  it('генерирует код с префиксом сервера', () => {
    expect(generateRoomCode('c')).toMatch(/^C-[A-Z2-9]{6}$/);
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
    expect(isValidRoomCode('C-A7K2Q9')).toBe(true);
    expect(isValidRoomCode('X-234567')).toBe(true);
    expect(isValidRoomCode('A7K2Q9')).toBe(true);
    expect(isValidRoomCode('Z-A7K2Q9')).toBe(false);
    expect(isValidRoomCode('C-')).toBe(false);
    expect(isValidRoomCode('C-A7K2Q9-extra')).toBe(false);
  });
});
