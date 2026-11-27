import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { sanitizeConfig, type AppConfig } from './config';
import type { Cipher } from './secrets';
import {
  acceptSharedKey,
  activeKey,
  clearAppKey,
  fingerprint,
  folderProblem,
  keyHint,
  publicKeyInfo,
  readSharedKey,
  sharedKeyOffer,
  sharedKeyState,
  useAppKey,
  useSharedFile,
} from './sharedKeys';

// Made-up keys only; nothing here is a real credential.
const KEY_A = 'test-key-aaaaaaaaaaaaaaaaaaaa-1111';
const KEY_B = 'test-key-bbbbbbbbbbbbbbbbbbbb-2222';
const OWN = 'test-key-own-cccccccccccccccc-3333';

// A reversible stand-in for safeStorage.
const cipher: Cipher = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from('enc:' + s),
  decryptString: (b) => b.toString().replace(/^enc:/, ''),
};

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'e101-keys-'));
afterAll(() => fs.rmSync(scratch, { recursive: true, force: true }));
let n = 0;
function folderWith(content: string | null): string {
  const dir = path.join(scratch, 'f' + n++);
  fs.mkdirSync(dir, { recursive: true });
  if (content !== null) fs.writeFileSync(path.join(dir, 'provider-keys.json'), content, 'utf8');
  return dir;
}
const keys = (k: string) => JSON.stringify({ anthropic: k, openai: 'other-provider' });
const base = (): AppConfig => ({ dataFilePath: '/scratch/e101.json' });
const withOwnKey = (): AppConfig => ({ ...base(), apiKeyEnc: cipher.encryptString(OWN).toString('base64') });

describe('readSharedKey', () => {
  it('reads the anthropic entry and trims it', () => {
    const r = readSharedKey(folderWith(JSON.stringify({ anthropic: '  ' + KEY_A + '\n' })));
    expect(r.ok && r.key).toBe(KEY_A);
  });
  it('accepts a UTF-8 byte order mark', () => {
    const r = readSharedKey(folderWith('﻿' + keys(KEY_A)));
    expect(r.ok && r.key).toBe(KEY_A);
  });
  it.each([null, '{not json', JSON.stringify({ openai: 'x' }), JSON.stringify([KEY_A]), JSON.stringify({ anthropic: '' })])(
    'reports a problem for %s',
    (content) => {
      expect(readSharedKey(folderWith(content)).ok).toBe(false);
    },
  );
  it('refuses a file too big to be a key file', () => {
    expect(readSharedKey(folderWith(JSON.stringify({ anthropic: KEY_A, pad: 'x'.repeat(70 * 1024) }))).ok).toBe(false);
  });
  it('refuses a folder inside a git repository', () => {
    const repo = folderWith(null);
    fs.mkdirSync(path.join(repo, '.git'));
    const inner = path.join(repo, 'keys');
    fs.mkdirSync(inner);
    fs.writeFileSync(path.join(inner, 'provider-keys.json'), keys(KEY_A));
    expect(folderProblem(inner)).toMatch(/git repository/);
    expect(readSharedKey(inner).ok).toBe(false);
  });
  it('refuses a junction that points into a git repository', () => {
    const repo = folderWith(null);
    fs.mkdirSync(path.join(repo, '.git'));
    const inner = path.join(repo, 'keys');
    fs.mkdirSync(inner);
    fs.writeFileSync(path.join(inner, 'provider-keys.json'), keys(KEY_A));
    const link = path.join(folderWith(null), 'looks-private');
    fs.symlinkSync(inner, link, 'junction');
    expect(folderProblem(link)).toMatch(/git repository/);
    expect(readSharedKey(link).ok).toBe(false);
  });
  it('refuses a provider-keys.json that is itself a link into a git repository', (ctx) => {
    const repo = folderWith(null);
    fs.mkdirSync(path.join(repo, '.git'));
    fs.writeFileSync(path.join(repo, 'provider-keys.json'), keys(KEY_A));
    const plain = folderWith(null);
    try {
      fs.symlinkSync(path.join(repo, 'provider-keys.json'), path.join(plain, 'provider-keys.json'), 'file');
    } catch {
      ctx.skip(); // file symlinks need Developer Mode or admin on Windows
      return;
    }
    expect(readSharedKey(plain).ok).toBe(false);
  });
  it('refuses a relative folder', () => {
    expect(folderProblem('keys')).toBeTruthy();
  });
});

