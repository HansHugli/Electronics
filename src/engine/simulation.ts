import { PlacedComponent, Wire } from '../types';

// Re-export the simulator for backward compat
export { CircuitSimulator } from './CircuitSimulator';

/*
 * Demo circuits. Coordinates: a breadboard hole (col, row) is at pixel
 * x = 96 + col·24 + 12, y = row·17 + 8.5. Board 0 columns: 0 (+ rail),
 * 1 (− rail), 2-6 left strips, 7 gap, 8-12 right strips, 13 (+), 14 (−).
 * Board 1 is the same shifted by 16 columns (rails 16/17 and 29/30).
 *
 * Each rail column is one connected strip along the whole board, so power
 * needs one wire from the supply to each rail. DIP chips sit across the
 * centre gap with pin 1 at the top-left (pins count down the left side and
 * back up the right side, like a real chip).
 */

/** Board pin hole shorthand */
const bh = (col: number, row: number) => ({ componentId: 'board', pinId: `${col},${row}` });
/** Pin of a component */
const cp = (componentId: string, pinId: string) => ({ componentId, pinId });

function w(id: string, from: { componentId: string; pinId: string }, to: { componentId: string; pinId: string }, color: string): Wire {
  return { id, from, to, waypoints: [], color };
}
const RED = '#ef4444', BLUE = '#60a5fa', YELLOW = '#fbbf24', GREEN = '#4ade80', ORANGE = '#fb923c', PURPLE = '#8b5cf6', LIME = '#22c55e';

/** Position of a 2-pin vertical part (resistor, capacitor, LED) whose top pin sits on hole (col, row). */
function vPos(col: number, row: number): { x: number; y: number } {
  return { x: 96 + col * 24, y: row * 17 + 8.5 };
}
/** Position of a DIP chip straddling the gap: left pins on `col`, right pins on col+2, pin 1 on `topRow`. */
function chipTop(col: number, topRow: number): { x: number; y: number } {
  return { x: 96 + col * 24 + 12, y: topRow * 17 };
}

/**
 * LED blink demo: 555 astable → resistor → LED.
 *
 * Board 0, 555 across the gap at rows 5-8:
 *   Left  (col 6): GND(5) TRIG(6) OUT(7) RST(8)
 *   Right (col 8): VCC(5) DIS(6)  THR(7) CTRL(8)
 * Timing network (standard astable): VCC → Ra → DIS → Rb → THR/TRIG/C1 → GND.
 * OUT (row 7 strip) → 220 Ω → LED → − rail.
 */
export function createBlinkDemoCircuit(): { components: PlacedComponent[]; wires: Wire[] } {
  return create555Blinker({ ra: 47000, rb: 68000, c: 47, withLed: true });
}

function create555Blinker(opts: { ra: number; rb: number; c: number; withLed: boolean }): { components: PlacedComponent[]; wires: Wire[] } {
  const components: PlacedComponent[] = [
    {
      id: 'power1', type: 'power',
      position: { x: 0, y: 85 }, rotation: 0,
      properties: { voltage: 5, mode: 'DC', waveform: 'square', frequency: 1 },
      state: {},
    },
    { id: 'timer1', type: 'timer', position: chipTop(6, 5), rotation: 0, properties: {}, state: { outputHigh: 0 } },
    // Ra: right strips rows 4 → 6 (bottom pin on the DIS strip)
    { id: 'ra', type: 'resistor', position: vPos(10, 4), rotation: 0, properties: { resistance: opts.ra }, state: {} },
    // Rb: right strips rows 10 → 12, wired DIS → Rb → THR
    { id: 'rb', type: 'resistor', position: vPos(11, 10), rotation: 0, properties: { resistance: opts.rb }, state: {} },
    // C1: right strips rows 12-13 (+ on Rb's lower strip = THR/TRIG node, − to the − rail)
    { id: 'c1', type: 'capacitor', position: vPos(9, 12), rotation: 0, properties: { capacitance: opts.c }, state: {} },
  ];
  if (opts.withLed) {
    components.push(
      // R_led: left strips rows 7 → 9 (top pin on the OUT strip)
      { id: 'rled', type: 'resistor', position: vPos(4, 7), rotation: 0, properties: { resistance: 220 }, state: {} },
      // LED: anode on row 9 (R_led's lower strip), cathode on row 10
      { id: 'led1', type: 'led', position: vPos(4, 9), rotation: 0, properties: { forwardVoltage: 0, color: 'red' }, state: { on: 0 } },
    );
  }

  const wires: Wire[] = [
    // Supply → left rails (each rail is connected along its whole length)
    w('w1', cp('power1', 'pos'), bh(0, 2), RED),
    w('w2', cp('power1', 'neg'), bh(1, 2), BLUE),
    // Right rails of board 0 too (Ra and C1 sit on the right side)
    w('w1r', bh(0, 0), bh(13, 0), RED),
    w('w2r', bh(1, 0), bh(14, 0), BLUE),
    // 555 VCC (right strip row 5) and GND (left strip row 5)
    w('w3', bh(13, 5), bh(12, 5), RED),
    w('w4', bh(1, 5), bh(2, 5), BLUE),
    // RESET → VCC (keep the timer enabled)
    w('w5', cp('timer1', 'reset'), cp('timer1', 'vcc'), RED),
    // Ra top → + rail
    w('w6', cp('ra', 'a'), bh(13, 4), RED),
    // DIS → Rb, Rb → THR, THR → TRIG
    w('w7', cp('timer1', 'dis'), cp('rb', 'a'), GREEN),
    w('w7b', cp('rb', 'b'), cp('timer1', 'thr'), GREEN),
    w('w8', cp('timer1', 'thr'), cp('timer1', 'trig'), GREEN),
    // C1 − (right strip row 13) → − rail
    w('w9', bh(10, 13), bh(14, 13), BLUE),
  ];
  if (opts.withLed) {
    // LED cathode strip (left row 10) → − rail
    wires.push(w('w12', bh(2, 10), bh(1, 10), BLUE));
  }
  return { components, wires };
}

