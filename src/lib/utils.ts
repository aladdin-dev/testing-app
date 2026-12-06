/** Небольшие утилиты, общие для всего приложения. */

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без похожих 0/O, 1/I
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function randomString(length: number, alphabet = ID_ALPHABET): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

/** Уникальный внутренний идентификатор. */
export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${randomString(7)}`;
}

/** Код комнаты: префикс сервера + 6 символов, без похожих букв. */
export function generateRoomCode(serverKey = 'c'): string {
  return `${serverKey.toUpperCase()}-${randomString(6, CODE_ALPHABET)}`;
}

/** Нормализует введённый код: верхний регистр, дефис, без лишних символов. */
export function normalizeRoomCode(raw: string): string {
  let value = String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 10)
    .replace(/-+/g, '-');
  if (value.startsWith('-')) value = value.slice(1);
  // «X7K2Q9» → «X-7K2Q9», но старый 6-символьный код не трогаем.
  if (/^[CXW][A-Z0-9]{6,8}$/.test(value)) value = `${value[0]}-${value.slice(1)}`;
  return value;
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-Z0-9]{4,8}$/.test(code) || /^[CXW]-[A-Z0-9]{4,8}$/.test(code);
}

export function initials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/** «Иванов Иван» → фамилия + имя, лишние пробелы убираются. */
export function normalizeName(raw: string): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatClock(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString('ru-RU', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function percentLabel(percent: number): string {
  return `${Math.round(percent)}%`;
}

/** Человеческое название оценки. */
export function gradeLabel(grade: number): string {
  switch (grade) {
    case 5:
      return 'Отлично';
    case 4:
      return 'Хорошо';
    case 3:
      return 'Удовлетворительно';
    default:
      return 'Неудовлетворительно';
  }
}

export function statusLabel(status: string): string {
  switch (status) {
    case 'testing':
      return 'Проходит тест';
    case 'finished':
      return 'Тест закончил';
    case 'disqualified':
      return 'Тест прерван';
    case 'left':
      return 'Нет связи';
    default:
      return status;
  }
}

export function truncate(text: string, length: number): string {
  const clean = text.trim();
  return clean.length > length ? `${clean.slice(0, length - 1)}…` : clean;
}
