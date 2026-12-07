# E101 Electronics Simulator

A desktop electronics circuit simulator built with React, TypeScript, and Electron. Build circuits on a realistic breadboard, wire components together, and run analog simulations — including real AVR microcontroller code.

See [tool.md](tool.md) for what the app does, where its data lives and its limits.

## Getting started

```bash
npm install
npm run electron:dev
```

## Features

- Realistic dual-breadboard with internal wiring (full-length power rails, 5-pin strips, center gap)
- 15+ component types: resistors, capacitors, LEDs, switches (toggle and momentary pushbutton), ICs, op-amps, 7-segment displays (common cathode or common anode), 5x7 LED matrix, function generator
- Logic gates with 74HC CMOS behaviour: AND (74HC08), OR (74HC32), NAND (74HC00), NOT (74HC04), pinned out like the real chips
- 555 Timer, CD4026 counter, 74HC595 shift register, 74HC74 D flip-flop, 7805 voltage regulator
- ATmega328P (Arduino Uno) with real AVR code execution via avr8js
- Arduino sketch editor with arduino-cli compilation
- Serial Monitor at 9600 baud, both ways: type a line and Send (Enter) to the chosen ATmega328P's `Serial.read()`, with No line ending or Newline; with more than one ATmega328P, Send to picks the receiver; sending is off, with the reason shown, when there is no ATmega328P, the simulation is stopped, no program is loaded, or the chosen ATmega328P is held in reset or has no power; a note shows when the sketch's baud rate isn't 9600
- Modified Nodal Analysis (MNA) analog simulation engine: Newton-solved LEDs, op-amps in the circuit solution, second-order (BDF2) integration with automatic sub-steps
- Simulation clock tied to real time, so circuits run at the same pace on any PC
- "Why isn't it working?" warnings: reversed or unprotected LEDs, short circuits, unpowered chips, floating inputs, 7-segment displays wired as the wrong kind (common cathode vs common anode)
- Oscilloscope with multi-channel voltage probing
- In-app Claude AI assistant that can build circuits directly on the board via tool use
- API key entered in E101 (encrypted by the OS) or read from a shared `provider-keys.json` used by other apps too; a changed shared key waits for your confirmation
- AI can create new component types on the fly (sensors, tubes, relays, etc.)
- Claude 5.5 models (Sonnet 5.5 by default; Auto picks Haiku/Sonnet/Opus 5.5 once per conversation), validated tool calls, one undo step per AI change, and a Stop button
- Undo/redo, copy/paste, multi-select, component rotation
- Save/open circuits as `.ecx` files with automatic autosave/restore
- KiCad netlist and BOM export for PCB layout
- PCB layout preview with auto-routing
- Custom chip definitions via JSON files (including AI-created components)
- Configurable simulation speed (0.25x to 10x)
- Zoom with the mousewheel, the zoom buttons or + / − / 0 / F; pan by dragging the empty board
- 6 built-in demo circuits: LED Blink, Counter, Common-Anode Counter, AVR Blink, 5x7 Matrix, Necklace

For detailed usage instructions, see [FEATURES.md](FEATURES.md).

## Scripts

| Command | Description |
|---------|-------------|
| `npm run electron:dev` | Run in dev mode (React + Electron) |
| `npm test` | Run the test suites (engine accuracy, AI tools, data safety, UI logic) |
| `npm run type-check` | Typecheck the renderer (`npx tsc -p tsconfig.electron.json --noEmit` for Electron) |
| `npm run build` | Build for production |
| `npm run package:win` | Package for Windows |
| `npm run package:mac` | Package for macOS |
| `npm run ship` | Release: version bump, build, push (run `npm run package:win` for the installer) |

## Project structure

- `electron/` — Electron main and preload
- `src/` — React app
  - `src/components/` — UI: Breadboard, Sidebar, Toolbar, PropertiesPanel, Oscilloscope, ChatPanel, SketchEditor, PCBView
  - `src/data/` — Component definitions, breadboard model, chip loader
  - `src/engine/` — MNA solver, CircuitSimulator, AVR bridge, PCB export
  - `src/hooks/` — Undo/redo history
- `chips/` — Custom chip definition JSON files
- `dist/` — Build output

## Roadmap

See [PROJECT_PLAN.md](PROJECT_PLAN.md) for the full roadmap.