describe('hints and fingerprints', () => {
  it('shows only the last four characters', () => {
    expect(keyHint(KEY_A)).toBe('…1111');
    expect(keyHint('short')).toBe('…');
  });
  it("fingerprints are stable, differ per key and don't contain the key", () => {
    expect(fingerprint(KEY_A)).toBe(fingerprint(' ' + KEY_A));
    expect(fingerprint(KEY_A)).not.toBe(fingerprint(KEY_B));
    expect(KEY_A.includes(fingerprint(KEY_A))).toBe(false);
  });
});

describe('the key source', () => {
  it('defaults to the key entered in the app, and never reads the file then', () => {
    const cfg = { ...withOwnKey(), keyFolder: folderWith(keys(KEY_A)) };
    expect(activeKey(cfg, cipher)).toEqual({ key: OWN });
    expect(sharedKeyState(cfg)).toBeNull();
  });
  it("switching to the file removes the app's own key and uses the file's", () => {
    const cfg = withOwnKey();
    expect(useSharedFile(cfg, folderWith(keys(KEY_A)), cipher)).toBeNull();
    expect(cfg.apiKeyEnc).toBeUndefined();
    expect(cfg.keySource).toBe('file');
    expect(activeKey(cfg, cipher)).toEqual({ key: KEY_A });
    expect(sharedKeyState(cfg)?.state).toBe('ok');
  });
  it('also removes a legacy plaintext key', () => {
    const cfg: AppConfig = { ...base(), apiKey: OWN };
    useSharedFile(cfg, folderWith(keys(KEY_A)), cipher);
    expect(cfg.apiKey).toBeUndefined();
  });
  it('refuses to switch to a folder without a usable key, and changes nothing', () => {
    const cfg = withOwnKey();
    expect(useSharedFile(cfg, folderWith(null), cipher)).toBeTruthy();
    expect(cfg.keySource).toBeUndefined();
    expect(activeKey(cfg, cipher)).toEqual({ key: OWN });
  });
  it('a changed key in the file waits for confirmation', () => {
    const cfg = base();
    const dir = folderWith(keys(KEY_A));
    useSharedFile(cfg, dir, cipher);
    fs.writeFileSync(path.join(dir, 'provider-keys.json'), keys(KEY_B));
    const st = sharedKeyState(cfg);
    expect(st?.state).toBe('changed');
    expect(st?.state === 'changed' && st.hint).toBe('…2222');
    const a = activeKey(cfg, cipher);
    expect('error' in a && a.error).toMatch(/changed/);
    expect(acceptSharedKey(cfg, st?.state === 'changed' ? st.token : '')).toBe(true);
    expect(activeKey(cfg, cipher)).toEqual({ key: KEY_B });
  });
  it('confirms only the key that was shown: a second change since the banner is refused', () => {
    const cfg = base();
    const dir = folderWith(keys(KEY_A));
    useSharedFile(cfg, dir, cipher);
    fs.writeFileSync(path.join(dir, 'provider-keys.json'), keys(KEY_B));
    const shown = sharedKeyState(cfg);
    const token = shown?.state === 'changed' ? shown.token : '';
    expect(token).toBeTruthy();
    expect(KEY_B.includes(token)).toBe(false);
    fs.writeFileSync(path.join(dir, 'provider-keys.json'), keys(OWN));
    expect(acceptSharedKey(cfg, token)).toBe(false);
    expect(sharedKeyState(cfg)?.state).toBe('changed');
    expect('error' in activeKey(cfg, cipher)).toBe(true);
  });
  it("an own key next to source 'file' (typed into an older version) wins", () => {
    const cfg: AppConfig = { ...withOwnKey(), keySource: 'file', keyFolder: folderWith(keys(KEY_A)), sharedKeySeen: fingerprint(KEY_A) };
    expect(sharedKeyState(cfg)).toBeNull();
    expect(activeKey(cfg, cipher)).toEqual({ key: OWN });
  });
  it("removing the own key after a rollback stays on 'app' and never falls back to the file", () => {
    const cfg: AppConfig = { ...withOwnKey(), keySource: 'file', keyFolder: folderWith(keys(KEY_A)), sharedKeySeen: fingerprint(KEY_A) };
    clearAppKey(cfg, cipher);
    expect(cfg.keySource).toBe('app');
    expect(cfg.sharedKeySeen).toBeUndefined();
    expect(sharedKeyState(cfg)).toBeNull();
    expect('error' in activeKey(cfg, cipher)).toBe(true);
  });
  it("with source 'app' the file is never read", () => {
    const spy = vi.fn((folder: string) => readSharedKey(folder));
    const cfg = { ...withOwnKey(), keyFolder: folderWith(keys(KEY_A)) };
    activeKey(cfg, cipher, spy);
    sharedKeyState(cfg, spy);
    publicKeyInfo(cfg, cipher, spy);
    expect(spy).not.toHaveBeenCalled();
  });
  it('a file that disappears stops chat with a clear reason', () => {
    const cfg = base();
    const dir = folderWith(keys(KEY_A));
    useSharedFile(cfg, dir, cipher);
    fs.rmSync(path.join(dir, 'provider-keys.json'));
    expect(sharedKeyState(cfg)?.state).toBe('problem');
    expect('error' in activeKey(cfg, cipher)).toBe(true);
    expect(acceptSharedKey(cfg, fingerprint(KEY_A))).toBe(false);
  });
  it('switching back to the app keeps the folder but forgets the confirmation', () => {
    const cfg = base();
    const dir = folderWith(keys(KEY_A));
    useSharedFile(cfg, dir, cipher);
    useAppKey(cfg);
    expect(cfg.keySource).toBe('app');
    expect(cfg.keyFolder).toBe(dir);
    expect(cfg.sharedKeySeen).toBeUndefined();
    expect('error' in activeKey(cfg, cipher)).toBe(true);
  });
});

