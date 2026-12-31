// Generated access keys contain 192 bits of random entropy. Arbitrary human
// passwords are not accepted by provisioning; no reusable plaintext is stored.
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
export const randomSecret = (bytes = 24) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
export async function hash(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
export const passwordHash = (salt: string, password: string) => hash("portal-account-v1:"+salt+":"+password);
export function equalHash(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
export async function newCredential() {
  // 24 random bytes encoded as lowercase hexadecimal. This is an access key,
  // not a user-chosen password, so offline dictionary attacks are infeasible.
  const password = randomSecret();
  const salt = randomSecret(16);
  return { password, salt, password_hash: await passwordHash(salt,password) };
}