/**
 * 7-segment counter demo: 555 astable → CD4026 → 7-segment display.
 *
 * Board 1, CD4026 across the gap at rows 14-21:
 *   Left  (col 22): CLK(14) INH(15) DEI(16) DEO(17) CO(18) f(19) g(20) VSS(21)
 *   Right (col 24): VDD(14) RST(15) C̄(16) c(17) b(18) e(19) a(20) d(21)
 * Display at rows 25-29 (common cathode):
 *   Left  (col 22): e(25) d(26) COM(27) c(28) DP(29)
 *   Right (col 24): g(25) f(26) COM(27) a(28) b(29)
 * The CD4026's outputs are current-limited, so it drives the segments directly.
 */
export function createCounterDemoCircuit(): { components: PlacedComponent[]; wires: Wire[] } {
  const base = create555Blinker({ ra: 10000, rb: 68000, c: 47, withLed: false });
  const components: PlacedComponent[] = [
    ...base.components,
    { id: 'counter1', type: 'cd4026', position: chipTop(22, 14), rotation: 0, properties: {}, state: { count: 0 } },
    { id: 'display1', type: 'display7seg', position: chipTop(22, 25), rotation: 0, properties: { color: 'red' }, state: {} },
  ];
  const segs = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const wires: Wire[] = [
    ...base.wires,
    // Board 0 rails → board 1 left rails
    w('w15', bh(0, 30), bh(16, 30), RED),
    w('w16', bh(1, 31), bh(17, 31), BLUE),
    // CD4026 power: VDD (right strip row 14), VSS (left strip row 21)
    w('w20', bh(16, 13), bh(28, 14), RED),
    w('w21', bh(17, 21), bh(18, 21), BLUE),
    // RST and INH low, DEI (display enable) high
    w('w22', cp('counter1', 'rst'), bh(17, 15), BLUE),
    w('w23', cp('counter1', 'inh'), bh(17, 16), BLUE),
    w('w24', cp('counter1', 'en'), bh(16, 17), RED),
    // 555 OUT → CD4026 CLK
    w('w30', cp('timer1', 'out'), cp('counter1', 'clk'), YELLOW),
    // CD4026 → display segments
    ...segs.map((s, i) => w(`w4${i}`, cp('counter1', `out_${s}`), cp('display1', s), ORANGE)),
    // Display common cathode (left strip row 27) → − rail
    w('w51', bh(17, 27), bh(18, 27), BLUE),
  ];
  return { components, wires };
}

/** Segment resistor of the common-anode counter demo, in ohms. */
export const ANODE_COUNTER_RESISTOR = 1000;

/**
 * Common-anode counter demo: 555 astable → CD4026 → inverters → 7-segment display.
 *
 * The CD4026 drives a segment HIGH to light it, which suits a common-cathode
 * display. A common-anode display has COM on + and lights a segment when its
 * pin is pulled LOW, so every CD4026 output goes through an inverter, and the
 * inverter sinks the segment's current through a resistor:
 *   I = (5 V − Vf − VOL) / R ≈ (5 − 1.95 − 0.1) / 1 kΩ ≈ 3 mA,
 * inside the 74HC04's rated 4 mA output current at 4.5 V. A 74HC04 has six
 * inverters; segment g uses one gate of a 74HC00 with both inputs joined.
 * The unused 74HC00 inputs are tied to − (CMOS inputs must not float).
 *
 * Board 1, all chips across the gap (left pins col 22, right pins col 24):
 *   CD4026  rows 2-9    Left: CLK(2) INH(3) DEI(4) DEO(5) CO(6) f(7) g(8) VSS(9)
 *                       Right: VDD(2) RST(3) C̄(4) c(5) b(6) e(7) a(8) d(9)
 *   74HC04  rows 12-18  Left: 1A 1Y 2A 2Y 3A 3Y GND   Right: VCC 6A 6Y 5A 5Y 4A 4Y
 *   74HC00  rows 21-27  Left: 1A 1B 1Y 2A 2B 2Y GND   Right: VCC 4B 4A 4Y 3B 3A 3Y
 *   Resistors rows 30-37, each on strips of its own
 *   Display rows 42-46  Left: e d COM c DP            Right: g f COM a b
 */
export function createAnodeCounterDemoCircuit(): { components: PlacedComponent[]; wires: Wire[] } {
  const base = create555Blinker({ ra: 10000, rb: 68000, c: 47, withLed: false });
  const segs = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  // Resistor places: top pin hole (col, row); the bottom pin is two rows down.
  const rPlace: [number, number][] = [[19, 30], [20, 31], [19, 34], [20, 35], [26, 30], [27, 31], [26, 34]];
  /** The inverter of segment i: input and output pin. */
  const inv = (i: number) => (i < 6
    ? { in: cp('inv1', `${i + 1}a`), out: cp('inv1', `${i + 1}y`) }
    : { in: cp('nand1', '1a'), out: cp('nand1', '1y') });
  const components: PlacedComponent[] = [
    ...base.components,
    { id: 'counter1', type: 'cd4026', position: chipTop(22, 2), rotation: 0, properties: {}, state: { count: 0 } },
    { id: 'inv1', type: 'gate_not', position: chipTop(22, 12), rotation: 0, properties: {}, state: {} },
    { id: 'nand1', type: 'gate_nand', position: chipTop(22, 21), rotation: 0, properties: {}, state: {} },
    ...segs.map((s, i): PlacedComponent => ({
      id: `rseg_${s}`, type: 'resistor', position: vPos(rPlace[i][0], rPlace[i][1]), rotation: 0,
      properties: { resistance: ANODE_COUNTER_RESISTOR }, state: {},
    })),
    { id: 'display1', type: 'display7seg', position: chipTop(22, 42), rotation: 0, properties: { color: 'red', common: 'anode' }, state: {} },
  ];
  const wires: Wire[] = [
    ...base.wires,
    // Board 0 rails → board 1 left rails
    w('w15', bh(0, 30), bh(16, 30), RED),
    w('w16', bh(1, 31), bh(17, 31), BLUE),
    // Chip power: + rail → VDD/VCC (right strip, top row), − rail → VSS/GND (left strip, bottom row)
    w('w20', bh(16, 2), bh(28, 2), RED),
    w('w21', bh(17, 9), bh(18, 9), BLUE),
    w('w25', bh(16, 12), bh(28, 12), RED),
    w('w26', bh(17, 18), bh(18, 18), BLUE),
    w('w27', bh(16, 21), bh(28, 21), RED),
    w('w28', bh(17, 27), bh(18, 27), BLUE),
    // CD4026: RST and INH low, DEI (display enable) high
    w('w22', cp('counter1', 'rst'), bh(17, 5), BLUE),
    w('w23', cp('counter1', 'inh'), bh(17, 3), BLUE),
    w('w24', cp('counter1', 'en'), bh(16, 4), RED),
    // 555 OUT → CD4026 CLK
    w('w30', cp('timer1', 'out'), cp('counter1', 'clk'), YELLOW),
    // Segment g's inverter: both NAND inputs joined
    w('w31', cp('nand1', '1a'), cp('nand1', '1b'), ORANGE),
    // Unused 74HC00 inputs → − rail
    w('w32', cp('nand1', '2a'), cp('nand1', '2b'), BLUE),
    w('w33', cp('nand1', '2b'), bh(17, 25), BLUE),
    w('w34', cp('nand1', '4b'), cp('nand1', '4a'), BLUE),
    w('w35', cp('nand1', '4a'), cp('nand1', '3b'), BLUE),
    w('w36', cp('nand1', '3b'), cp('nand1', '3a'), BLUE),
    w('w37', cp('nand1', '3a'), bh(17, 26), BLUE),
    // CD4026 → inverter → resistor → display segment
    ...segs.flatMap((s, i) => [
      w(`w4${i}`, cp('counter1', `out_${s}`), inv(i).in, ORANGE),
      w(`w6${i}`, inv(i).out, cp(`rseg_${s}`, 'b'), PURPLE),
      w(`w7${i}`, cp(`rseg_${s}`, 'a'), cp('display1', s), GREEN),
    ]),
    // Display common anode (left strip row 44) → + rail
    w('w51', bh(16, 44), bh(18, 44), RED),
  ];
  return { components, wires };
}

