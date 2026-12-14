import { describe, expect, it } from 'vitest';
import { BaseJsonLink, type LinkTransport } from './p2p/link';
import {
  PROTOCOL_VERSION,
  isProtocolMessage,
  sanitizeAnswers,
  sanitizeLayout,
  sanitizeViolations,
  type Message,
  type WelcomeMessage,
} from './p2p/protocol';
import type { Test } from './types';

class TestLink extends BaseJsonLink {
  readonly remoteId = 'test';
  readonly transport: LinkTransport = 'local';
  open = true;
  sent: string[] = [];

  rawSend(payload: string): void {
    this.sent.push(payload);
  }

  close(): void {
    this.open = false;
  }

  receive(payload: string): void {
    this.handleRaw(payload);
  }
}

function pump(from: TestLink, to: TestLink): void {
  for (const payload of from.sent) to.receive(payload);
  from.sent = [];
}

function bigTest(length: number): Test {
  return {
    id: 't1',
    title: 'Большой тест',
    timeLimitMin: 20,
    createdAt: 0,
    updatedAt: 0,
    questions: [
      {
        id: 'q1',
        text: 'а'.repeat(length),
        multiple: false,
        options: [
          { id: 'q1a', text: 'Вариант 1', correct: true },
          { id: 'q1b', text: 'Вариант 2', correct: false },
        ],
      },
    ],
  };
}

describe('protocol', () => {
  it('валидирует конверт сообщений', () => {
    expect(isProtocolMessage({ v: PROTOCOL_VERSION, type: 'hello' })).toBe(true);
    expect(isProtocolMessage({ v: PROTOCOL_VERSION + 1, type: 'hello' })).toBe(false);
    expect(isProtocolMessage({ v: PROTOCOL_VERSION, type: 'unknown' })).toBe(false);
    expect(isProtocolMessage('hello')).toBe(false);
  });

  it('принимает события ухода и служебные сообщения учителя', () => {
    expect(isProtocolMessage({ v: PROTOCOL_VERSION, type: 'STUDENT_LEFT', timestamp: 1 })).toBe(true);
    expect(isProtocolMessage({ v: PROTOCOL_VERSION, type: 'STUDENT_RETURNED', timestamp: 2 })).toBe(true);
    expect(
      isProtocolMessage({
        v: PROTOCOL_VERSION,
        type: 'STUDENT_WARNING',
        violations: 1,
        max: 2,
        last: false,
        message: 'Уход 1 из 2',
        leaveTimeoutMs: 5_000,
      }),
    ).toBe(true);
    expect(
      isProtocolMessage({
        v: PROTOCOL_VERSION,
        type: 'STUDENT_ANNULLED',
        reason: 'left-timeout',
        message: 'Тест аннулирован',
        violations: 1,
        grade: 2,
      }),
    ).toBe(true);
  });

  it('фильтрует небезопасные ответы', () => {
    const answers = sanitizeAnswers({
      q1: ['a', 'a', 'b'],
      'bad key': ['a'],
      q2: ['x', 42],
      q3: 'nope',
    });
    expect(answers).toEqual({ q1: ['a', 'b'], q2: ['x'] });
  });

  it('фильтрует раскладку', () => {
    const layout = sanitizeLayout({
      questions: [
        { questionId: 'q1', optionIds: ['a', 'b'] },
        { questionId: 'bad id', optionIds: ['a'] },
        { questionId: 'q2', optionIds: [] },
        'nope',
      ],
    });
    expect(layout?.questions).toEqual([
      { questionId: 'q1', optionIds: ['a', 'b'] },
      { questionId: 'q2', optionIds: [] },
    ]);
  });

  it('фильтрует события нарушений', () => {
    const violations = sanitizeViolations([
      { kind: 'hidden', at: 1 },
      { kind: 'left-page', at: 2, awayMs: 12000 },
      { kind: 'unknown', at: 3 },
      null,
    ]);
    expect(violations).toHaveLength(2);
    expect(violations[1].awayMs).toBe(12000);
  });
});

describe('BaseJsonLink', () => {
  it('буферизует сообщения, пришедшие до установки обработчика', () => {
    const link = new TestLink();
    const sender = new TestLink();
    sender.send({ v: PROTOCOL_VERSION, type: 'hello', studentId: 'st_1', token: 't', name: 'Иванов Иван' });
    pump(sender, link);

    const received: Message[] = [];
    link.onMessage = (message) => received.push(message);
    expect(received).toHaveLength(1);
    expect(received[0].type).toBe('hello');
  });

  it('режет длинный тест на части и собирает обратно', () => {
    const sender = new TestLink();
    const receiver = new TestLink();
    const received: Message[] = [];
    receiver.onMessage = (message) => received.push(message);

    const welcome: WelcomeMessage = {
      v: PROTOCOL_VERSION,
      type: 'welcome',
      code: 'ABC123',
      test: bigTest(40_000),
      studentId: 'st_1',
      startedAt: 1,
      resumed: false,
      answers: {},
      layout: null,
      leaveTimeoutMs: 5_000,
    };
    sender.send(welcome);

    expect(sender.sent.length).toBeGreaterThan(1);
    pump(sender, receiver);

    expect(received).toHaveLength(1);
    const message = received[0];
    expect(message.type).toBe('welcome');
    expect((message as WelcomeMessage).test.questions[0].text).toHaveLength(40_000);
  });

  it('игнорирует битые и неизвестные пакеты', () => {
    const receiver = new TestLink();
    const received: Message[] = [];
    receiver.onMessage = (message) => received.push(message);

    receiver.receive('не json');
    receiver.receive(JSON.stringify({ v: PROTOCOL_VERSION, type: 'unknown' }));
    receiver.receive(JSON.stringify({ type: '__chunk', id: 'x', index: 0, total: 2, data: '{}' }));
    receiver.receive(JSON.stringify({ type: '__chunk', id: 'x', index: 2, total: 2, data: '{}' }));

    expect(received).toHaveLength(0);
  });
});
