// Password stretching runs in the browser (600,000 PBKDF2 iterations).
// The proof is a password-equivalent secret; send only over HTTPS.
export type PasswordParameters = { scheme: "legacy" } | { scheme: "pbkdf2-v2"; salt: string };
export type PasswordProof = { scheme: "legacy" | "pbkdf2-v2"; password: string };
export const recommendedPasswordLength = 15;
const hex = (bytes: Uint8Array) => Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
export function generatePassword() {
  const alphabet="23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const chars=Array.from(crypto.getRandomValues(new Uint8Array(20)), n=>alphabet[n&31]).join("");
  return chars.match(/.{1,5}/g)!.join("-");
}
export const newPasswordSalt = () => hex(crypto.getRandomValues(new Uint8Array(16)));
export async function makePasswordProof(password: string, params: PasswordParameters): Promise<PasswordProof> {
  if (params.scheme === "legacy") return {scheme:"legacy",password:password.trim()};
  if (!/^[a-f0-9]{32}$/.test(params.salt)) throw Error("Parâmetros de acesso inválidos.");
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password.trim()),"PBKDF2",false,["deriveBits"]);
  const result=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode("portal-cartazista-v2:"+params.salt),iterations:600000,hash:"SHA-256"},key,256);
  return {scheme:"pbkdf2-v2",password:hex(new Uint8Array(result))};
}