/**
 * Hand-assembled AVR machine code for the classic Arduino Blink sketch:
 *
 *   void setup() { pinMode(13, OUTPUT); }
 *   void loop()  { digitalWrite(13, HIGH); delay(1000);
 *                   digitalWrite(13, LOW);  delay(1000); }
 *
 * Assembled for ATmega328P @ 16 MHz.  Sets DDRB bit 5,
 * then toggles PORTB bit 5 with a ~1 s busy-wait delay loop.
 *
 * Program layout (word addresses):
 *   0x00  RJMP main
 *   0x01  NOP / 0x02 NOP
 *   0x03  LDI R16,0xFF / OUT SPL,R16       (init stack)
 *   0x05  LDI R16,0x08 / OUT SPH,R16
 *   0x07  SBI DDRB,5                        (PB5 = output)
 *   0x08  loop: SBI PORTB,5                 (LED on)
 *   0x09  RCALL delay
 *   0x0A  CBI PORTB,5                       (LED off)
 *   0x0B  RCALL delay
 *   0x0C  RJMP loop
 *   0x0D  delay: LDI R18,82
 *   0x0E  outer: LDI R17,0
 *   0x0F  middle: LDI R16,0
 *   0x10  inner: DEC R16
 *   0x11  BRNE inner
 *   0x12  DEC R17 / 0x13 BRNE middle
 *   0x14  DEC R18 / 0x15 BRNE outer
 *   0x16  RET
 */
export const AVR_BLINK_HEX = [
  ':1000000002C0000000000FEF0DBF08E00EBF259AF0',
  ':100010002D9A03D02D9801D0FBCF22E510E000E00F',
  ':0E0020000A95F1F71A95D9F72A95C1F70895B8',
  ':00000001FF',
].join('\n');

/**
 * Pre-compiled AVR hex for the 5x7 matrix demo.
 *
 * Built from ino/matrix_demo.ino with arduino-cli (arduino:avr:uno).
 * Multiplexes 7 rows via 74HC595 shift register at ~70 Hz, cycling
 * through three patterns (heart, rectangle, X) one second each.
 *
 * To regenerate after editing the .ino:
 *   arduino-cli compile --fqbn arduino:avr:uno \
 *     --output-dir build ino/matrix_demo
 *   then copy build/sketch.ino.hex into the array below.
 */
