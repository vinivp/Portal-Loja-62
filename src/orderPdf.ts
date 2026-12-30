import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { orderConditions, type PosterOrder } from "./poster";

export function generateOrdersPdf(orders: PosterOrder[]) {
  if (!orders.length) return;
  const doc = new jsPDF();
  doc.setFillColor(9, 33, 61);
  doc.rect(0, 0, 210, 30, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text("RELAÇÃO DE PEDIDOS DE CARTAZES - LOJA 62", 105, 19, { align: "center" });
  autoTable(doc, {
    startY: 36,
    head: [["Código", "Tamanho", "Preço base", "Informações adicionais"]],
    body: orders.map((order) => [
      order.code,
      order.size,
      `R$ ${order.price}`,
      orderConditions(order).join("\n"),
    ]),
    headStyles: { fillColor: [179, 32, 43] },
    styles: { fontSize: 9, cellPadding: 3 },
    columnStyles: { 3: { cellWidth: 80 } },
  });
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
  doc.save(`Pedidos_Cartazes_L62_${date}.pdf`);
}
