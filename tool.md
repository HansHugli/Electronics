---
title: "E101 Electronics"
source: "https://github.com/HansHugli/Electronics"
summary: "A desktop electronics simulator where you build circuits on a breadboard, run them, and can ask Claude to build or explain them."
updated: "2026-12-07"
version: "0.3.0"
---

# E101 Electronics

## What it does

E101 is a desktop app for Windows and macOS for learning electronics. You place parts on a picture of a real breadboard, wire them, press Run, and the app simulates the circuit: LEDs light, counters count, an oscilloscope shows the voltages. It can run real Arduino (ATmega328P) code. A built-in Claude chat can explain a circuit or build one on the board. It is built with Electron, React and TypeScript.

## Features

- **Breadboard**: two boards with full-length power rails, 5-hole strips and a centre gap; hover a hole to see what it is connected to.
- **Parts**: power supply (DC or AC), function generator, 7805 regulator, resistor, capacitor, potentiometer, switch and pushbutton, LED, 7-segment display (common cathode or common anode, chosen per display; older circuits load as common cathode), 5x7 LED matrix, multimeter.
- **Chips**: 555 timer, CD4026 counter, 74HC00, 74HC04, 74HC08, 74HC32 gates, 74HC595 shift register, 74HC74 flip-flop, LM741 op-amp, ATmega328P, all pinned out like the real parts.
- **Simulation**: an analog circuit solver at real-time pace, speed 0.25x to 10x, with an Accuracy option for finer steps; values with readouts under the parts.
- **Why isn't it working?**: a list of problems in plain words, such as a reversed LED, an LED with no resistor, a short, a chip with no power, a floating input or a 7-segment display wired as the wrong kind; click one to select the part.
- **Oscilloscope**: probe up to 6 parts and watch their voltages.
- **Arduino**: load a `.hex` file into the ATmega328P, or write a sketch in the Sketch Editor and compile it with arduino-cli; Serial output at 9600 baud shows in the Serial Monitor.
- **Serial input**: type a line in the Serial Monitor and Send it (or press Enter) to the chosen ATmega328P, which reads it with `Serial.read()`; No line ending or Newline; with more than one ATmega328P, Send to picks which one receives; sending is off, with the reason shown, when there is no ATmega328P, the simulation is stopped, no program is loaded, or the chosen ATmega328P is held in reset or has no power; a note shows when the sketch's baud rate isn't 9600.
- **Editing**: click a pin to start a wire, click another to end it; select, multi-select (Ctrl+click), drag, rotate (R), copy and paste, undo and redo, zoom and pan.
- **Files**: New, Open, Save, Save As for `.ecx` circuit files; asks before losing unsaved changes.
- **Autosave**: the circuit is saved about a second after each change and comes back at the next start.
- **Examples**: Blink, Counter, Common-Anode Counter, AVR Blink, 5x7 Matrix and Necklace from the Examples menu.
- **Export**: a PCB layout preview with routed traces, a KiCad netlist (`.net`) and a parts list (`.csv`).
- **Custom chips**: JSON files in the `chips` folder add new chip types.
- **Claude chat**: ask about the circuit, or ask it to build, change or invent parts (it can also change a placed part's values, such as making a 7-segment display common anode); one reply is one undo step, a Stop button ends it, and it asks before clearing a full board.
- **Model and usage**: choose Auto, Opus 5.5, Sonnet 5.5 (default) or Haiku 5.5; the $ button shows tokens and an estimated cost per request.
- **API key**: entered in Settings and encrypted by the system, or read from a shared `provider-keys.json` that other apps use too; a changed shared key waits until you click "Use the new key".

`FEATURES.md` has every detail and shortcut.

## Set up instructions

- To use the app: run the installer (`E101 Electronics Setup <version>.exe` on Windows, the dmg on macOS). On Windows it installs for the current user, without an administrator prompt.
- For the Claude chat: enter your Anthropic API key in Settings, or point Settings at a shared `provider-keys.json`. Everything else works without a key.
- To write sketches in the app: nothing to install; the first compile downloads arduino-cli by itself.
- To work on the code: Node and npm, then `npm install`.

## How to run it

- The installed app: start "E101 Electronics" from the Start menu or the Applications folder.
- Run from the code: `npm run electron:dev` (Vite on port 5174 plus Electron).
- Tests: `npm test` (Vitest: engine accuracy, AI tools, data safety, UI logic, in `test/` and `electron/`). Typecheck: `npm run type-check`, and `npx tsc -p tsconfig.electron.json --noEmit` for the Electron side.
- Build: `npm run build`. Installers: `npm run package:win` (NSIS) or `npm run package:mac` (dmg), into electron-builder's output folder.
- Release: conventional commits, then `npm run ship` (version, changelog, tag, build, push); run `npm run package:win` after it for the installer.
- For a test run that does not touch your real settings, set `E101_USER_DATA` to a scratch folder.

## Where its data lives

- The data folder: by default `OneDrive\Documents\e101` on Windows or `OneDrive/e101` on macOS when OneDrive is there, otherwise the app's own folder. It can be changed in Settings. It holds `circuits/` (your `.ecx` files), `chips/` (custom and Claude-made part types) and `autosave-<computer name>.ecx`, one per computer.
- The app's own folder (`%APPDATA%\e101-electronics` on Windows, the Electron user data folder): `e101-config.json` (the data folder path and settings, with the API key encrypted by the system, or the folder of the shared key file when that is the key's source), `e101-usage.json` (token use) and `tools/` (the downloaded arduino-cli and its AVR core).
- Files are written to a temporary file first and swapped in, with `.bak` copies; a damaged file is kept aside as `.corrupt-<date>`.
- The chat conversation is kept in memory only.
- In git: the code, tests, example sketches (`ino/`), an example chip. Not in git: `dist/`, `node_modules/`, installers.

