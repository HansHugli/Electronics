// Serial input to an ATmega328P that is stopped: held in reset (RESET low) or
// unpowered (no VCC/GND). The engine must refuse the text (sendSerial → false),
// the program must never see it, and the state must say why the chip stopped.
// Once the chip runs again, text is accepted and arrives complete and in order.
// The echo program is hand-written AVR machine code (same as serialInput.test.ts).
import { describe, it, expect } from 'vitest';
import { usart0Config } from 'avr8js';
import { Bench } from './bench';

function mcu(hex: string, opts: { power?: boolean; reset?: 'hi' | 'lo' } = {}): Bench {
  const b = new Bench();
  b.power();
  b.add('atmega328', 'm');
  if (opts.power !== false) wirePower(b);
  if (opts.reset === 'lo') b.lo('m.pc6'); else b.hi('m.pc6');
  b.sim.loadAVRProgram('m', hex);
  return b;
}
function wirePower(b: Bench): void {
  b.hi('m.vcc').hi('m.avcc').lo('m.gnd').lo('m.agnd');
}

// ── A tiny AVR encoder ──────────────────────────────────────────────────────
const ldi = (d: number, k: number) => 0xe000 | ((k & 0xf0) << 4) | ((d - 16) << 4) | (k & 0x0f);
const sts = (k: number, r: number) => [0x9200 | (r << 4), k];
const lds = (d: number, k: number) => [0x9000 | (d << 4), k];
const sbrs = (r: number, bit: number) => 0xfe00 | (r << 4) | bit;
const rjmp = (pc: number, target: number) => 0xc000 | ((target - (pc + 1)) & 0xfff);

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

/** Polling echo at 9600 baud (U2X=1, UBRR=207): send back every byte received. */
function echoHex(): string {
  const { UCSRA, UCSRB, UCSRC, UBRRL, UBRRH, UDR } = usart0Config;
  const w: number[] = [];
  const set = (addr: number, v: number) => { w.push(ldi(16, v), ...sts(addr, 16)); };
  set(UCSRA, 0x02);
  set(UBRRH, 0);
  set(UBRRL, 207);
  set(UCSRB, 0x18);
  set(UCSRC, 0x06);
  const loop = w.length;
  w.push(...lds(17, UCSRA), sbrs(17, 7));
  w.push(rjmp(w.length, loop));
  w.push(...lds(18, UDR));
  const wait = w.length;
  w.push(...lds(17, UCSRA), sbrs(17, 5));
  w.push(rjmp(w.length, wait));
  w.push(...sts(UDR, 18));
  w.push(rjmp(w.length, loop));
  return toHex(w);
}

const out = (b: Bench) => String(b.s('m').serialOutput ?? '');

describe('Serial input to a stopped ATmega328P is refused', () => {
  it('RESET held low: sendSerial is false, no text arrives, stopReason is reset', () => {
    const b = mcu(echoHex(), { reset: 'lo' });
    b.tick(2);
    expect(b.s('m').running).toBe(0);
    expect(b.s('m').stopReason).toBe('reset');
    expect(b.sim.sendSerial('m', 'Hello\n')).toBe(false);
    b.tick(3);
    expect(out(b)).toBe('');
  });

  it('no VCC/GND: sendSerial is false, no text arrives, stopReason is unpowered', () => {
    const b = mcu(echoHex(), { power: false });
    b.tick(2);
    expect(b.s('m').running).toBe(0);
    expect(b.s('m').stopReason).toBe('unpowered');
    expect(b.sim.sendSerial('m', 'Hello\n')).toBe(false);
    b.tick(3);
    expect(out(b)).toBe('');
  });

  it('released from reset: text is accepted and the whole line echoes in order', () => {
    const b = mcu(echoHex(), { reset: 'lo' });
    b.tick(2);
    expect(b.sim.sendSerial('m', 'lost')).toBe(false);
    b.drive('m.pc6', true);
    b.tick(2);
    expect(b.s('m').running).toBe(1);
    expect(b.s('m').stopReason).toBeUndefined();
    expect(b.sim.sendSerial('m', 'Hello, E101!\n')).toBe(true);
    b.tick(3);
    expect(out(b)).toBe('Hello, E101!\n');
  });

  it('power wired: text is accepted and the whole line echoes in order', () => {
    const b = mcu(echoHex(), { power: false });
    b.tick(2);
    expect(b.sim.sendSerial('m', 'lost')).toBe(false);
    wirePower(b);
    b.tick(2);
    expect(b.s('m').running).toBe(1);
    expect(b.s('m').stopReason).toBeUndefined();
    expect(b.sim.sendSerial('m', 'Hello, E101!\n')).toBe(true);
    b.tick(3);
    expect(out(b)).toBe('Hello, E101!\n');
  });

  it('before the first tick the state is unknown and sending is allowed', () => {
    const b = mcu(echoHex(), { reset: 'lo' });
    expect(b.sim.sendSerial('m', 'x')).toBe(true);
  });
});
