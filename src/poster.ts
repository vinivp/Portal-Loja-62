export type PosterOrder = {
  id: string;
  code: string;
  price: string;
  size: string;
  offer: boolean;
  dePrice: string;
  savePrice: string;
  cardPrice: string;
  packRule: string;
};

export const sizes = ["A6", "A5", "A4", "A3", "Faixa", "Faixa Reduzida", "P.A.S.", "P.A.S.H."];
export const emptyOrder: Omit<PosterOrder, "id"> = {
  code: "", price: "", size: "A4", offer: false, dePrice: "", savePrice: "", cardPrice: "", packRule: "",
};
export type Draft = { orders: PosterOrder[]; form: typeof emptyOrder; editing: string | null };
export function draftKey(uid: string) {
  return "loja62:pedido:v1:" + uid;
}
export function blankDraft(): Draft {
  return { orders: [], form: { ...emptyOrder }, editing: null };
}

function isItem(value: unknown): value is typeof emptyOrder {
  if (!value || typeof value !== "object") return false;
  const item = value as typeof emptyOrder;
  return Object.keys(emptyOrder).every(key => typeof item[key as keyof typeof item] === typeof emptyOrder[key as keyof typeof item])
    && sizes.includes(item.size) && /^\d{0,25}$/.test(item.code)
    && [item.price, item.dePrice, item.savePrice, item.cardPrice].every(p => !p || /^\d{1,3}(\.\d{3})*,\d{2}$/.test(p))
    && item.packRule.length <= 300;
}

export function parseDraft(raw: string | null): Draft {
  if (raw === null) return blankDraft();
  const d = JSON.parse(raw) as Draft;
  if (!d || !Array.isArray(d.orders) || !isItem(d.form) ||
      !d.orders.every(o => isItem(o) && typeof o.id === "string" && o.id && o.code && o.price && o.price !== "0,00") ||
      new Set(d.orders.map(item => item.id)).size !== d.orders.length ||
      (d.editing !== null && !d.orders.some(o => o.id === d.editing))) throw Error("Rascunho inválido");
  return d;
}

export function addOrEdit(d: Draft, newId: string): Draft {
  if (!d.form.code || !d.form.price || d.form.price === "0,00") return d;
  const item = { ...d.form, id: d.editing ?? newId };
  const orders = d.editing ? d.orders.map(o => o.id === d.editing ? item : o) : [...d.orders, item];
  return { orders, form: { ...emptyOrder, size: item.size, offer: item.offer }, editing: null };
}

export function maskCurrency(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (!digits) return "";
  return (Number(digits) / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function hasPendingOrder(draft: Draft) {
  const form = draft.form;
  return !!(draft.editing || form.code || form.price || form.packRule.trim() ||
    form.dePrice || form.savePrice || form.cardPrice);
}

// A digitação continua em centavos. Colar um valor substitui o campo em reais.
export function pastedPrice(input: string) {
  const text = input.trim().replace(/^R\$\s*/i, "");
  const match = /^(\d{1,3}(?:\.\d{3})+|\d{1,9})(?:,(\d{1,2}))?$/.exec(text)
    ?? /^(\d{1,9})\.(\d{1,2})$/.exec(text);
  if (!match) return null;
  const whole = match[1].replaceAll(".", "");
  if (whole.length > 9) return null;
  return maskCurrency(whole + (match[2] ?? "").padEnd(2, "0"));
}

export function orderConditions(order: PosterOrder) {
  const conditions = [order.offer ? "OFERTA" : "NORMAL"];
  if (order.dePrice) conditions.push(`De: R$ ${order.dePrice}`);
  if (order.savePrice) conditions.push(`Saveganhe: R$ ${order.savePrice}`);
  if (order.cardPrice) conditions.push(`Cartão: R$ ${order.cardPrice}`);
  if (order.packRule) conditions.push(`Pack: ${order.packRule}`);
  return conditions;
}

