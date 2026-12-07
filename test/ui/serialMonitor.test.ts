import { describe, it, expect } from 'vitest';
import type { PlacedComponent } from '../../src/types';
import {
  MONITOR_BAUD, receivers, controllers, chooseReceiver, hasProgram, sendStatus,
  REASON_NO_ATMEGA, REASON_NOT_RUNNING, reasonNoProgram,
  reasonHeldInReset, reasonUnpowered, reasonChipStopped,
  LINE_ENDINGS, applyLineEnding, baudLine, textToSend, NOT_SENT_MESSAGE,
} from '../../src/components/serialMonitorLogic';

describe('textToSend', () => {
  it('adds the newline when chosen', () => {
    expect(textToSend('hello', 'newline')).toBe('hello\n');
  });
  it('sends text as typed with no line ending', () => {
    expect(textToSend('hello', 'none')).toBe('hello');
  });
  it('lets an empty line be sent as a bare newline', () => {
    expect(textToSend('', 'newline')).toBe('\n');
  });
  it('sends nothing for empty text with no line ending', () => {
    expect(textToSend('', 'none')).toBeNull();
  });
  it('has a not-sent message that names the ATmega328P', () => {
    expect(NOT_SENT_MESSAGE).toMatch(/ATmega328P/);
  });
});

function part(
  id: string,
  type: string,
  properties: Record<string, number | string> = {},
  state: Record<string, unknown> = {},
): PlacedComponent {
  return { id, type, position: { x: 0, y: 0 }, rotation: 0, properties, state } as PlacedComponent;
}

const mcu = (id: string, props: Record<string, number | string> = {}, state: Record<string, unknown> = {}) =>
  part(id, 'atmega328', props, state);

describe('receivers', () => {
  it('lists only ATmega328Ps, in board order', () => {
    const list = receivers([
      part('r1', 'resistor'),
      mcu('u2'),
      part('led1', 'led'),
      mcu('u1'),
    ]);
    expect(list).toEqual([{ id: 'u2', label: 'u2' }, { id: 'u1', label: 'u1' }]);
  });
});

describe('controllers', () => {
  it('is empty for a board with no ATmega328P', () => {
    expect(controllers([])).toEqual([]);
    expect(controllers([part('r1', 'resistor')])).toEqual([]);
  });
  it('reports run state and baud per controller, in board order', () => {
    const list = controllers([
      mcu('u1', {}, { running: 1, programLoaded: 1, serialBaud: 115200 }),
      part('led1', 'led'),
      mcu('u2', {}, { running: 0, programLoaded: 1 }),
    ]);
    expect(list).toEqual([
      { id: 'u1', label: 'u1', running: true, programLoaded: true, baud: 115200 },
      { id: 'u2', label: 'u2', running: false, programLoaded: true, baud: null },
    ]);
  });
  it('handles a controller with no state yet', () => {
    const c = { id: 'u9', type: 'atmega328', position: { x: 0, y: 0 }, rotation: 0, properties: {} } as unknown as PlacedComponent;
    expect(controllers([c])).toEqual([
      { id: 'u9', label: 'u9', running: false, programLoaded: false, baud: null },
    ]);
  });
});

describe('chooseReceiver', () => {
  const two = receivers([mcu('u1'), mcu('u2')]);
  it('returns null when there is none', () => {
    expect(chooseReceiver([], null)).toBeNull();
    expect(chooseReceiver([], 'u1')).toBeNull();
  });
  it('chooses the first when nothing is chosen', () => {
    expect(chooseReceiver(two, null)).toBe('u1');
  });
  it('keeps a valid choice', () => {
    expect(chooseReceiver(two, 'u2')).toBe('u2');
  });
  it('replaces a chosen one that was removed', () => {
    const after = receivers([mcu('u1'), mcu('u3')]);
    expect(chooseReceiver(after, 'u2')).toBe('u1');
  });
});

describe('hasProgram', () => {
  it('counts a hex property or an engine-loaded program', () => {
    expect(hasProgram(mcu('u1', { hex: ':00000001FF' }))).toBe(true);
    expect(hasProgram(mcu('u1', {}, { programLoaded: 1 }))).toBe(true);
    expect(hasProgram(mcu('u1', { hex: '  ' }, { programLoaded: 0 }))).toBe(false);
    expect(hasProgram(mcu('u1'))).toBe(false);
  });
});

