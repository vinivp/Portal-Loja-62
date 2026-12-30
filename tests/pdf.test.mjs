import test from "node:test";
import assert from "node:assert/strict";
import { buildOrderDocument } from "../src/orderPdf.ts";
import { emptyOrder } from "../src/poster.ts";

test("gera PDF paginado com o primeiro e o último código sem alterar a lista", () => {
  assert.equal(buildOrderDocument([]), undefined);
  const rows = Array.from({ length: 80 }, (_, i) => ({
    ...emptyOrder, id: String(i), code: String(i + 1).padStart(6, "0"),
    price: "123,45", offer: true, cardPrice: "119,99", packRule: "Leve 3",
  }));
  const before = structuredClone(rows);
  const doc = buildOrderDocument(rows);
  assert.ok(doc.getNumberOfPages() > 1);
  const raw = doc.output();
  assert.ok(raw.startsWith("%PDF-"));
  assert.ok(raw.includes("(000001)") && raw.includes("(000080)"));
  assert.ok(raw.includes("123,45") && raw.includes("119,99"));
  assert.deepEqual(rows, before);
});
