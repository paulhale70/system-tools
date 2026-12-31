import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { SECRET_NAMES, type SecretName, type SecretStatus } from '@shared/types';

/** The part of Electron's safeStorage this uses, so tests can replace it. */
export interface Keychain {
  available(): Promise<boolean>;
  encrypt(text: string): Promise<Buffer>;
  decrypt(data: Buffer): Promise<string>;
}

/**
 * API keys. Saved keys are encrypted with a key held by the operating system (Keychain, DPAPI or the desktop
 * keyring) and kept in their own file, outside the database, so no export or backup can contain one.
 * A `.env` file is a fallback for keys that are not saved.
 */
export class Secrets {
  private readonly saved = new Map<SecretName, string>();

  constructor(
    private readonly file: string,
    private readonly envFiles: string[],
    private readonly keychain: Keychain,
  ) {}

  async load(): Promise<void> {
    for (const [name, data] of Object.entries(this.readFile())) {
      if (!isSecretName(name)) continue;
      try {
        this.saved.set(name, await this.keychain.decrypt(Buffer.from(data, 'base64')));
      } catch {
        // Encrypted by another user or computer. Settings will show the key as missing.
      }
    }
  }

  /** Main process only. No IPC handler returns this. */
  get = (name: SecretName): string | undefined => this.saved.get(name) ?? this.env()[name];

  status(): SecretStatus {
    const env = this.env();
    const of = (n: SecretName) => (this.saved.has(n) ? 'keychain' : env[n] ? 'env' : 'missing');
    return Object.fromEntries(SECRET_NAMES.map((n) => [n, of(n)])) as SecretStatus;
  }

  available(): Promise<boolean> {
    return this.keychain.available();
  }

  async set(name: SecretName, value: string): Promise<void> {
    if (!(await this.keychain.available()))
      throw new Error('This computer has no keychain JobScout can use. Put the key in a .env file instead.');
    const data = (await this.keychain.encrypt(value)).toString('base64');
    this.writeFile({ ...this.readFile(), [name]: data });
    this.saved.set(name, value);
  }

  clear(name: SecretName): void {
    this.writeFile(Object.fromEntries(Object.entries(this.readFile()).filter(([n]) => n !== name)));
    this.saved.delete(name);
  }

  /** Copies keys from `.env` into the keychain. The file is the user's, so it is left alone. */
  async importEnv(): Promise<void> {
    for (const [name, value] of Object.entries(this.env()))
      if (isSecretName(name) && value) await this.set(name, value);
  }

  private env(): Partial<Record<SecretName, string>> {
    for (const file of this.envFiles) {
      if (!existsSync(file)) continue;
      const values = parseEnv(readFileSync(file, 'utf8'));
      return Object.fromEntries(
        SECRET_NAMES.flatMap((n) => (values[n]?.trim() ? [[n, values[n].trim()]] : [])),
      );
    }
    return {};
  }

  private readFile(): Record<string, string> {
    try {
      const data: unknown = JSON.parse(readFileSync(this.file, 'utf8'));
      if (typeof data !== 'object' || data === null) return {};
      return Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === 'string'));
    } catch {
      return {};
    }
  }

  private writeFile(data: Record<string, string>): void {
    const temp = `${this.file}.tmp`;
    writeFileSync(temp, JSON.stringify(data), { mode: 0o600 });
    renameSync(temp, this.file);
  }
}

const isSecretName = (name: string): name is SecretName => (SECRET_NAMES as readonly string[]).includes(name);