## Limits and privacy

- The Claude chat sends your messages, and the circuit if Circuit context allows it, to the Anthropic API with your own API key, and that costs money. Context can be set to never.
- Compiling a sketch the first time downloads a pinned arduino-cli from Arduino's servers, checked against a known checksum, and then the AVR core. Without a network the sketch editor cannot compile; loading a `.hex` still works.
- A link clicked in the app opens in your browser only if it is an `https` address; the app window itself never leaves the app.
- Without OneDrive or with the data folder missing, the app says so and uses its own folder.
- If the system cannot encrypt, the API key is stored as plain text in the config file.
- The shared key file (`provider-keys.json`, optional) is plain text in a folder you choose; E101 only reads it, refuses a folder inside a git repository and never switches to a changed key without asking. The window only sees where the key comes from and its last four characters.
- A part with `passthrough` behaviour is drawn but not simulated.
- Only one copy of the app runs at a time.
- The installers are unsigned. The `.app` and installer builds were not checked here.

## Notes & Troubleshooting

- A 7-segment display stays dark: check its kind. Common cathode needs COM on − and segments driven high; common anode needs COM on + and segments pulled low through a resistor. "Why isn't it working?" names the fault.
- A counter chip such as the CD4026 drives segments high, so a common-anode display needs inverters in between: see the example "7-segment counter (common anode)".
- The Serial Monitor's input line is greyed out: the reason is shown beside it (the simulation is stopped, no program is loaded, or the ATmega328P has no power or is held in reset).
- Text sent to a sketch does nothing: the sketch has to read it with `Serial.read()`. The AVR Blink example does not read.
- Started from a VS Code terminal, the app exits at once, because VS Code sets `ELECTRON_RUN_AS_NODE`. Remove that variable first, or start the app from the Start menu.
- `npm run release` raises only the last number while the version is below 1.0. Use `npm run release:minor` for a release with new features.
