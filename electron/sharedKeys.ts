import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AppConfig } from './config';
import { readApiKey, writeApiKey, type Cipher } from './secrets';

/**
 * The shared key file: one provider-keys.json that several apps of the suite
 * can read, so a key is replaced in one place instead of in every app. The
 * format is SynthForge's:
 *   { "anthropic": "sk-ant-…", "openai": "sk-…" }
 * one string per provider, lowercase names; entries this app doesn't know are
 * left alone (this module only reads). The user opts in and picks the folder;
 * E101 never searches for the file. A folder inside a git repository is
 * refused, so a key is never one `git add` away from being shared. Nothing
 * here returns more of a key than its last four characters, except
 * readSharedKey and activeKey, whose results stay in the main process.
 *
 * The rules (Lumen and Job Scout follow the same ones):
 * 1. The source is explicit: "app" (a key entered in E101, the default) or
 *    "file". With "app" the file is never read, so it can't override a key.
 * 2. Choosing "file" removes E101's own stored key and records the file key's
 *    fingerprint.
 * 3. When the file's key later differs from the confirmed fingerprint, chat
 *    waits until the user confirms the new key; nothing switches silently.
 * 4. Entering a key in E101 switches the source back to "app" at once.
 */

export const KEY_FILE = 'provider-keys.json';
export const PROVIDER = 'anthropic';
/** A file of keys is small, so anything bigger is the wrong file. */
const MOST = 64 * 1024;

export type KeySource = 'app' | 'file';
export type SharedKeyRead = { ok: true; key: string; file: string } | { ok: false; problem: string; file: string };
export type SharedKeyState =
  | { state: 'ok'; file: string; hint: string }
  /** `token` identifies the key shown (a truncated hash, not the key); confirming takes it back. */
  | { state: 'changed'; file: string; hint: string; token: string }
  | { state: 'problem'; file: string; problem: string };
export type Reader = (folder: string) => SharedKeyRead;

/** Where a path really points: links and junctions followed; the path itself when it doesn't exist. */
function realOf(p: string): string {
  try {
    return fs.realpathSync.native(path.resolve(p));
  } catch {
    return path.resolve(p);
  }
}