export const AVR_MATRIX_HEX = [
  ':100000000C945C000C9479000C9479000C947900A9',
  ':100010000C9479000C9479000C9479000C9479007C',
  ':100020000C9479000C9479000C9479000C9479006C',
  ':100030000C9479000C9479000C9479000C9479005C',
  ':100040000C940B010C9479000C9479000C947900B9',
  ':100050000C9479000C9479000C9479000C9479003C',
  ':100060000C9479000C947900000000080002010053',
  ':100070000003040700000000000000000000000072',
  ':10008000250028002B0000000000240027002A0083',
  ':10009000040404040404040402020202020203032E',
  ':1000A0000303030301020408102040800102040836',
  ':1000B000102001020408102011241FBECFEFD8E049',
  ':1000C000DEBFCDBF11E0A0E0B1E0E0ECF4E002C0A3',
  ':1000D00005900D92AC31B107D9F721E0ACE1B1E068',
  ':1000E00001C01D92A532B207E1F70E9455010C94A0',
  ':1000F0005E020C94000090E0FC01EC55FF4F24914F',
  ':1001000080579F4FFC018491882399F090E0880FDD',
  ':10011000991FFC01EA57FF4FA591B491FC01E458E7',
  ':10012000FF4F859194918FB7F894EC91E22BEC936B',
  ':100130008FBF089590E0FC01E859FF4F2491FC0126',
  ':10014000EC55FF4F3491FC01E057FF4FE491EE2353',
  ':10015000C9F0222339F0233001F1A8F4213019F13C',
  ':10016000223029F1F0E0EE0FFF1FE458FF4FA59178',
  ':10017000B4918FB7F894EC91611126C030953E236D',
  ':100180003C938FBF08952730A9F02830C9F0243060',
  ':1001900049F7809180008F7D03C0809180008F7728',
  ':1001A00080938000DFCF84B58F7784BDDBCF84B5AB',
  ':1001B0008F7DFBCF8091B0008F778093B000D2CF3E',
  ':1001C0008091B0008F7DF9CF3E2BDACF3FB7F89406',
  ':1001D0008091210190912201A0912301B0912401ED',
  ':1001E00026B5A89B05C02F3F19F00196A11DB11D92',
  ':1001F0003FBFBA2FA92F982F8827BC01CD01620FCE',
  ':10020000711D811D911D42E0660F771F881F991F88',
  ':100210004A95D1F708951F920F920FB60F921124AD',
  ':100220002F933F938F939F93AF93BF9380911D0123',
  ':1002300090911E01A0911F01B091200130911C01ED',
  ':1002400023E0230F2D3758F50196A11DB11D2093F2',
  ':100250001C0180931D0190931E01A0931F01B09378',
  ':1002600020018091210190912201A0912301B09160',
  ':1002700024010196A11DB11D8093210190932201BB',
  ':10028000A0932301B0932401BF91AF919F918F91CF',
  ':100290003F912F910F900FBE0F901F90189526E859',
  ':1002A000230F0296A11DB11DD2CFCF93DF9300D0B3',
  ':1002B00000D000D0CDB7DEB7789484B5826084BD1D',
  ':1002C00084B5816084BD85B5826085BD85B581605A',
  ':1002D00085BD80916E00816080936E0010928100D8',
  ':1002E0008091810082608093810080918100816093',
  ':1002F0008093810080918000816080938000809154',
  ':10030000B10084608093B1008091B00081608093DF',
  ':10031000B00080917A00846080937A0080917A00A6',
  ':10032000826080937A0080917A00816080937A0065',
  ':1003300080917A00806880937A001092C10047E033',
  ':10034000E42E41E0F42E80E091E09E838D83ED81E8',
  ':10035000FE811191FE83ED83812F0E947B0061E07D',
  ':10036000812F0E949A008D819E81E816F90679F707',
  ':1003700088E00E947B008BE00E947B008CE00E9462',
  ':100380007B0060E088E00E949A0007E011E093E0C3',
  ':100390009A838FB7F89480901D0190901E01A090D1',
  ':1003A0001F01B09020018FBF2FB7F89480911D01DD',
  ':1003B00090911E01A0911F01B09120012FBF8819BB',
  ':1003C0009909AA09BB09883E9340A105B10508F027',
  ':1003D00066C0180180E091E09C838B8397E099834D',
  ':1003E00030E0E32E31E0F32E61E0F70181917F01EF',
  ':1003F0000E949A008D819E81E816F906A9F7F10105',
  ':10040000E1901F0128E0F22E6E2D61708BE00E94BA',
  ':100410009A00E69461E08CE00E949A0060E08CE033',
  ':100420000E949A00FA94F110EFCF61E088E00E94F8',
  ':100430009A0060E088E00E949A0060E0EB81FC8115',
  ':100440008191FC83EB830E949A000E94E6006B017D',
  ':100450007C0192E0492E512C612C712C0E94E60007',
  ':100460006C197D098E099F09683E734081059105CD',
  ':10047000A8F3F8EECF0EF3E0DF1EE11CF11C4A9466',
  ':1004800045284628472829F0412C512C3201439415',
  ':10049000E5CFF981F150F983F111A2CF85CF2A81FF',
  ':1004A00021502A83095F1F4F211173CF80E090E014',
  ':1004B000892B09F46ACF0E94000067CFF894FFCF20',
  ':1004C000020304050607090A1F1F0E0400001F117E',
  ':0C04D0001111111F00110A040A11000094',
  ':00000001FF',
].join('\n');


/** ATmega328P power wiring shared by the AVR demos (chip at cols 6/8, rows 7-20). */
function avrPowerWires(prefix: string): Wire[] {
  // Left col 6: RST(7) D0(8) D1(9) D2(10) D3(11) D4(12) VCC(13) GND(14) XTAL1(15) XTAL2(16) D5(17) D6(18) D7(19) D8(20)
  // Right col 8: A5(7) A4(8) A3(9) A2(10) A1(11) A0(12) GND(13) AREF(14) AVCC(15) D13(16) D12(17) D11(18) D10(19) D9(20)
  return [
    w(`${prefix}1`, cp('power1', 'pos'), bh(0, 3), RED),
    w(`${prefix}2`, cp('power1', 'neg'), bh(1, 3), BLUE),
    // Right rails of board 0
    w(`${prefix}1r`, bh(0, 0), bh(13, 0), RED),
    w(`${prefix}2r`, bh(1, 0), bh(14, 0), BLUE),
    // VCC (left strip row 13) and GND (left strip row 14)
    w(`${prefix}3`, bh(0, 13), bh(2, 13), RED),
    w(`${prefix}4`, bh(1, 14), bh(2, 14), BLUE),
    // AVCC (right strip row 15) and the second GND (right strip row 13)
    w(`${prefix}5`, bh(13, 15), bh(12, 15), RED),
    w(`${prefix}6`, bh(14, 13), bh(12, 13), BLUE),
    // RESET (pin 1) → VCC: keep the chip running
    w(`${prefix}7`, cp('avr1', 'pc6'), cp('avr1', 'vcc'), RED),
  ];
}

/**
 * ATmega328P blink demo: Arduino-style LED blink on pin D13 (PB5).
 * Pre-loaded with hand-assembled AVR machine code (no compilation needed).
 *
 * ATmega328P across the gap at cols 6/8, rows 7-20 (pin 1 = RST top-left).
 * D13 is the right-side pin on row 16; a 220 Ω resistor runs from that strip
 * (rows 16 → 18) to the LED (anode row 18, cathode row 19 → − rail).
 */
