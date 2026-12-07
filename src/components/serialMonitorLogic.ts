/**
 * The Serial Monitor's decisions, kept out of the React component so they can
 * be tested on their own: which ATmega328P receives typed text, whether
 * sending is possible (and why not: no chip, simulation stopped, no program,
 * or the chosen chip held in reset or unpowered), the line ending to add, and the line
 * that warns about a sketch baud rate other than the monitor's 9600.
 */
import type { PlacedComponent } from '../types';

/** The rate the Serial Monitor runs at. */
export const MONITOR_BAUD = 9600;

export const ATMEGA_TYPE = 'atmega328';

export interface Receiver {
  id: string;
  label: string;
}

/** Every ATmega328P on the board, in board order. */
export function receivers(components: PlacedComponent[]): Receiver[] {
  return components
    .filter((c) => c.type === ATMEGA_TYPE)
    .map((c) => ({ id: c.id, label: c.id }));
}

export interface ControllerInfo {
  id: string;
  label: string;
  running: boolean;
  programLoaded: boolean;
  baud: number | null;
}

/** Each ATmega328P on the board with its run state and sketch baud rate, in board order. */
export function controllers(components: PlacedComponent[]): ControllerInfo[] {
  return components
    .filter((c) => c.type === ATMEGA_TYPE)
    .map((c) => {
      const s = c.state ?? {};
      const baud = typeof s.serialBaud === 'number' && Number.isFinite(s.serialBaud) ? s.serialBaud : null;
      return {
        id: c.id,
        label: c.id,
        running: s.running === 1,
        programLoaded: s.programLoaded === 1,
        baud,
      };
    });
}

/**
 * Keep the current choice while it is still on the board; otherwise choose
 * the first ATmega328P. Null when there is none.
 */
export function chooseReceiver(list: Receiver[], currentId: string | null): string | null {
  if (currentId !== null && list.some((r) => r.id === currentId)) return currentId;
  return list.length > 0 ? list[0].id : null;
}

/** True when the controller has a program: loaded by the engine or set as a hex. */
export function hasProgram(c: PlacedComponent): boolean {
  if (c.state?.programLoaded === 1) return true;
  const hex = c.properties?.hex;
  return typeof hex === 'string' && hex.trim().length > 0;
}

export const REASON_NO_ATMEGA = 'There is no ATmega328P on the board to send to.';
export const REASON_NOT_RUNNING = 'Run the simulation to send text to the ATmega328P.';
export function reasonNoProgram(id: string): string {
  return `${id} has no program loaded. Load a sketch or hex file first.`;
}
export function reasonHeldInReset(id: string): string {
  return `${id} is held in reset: set RESET (pin 1) high to send text.`;
}
export function reasonUnpowered(id: string): string {
  return `${id} has no power: wire VCC (pin 7) and AVCC (pin 20) to +, and GND (pins 8 and 22) to −, to send text.`;
}
export function reasonChipStopped(id: string): string {
  return `${id} is not running: check that RESET is high and VCC/GND are wired.`;
}

export type SendStatus = { canSend: true } | { canSend: false; reason: string };

/** Whether text can be sent to the chosen ATmega328P, and if not, why. */
export function sendStatus(
  components: PlacedComponent[],
  simRunning: boolean,
  chosenId: string | null,
): SendStatus {
  const list = components.filter((c) => c.type === ATMEGA_TYPE);
  if (list.length === 0) return { canSend: false, reason: REASON_NO_ATMEGA };
  if (!simRunning) return { canSend: false, reason: REASON_NOT_RUNNING };
  const id = chooseReceiver(list.map((c) => ({ id: c.id, label: c.id })), chosenId);
  const chosen = list.find((c) => c.id === id) ?? list[0];
  if (!hasProgram(chosen)) return { canSend: false, reason: reasonNoProgram(chosen.id) };
  // The engine sets running to 0 while the chip is held in reset or unpowered.
  // A missing value (before the first tick after Start) does not block.
  const s = chosen.state ?? {};
  if (s.running === 0) {
    if (s.stopReason === 'reset') return { canSend: false, reason: reasonHeldInReset(chosen.id) };
    if (s.stopReason === 'unpowered') return { canSend: false, reason: reasonUnpowered(chosen.id) };
    return { canSend: false, reason: reasonChipStopped(chosen.id) };
  }
  return { canSend: true };
}

export type LineEnding = 'none' | 'newline';

export const LINE_ENDINGS: { value: LineEnding; label: string }[] = [
  { value: 'none', label: 'No line ending' },
  { value: 'newline', label: 'Newline' },
];

/** The text to send, with the chosen line ending added. */
export function applyLineEnding(text: string, ending: LineEnding): string {
  return ending === 'newline' ? text + '\n' : text;
}

/**
 * What Send would put on the wire, or null when there is nothing to send:
 * an empty line with Newline sends "\n"; empty text with No line ending sends nothing.
 */
export function textToSend(text: string, ending: LineEnding): string | null {
  const out = applyLineEnding(text, ending);
  return out.length > 0 ? out : null;
}

/** Shown when the engine refused the text (the controller stopped between render and Send). */
export const NOT_SENT_MESSAGE = 'Not sent: the ATmega328P is not running.';

/**
 * One line naming the sketch's baud rate when it differs from the monitor's
 * 9600; null otherwise (including before the sketch has set a rate).
 */
export function baudLine(component: PlacedComponent | null | undefined, simRunning: boolean): string | null {
  if (!component || !simRunning) return null;
  const s = component.state ?? {};
  if (s.running !== 1 || s.programLoaded !== 1) return null;
  const baud = s.serialBaud;
  if (typeof baud !== 'number' || !Number.isFinite(baud) || baud === MONITOR_BAUD) return null;
  return `The sketch uses ${baud} baud; the Serial Monitor runs at ${MONITOR_BAUD} baud.`;
}
