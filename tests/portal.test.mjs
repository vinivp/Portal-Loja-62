import test from "node:test";
import assert from "node:assert/strict";
import { editStillCurrent, getLoginErrorMessage, profileFor, profiles, sectionsFor, mayWrite, storagePath, decodeSection, encodeSection, nextVersion, readVersion, mergeDays } from "../src/portal.ts";
import { blankDraft, draftKey, addOrEdit, hasPendingOrder, maskCurrency, pastedPrice, orderConditions, parseDraft } from "../src/poster.ts";
import { parseMenuPdfLayouts, buildPdfTextLayouts } from "../src/menuPdf.ts";

const day = (d, source = "pdf", ...items) => ({
  id: "d" + d, date: "2026-12-" + d, source, items, title: "Dia " + d, notes: "",
});
const month = { id: "m", year: 2026, month: 11, title: "", notes: "" };

test("bloqueios do Firebase não indicam troca de senha nem expõem a mensagem interna", () => {
  for (const code of ["auth/permission-denied-on-the-service.", "auth/app-not-authorized", "auth/invalid-api-key", "auth/operation-not-allowed"]) {
    const msg = getLoginErrorMessage({ code, message: "detalhe privado" });
    assert.match(msg, /configuração do Firebase/);
    assert.doesNotMatch(msg, /senha|detalhe privado/);
  }
  for (const error of [null, new Error("detalhe privado"), { code: "auth/internal-error" }]) {
    assert.doesNotMatch(getLoginErrorMessage(error), /senha|detalhe privado/);
  }
});

test("login preserva privacidade e distingue credenciais, rede, bloqueio e excesso de tentativas", () => {
  const msg = getLoginErrorMessage({ code: "auth/invalid-credential" });
  assert.match(msg, /e-mail e a senha/);
  assert.equal(msg, getLoginErrorMessage({ code: "auth/user-not-found" }));
  assert.equal(msg, getLoginErrorMessage({ code: "auth/wrong-password" }));
  assert.match(getLoginErrorMessage(new Error("Firebase (auth/network-request-failed).")), /conexão/);
  assert.match(getLoginErrorMessage({ code: "auth/too-many-requests" }), /Aguarde/);
  assert.match(getLoginErrorMessage({ code: "auth/user-disabled" }), /desativado/);
});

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

test("documentos novos e registros originais começam na revisão 0", () => {
  assert.deepEqual(readVersion(), { content: null, revision: 0 });
  assert.deepEqual(readVersion({ content: "a" }), { content: "a", revision: 0 });
  for (const revision of [-1, 0.5, "1", null]) assert.throws(() => readVersion({ content: "", revision }));
  assert.throws(() => readVersion({ revision: 1 }));
});

test("gravação avança uma revisão, detecta conflitos e evita duplicatas", () => {
  const first = readVersion();
  const a = nextVersion(first, first, "a");
  assert.deepEqual(a, { content: "a", revision: 1 });
  const b = nextVersion(a, a, "b");
  assert.deepEqual(b, { content: "b", revision: 2 });
  assert.equal(nextVersion(a, b, "b"), null);
  assert.throws(() => nextVersion(first, b, "c"));
  assert.throws(() => nextVersion(a, b, "c"));
  assert.throws(() => nextVersion(a, nextVersion(b, b, "a"), "c"));
  assert.throws(() => nextVersion(a, { ...a, content: "outra" }, "c"));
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

test("o formulário detecta se outra pessoa alterou ou removeu o registro aberto", () => {
  const original = day(10, "manual", "Arroz");
  const other = day(11, "pdf", "Feijão");
  assert.equal(editStillCurrent(null, []), true);
  assert.equal(editStillCurrent(original, [other, structuredClone(original)]), true);
  assert.equal(editStillCurrent(original, [other]), false);
  assert.equal(editStillCurrent(original, [{ ...original, items: ["Salada"] }]), false);
});

test("colar preços em reais preserva as casas decimais e rejeita entradas ambíguas", () => {
  for (const [given, expected] of [
    ["R$ 12,9", "12,90"], ["12", "12,00"], ["15.50", "15,50"], ["1.500", "1.500,00"],
    ["R$ 1.234,56", "1.234,56"], [" 0,05 ", "0,05"],
  ]) assert.equal(pastedPrice(given), expected);
  for (const invalid of ["", "-2,00", "3x 2,99", "1,234", "1.2.3", "2,99 e 5", "1234567890", "1.234.567.890,00"])
    assert.equal(pastedPrice(invalid), null);
});

test("um item parcial ou em edição impede exportação incompleta", () => {
  const d = blankDraft();
  Object.assign(d.form, { size: "A3", offer: true });
  assert.equal(hasPendingOrder(d), false);
  for (const field of ["price", "dePrice", "savePrice", "cardPrice", "packRule", "code"])
    assert.equal(hasPendingOrder({ ...d, form: { ...d.form, [field]: "1" } }), true);
  assert.equal(hasPendingOrder({ ...d, editing: "item" }), true);
  const complete = addOrEdit({ ...d, form: { ...d.form, price: "5,00", code: "002" } }, "item");
  assert.equal(hasPendingOrder(complete), false);
  assert.throws(() => parseDraft(JSON.stringify({ ...complete, orders: [...complete.orders, ...complete.orders] })));
});
