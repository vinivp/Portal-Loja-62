import test from "node:test";
import assert from "node:assert/strict";
import { profileFor, profiles, sectionsFor, mayWrite, storagePath, decodeSection, encodeSection, checkVersion, mergeDays } from "../src/portal.ts";
import { blankDraft, draftKey, addOrEdit, maskCurrency, orderConditions, parseDraft } from "../src/poster.ts";
import { parseMenuPdfLayouts, buildPdfTextLayouts } from "../src/menuPdf.ts";

const day = (d, source = "pdf", ...items) => ({
  id: "d" + d, date: "2026-12-" + d, source, items, title: "Dia " + d, notes: "",
});
const month = { id: "m", year: 2026, month: 11, title: "", notes: "" };

test("perfis gerais têm permissões fixas e nenhum campo de senha", () => {
  assert.equal(profileFor("inexistente@example.invalid"), undefined);
  assert.equal(profiles.length, 4);
  for (const p of profiles) {
    assert.equal(profileFor(" " + p.email.toUpperCase() + " "), p);
    assert.ok(!("password" in p));
    const admin = ["Desenvolvedor", "Gerência"].includes(p.roleName);
    assert.equal(sectionsFor(p).includes("users"), admin);
    for (const key of ["users", "menus", "birthdays", "vacations"]) assert.equal(mayWrite(p, key), admin);
    assert.ok(mayWrite(p, "note"));
  }
});

test("cadastro administrativo não cria um login", () => {
  const internal = { ...profiles[0], id: "interno", loginEnabled: false, email: "teste@example.invalid" };
  const raw = encodeSection("users", [...profiles, internal]);
  assert.deepEqual(JSON.parse(raw), [internal]);
  assert.deepEqual(decodeSection("users", raw), [...profiles, internal]);
  assert.throws(() => decodeSection("users", JSON.stringify([{ ...internal, loginEnabled: true }])));
  assert.throws(() => decodeSection("users", JSON.stringify([{ ...internal, password: "" }])));
  assert.throws(() => decodeSection("users", JSON.stringify([{ ...internal, email: profiles[0].email }])));
});

test("anotações são isoladas por UID e preservam acentos e quebras de linha", () => {
  assert.deepEqual(storagePath("note", "a"), ["loja62Notas", "a"]);
  assert.notDeepEqual(storagePath("note", "a"), storagePath("note", "b"));
  assert.deepEqual(storagePath("birthdays", "b"), ["loja62Painel", "birthdays"]);
  assert.equal(decodeSection("note", null), "");
  const text = "  Café\nPão de queijo\n";
  assert.equal(decodeSection("note", encodeSection("note", text)), text);
  assert.throws(() => encodeSection("note", "a".repeat(30001)));
});

test("seção ausente ou corrompida nunca dispara uma inicialização com dados de exemplo", () => {
  for (const name of ["menus", "vacations", "birthdays"]) {
    assert.throws(() => decodeSection(name, null));
    assert.throws(() => decodeSection(name, "{}"));
    assert.throws(() => decodeSection(name, "["));
    assert.deepEqual(decodeSection(name, "[]"), []);
  }
  assert.deepEqual(decodeSection("users", null), profiles);
});

test("validação dos quadros, datas, tamanho e campos", () => {
  const birthday = { id: "1", person: "Exemplo", sector: "", birthday: "2000-02-29", message: "" };
  const vacation = { id: "2", person: "Exemplo", sector: "", startDate: "2026-12-01", endDate: "2026-12-10", returnDate: "2026-12-11", status: "Programado", notes: "" };
  for (const [key, board] of Object.entries({
    menus: { ...month, days: [day(10, "manual", "Feijão")] },
    vacations: { ...month, entries: [vacation] },
    birthdays: { ...month, entries: [birthday] },
  })) {
    assert.deepEqual(decodeSection(key, encodeSection(key, [board])), [board]);
    assert.throws(() => encodeSection(key, [board, board]));
    assert.throws(() => encodeSection(key, [{ ...board, month: 12 }]));
    assert.throws(() => encodeSection(key, [{ ...board, extra: true }]));
  }
  assert.throws(() => encodeSection("birthdays", [{ ...month, entries: [{ ...birthday, birthday: "2026-02-29" }] }]));
  assert.throws(() => encodeSection("menus", [{ ...month, days: [day(12, "pdf", "a".repeat(501))] }]));
});

