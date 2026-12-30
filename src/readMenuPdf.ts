import { buildPdfTextLayouts, parseMenuPdfLayouts, type PdfTextItem } from "./menuPdf";

export async function readMenuPdf(file: File, year: number, month: number) {
  if (file.size > 20 * 1024 * 1024) throw Error("Selecione um PDF de até 20 MB.");
  const [pdfjsLib, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const pdf = await task.promise;
    const layouts: string[][] = [[], [], []];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const textItems: PdfTextItem[] = content.items.flatMap((item) =>
        "str" in item
          ? [{ str: item.str, hasEOL: item.hasEOL, transform: [...item.transform] }]
          : [],
      );
      const pageLayouts = buildPdfTextLayouts(textItems);
      pageLayouts.forEach((pageLayout, index) => layouts[index].push(...pageLayout));
    }
    return { parsed: parseMenuPdfLayouts(layouts, year, month), preview: layouts[0].join("\n").slice(0, 4000) };
  } finally {
    await task.destroy();
  }
}
