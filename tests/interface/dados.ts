import { nextVersion, profiles, sectionsFor, mayWrite, type Section, type Version } from "../../src/portal";
import { storeDate } from "../../src/rotina";

const select = document.querySelector<HTMLSelectElement>("#perfil")!;
const fail = document.querySelector<HTMLInputElement>("#falha")!;
const { year, month, iso } = storeDate();
const model = { year, month, id: "demo", title: "Simulação da loja", notes: "" };
const vacation = { id: "v", person: "Pessoa Exemplo", sector: "Setor A", startDate: iso, endDate: iso, returnDate: "", status: "Programado", notes: "" };
const birthday = { id: "b", person: "Pessoa Exemplo", sector: "Setor B", birthday: iso, message: "" };
const day = { id: "d", date: iso, title: "Almoço", items: ["Arroz", "Feijão"], notes: "", source: "manual" };
const data: Record<string, Version> = {
  vacations: { content: JSON.stringify([{ ...model, entries: [vacation] }]), revision: 0 },
  birthdays: { content: JSON.stringify([{ ...model, entries: [birthday] }]), revision: 0 },
  menus: { content: JSON.stringify([{ ...model, days: [day] }]), revision: 0 },
};
const current = () => profiles[Number(select.value)];
const uid = () => "ficticio-" + current().id;
const listeners = new Map<string, (v: Version) => void>();
const blank = { content: null, revision: 0 };
function keyOf(section: Section, user: string) {
  if (user !== uid() || !sectionsFor(current()).includes(section)) throw Error("Perfil sem permissão");
  return section === "note" ? "note-" + user : section;
}
export const isFirebaseAuthEnabled = true;
export function subscribeFirebaseAuth(callback: (u: { uid: string; email: string }) => void) {
  const view = () => callback({ uid: uid(), email: current().email });
  select.addEventListener("change", view);
  view();
  return () => select.removeEventListener("change", view);
}
export function subscribeSection(section: Section, user: string, callback: (v: Version) => void) {
  const key = keyOf(section, user);
  listeners.set(key, callback);
  callback(data[key] ?? blank);
  return () => { listeners.delete(key); };
}
export async function saveSection(section: Section, user: string, expected: Version, content: string) {
  const key = keyOf(section, user);
  if (!mayWrite(current(), section) || fail.checked) throw Error("Falha simulada. Nada foi alterado.");
  const next = nextVersion(expected, data[key] ?? blank, content);
  if (!next) return;
  data[key] = next;
  listeners.get(key)?.(next);
}
export async function signInFirebaseUser() { throw Error("Sem login na simulação."); }
export async function signOutFirebaseUser() { window.location.reload(); }