describe('sendStatus', () => {
  it('no ATmega328P comes first, even while running', () => {
    expect(sendStatus([part('r1', 'resistor')], true, null)).toEqual({ canSend: false, reason: REASON_NO_ATMEGA });
  });
  it('then a paused simulation', () => {
    expect(sendStatus([mcu('u1', { hex: ':00' })], false, 'u1')).toEqual({ canSend: false, reason: REASON_NOT_RUNNING });
  });
  it('then a chosen ATmega without a program', () => {
    const s = sendStatus([mcu('u1', {}, { programLoaded: 0 })], true, 'u1');
    expect(s).toEqual({ canSend: false, reason: reasonNoProgram('u1') });
    expect(reasonNoProgram('u1')).toContain('u1');
  });
  it('can send with a program known from the hex alone', () => {
    expect(sendStatus([mcu('u1', { hex: ':00' })], true, 'u1')).toEqual({ canSend: true });
  });
  it('can send with a program known from the engine alone', () => {
    expect(sendStatus([mcu('u1', {}, { programLoaded: 1 })], true, 'u1')).toEqual({ canSend: true });
  });
  it('follows the chosen ATmega when there are two', () => {
    const parts = [mcu('u1', { hex: ':00' }), mcu('u2')];
    expect(sendStatus(parts, true, 'u1')).toEqual({ canSend: true });
    expect(sendStatus(parts, true, 'u2')).toEqual({ canSend: false, reason: reasonNoProgram('u2') });
  });
});

describe('sendStatus with a stopped chip', () => {
  it('can send while the chosen chip is running', () => {
    expect(sendStatus([mcu('u1', {}, { programLoaded: 1, running: 1 })], true, 'u1')).toEqual({ canSend: true });
  });
  it('explains a chip held in reset', () => {
    const s = sendStatus([mcu('u1', {}, { programLoaded: 1, running: 0, stopReason: 'reset' })], true, 'u1');
    expect(s).toEqual({ canSend: false, reason: reasonHeldInReset('u1') });
    expect(reasonHeldInReset('u1')).toContain('u1');
    expect(reasonHeldInReset('u1')).toContain('RESET');
  });
  it('explains a chip with no power', () => {
    const s = sendStatus([mcu('u1', {}, { programLoaded: 1, running: 0, stopReason: 'unpowered' })], true, 'u1');
    expect(s).toEqual({ canSend: false, reason: reasonUnpowered('u1') });
    const r = reasonUnpowered('u1');
    expect(r).toContain('u1');
    expect(r).toContain('VCC');
    expect(r).toContain('GND');
  });
  it('gives the plain reason when the engine gives no stop reason', () => {
    const s = sendStatus([mcu('u1', { hex: ':00' }, { running: 0 })], true, 'u1');
    expect(s).toEqual({ canSend: false, reason: reasonChipStopped('u1') });
    expect(reasonChipStopped('u1')).toBe('u1 is not running: check that RESET is high and VCC/GND are wired.');
  });
  it('does not block before the first tick has set running', () => {
    expect(sendStatus([mcu('u1', { hex: ':00' })], true, 'u1')).toEqual({ canSend: true });
    expect(sendStatus([mcu('u1', { hex: ':00' }, { running: undefined })], true, 'u1')).toEqual({ canSend: true });
  });
  it('blocks only when the stopped chip is the chosen one', () => {
    const parts = [
      mcu('u1', {}, { programLoaded: 1, running: 1 }),
      mcu('u2', {}, { programLoaded: 1, running: 0, stopReason: 'reset' }),
    ];
    expect(sendStatus(parts, true, 'u1')).toEqual({ canSend: true });
    expect(sendStatus(parts, true, 'u2')).toEqual({ canSend: false, reason: reasonHeldInReset('u2') });
  });
  it('names a missing program before a stopped chip', () => {
    const s = sendStatus([mcu('u1', {}, { programLoaded: 0, running: 0 })], true, 'u1');
    expect(s).toEqual({ canSend: false, reason: reasonNoProgram('u1') });
  });
});

describe('line ending', () => {
  it('offers nothing and newline', () => {
    expect(LINE_ENDINGS.map((e) => e.value)).toEqual(['none', 'newline']);
  });
  it("'none' leaves the text and 'newline' adds one \\n", () => {
    expect(applyLineEnding('hello', 'none')).toBe('hello');
    expect(applyLineEnding('hello', 'newline')).toBe('hello\n');
    expect(applyLineEnding('', 'none')).toBe('');
    expect(applyLineEnding('', 'newline')).toBe('\n');
  });
});

describe('baudLine', () => {
  const running = (baud?: number) =>
    mcu('u1', { hex: ':00' }, { programLoaded: 1, running: 1, ...(baud === undefined ? {} : { serialBaud: baud }) });

  it('is null at 9600 or before the sketch sets a rate', () => {
    expect(baudLine(running(MONITOR_BAUD), true)).toBeNull();
    expect(baudLine(running(), true)).toBeNull();
  });
  it('is null when paused, held in reset or without a program', () => {
    expect(baudLine(running(115200), false)).toBeNull();
    expect(baudLine(mcu('u1', {}, { programLoaded: 1, running: 0, serialBaud: 115200 }), true)).toBeNull();
    expect(baudLine(mcu('u1', {}, { programLoaded: 0, running: 1, serialBaud: 115200 }), true)).toBeNull();
    expect(baudLine(null, true)).toBeNull();
  });
  it('names another rate and says the monitor runs at 9600', () => {
    for (const rate of [115200, 4800]) {
      const line = baudLine(running(rate), true);
      expect(line).toBe(`The sketch uses ${rate} baud; the Serial Monitor runs at 9600 baud.`);
    }
  });
});
