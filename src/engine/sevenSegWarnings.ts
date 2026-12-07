/**
 * "Why isn't it working?" warnings for the 7-segment display (display7seg).
 *
 * Plain functions with no engine state: the engine measures each segment's LED
 * junction and passes a SevenSegReading here, and this module decides which
 * warning (if any) the learner sees. The wording depends on the kind:
 * - common cathode (5161AS): COM (pins 3 and 8) goes to −, a segment lights
 *   when its pin is driven + through a resistor;
 * - common anode (5161BS): COM goes to +, a segment lights when its pin is
 *   pulled toward − through a resistor.
 *
 * A common-anode message never tells the learner to take COM to − or ground,
 * and never suggests a CD4026 (its outputs are active high, so it only suits
 * common cathode).
 */
import type { ComponentWarning } from '../types';
import type { SevenSegCommon, SevenSegSegment } from './sevenSegPolarity';

/** A segment counts as reversed below this junction voltage (same as the LED). */
export const SEVEN_SEG_REVERSED_V = -1.0;

export interface SevenSegSegmentReading {
  segment: SevenSegSegment;
  /** Average voltage across the junction, anode minus cathode (forward is +). */
  forwardV: number;
  /** Average forward current through the segment, in amps. */
  current: number;
  /** The segment's pin is connected to the circuit. */
  pinConnected: boolean;
}

export interface SevenSegReading {
  kind: SevenSegCommon;
  /** COM (pin 3 or 8) is connected to the circuit. */
  comConnected: boolean;
  /** Most current a segment may carry, in amps. */
  maxSafeCurrent: number;
  segments: SevenSegSegmentReading[];
}

export function sevenSegOvercurrentMessage(kind: SevenSegCommon, segment: string, mA: number): string {
  if (kind === 'anode') {
    return `Segment ${segment} is drawing ${mA} mA — on a common-anode display each segment is pulled toward − through its own resistor (about 220 Ω per segment).`;
  }
  return `Segment ${segment} is drawing ${mA} mA — drive the display through a resistor (about 220 Ω per segment) or from a driver chip such as the CD4026.`;
}

export function sevenSegReversedMessage(kind: SevenSegCommon): string {
  if (kind === 'anode') {
    return 'This is a common-anode display: COM (pins 3 and 8) goes to +, and a segment lights when its pin is pulled toward − through a resistor. '
      + 'Here COM is lower than the segments, as if it were common cathode, so nothing lights. '
      + 'Move COM to + (or set Common Pin to cathode if your part is a common-cathode one).';
  }
  return 'This is a common-cathode display: COM (pins 3 and 8) goes to −, and a segment lights when its pin is driven toward + through a resistor. '
    + 'Here COM is higher than the segments, as if it were common anode, so nothing lights. '
    + 'Move COM to − (or set Common Pin to anode if your part is a common-anode one).';
}

export function sevenSegNoComMessage(kind: SevenSegCommon): string {
  return kind === 'anode'
    ? "COM (pin 3 or 8) isn't connected. On a common-anode display it goes to +, so no segment can light."
    : "COM (pin 3 or 8) isn't connected. On a common-cathode display it goes to −, so no segment can light.";
}

/**
 * The warning for one display, or null. Checked in priority order, first match
 * wins: overcurrent, then reversed wiring, then COM not connected.
 */
export function sevenSegWarning(r: SevenSegReading): ComponentWarning | null {
  let worst: SevenSegSegmentReading | null = null;
  for (const s of r.segments) if (!worst || s.current > worst.current) worst = s;
  if (worst && worst.current > r.maxSafeCurrent) {
    return {
      code: 'led_overcurrent',
      message: sevenSegOvercurrentMessage(r.kind, worst.segment, Math.round(worst.current * 1000)),
    };
  }
  if (r.comConnected && r.segments.some((s) => s.pinConnected && s.forwardV < SEVEN_SEG_REVERSED_V)) {
    return { code: 'led_reversed', message: sevenSegReversedMessage(r.kind) };
  }
  if (!r.comConnected && r.segments.some((s) => s.pinConnected)) {
    return { code: 'no_ground', message: sevenSegNoComMessage(r.kind) };
  }
  return null;
}
