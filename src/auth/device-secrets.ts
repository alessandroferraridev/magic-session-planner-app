import * as Crypto from 'expo-crypto';
import { secureStorage } from '@/storage/secure-storage';

const INSTALLATION_KEY = 'installation-id';
const REFRESH_KEY = 'refresh-token';

const toBase64Url = (base64: string) =>
  base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return toBase64Url(btoa(binary));
}

/** PKCE-style verifier (stays on the device) and its S256 challenge. */
export async function createCodeVerifier(): Promise<{ verifier: string; challenge: string }> {
  const verifier = bytesToBase64Url(Crypto.getRandomBytes(32));
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: Crypto.CryptoEncoding.BASE64,
  });
  return { verifier, challenge: toBase64Url(digest) };
}

/** Random per-install identifier, created once and kept in secure storage. */
export async function getInstallationId(): Promise<string> {
  const existing = await secureStorage.get(INSTALLATION_KEY);
  if (existing) return existing;
  const id = Crypto.randomUUID();
  await secureStorage.set(INSTALLATION_KEY, id);
  return id;
}

/** The refresh token lives only in device storage; access tokens only in memory. */
export const refreshTokenStore = {
  get: () => secureStorage.get(REFRESH_KEY),
  set: (token: string) => secureStorage.set(REFRESH_KEY, token),
  clear: () => secureStorage.remove(REFRESH_KEY),
};
