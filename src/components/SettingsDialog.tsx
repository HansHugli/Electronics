import { useState, useEffect, useCallback } from 'react';
import Modal from './Modal';

interface SettingsDialogProps {
  onClose: () => void;
}

/** Tells the chat panel to read the key state again after a change here. */
export const KEY_CHANGED_EVENT = 'e101-key-changed';
const keyChanged = () => window.dispatchEvent(new Event(KEY_CHANGED_EVENT));

export default function SettingsDialog({ onClose }: SettingsDialogProps) {
  const [dataPath, setDataPath] = useState('');
  const [cfg, setCfg] = useState<AppConfigSafe | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!window.electronApi?.getConfig) return;
    const config = await window.electronApi.getConfig();
    setDataPath(config.dataFilePath);
    setCfg(config);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (window.electronApi?.getConfig) {
      void reload();
    } else {
      setDataPath('Browser mode — files download to your default folder');
      setLoading(false);
    }
  }, [reload]);

  // The chat panel can confirm a changed shared key too, and the file can change
  // outside E101: read the state again after either, while this dialog is open.
  useEffect(() => {
    if (!window.electronApi?.getConfig) return;
    const again = () => void reload();
    window.addEventListener(KEY_CHANGED_EVENT, again);
    window.addEventListener('focus', again);
    return () => {
      window.removeEventListener(KEY_CHANGED_EVENT, again);
      window.removeEventListener('focus', again);
    };
  }, [reload]);

  /** Run a key action, then read the state again and tell the chat panel. */
  const keyAction = async (fn: () => Promise<string | null | void>) => {
    setKeyError(null);
    try {
      const problem = await fn();
      if (problem) setKeyError(problem);
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : String(err));
    }
    await reload();
    keyChanged();
  };

  const handleSaveKey = async () => {
    if (!window.electronApi?.chatSetApiKey) return;
    const trimmed = apiKeyInput.trim();
    if (!trimmed) return;
    setSavingKey(true);
    await keyAction(async () => {
      await window.electronApi!.chatSetApiKey(trimmed);
      setApiKeyInput('');
    });
    setSavingKey(false);
  };

  const api = window.electronApi;
  const hasApiKey = !!cfg?.hasApiKey;
  const shared = cfg?.sharedKey ?? null;
  const useFile = () => keyAction(async () => (await api!.keyUseFile()).problem);

  return (
    <Modal title="Settings" className="settings-modal-wide" onClose={onClose}>

        <div className="settings-section">
          <label className="settings-label">Data File Location</label>
          {loading ? (
            <span className="settings-path">Loading...</span>
          ) : (
            <span className="settings-path">{dataPath}</span>
          )}
          <p className="settings-hint">
            Circuits are saved as .ecx files. Use Save/Open to choose specific locations.
          </p>
        </div>

        <div className="settings-section">
          <label className="settings-label" htmlFor="api-key-input">Anthropic API Key</label>
          {cfg?.keySource === 'file' ? (
            <>
              <div className="settings-row">
                <span className="settings-path settings-key-status">
                  {shared?.state === 'ok' && `✓ From the shared key file (${shared.hint})`}
                  {shared?.state === 'changed' && `The shared key changed to ${shared.hint}: not confirmed yet`}
                  {shared?.state === 'problem' && "The shared key file can't be used"}
                </span>
              </div>
              <p className="settings-hint">{shared?.file}</p>
              {shared?.state === 'problem' && <p className="settings-hint" style={{ color: '#f87171' }}>{shared.problem}</p>}
              {shared?.state === 'changed' && (
                <p className="settings-hint">
                  The key in the file is different from the one you confirmed. E101 waits for you before using a new key, so a key can't be swapped behind your back.
                </p>
              )}
              <div className="settings-row">
                {shared?.state === 'changed' && (
                  <button type="button" className="modal-btn small primary" onClick={() => keyAction(() => api!.keyAcceptShared(shared.token).then(() => null))}>
                    Use the new key
                  </button>
                )}
                <button type="button" className="modal-btn small" onClick={useFile}>Choose another folder…</button>
                <button type="button" className="modal-btn small" onClick={() => keyAction(() => api!.keyUseApp().then(() => null))}>
                  Enter a key in E101 instead
                </button>
              </div>
              {keyError && <p className="settings-hint" style={{ color: '#f87171' }}>{keyError}</p>}
              <p className="settings-hint">
                To replace the key, edit the "anthropic" entry of provider-keys.json; every app that uses the file picks it up after you confirm it.
              </p>
            </>
          ) : (
            <>
              {hasApiKey ? (
                <div className="settings-row">
                  <span className="settings-path settings-key-status">✓ Key configured ({cfg?.keyHint})</span>
                  <button type="button" className="modal-btn small danger" onClick={() => keyAction(() => api!.chatClearApiKey().then(() => null))}>
                    Clear
                  </button>
                </div>
              ) : (
                <div className="settings-row-input">
                  <input
                    id="api-key-input"
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="sk-ant-..."
                    className="settings-input"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveKey();
                    }}
                  />
                  <button
                    type="button"
                    className="modal-btn small primary"
                    onClick={handleSaveKey}
                    disabled={!apiKeyInput.trim() || savingKey}
                  >
                    {savingKey ? 'Saving...' : 'Save'}
                  </button>
                </div>
              )}
              {keyError && <p className="settings-hint" style={{ color: '#f87171' }}>{keyError}</p>}
              <p className="settings-hint">
                Powers the in-app Claude chat. Get one at console.anthropic.com.{' '}
                {cfg?.keyStorage === 'plaintext'
                  ? 'This system has no secure key storage, so the key is kept unencrypted in your settings file.'
                  : 'The key is encrypted with your system account and never leaves this computer except to call Anthropic.'}
              </p>
              {api?.keyUseFile && (
                <>
                  <div className="settings-row">
                    <button type="button" className="modal-btn small" onClick={useFile}>Use the shared key file…</button>
                  </div>
                  <p className="settings-hint">
                    For several apps on this computer: pick the folder holding provider-keys.json (the file SynthForge writes), and E101 reads its
                    "anthropic" key instead. The key stored in E101 is then removed. The file is plain text, so keep it in a private folder; folders
                    inside a git repository are refused.
                  </p>
                </>
              )}
            </>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="modal-btn" onClick={onClose}>
            Close
          </button>
        </div>
    </Modal>
  );
}
