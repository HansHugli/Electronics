import { useRef, useEffect, useState, FormEvent } from 'react';
import { PlacedComponent } from '../types';
import {
  receivers,
  chooseReceiver,
  sendStatus,
  baudLine,
  textToSend,
  LINE_ENDINGS,
  NOT_SENT_MESSAGE,
} from './serialMonitorLogic';
import type { ControllerInfo, LineEnding } from './serialMonitorLogic';

interface SerialMonitorProps {
  components: PlacedComponent[];
  visible: boolean;
  onToggle: () => void;
  simRunning: boolean;
  /** Each ATmega328P with its run state and sketch baud rate (used by the send UI). */
  controllers: ControllerInfo[];
  /** Send text to the RX of the ATmega328P with this id; false when it can't receive. */
  onSend: (componentId: string, text: string) => boolean;
}

export default function SerialMonitor({ components, visible, onToggle, simRunning, controllers, onSend }: SerialMonitorProps) {
  const outputRef = useRef<HTMLPreElement>(null);
  const [text, setText] = useState('');
  const [ending, setEnding] = useState<LineEnding>('newline');
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [notSent, setNotSent] = useState(false);

  // Find all ATmega328 components with serial output
  const serialOutputs: { id: string; label: string; text: string }[] = [];
  for (const comp of components) {
    if (comp.type === 'atmega328' && comp.state?.serialOutput) {
      const out = String(comp.state.serialOutput);
      if (out.length > 0) {
        serialOutputs.push({
          id: comp.id,
          label: comp.id,
          text: out,
        });
      }
    }
  }

  const list = receivers(components);
  const receiverId = chooseReceiver(list, chosenId);
  const status = sendStatus(components, simRunning, receiverId);
  const chosenComp = components.find((c) => c.id === receiverId);
  const baud = baudLine(chosenComp, simRunning);
  const labelFor = (id: string, fallback: string) => controllers.find((c) => c.id === id)?.label ?? fallback;

  // Auto-scroll to bottom
  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [serialOutputs.map((s) => s.text.length).join(',')]);

  if (!visible) {
    return (
      <div className="serial-toggle-bar">
        <button type="button" className="scope-toggle-btn" onClick={onToggle} title="Show serial monitor">
          Serial
        </button>
      </div>
    );
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!status.canSend || receiverId === null) return;
    const payload = textToSend(text, ending);
    if (payload === null) return;
    if (onSend(receiverId, payload)) {
      setText('');
      setNotSent(false);
    } else {
      setNotSent(true);
    }
  };

  return (
    <div className="serial-panel">
      <div className="serial-header">
        <span className="scope-title">Serial Monitor</span>
        <span className="serial-hint">9600 baud</span>
        {!simRunning && <span className="serial-hint">Simulation paused</span>}
        <button type="button" className="scope-close-btn" onClick={onToggle} aria-label="Close the serial monitor" title="Close the serial monitor">×</button>
      </div>
      {baud !== null && (
        <div className="serial-baud" role="status">{baud}</div>
      )}
      <pre ref={outputRef} className="serial-output">
        {serialOutputs.length === 0 ? (
          <span className="serial-empty">
            {simRunning
              ? 'No serial output yet. Use Serial.begin() and Serial.print() in your sketch.'
              : 'Run the simulation to see serial output.'}
          </span>
        ) : (
          serialOutputs.map((s) => (
            <span key={s.id}>{s.text}</span>
          ))
        )}
      </pre>
      {list.length > 1 && (
        <div className="serial-row">
          <span className="serial-label" id="serial-send-to-label">Send to</span>
          <div className="serial-choice" role="radiogroup" aria-labelledby="serial-send-to-label">
            {list.map((r) => (
              <button
                key={r.id}
                type="button"
                role="radio"
                aria-checked={r.id === receiverId}
                className={`serial-choice-btn${r.id === receiverId ? ' chosen' : ''}`}
                onClick={() => { setChosenId(r.id); setNotSent(false); }}
              >
                {labelFor(r.id, r.label)}
              </button>
            ))}
          </div>
        </div>
      )}
      <form className="serial-row serial-input-row" onSubmit={handleSubmit}>
        <input
          type="text"
          className="serial-input"
          aria-label="Text to send"
          placeholder="Type text for Serial.read()"
          value={text}
          disabled={!status.canSend}
          onChange={(e) => { setText(e.target.value); setNotSent(false); }}
        />
        <span className="serial-label" id="serial-ending-label">Line ending</span>
        <div className="serial-choice" role="radiogroup" aria-labelledby="serial-ending-label">
          {LINE_ENDINGS.map((le) => (
            <button
              key={le.value}
              type="button"
              role="radio"
              aria-checked={le.value === ending}
              className={`serial-choice-btn${le.value === ending ? ' chosen' : ''}`}
              onClick={() => setEnding(le.value)}
            >
              {le.label}
            </button>
          ))}
        </div>
        <button type="submit" className="serial-send-btn" disabled={!status.canSend}>
          Send
        </button>
      </form>
      {!status.canSend && (
        <div className="serial-reason" role="status">{status.reason}</div>
      )}
      {status.canSend && notSent && (
        <div className="serial-reason" role="status">{NOT_SENT_MESSAGE}</div>
      )}
    </div>
  );
}