export function createAVRBlinkDemoCircuit(): { components: PlacedComponent[]; wires: Wire[] } {
  const components: PlacedComponent[] = [
    {
      id: 'power1', type: 'power',
      position: { x: 0, y: 200 }, rotation: 0,
      properties: { voltage: 5, mode: 'DC', waveform: 'square', frequency: 1 },
      state: {},
    },
    { id: 'avr1', type: 'atmega328', position: chipTop(6, 7), rotation: 0, properties: { clockSpeed: 16000000 }, state: {} },
    { id: 'r1', type: 'resistor', position: vPos(10, 16), rotation: 0, properties: { resistance: 220 }, state: {} },
    { id: 'led1', type: 'led', position: vPos(10, 18), rotation: 0, properties: { forwardVoltage: 0, color: 'red' }, state: { on: 0 } },
  ];
  const wires: Wire[] = [
    ...avrPowerWires('w'),
    // LED cathode (right strip row 19) → − rail
    w('w10', cp('led1', 'cathode'), bh(14, 19), BLUE),
  ];
  return { components, wires };
}

/**
 * 5x7 LED Matrix demo: ATmega328P + 74HC595 shift register driving LED matrix
 * Shows animated patterns on the 5x7 LED matrix display.
 *
 * - ATmega328P at cols 6/8, rows 7-20 (board 0)
 * - 74HC595 at cols 22/24, rows 7-14 (board 1):
 *     Left:  QB(7) QC(8) QD(9) QE(10) QF(11) QG(12) QH(13) GND(14)
 *     Right: VCC(7) QA(8) SER(9) OE(10) RCLK(11) SRCLK(12) SRCLR(13) QH'(14)
 * - 5x7 matrix at cols 22/24, rows 16-22 (board 1); columns are anodes
 *   (from the 595), rows are cathodes (from the ATmega)
 */
export function createMatrixDemoCircuit(): { components: PlacedComponent[]; wires: Wire[] } {
  const components: PlacedComponent[] = [
    {
      id: 'power1', type: 'power',
      position: { x: 0, y: 200 }, rotation: 0,
      properties: { voltage: 5, mode: 'DC', waveform: 'square', frequency: 1 },
      state: {},
    },
    { id: 'avr1', type: 'atmega328', position: chipTop(6, 7), rotation: 0, properties: { clockSpeed: 16000000 }, state: {} },
    { id: 'shift1', type: 'shift_register', position: chipTop(22, 7), rotation: 0, properties: {}, state: {} },
    { id: 'matrix1', type: 'ledmatrix', position: chipTop(22, 16), rotation: 0, properties: { color: 'red' }, state: {} },
  ];

  const wires: Wire[] = [
    ...avrPowerWires('m'),

    // Board 0 rails → board 1 left rails
    w('m15r', bh(0, 30), bh(16, 30), RED),
    w('m16r', bh(1, 31), bh(17, 31), BLUE),
    // 74HC595 power: VCC (right strip row 7) and GND (left strip row 14)
    w('m17', bh(16, 6), bh(28, 7), RED),
    w('m18', bh(17, 14), bh(18, 14), BLUE),

    // === ATmega328P → 74HC595 ===
    // D11 (PB3) → SER, D12 (PB4) → SRCLK, D8 (PB0) → RCLK
    w('m12', cp('avr1', 'pb3'), cp('shift1', 'ser'), YELLOW),
    w('m13', cp('avr1', 'pb4'), cp('shift1', 'srclk'), YELLOW),
    w('m14', cp('avr1', 'pb0'), cp('shift1', 'rclk'), YELLOW),
    // OE → GND (outputs always enabled), SRCLR → VCC (never clear)
    w('m15', cp('shift1', 'oe'), bh(17, 10), BLUE),
    w('m16', cp('shift1', 'srclr'), bh(16, 13), RED),

    // === 74HC595 → Matrix Columns (Anodes) ===
    // The firmware shifts data LSB-first through all 8 bits, so a 5-bit
    // pattern ends up in Q3..Q7 (= QD..QH), not Q0..Q4. Wire columns to
    // those upper outputs to match.
    w('m20', cp('shift1', 'qd'), cp('matrix1', 'c1'), LIME),
    w('m21', cp('shift1', 'qe'), cp('matrix1', 'c2'), LIME),
    w('m22', cp('shift1', 'qf'), cp('matrix1', 'c3'), LIME),
    w('m23', cp('shift1', 'qg'), cp('matrix1', 'c4'), LIME),
    w('m24', cp('shift1', 'qh'), cp('matrix1', 'c5'), LIME),

    // === ATmega328P → Matrix Rows (Cathodes) ===
    // D2..D7 → R1..R6, D9 (PB1) → R7
    w('m30', cp('avr1', 'pd2'), cp('matrix1', 'r1'), PURPLE),
    w('m31', cp('avr1', 'pd3'), cp('matrix1', 'r2'), PURPLE),
    w('m32', cp('avr1', 'pd4'), cp('matrix1', 'r3'), PURPLE),
    w('m33', cp('avr1', 'pd5'), cp('matrix1', 'r4'), PURPLE),
    w('m34', cp('avr1', 'pd6'), cp('matrix1', 'r5'), PURPLE),
    w('m35', cp('avr1', 'pd7'), cp('matrix1', 'r6'), PURPLE),
    w('m36', cp('avr1', 'pb1'), cp('matrix1', 'r7'), PURPLE),
  ];

  return { components, wires };
}

/**
 * Pre-compiled AVR hex for the necklace demo (ino/necklace.ino).
 *
 * Built from ino/necklace.ino with arduino-cli (arduino:avr:uno). This
 * sketch drives the 5x7 matrix DIRECTLY from AVR pins — no shift register
 * — so it needs the necklace demo circuit, not the matrix demo circuit.
 *
 * To regenerate after editing the .ino:
 *   arduino-cli compile --fqbn arduino:avr:uno \
 *     --output-dir build ino/necklace
 *   then copy build/necklace.ino.hex into the template literal below.
 */