/** The repository a folder is in, if any: it, or a folder above it, has `.git`. Links are followed first. */
export function repoOf(dir: string): string | null {
  let d = realOf(dir);
  for (;;) {
    if (fs.existsSync(path.join(d, '.git'))) return d;
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
}

/** Why a folder can't hold the shared key file, or null when it can. */
export function folderProblem(folder: string): string | null {
  if (!folder || !path.isAbsolute(folder)) return 'Choose a full folder path.';
  const repo = repoOf(folder);
  if (repo) return `That folder is inside a git repository (${repo}). Keys are never kept where \`git add\` could share them; choose another folder.`;
  return null;
}

/** Read the Anthropic key from <folder>/provider-keys.json. Never throws. */
export function readSharedKey(folder: string, provider: string = PROVIDER): SharedKeyRead {
  const file = path.join(folder, KEY_FILE);
  const bad = folderProblem(folder);
  if (bad) return { ok: false, problem: bad, file };
  try {
    if (!fs.existsSync(file)) return { ok: false, problem: `There is no ${KEY_FILE} in that folder.`, file };
    // The file itself may be a link into a repository.
    const realRepo = repoOf(path.dirname(realOf(file)));
    if (realRepo) return { ok: false, problem: `${KEY_FILE} points into a git repository (${realRepo}). Keys are never kept where \`git add\` could share them; use a plain file in a private folder.`, file };
    if (fs.statSync(file).size > MOST) return { ok: false, problem: `${KEY_FILE} is too big to be a key file.`, file };
    const data: unknown = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return { ok: false, problem: `${KEY_FILE} is not a JSON object of keys.`, file };
    const value = (data as Record<string, unknown>)[provider];
    if (typeof value !== 'string' || !value.trim()) return { ok: false, problem: `${KEY_FILE} has no "${provider}" key.`, file };
    return { ok: true, key: value.trim(), file };
  } catch {
    return { ok: false, problem: `${KEY_FILE} could not be read as JSON.`, file };
  }
}

/** A stable, non-reversible id for a key, to notice when the file's key changes. */
export function fingerprint(key: string): string {
  return createHash('sha256').update(key.trim()).digest('hex').slice(0, 16);
}

/** What the UI may show of a key: its last four characters. */
export function keyHint(key: string): string {
  const k = key.trim();
  return k.length > 8 ? '…' + k.slice(-4) : '…';
}

/**
 * "file" only while no key of E101's own is stored: switching to the file removes it, so
 * both together mean an older version had a key typed into it. That key wins.
 */
export const sourceOf = (cfg: AppConfig): KeySource => (cfg.keySource === 'file' && !cfg.apiKeyEnc && !cfg.apiKey ? 'file' : 'app');

/** The shared file as the UI should see it; null while the source is "app". */
export function sharedKeyState(cfg: AppConfig, read: Reader = readSharedKey): SharedKeyState | null {
  if (sourceOf(cfg) !== 'file') return null;
  if (!cfg.keyFolder) return { state: 'problem', file: KEY_FILE, problem: 'No folder is chosen for the shared key file.' };
  const r = read(cfg.keyFolder);
  if (!r.ok) return { state: 'problem', file: r.file, problem: r.problem };
  const fp = fingerprint(r.key);
  if (fp === cfg.sharedKeySeen) return { state: 'ok', file: r.file, hint: keyHint(r.key) };
  return { state: 'changed', file: r.file, hint: keyHint(r.key), token: fp };
}

/** The key chat should use now, or why there is none. */
export function activeKey(cfg: AppConfig, cipher: Cipher, read: Reader = readSharedKey): { key: string } | { error: string } {
  if (sourceOf(cfg) === 'app') {
    const key = readApiKey(cfg, cipher);
    return key ? { key } : { error: 'No Anthropic API key is set. Add one in Settings.' };
  }
  if (!cfg.keyFolder) return { error: 'Choose the folder of the shared key file in Settings first.' };
  const r = read(cfg.keyFolder);
  if (!r.ok) return { error: `The shared key file can't be used: ${r.problem} Fix it, or enter a key in Settings.` };
  if (fingerprint(r.key) !== cfg.sharedKeySeen) return { error: `The key in the shared key file changed (now ${keyHint(r.key)}). Confirm it in Settings before E101 uses it.` };
  return { key: r.key };
}

/** Switch to the shared file in `folder`. Returns a problem, or null once switched. */
export function useSharedFile(cfg: AppConfig, folder: string, cipher: Cipher, read: Reader = readSharedKey): string | null {
  const r = read(folder);
  if (!r.ok) return r.problem;
  writeApiKey(cfg, undefined, cipher);
  cfg.keySource = 'file';
  cfg.keyFolder = folder;
  cfg.sharedKeySeen = fingerprint(r.key);
  return null;
}

/**
 * Remove E101's own key and stay on "app". After a rollback the config can hold an own key
 * next to an old source "file"; removing the key must not bring the file back silently.
 */
export function clearAppKey(cfg: AppConfig, cipher: Cipher): void {
  writeApiKey(cfg, undefined, cipher);
  useAppKey(cfg);
}

/** Switch back to a key entered in E101. The folder is kept so switching again is quick. */
export function useAppKey(cfg: AppConfig): void {
  cfg.keySource = 'app';
  delete cfg.sharedKeySeen;
}

/**
 * Confirm the key the user was shown (`token`, from the "changed" state). False when there
 * is no usable key, or when the file changed again since: the user then sees the newer key.
 */
export function acceptSharedKey(cfg: AppConfig, token: string, read: Reader = readSharedKey): boolean {
  if (sourceOf(cfg) !== 'file' || !cfg.keyFolder) return false;
  const r = read(cfg.keyFolder);
  if (!r.ok) return false;
  const fp = fingerprint(r.key);
  if (fp !== token) return false;
  cfg.sharedKeySeen = fp;
  return true;
}

/**
 * After the API rejected E101's own key: a hint when a shared key file, chosen
 * before, holds a different key. It only informs; the user switches in Settings.
 */
export function sharedKeyOffer(cfg: AppConfig, cipher: Cipher, read: Reader = readSharedKey): string | null {
  if (sourceOf(cfg) !== 'app' || !cfg.keyFolder) return null;
  const r = read(cfg.keyFolder);
  if (!r.ok) return null;
  const own = readApiKey(cfg, cipher);
  if (own && fingerprint(own) === fingerprint(r.key)) return null;
  return `The shared key file has a different key (${keyHint(r.key)}); to use it, choose "Use the shared key file" in Settings.`;
}

/** What the renderer may know about the key: never the key itself. */
export function publicKeyInfo(cfg: AppConfig, cipher: Cipher, read: Reader = readSharedKey) {
  const shared = sharedKeyState(cfg, read);
  const own = sourceOf(cfg) === 'app' ? readApiKey(cfg, cipher) : undefined;
  return {
    hasApiKey: shared ? shared.state !== 'problem' : !!own,
    keySource: sourceOf(cfg),
    keyFolder: cfg.keyFolder ?? null,
    keyHint: shared ? (shared.state === 'problem' ? null : shared.hint) : own ? keyHint(own) : null,
    sharedKey: shared,
  };
}
