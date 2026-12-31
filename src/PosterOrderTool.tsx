import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { FileText, Plus, Trash2, Pencil, Save } from "lucide-react";
import { addOrEdit, blankDraft, draftKey, emptyOrder, hasPendingOrder, maskCurrency, pastedPrice, orderConditions, parseDraft, sizes, type Draft } from "./poster";

function restore(key: string) {
  try {
    const raw = localStorage.getItem(key);
    return { draft: parseDraft(raw), raw, blocked: false };
  } catch {
    return { draft: blankDraft(), raw: null, blocked: true };
  }
}

export function PosterOrderTool({ uid }: { uid: string }) {
  const key = draftKey(uid);
  const [initial] = useState(() => restore(key));
  const [draft, setDraft] = useState(initial.draft);
  const [blocked, setBlocked] = useState(initial.blocked);
  const lastStored = useRef(initial.raw);
  const codeInput = useRef<HTMLInputElement>(null);
  const [pdfError, setPdfError] = useState("");
  const [generating, setGenerating] = useState(false);
  const { form, orders, editing } = draft;
  const pending = hasPendingOrder(draft);
  const [priceError, setPriceError] = useState("");

  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (e.key === key && e.newValue !== lastStored.current) setBlocked(true);
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [key]);

  function update(next: Draft, override = false) {
    setDraft(next);
    setPriceError("");
    setPdfError("");
    try {
      if (!override && (blocked || localStorage.getItem(key) !== lastStored.current)) {
        setBlocked(true);
        return;
      }
      const raw = JSON.stringify(next);
      localStorage.setItem(key, raw);
      lastStored.current = raw;
      setBlocked(false);
    } catch { setBlocked(true); }
  }

  function setForm(next: Draft["form"]) {
    update({ ...draft, form: next });
  }

  function pastePrice(event: ClipboardEvent<HTMLInputElement>, field: "price" | "dePrice" | "savePrice" | "cardPrice") {
    event.preventDefault();
    const text = pastedPrice(event.clipboardData.getData("text"));
    if (text === null) {
      setPriceError("Valor não colado. Use um único preço, como R$ 12,90.");
      return;
    }
    setForm({ ...form, [field]: text });
  }

  function addOrder(event: FormEvent) {
    event.preventDefault();
    const next = addOrEdit(draft, crypto.randomUUID());
    if (next === draft) return;
    update(next);
    codeInput.current?.focus();
  }

  async function download() {
    setGenerating(true);
    setPdfError("");
    try {
      const { generateOrdersPdf } = await import("./orderPdf");
      generateOrdersPdf(orders);
    } catch {
      setPdfError("Não foi possível gerar o PDF. Confira a conexão e tente de novo. A lista continua aqui.");
    } finally { setGenerating(false); }
  }

  return (
    <div className="cartazista-workspace">
      <form className="form-panel" onSubmit={addOrder}>
        <h2>{editing ? "Editar item do pedido" : "Novo pedido de cartaz"}</h2>
        {blocked ? <div role="alert" className="notice">
          O rascunho mudou em outra aba ou o armazenamento está indisponível. Exporte a lista antes de sair.
          <button type="button" className="ghost-button" onClick={() => {
            if (window.confirm("Substituir o rascunho salvo neste navegador pela lista desta aba?")) update(draft, true);
          }}>Tentar salvar esta versão</button>
        </div> : <span className="muted">Rascunho salvo automaticamente nesta conta, neste navegador.</span>}
        <div className="form-grid three">
          <label>
            Código redutor
            <input
              inputMode="numeric" ref={codeInput} maxLength={25}
              value={form.code}
              onChange={(event) => setForm({ ...form, code: event.target.value.replace(/\D/g, "") })}
              placeholder="00000"
              required
            />
          </label>
          <label>
            Preço cheio
            <input
              inputMode="decimal"
              value={form.price}
              onPaste={event => pastePrice(event, "price")}
              onChange={(event) => setForm({ ...form, price: maskCurrency(event.target.value) })}
              placeholder="0,00"
              required
            />
          </label>
          <label>
            Tamanho
            <select value={form.size} onChange={(event) => setForm({ ...form, size: event.target.value })}>
              {sizes.map((size) => (
                <option key={size}>{size}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="poster-options">
          <label className="check-control">
            <input type="checkbox" checked={form.offer} onChange={(event) => setForm({ ...form, offer: event.target.checked })} />
            Em oferta
          </label>
          <label>
            Preço DE
            <input inputMode="decimal" onPaste={event => pastePrice(event, "dePrice")} value={form.dePrice} onChange={(event) => setForm({ ...form, dePrice: maskCurrency(event.target.value) })} placeholder="Opcional" />
          </label>
          <label>
            Saveganhe
            <input inputMode="decimal" onPaste={event => pastePrice(event, "savePrice")} value={form.savePrice} onChange={(event) => setForm({ ...form, savePrice: maskCurrency(event.target.value) })} placeholder="Opcional" />
          </label>
          <label>
            Cartão
            <input inputMode="decimal" onPaste={event => pastePrice(event, "cardPrice")} value={form.cardPrice} onChange={(event) => setForm({ ...form, cardPrice: maskCurrency(event.target.value) })} placeholder="Opcional" />
          </label>
          <label>
            Regra Pack
            <input maxLength={300} value={form.packRule} onChange={(event) => setForm({ ...form, packRule: event.target.value })} placeholder="Ex: Leve 3, pague 2" />
          </label>
        </div>
        <small className="muted">Digite os centavos (1599 para R$ 15,99) ou cole o preço em reais (15,99).</small>
        {priceError && <div className="form-error" role="alert">{priceError}</div>}
        {form.price === "0,00" && <div className="form-error" role="alert">O preço cheio deve ser maior que zero.</div>}
        <div className="form-actions">
          <button className="primary-button" type="submit" disabled={!form.code || !form.price || form.price === "0,00"}>
            {editing ? <><Save size={17} /> Salvar alteração</> : <><Plus size={17} /> Adicionar à lista</>}
          </button>
          {pending && <button className="ghost-button" type="button" onClick={() => {
            if (window.confirm("Descartar as alterações nos campos deste item? A lista será mantida.")) {
              update({ ...draft, editing: null, form: { ...emptyOrder, size: form.size } });
              codeInput.current?.focus();
            }
          }}>{editing ? "Cancelar edição" : "Limpar campos"}</button>}
        </div>
      </form>

      <section className="month-board">
        <div className="month-board-header">
          <div>
            <span>Pedido de Cartaz</span>
            <h2>Lista de produção</h2>
            <p role="status">{orders.length === 1 ? "1 item na lista" : orders.length + " itens na lista"}</p>
          </div>
          <div className="form-actions">
            <button className="ghost-button" type="button" disabled={!orders.length || generating} onClick={() => {
              if (window.confirm("Limpar os itens e começar outro pedido? Os PDFs já baixados serão mantidos.")) update(blankDraft());
            }}>Novo pedido</button>
            <button className="primary-button" type="button" onClick={download} disabled={!orders.length || generating || pending}>
              <FileText size={17} /> {generating ? "Gerando…" : "Gerar PDF"}
            </button>
          </div>
        </div>
        {pending && !!orders.length && <div className="notice order-pending" role="status">
          {editing ? "Salve ou cancele a edição antes de gerar o PDF." : "Adicione o item à lista ou limpe os campos antes de gerar o PDF."}
        </div>}
        {pdfError && <div role="alert" className="form-error">{pdfError}</div>}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Código</th>
                <th scope="col">Tamanho</th>
                <th scope="col">Preço</th>
                <th scope="col">Condições</th>
                <th scope="col">Ação</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td data-label="Código"><strong>{order.code}</strong></td>
                  <td data-label="Tamanho">{order.size}</td>
                  <td data-label="Preço">R$ {order.price}</td>
                  <td data-label="Condições">{orderConditions(order).join(" · ")}</td>
                  <td data-label="Ação">
                    <div className="icon-actions">
                      <button type="button" title="Editar" aria-label={"Editar item " + order.code} onClick={() => {
                        const { id, ...fields } = order;
                        if (pending && !window.confirm("Substituir os campos em edição pelo item escolhido?")) return;
                        update({ ...draft, editing: id, form: fields });
                        codeInput.current?.focus();
                      }}><Pencil size={15} /></button>
                      <button type="button" title="Excluir" aria-label={"Excluir item " + order.code} onClick={() => {
                        if (!window.confirm("Excluir este item do pedido?")) return;
                        update({ ...(editing === order.id ? blankDraft() : draft), orders: orders.filter(o => o.id !== order.id) });
                      }}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!orders.length && (
                <tr><td colSpan={5}>Adicione itens para preparar o pedido.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