test("gravação detecta conflitos e aceita repetição idempotente", () => {
  assert.equal(checkVersion(null, null, "novo"), true);
  assert.equal(checkVersion("a", "a", "b"), true);
  assert.equal(checkVersion("a", "b", "b"), false);
  assert.throws(() => checkVersion(null, "b", "c"));
  assert.throws(() => checkVersion("a", "b", "c"));
});

test("PDF parcial preserva edições manuais, dias ausentes e dias mais completos", () => {
  const old = [day(10, "manual", "Fruta"), day(11, "pdf", "Pão", "Leite"), day(12, "pdf", "Arroz"), day(13, "pdf", "Café")];
  const result = mergeDays(old, [day(10, "pdf", "Ovo"), day(11, "pdf", "Suco"), { ...day(12, "pdf", "Peixe"), id: "novo" }, day(14, "pdf", "Massa")]);
  assert.deepEqual(result.days, [old[0], old[1], day(12, "pdf", "Peixe"), old[3], day(14, "pdf", "Massa")]);
  assert.equal(result.skipped, 2);
  assert.equal(result.replaced, 1);
  assert.equal(result.imported, 2);
  assert.deepEqual(mergeDays(old, []).days, old);
});

test("leitura do PDF não adiciona o conteúdo de uma data inválida ao dia anterior", () => {
  const layouts = buildPdfTextLayouts(["10/12/2026", "ARROZ BCO", "31/02/2026", "INVÁLIDO", "Dia 12: CAFÉ"].map(str => ({ str, hasEOL: true })));
  const result = parseMenuPdfLayouts(layouts, 2026, 11);
  assert.deepEqual(result.days.map(d => [d.date, d.items]), [["2026-12-10", ["Arroz branco"]], ["2026-12-12", ["Café"]]]);
  assert.equal(parseMenuPdfLayouts([["sem datas"]], 2026, 11), null);
});

test("pedido mantém zeros do código, preços brasileiros e condições do PDF", () => {
  assert.equal(maskCurrency("R$ 12.345,67"), "12.345,67");
  assert.equal(maskCurrency("5"), "0,05");
  const d = blankDraft();
  assert.equal(addOrEdit(d, "x"), d);
  Object.assign(d.form, { code: "00025", price: "0,00", savePrice: "3,49", packRule: "Leve 3", offer: true });
  assert.equal(addOrEdit(d, "x"), d);
  d.form.price = "4,99";
  const saved = addOrEdit(d, "x");
  assert.equal(saved.orders[0].code, "00025");
  assert.deepEqual(orderConditions(saved.orders[0]), ["OFERTA", "Saveganhe: R$ 3,49", "Pack: Leve 3"]);
});

test("edição de rascunho não duplica itens e continua após recarregar", () => {
  const d = blankDraft();
  Object.assign(d.form, { code: "1", price: "1,00" });
  const initial = addOrEdit(d, "a");
  const editing = { ...initial, form: { ...d.form, price: "1,99" }, editing: "a" };
  const restored = parseDraft(JSON.stringify(editing));
  assert.deepEqual(restored, editing);
  assert.deepEqual(addOrEdit(restored, "b").orders, [{ ...editing.form, id: "a" }]);
  assert.notEqual(draftKey("a"), draftKey("b"));
  assert.throws(() => parseDraft("{}"));
  assert.throws(() => parseDraft(JSON.stringify({ ...editing, editing: "b" })));
});
