// Serial input to the ATmega328P (Serial Monitor -> RX) and the sketch's
// baud rate read from the USART registers. The echo program is hand-written
// AVR machine code (arduino-cli is not available to the test run), built
// here into Intel HEX and run on the real CircuitSimulator.
import { describe, it, expect } from 'vitest';
import { usart0Config } from 'avr8js';
import { Bench, fixture } from './bench';
import { AVRBridge, nominalBaud } from '../../src/engine/avrBridge';

function mcu(hex: string, opts: { gnd?: boolean; vcc?: boolean; reset?: 'hi' | 'lo' } = {}): Bench {
  const b = new Bench();
  b.power();
  b.add('atmega328', 'm');
  if (opts.vcc !== false) b.hi('m.vcc').hi('m.avcc');
  if (opts.gnd !== false) b.lo('m.gnd').lo('m.agnd');
  if (opts.reset === 'lo') b.lo('m.pc6'); else b.hi('m.pc6');
  b.sim.loadAVRProgram('m', hex);
  return b;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const bridge = (b: Bench, id = 'm'): AVRBridge => (b.sim as any).state.avrBridges.get(id);

// ── A tiny AVR encoder ──────────────────────────────────────────────────────
const ldi = (d: number, k: number) => 0xe000 | ((k & 0xf0) << 4) | ((d - 16) << 4) | (k & 0x0f);
const sts = (k: number, r: number) => [0x9200 | (r << 4), k];
const lds = (d: number, k: number) => [0x9000 | (d << 4), k];
const sbrs = (r: number, bit: number) => 0xfe00 | (r << 4) | bit;
/** RJMP from the word at `pc` to `target`. */
const rjmp = (pc: number, target: number) => 0xc000 | ((target - (pc + 1)) & 0xfff);

/** Program words → Intel HEX (16-byte data records, then EOF). */
function toHex(words: number[]): string {
  const bytes: number[] = [];
  for (const w of words) bytes.push(w & 0xff, (w >> 8) & 0xff);
  const lines: string[] = [];
  const h2 = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');
  for (let addr = 0; addr < bytes.length; addr += 16) {
    const chunk = bytes.slice(addr, addr + 16);
    const rec = [chunk.length, (addr >> 8) & 0xff, addr & 0xff, 0x00, ...chunk];
    const sum = (0x100 - (rec.reduce((a, b) => a + b, 0) & 0xff)) & 0xff;
    lines.push(':' + rec.map(h2).join('') + h2(sum));
  }
  lines.push(':00000001FF');
  return lines.join('\n') + '\n';
}

/** Polling echo: set up USART0, then send back every byte received. */
function echoHex({ u2x, ubrr }: { u2x: boolean; ubrr: number }): string {
  const { UCSRA, UCSRB, UCSRC, UBRRL, UBRRH, UDR } = usart0Config;
  const w: number[] = [];
  const set = (addr: number, v: number) => { w.push(ldi(16, v), ...sts(addr, 16)); };
  set(UCSRA, u2x ? 0x02 : 0x00);
  set(UBRRH, (ubrr >> 8) & 0x0f);
  set(UBRRL, ubrr & 0xff);
  set(UCSRB, 0x18); // RXEN0 | TXEN0
  set(UCSRC, 0x06); // 8N1
  const loop = w.length;
  w.push(...lds(17, UCSRA), sbrs(17, 7)); // wait for RXC0
  w.push(rjmp(w.length, loop));
  w.push(...lds(18, UDR));
  const wait = w.length;
  w.push(...lds(17, UCSRA), sbrs(17, 5)); // wait for UDRE0
  w.push(rjmp(w.length, wait));
  w.push(...sts(UDR, 18));
  w.push(rjmp(w.length, loop));
  return toHex(w);
}

const out = (b: Bench) => String(b.s('m').serialOutput ?? '');

describe('Serial input reaches a running program', () => {
  it('multi-byte text at 9600 is echoed complete and in order', () => {
    const b = mcu(echoHex({ u2x: true, ubrr: 207 }));
    b.tick(2);
    b.sim.sendSerial('m', 'Hello, E101!\n');
    b.tick(3);
    expect(out(b)).toBe('Hello, E101!\n');
  });

  it('sends one after another keep their order', () => {
    const b = mcu(echoHex({ u2x: true, ubrr: 207 }));
    b.tick(2);
    b.sim.sendSerial('m', 'abc');
    b.sim.sendSerial('m', 'defgh');
    b.tick(2);
    expect(out(b)).toBe('abcdefgh');
    b.sim.sendSerial('m', '123');
    b.tick(1);
    b.sim.sendSerial('m', '456\n');
    b.tick(2);
    expect(out(b)).toBe('abcdefgh123456\n');
  });

  it('a long line at 115200 arrives complete', () => {
    const b = mcu(echoHex({ u2x: true, ubrr: 16 }));
    b.tick(1);
    const line = 'The quick brown fox jumps over the lazy dog 0123456789 ABCDEF\n';
    expect(line.length).toBeGreaterThan(55);
    b.sim.sendSerial('m', line);
    b.tick(2);
    expect(out(b)).toBe(line);
  });

  it('text sent before the receiver is on still arrives once the program runs', () => {
    const b = mcu(echoHex({ u2x: true, ubrr: 207 }));
    b.sim.sendSerial('m', 'early');
    b.tick(3);
    expect(out(b)).toBe('early');
  });
});

/** Two ATmega328Ps, `a` and `b`, each with its own supply, pins and program. */
function twoMcus(hexA: string, hexB: string): Bench {
  const b = new Bench();
  for (const [id, hex] of [['a', hexA], ['b', hexB]] as const) {
    const pwr = `pwr_${id}`;
    b.power(pwr);
    b.add('atmega328', id);
    b.hi(`${id}.vcc`, pwr).hi(`${id}.avcc`, pwr);
    b.lo(`${id}.gnd`, pwr).lo(`${id}.agnd`, pwr);
    b.hi(`${id}.pc6`, pwr);
    b.sim.loadAVRProgram(id, hex);
  }
  return b;
}
const outOf = (b: Bench, id: string) => String(b.s(id).serialOutput ?? '');

describe('Serial input goes only to the chosen ATmega328P', () => {
  it('text sent to one controller arrives there and nowhere else', () => {
    const b = twoMcus(echoHex({ u2x: true, ubrr: 207 }), echoHex({ u2x: true, ubrr: 207 }));
    b.tick(2);
    expect(b.sim.sendSerial('a', 'Hello\n')).toBe(true);
    b.tick(3);
    expect(outOf(b, 'a')).toBe('Hello\n');
    expect(outOf(b, 'b')).toBe('');

    expect(b.sim.sendSerial('b', 'Second board, longer text 123\n')).toBe(true);
    b.tick(4);
    expect(outOf(b, 'b')).toBe('Second board, longer text 123\n');
    expect(outOf(b, 'a')).toBe('Hello\n');
  });

  it('each controller reports its own baud rate', () => {
    const b = twoMcus(echoHex({ u2x: true, ubrr: 207 }), echoHex({ u2x: true, ubrr: 16 }));
    b.tick(1);
    expect(b.sim.serialBaud('a')).toBe(9600);
    expect(b.sim.serialBaud('b')).toBe(115200);
    expect(b.sim.serialBaud('nope')).toBeNull();
  });

  it('a sketch without Serial reports no baud rate by id', () => {
    const b = mcu(fixture('blink1s.hex'));
    b.tick(1);
    expect(b.sim.serialBaud('m')).toBeNull();
  });

  it('a chip held in reset reports no baud rate by id', () => {
    const b = mcu(fixture('serialrate.hex'), { reset: 'lo' });
    b.tick(1);
    expect(b.sim.serialBaud('m')).toBeNull();
  });

  it('sending to an unknown id returns false and does not throw', () => {
    const b = twoMcus(echoHex({ u2x: true, ubrr: 207 }), echoHex({ u2x: true, ubrr: 207 }));
    b.tick(1);
    expect(() => b.sim.sendSerial('nope', 'x')).not.toThrow();
    expect(b.sim.sendSerial('nope', 'x')).toBe(false);
    b.tick(1);
    expect(outOf(b, 'a')).toBe('');
    expect(outOf(b, 'b')).toBe('');
  });
});

describe('Sketch baud rate from the USART registers', () => {
  it('serialrate.hex (Serial.begin(9600), Arduino core) reports 9600', () => {
    const b = mcu(fixture('serialrate.hex'));
    b.tick(1);
    expect(b.s('m').serialBaud).toBe(9600);
    expect(bridge(b).serialBaud).toBe(9600);
  });
  it('U2X=1, UBRR=16 reports 115200', () => {
    const b = mcu(echoHex({ u2x: true, ubrr: 16 }));
    b.tick(1);
    expect(b.s('m').serialBaud).toBe(115200);
  });
  it('U2X=0, UBRR=207 reports 4800', () => {
    const b = mcu(echoHex({ u2x: false, ubrr: 207 }));
    b.tick(1);
    expect(b.s('m').serialBaud).toBe(4800);
  });
  it('a sketch without Serial reports no baud rate', () => {
    const b = mcu(fixture('blink1s.hex'));
    b.tick(1);
    expect(b.s('m').serialBaud).toBeUndefined();
    expect(bridge(b).serialBaud).toBeNull();
  });
  it('a chip held in reset reports no baud rate', () => {
    const b = mcu(fixture('serialrate.hex'), { reset: 'lo' });
    b.tick(1);
    expect(b.s('m').serialBaud).toBeUndefined();
  });
  it('nominalBaud snaps to the standard rate within 3%, else rounds', () => {
    expect(nominalBaud(16e6 / (8 * 208))).toBe(9600); // 9615.38
    expect(nominalBaud(16e6 / (8 * 17))).toBe(115200); // 117647
    expect(nominalBaud(16e6 / (16 * 51))).toBe(19200); // 19607.8
    expect(nominalBaud(16e6 / (16 * 100))).toBe(10000); // 10000, far from any standard rate
    expect(nominalBaud(0)).toBe(0);
  });
});