describe('sharedKeyOffer after a rejected key', () => {
  it('mentions a different key in a folder chosen before', () => {
    expect(sharedKeyOffer({ ...withOwnKey(), keyFolder: folderWith(keys(KEY_A)) }, cipher)).toMatch(/…1111/);
  });
  it('says nothing when the file holds the same key, there is no folder, or the source is the file', () => {
    expect(sharedKeyOffer({ ...withOwnKey(), keyFolder: folderWith(keys(OWN)) }, cipher)).toBeNull();
    expect(sharedKeyOffer(withOwnKey(), cipher)).toBeNull();
    const file = base();
    useSharedFile(file, folderWith(keys(KEY_A)), cipher);
    expect(sharedKeyOffer(file, cipher)).toBeNull();
  });
});

describe('what the renderer sees', () => {
  it('never the key: the source and the last four characters', () => {
    const own = publicKeyInfo(withOwnKey(), cipher);
    expect(own).toMatchObject({ hasApiKey: true, keySource: 'app', keyHint: '…3333', sharedKey: null });
    const file = base();
    useSharedFile(file, folderWith(keys(KEY_A)), cipher);
    const info = publicKeyInfo(file, cipher);
    expect(info).toMatchObject({ hasApiKey: true, keySource: 'file', keyHint: '…1111' });
    expect(JSON.stringify(info)).not.toContain(KEY_A);
    expect(JSON.stringify(own)).not.toContain(OWN);
  });
});

describe('the config keeps the key source', () => {
  it('reads keySource, keyFolder and sharedKeySeen, and drops wrong values', () => {
    const { config } = sanitizeConfig({ dataFilePath: '/d.json', keySource: 'file', keyFolder: '/keys', sharedKeySeen: 'abc' }, base());
    expect(config).toMatchObject({ keySource: 'file', keyFolder: '/keys', sharedKeySeen: 'abc' });
    const bad = sanitizeConfig({ dataFilePath: '/d.json', keySource: 'cloud', keyFolder: 3, sharedKeySeen: '' }, base()).config;
    expect(bad.keySource).toBeUndefined();
    expect(bad.keyFolder).toBeUndefined();
    expect(bad.sharedKeySeen).toBeUndefined();
  });
});
