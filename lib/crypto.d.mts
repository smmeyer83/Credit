export function encryptString(plaintext: string, passphrase: string): Promise<{
  v: number;
  kdf: string;
  iterations: number;
  cipher: string;
  salt: string;
  iv: string;
  ct: string;
}>;
export function decryptString(envelope: unknown, passphrase: string): Promise<string>;
