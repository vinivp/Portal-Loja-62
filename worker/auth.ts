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

// Versioned server-side verifier. V2 proofs are stretched using PBKDF2 in the
// browser to fit the Worker CPU budget. A separate random server salt protects
// the stored verifier; neither plaintext nor a reusable proof is persisted.
const v2Pattern=/^p2:([a-f0-9]{32}):([a-f0-9]{64})$/;
export function passwordParameters(stored?: string): {scheme:"legacy"} | {scheme:"pbkdf2-v2";salt:string} {
  const p=v2Pattern.exec(stored||"");
  return p?{scheme:"pbkdf2-v2",salt:p[1]}:{scheme:"legacy"};
}
export async function verifyPassword(account:{salt:string;password_hash:string}, password:string, scheme:unknown) {
  const p=v2Pattern.exec(account.password_hash);
  if(p) {
    if(scheme!=="pbkdf2-v2"||!/^[a-f0-9]{64}$/.test(password))return false;
    const verified=await hash("portal-account-v2:"+account.salt+":"+p[1]+":"+password);
    return equalHash(p[2],verified);
  }
  if(scheme!==undefined&&scheme!=="legacy")return false;
  return equalHash(account.password_hash,await passwordHash(account.salt,password));
}
export async function credentialFromProof(clientSalt:string,proof:string) {
  if(!/^[a-f0-9]{32}$/.test(clientSalt)||!/^[a-f0-9]{64}$/.test(proof))throw Error("invalid credential");
  const salt=randomSecret(16);
  return {salt,password_hash:"p2:"+clientSalt+":"+await hash("portal-account-v2:"+salt+":"+clientSalt+":"+proof)};
}