export const AVR_NECKLACE_HEX = `:100000000C94A9010C94C6010C94C6010C94C60171
:100010000C94C6010C94C6010C94C6010C94C60144
:100020000C94C6010C94C6010C94C6010C94C60134
:100030000C94C6010C94C6010C94C6010C94C60124
:100040000C9425030C94C6010C94C6010C94C601B3
:100050000C94C6010C94C6010C94C6010C94C60104
:100060000C94C6010C94C601FF415D41FF003E2285
:100070003E000E3B173B0E0C1224120C0A005500DA
:100080000A08142A1408074971490722146B14221C
:10009000363608363606156915060F1A3E1A0F6CE5
:1000A0001A6F1A6C7D5A1E5A7D4E7B0F7B4E3D6631
:1000B0007C663D11111111110101010101020202C1
:1000C00002020404040404080808080810101010B0
:1000D0001020202020204040404040404020201060
:1000E000402010100840201008044020180402404E
:1000F000300C02014038040300F00F000000FF0044
:1001000000000000FF0000000000FF0000000000F1
:10011000FF0000000000FF000000000000005F0082
:10012000000007000700147F147F14242A7F2A127E
:10013000231308646236495522500005030000006D
:100140001C2241000041221C00082A1C2A08080821
:100150003E080800503000000808080808006060E9
:10016000000020100804023E5149453E00427F40F5
:100170000042615149462141454B311814127F100C
:1001800027454545393C4A4949300171090503363F
:1001900049494936064949291E00363600000056AD
:1001A00036000000081422411414141414412214BF
:1001B00008000201510906324979413E7E111111B0
:1001C0007E7F494949363E414141227F4141221CBF
:1001D0007F494949417F090901013E414151327F2F
:1001E0000808087F00417F41002040413F017F080F
:1001F0001422417F404040407F0204027F7F040878
:10020000107F3E4141413E7F090909063E4151218F
:100210005E7F09192946464949493101017F01019B
:100220003F4040403F1F2040201F7F2018207F6319
:100230001408146303047804036151494543000022
:100240007F4141020408102041417F000004020167
:100250000204404040404000010204002054545435
:10026000787F484444383844444400384444487F04
:100270003854545418087E090102081454543C7F21
:100280000804047800447D40002040443D00007F85
:1002900010284400417F40007C041804787C080446
:1002A000047838444444387C14141408081414188E
:1002B0007C7C080404084854545420043F444020E3
:1002C0003C4040207C1C2040201C3C4030403C44B2
:1002D000281028440C5050503C4464544C440008AE
:1002E00036410000007F0000004136080008082A5F
:1002F0001C08081C2A080800000000240027002A07
:100300000000000000250028002B00000000002352
:100310000026002900040404040404040402020268
:100320000202020303030303030102040810204036
:1003300080010204081020010204081020000000BF
:100340000800020100000304070000000000000094
:10035000000011241FBECFEFD8E0DEBFCDBF11E0FB
:10036000A0E0B1E0EAEBFEE002C005900D92A833F8
:10037000B107D9F721E0A8E3B1E001C01D92A7378A
:10038000B207E1F70E946F030C945B070C94000026
:10039000833081F028F4813099F08230A9F00895FB
:1003A0008730A9F08830C9F08430B1F480918000A2
:1003B0008F7D03C0809180008F77809380000895A7
:1003C00084B58F7784BD089584B58F7DFBCF8091F0
:1003D000B0008F778093B00008958091B0008F7D3A
:1003E000F9CFCF93DF93282F30E0F901E35CFC4F86
:1003F0008491F901E75DFC4FD491F901EB5EFC4F6C
:10040000C491CC23A1F081110E94C801EC2FF0E02F
:10041000EE0FFF1FE55FFC4FA591B491EC91ED232A
:1004200081E090E009F480E0DF91CF91089580E0D1
:1004300090E0FACF1F93CF93DF93282F30E0F9019C
:10044000E35CFC4F8491F901E75DFC4FD491F90125
:10045000EB5EFC4FC491CC23A9F0162F81110E94B2
:10046000C801EC2FF0E0EE0FFF1FEF5FFC4FA591EE
:10047000B4918FB7F894EC91111108C0D095DE2398
:10048000DC938FBFDF91CF911F910895DE2BF8CFC2
:10049000CF93DF9390E0FC01E75DFC4F24918B5EEE
:1004A0009C4FFC0184918823D1F090E0880F991F24
:1004B000FC01E950FD4FA591B491FC01EF5FFC4FA9
:1004C000C591D491623071F49FB7F8943C91822F1A
:1004D000809583238C93E8812E2B28839FBFDF9107
:1004E000CF9108958FB7F894EC912E2B2C938FBF5A
:1004F000F6CFE0E4F1E010821182128213821482BE
:1005000015821682379681E0E336F807A1F7089541
:10051000CF93DF93EC010E94790285E08C9FB001BC
:100520008D9F700D112440E451E090E080E0685907
:100530007F4FC1E0FB01E80FF91FE49130E020E0BC
:10054000AE2FB0E0E0FF04C0FA01E20FF31FC0835A
:10055000FD01F595E7952F5F3F4F2730310581F776
:100560000196495F5F4F8530910521F7DF91CF916B
:1005700008950F931F93CF93DF93C0E0D1E060E025
:1005800089910E941A0281E0C530D807C1F7C5E001
:10059000D1E00CE011E061E089910E941A020C1791
:1005A0001D07C9F7DF91CF911F910F910895CF9348
:1005B000DF93EC0170933F0160933E01FC010190D9
:1005C0000020E9F73197BF01681B790B660F771F91
:1005D00080916401909165010E942D079595879502
:1005E000C80FD91FC8810C2E000CDD0BA0970E94EC
:1005F000790285E08C9FB0018D9F700D112440E43D
:1006000051E090E080E0695E7E4FC1E0FB01E80FC1
:10061000F91FE49130E020E0AE2FB0E0E0FF04C02D
:10062000FA01E20FF31FC48FFD01F595E7952F5FE7
:100630003F4F2730310581F70196475051098530EA
:10064000910521F7DF91CF9108951F920F920FB678
:100650000F9211242F933F938F939F93AF93BF9348
:100660008091730190917401A0917501B091760110
:100670003091720123E0230F2D3758F50196A11D0B
:10068000B11D209372018093730190937401A09324
:100690007501B093760180916E0190916F01A091E8
:1006A0007001B09171010196A11DB11D80936E0181
:1006B00090936F01A0937001B0937101BF91AF91BE
:1006C0009F918F913F912F910F900FBE0F901F9090
:1006D000189526E8230F0296A11DB11DD2CF78945C
:1006E00084B5826084BD84B5816084BD85B5826037
:1006F00085BD85B5816085BD80916E0081608093E8
:100700006E00109281008091810082608093810050
:100710008091810081608093810080918000816060
:10072000809380008091B10084608093B1008091BB
:10073000B00081608093B00080917A0084608093E3
:100740007A0080917A00826080937A0080917A00AA
:10075000816080937A0080917A00806880937A002B
:100760001092C100C0E0D1E061E089910E9448028E
:1007700001E0C530D007C1F7C5E0D1E061E0899163
:100780000E94480211E0CC30D107C1F762E089E055
:100790000E94480262E08AE00E94480284E190E000
:1007A00090936701809366018FEF9FEF90936501AF
:1007B000809364018EE190E090933F0180933E012D
:1007C0000E94B902C3E04C2E512CC1E0D7E0222494
:1007D0002394312C66246A94762C3FB7F894809148
:1007E0006E0190916F01A0917001B091710126B5D9
:1007F000A89B05C02F3F19F00196A11DB11D3FBF59
:10080000BA2FA92F982F8827820F911DA11DB11DE6
:10081000F2E0880F991FAA1FBB1FFA95D1F74091EC
:100820003A0150913B0160913C0170913D018C0176
:100830009D01041B150B260B370BB901A801443091
:100840005A406105710538F180933A0190933B015C
:10085000A0933C01B0933D01C0936C018091630172
:100860008F5F853008F04EC080936301809138011E
:10087000909139019C012F5F3F4F309339012093B4
:10088000380160913E0170913F010E942D07892B34
:1008900011F4C0936D0180916D01882309F45FC04C
:1008A000E0906401F090650187010F5F1F4F109386
:1008B00065010093640110926D01E0916601F09171
:1008C00067013197E831F10508F049C0E659FB4F5F
:1008D0000C94410785044405520570059F05760672
:1008E000640579067C067F068206850688068B06E7
:1008F0008E069106940697069A069D06A406A906FA
:10090000AE06B30610926301B1CF2CE231E0309312
:100910003F0120933E018701095F1F4F60E4C62E0F
:1009200061E0D62ECE18DF0872E0A72EB12CF601BA
:10093000EE0DFF1D21E030E0C9018E0D9F1DB501B8
:100940000E942D0780832F5F3F4F37962630310559
:1009500099F73FEFE31AF30A0E151F0541F780914F
:100960006C01882309F488C00E94B90200916301D8
:10097000E02FF0E0E050FF4F61E080810E941A021A
:100980000D9F80011124F12CE12CF801EE0DFF1DCB
:10099000E05CFE4F8081882339F060E0F701EB5F77
:1009A000FE4F80810E941A02FFEFEF1AFF0A27E034
:1009B000E216F10451F710926C0189E00E94F101F6
:1009C000892B09F040C280916A0190916B010196D8
:1009D00090936B0180936A018AE00E94F101892B58
:1009E00009F036C280916801909169010196909357
:1009F00069018093680180916801909169010A976B
:100A000079F4809166019091670101979093670155
:100A1000809366017092650160926401C0936D01DC
:100A200080916A0190916B010A9779F48091660137
:100A3000909167010196909367018093660170928F
:100A4000650160926401C0936D018091660190918F
:100A50006701499724F030926701209266018091E6
:100A60006601909167011816190634F088E190E04C
:100A7000909367018093660140E050E0452B09F4B4
:100A8000ACCE0E940000A1CE8EE190E090933F0199
:100A900080933E01C80180959095817099270E94AE
:100AA00088025DCF42E350E050933F0140933E0106
:100AB000C8016AE070E00E942D078130910569F05D
:100AC00034F4892B09F04BCF83E090E0E8CF8230FB
:100AD0009105D1F3039709F042CF0E9479023FCFED
:100AE00053E1E52EF12CF0923F01E0923E010E948D
:100AF0007902C801B7010E942D078730910524F4BF
:100B0000805C9E4FDC01CC93C8016BE070E00E94DA
:100B10002D078730910524F4805C9E4FFC01C68729
:100B2000C80161E170E00E942D07873091050CF04B
:100B300016CF805C9E4FDC015C96CC9310CFE8E230
:100B4000F0E0F0933F01E0933E010E947902C8017A
:100B5000B2010E942D0726E030E0A901481B590B85
:100B6000DA01A05CBE4F6D01CC93F701329682E0B2
:100B7000882E912CCF01B4010E942D07A901481B9A
:100B8000590BDA01A05CBE4F5D011796CC93C801EA
:100B9000B4010E942D07D901A81BB90BA05CBE4F60
:100BA0001E96CC93D5015596CC93CF01B2010E94ED
:100BB0002D07D901A81BB90BA05CBE4F5C96CC9346
:100BC00095E0A92EB12CCF01B5010E942D07D901C6
:100BD000A81BB90BA05CBE4F1796CC93D6011E96EE
:100BE000CC936701B3E0CB0ED11CC601B5010E94C6
:100BF0002D07D901A81BB90BA05CBE4F5596CC930D
:100C0000C701059644E0A42EB12CB5010E942D0722
:100C1000D901A81BB90BA05CBE4FCC93CF01B50185
:100C20000E942D07F901E81BF90BE05CFE4FC7831A
:100C3000C801B5010E942D07F901E81BF90BE05C22
:100C4000FE4FC687C7010496B5010E942D07F90122
:100C5000E81BF90BE05CFE4FC58BC601B5010E9495
:100C60002D07F901E81BF90BE05CFE4FC48FC801AA
:100C700063E170E00E942D078730910534F4281B52
:100C8000390BF901E05CFE4FC08326E030E0C8017B
:100C9000B9010E942D07F901E81BF90BE05CFE4F3A
:100CA000C783C80167E070E00E942D07F901E81BC7
:100CB000F90BE05CFE4FC687C601B9010E942D0703
:100CC000F901E81BF90BE05CFE4FC58BC80161E13F
:100CD00070E00E942D07873091050CF040CE281B54
:100CE000390BF901E05CFE4FC48F39CE82E090E011
:100CF000D6CE84E090E0D3CE85E090E0D0CE86E002
:100D000090E0CDCE87E090E0CACE88E090E0C7CEFC
:100D100089E090E0C4CE8AE090E0C1CE8BE090E024
:100D2000BECE8CE090E0BBCE8DE090E0B8CE8EE001
:100D300090E0B5CE8FE090E0B2CE63EA70E08CE058
:100D400091E00E94D7020BCE64E170E084E291E072
:100D5000F8CF6CE370E089E291E0F3CF6CE370E0F0
:100D600080E391E0EECFE4E1F0E0F0933F01E09327
:100D70003E01C80163E270E00E942D0783329105B5
:100D800008F0EDCDFC01E953F94F0C944107EA0658
:100D9000ED06F006F306F606F906FC06FF06020766
:100DA000050708070B070E071107140717071A078F
:100DB0001D0720071D071A071707140711070E073D
:100DC0000B07080705070207FF06FC06F906F606EB
:100DD000F306F00680E190E062CE81E190E05FCE24
:100DE00082E190E05CCE83E190E059CE84E190E036
:100DF00056CE85E190E053CE86E190E050CE87E17B
:100E000090E04DCE88E190E04ACE89E190E047CE77
:100E10008AE190E044CE8BE190E041CE8CE190E01D
:100E20003ECE8DE190E03BCE8EE190E038CE8FE17A
:100E300090E035CE80E290E032CE81E290E02FCE9D
:100E400082E290E02CCE10926B0110926A01C4CD28
:100E50001092690110926801CECD97FB072E16F40F
:100E6000009407D077FD09D00E94470707FC05D002
:100E70003EF4909581959F4F0895709561957F4FB1
:100E80000895EE0FFF1F0590F491E02D0994AA1B21
:100E9000BB1B51E107C0AA1FBB1FA617B70710F065
:100EA000A61BB70B881F991F5A95A9F78095909597
:0A0EB000BC01CD010895F894FFCFB6
:100EBA000E0F10111202030405060708486170702C
:100ECA007920426972746864617920416C6578217D
:100EDA00202020002D5C7C2F0065646320202000E8
:080EEA004544432020200000D4
:00000001FF`;


