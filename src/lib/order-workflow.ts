export function orderDay(value: string | Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Maputo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function canStartOrder(companyId: string, companies: { id: string; active: boolean }[]) {
  return companies.some((company) => company.id === companyId && company.active);
}

export function filterOrders<T extends { created_at: string; company_id: string; status: string }>(
  orders: T[], filters: { company?: string; date?: string; status?: string },
) {
  return orders.filter((order) =>
    (!filters.company || filters.company === "all" || order.company_id === filters.company) &&
    (!filters.date || orderDay(order.created_at) === filters.date) &&
    (!filters.status || filters.status === "all" || order.status === filters.status),
  );
}

export interface OrderExportInput {
  order: {
    id: string;
    created_at: string;
    status: string;
    notes?: string | null;
    route_visit_id?: string | null;
  };
  company?: {
    name: string;
    short_name?: string | null;
    address?: string | null;
    reference?: string | null;
    zone_id?: string | null;
  } | undefined;
  zone?: {
    area: string;
    name: string;
  } | undefined;
  createdByName: string;
  visitNotes?: string | null;
  items: Array<{
    product_id?: string | null;
    product_code: string;
    product_name: string;
    unit: string;
    quantity: number;
  }>;
  products: Array<{
    id: string;
    brand_id?: string | null;
    category_id?: string | null;
    price?: number | null;
  }>;
  brands: Array<{ id: string; name: string }>;
  categories: Array<{ id: string; name: string }>;
}

function orderStatusLabel(status: string): string {
  switch (status) {
    case "completed":
      return "Concluída";
    case "submitted":
      return "Em andamento";
    case "cancelled":
      return "Cancelada";
    case "draft":
      return "Rascunho";
    default:
      return status;
  }
}

export function buildOrderExportRows(input: OrderExportInput): (string | number)[][] {
  const { order, company, zone, createdByName, visitNotes, items, products, brands, categories } = input;
  const formattedDate = new Date(order.created_at).toLocaleString("pt-MZ", {
    timeZone: "Africa/Maputo",
  });
  const notes = (order.notes ?? "").trim() || (visitNotes ?? "").trim() || "—";

  let totalQuantity = 0;
  let totalAmount = 0;

  const itemRows: (string | number)[][] = items.map((item) => {
    const product = item.product_id
      ? products.find((entry) => entry.id === item.product_id)
      : undefined;
    const brandName = product?.brand_id
      ? (brands.find((entry) => entry.id === product.brand_id)?.name ?? "—")
      : "—";
    const categoryName = product?.category_id
      ? (categories.find((entry) => entry.id === product.category_id)?.name ?? "—")
      : "—";
    const qty = Number(item.quantity.toFixed(2));
    const unitPrice = Number(Number(product?.price ?? 0).toFixed(2));
    const subtotal = Number((unitPrice * item.quantity).toFixed(2));
    totalQuantity += qty;
    totalAmount += subtotal;

    return [
      item.product_code,
      item.product_name,
      brandName,
      categoryName,
      item.unit,
      qty,
      unitPrice,
      subtotal,
    ];
  });

  return [
    ["Relatório de Encomenda"],
    ["Código da Encomenda", order.id],
    ["Data / Hora", formattedDate],
    ["Estado", orderStatusLabel(order.status)],
    ["Responsável", createdByName || "—"],
    ["Cliente", company?.name || "Cliente"],
    ["Nome curto", company?.short_name || "—"],
    ["Endereço", company?.address || "—"],
    ["Referência", company?.reference || "—"],
    ["Zona", zone?.area || "—"],
    ["Subzona", zone?.name || "—"],
    ["Anotações", notes],
    [],
    [
      "Código / Artigo",
      "Produto",
      "Marca",
      "Categoria",
      "Unidade",
      "Quantidade",
      "Preço Unitário (MT)",
      "Subtotal (MT)",
    ],
    ...itemRows,
    [
      "TOTAL",
      `${items.length} produto(s)`,
      "",
      "",
      "",
      Number(totalQuantity.toFixed(2)),
      "",
      Number(totalAmount.toFixed(2)),
    ],
  ];
}

export function buildXlsx(rows: (string | number)[][], sheetName = "Encomenda"): Blob {
  const esc = (value: string) =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const col = (index: number) => {
    let n = index + 1;
    let out = "";
    while (n) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  };
  const maxCols = Math.max(1, ...rows.map((row) => row.length));
  const rowCount = Math.max(1, rows.length);
  const sheetRows = rows
    .map((row, ri) => {
      const cells = row
        .map((value, ci) => {
          const ref = `${col(ci)}${ri + 1}`;
          if (typeof value === "number")
            return `<c r="${ref}" s="1"><v>${value}</v></c>`;
          if (value === "") return `<c r="${ref}"/>`;
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
        })
        .join("");
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join("");
  const files: Record<string, string> = {
    "[Content_Types].xml":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    "_rels/.rels":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    "xl/styles.xml":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    "xl/worksheets/sheet1.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${col(maxCols - 1)}${rowCount}"/><sheetData>${sheetRows}</sheetData></worksheet>`,
  };
  const encoder = new TextEncoder();
  const crc32 = (data: Uint8Array) => {
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const local: Uint8Array<ArrayBuffer>[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const [name, value] of Object.entries(files)) {
    const filename = encoder.encode(name);
    const data = encoder.encode(value);
    const crc = crc32(data);
    const lh = new Uint8Array(30 + filename.length + data.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(12, 0x21, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, filename.length, true);
    lh.set(filename, 30);
    lh.set(data, 30 + filename.length);
    local.push(lh);
    const ch = new Uint8Array(46 + filename.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(14, 0x21, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, filename.length, true);
    cv.setUint32(42, offset, true);
    ch.set(filename, 46);
    central.push(ch);
    offset += lh.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, central.length, true);
  ev.setUint16(10, central.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  return new Blob([...local, ...central, end], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}