import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { orderConditions, type PosterOrder } from "./poster.ts";

export function buildOrderDocument(orders: PosterOrder[]) {
  if (!orders.length) return;
  const doc = new jsPDF();
  doc.setFillColor(15, 35, 49);
  doc.rect(0, 0, 210, 30, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text("RELAÇÃO DE PEDIDOS DE CARTAZES", 105, 19, { align: "center" });
  autoTable(doc, {
    startY: 36,
    head: [["Código", "Tamanho", "Preço base", "Informações adicionais"]],
    body: orders.map((order) => [
      order.code,
      order.size,
      `R$ ${order.price}`,
      orderConditions(order).join("\n"),
    ]),
    headStyles: { fillColor: [14, 112, 104] },
    styles: { fontSize: 9, cellPadding: 3 },
    columnStyles: { 3: { cellWidth: 80 } },
  });
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(73, 93, 112);
    doc.text(`Portal do Cartazista   |   ${orders.length} ${orders.length === 1 ? "item" : "itens"}   |   Página ${i} de ${pages}`, 196, 290, { align: "right" });
  }
  return doc;
}

export function generateOrdersPdf(orders: PosterOrder[]) {
  const doc = buildOrderDocument(orders);
  if (!doc) return;
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
  doc.save(`Pedidos_Cartazes_${date}.pdf`);
}