/**
 * Necklace demo circuit: ATmega328P + 5x7 LED matrix wired directly
 * (no shift register), matching the pin map in ino/necklace.ino:
 *   ROW_PINS = {A0..A4} = PC0..PC4 (anodes, source HIGH)  → matrix C1..C5
 *   COL_PINS = {2..8}   = PD2..PD7, PB0 (cathodes, sink LOW) → matrix R1..R7
 *
 * The sketch defaults to mode 20 (text scroll). A momentary pushbutton
 * is wired to BUTTON1 (D9 / PB1, with GND on the other side) — clicking
 * it advances `mode` to the next animation. INPUT_PULLUP keeps PB1 HIGH
 * while open; pressing pulls it LOW.
 */
export function createNecklaceDemoCircuit(): { components: PlacedComponent[]; wires: Wire[] } {
  const components: PlacedComponent[] = [
    {
      id: 'power1', type: 'power',
      position: { x: 0, y: 200 }, rotation: 0,
      properties: { voltage: 5, mode: 'DC', waveform: 'square', frequency: 1 },
      state: {},
    },
    { id: 'avr1', type: 'atmega328', position: chipTop(6, 7), rotation: 0, properties: { clockSpeed: 16000000 }, state: {} },
    // 5x7 LED Matrix: board 1, across the gap at rows 16-22
    { id: 'matrix1', type: 'ledmatrix', position: chipTop(22, 16), rotation: 0, properties: { color: 'red' }, state: {} },
    // Momentary "Next mode" pushbutton (board 1, col 20, rows 9-10), wired between PB1 (D9) and GND
    {
      id: 'btn1', type: 'switch',
      position: { x: 96 + 20 * 24, y: 9 * 17 + 8.5 }, rotation: 0,
      properties: { momentary: 1 },
      state: { closed: 0 },
    },
  ];

  const wires: Wire[] = [
    ...avrPowerWires('n'),

    // === ATmega328P → Matrix Columns (Anodes) ===
    // PC0..PC4 (A0..A4) → C5..C1 (reversed).
    // render_text_character in necklace.ino stores glyph column y at
    // bitmap row (ROWS-1-y), i.e. it horizontally flips the character —
    // the original hardware un-flipped this by wiring ROW_PINS[0] to the
    // rightmost physical column of the matrix. We mirror that wiring so
    // the default text-scroll mode reads left-to-right.
    w('n20', cp('avr1', 'pc0'), cp('matrix1', 'c5'), LIME),
    w('n21', cp('avr1', 'pc1'), cp('matrix1', 'c4'), LIME),
    w('n22', cp('avr1', 'pc2'), cp('matrix1', 'c3'), LIME),
    w('n23', cp('avr1', 'pc3'), cp('matrix1', 'c2'), LIME),
    w('n24', cp('avr1', 'pc4'), cp('matrix1', 'c1'), LIME),

    // === ATmega328P → Matrix Rows (Cathodes) ===
    // PD2..PD7 → R1..R6, PB0 (D8) → R7
    w('n30', cp('avr1', 'pd2'), cp('matrix1', 'r1'), PURPLE),
    w('n31', cp('avr1', 'pd3'), cp('matrix1', 'r2'), PURPLE),
    w('n32', cp('avr1', 'pd4'), cp('matrix1', 'r3'), PURPLE),
    w('n33', cp('avr1', 'pd5'), cp('matrix1', 'r4'), PURPLE),
    w('n34', cp('avr1', 'pd6'), cp('matrix1', 'r5'), PURPLE),
    w('n35', cp('avr1', 'pd7'), cp('matrix1', 'r6'), PURPLE),
    w('n36', cp('avr1', 'pb0'), cp('matrix1', 'r7'), PURPLE),

    // === Next-mode pushbutton: PB1 (D9) ↔ GND ===
    w('n50', cp('btn1', 'a'), cp('avr1', 'pb1'), YELLOW),
    w('n51', cp('btn1', 'b'), cp('avr1', 'gnd'), BLUE),
  ];

  return { components, wires };
}
