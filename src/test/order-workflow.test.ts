import { describe, expect, it } from "vitest";
import {
  buildOrderExportRows,
  buildXlsx,
  canStartOrder,
  filterOrders,
  orderDay,
} from "@/lib/order-workflow";

describe("Order workflow", () => {
  it("requires an active company before starting an order", () => {
    const companies = [{ id: "a", active: true }, { id: "b", active: false }];
    expect(canStartOrder("", companies)).toBe(false);
    expect(canStartOrder("b", companies)).toBe(false);
    expect(canStartOrder("a", companies)).toBe(true);
  });
  const orders = [
    { company_id: "a", created_at: "2026-12-13T08:00:00Z", status: "submitted" },
    { company_id: "a", created_at: "2026-12-12T08:00:00Z", status: "completed" },
    { company_id: "b", created_at: "2026-12-13T09:00:00Z", status: "completed" },
  ];
  it("hides previous orders when focused on today's date", () => {
    expect(filterOrders(orders, { date: "2026-12-13" })).toEqual([orders[0], orders[2]]);
  });
  it("allows explicitly selecting an earlier date", () => {
    expect(filterOrders(orders, { date: "2026-12-12" })).toEqual([orders[1]]);
  });
  it("filters completed orders and company together", () => {
    expect(filterOrders(orders, { status: "completed", company: "b" })).toEqual([orders[2]]);
  });
  it("uses the business day in Mozambique across midnight", () => {
    expect(orderDay("2026-12-12T22:30:00Z")).toBe("2026-12-13");
  });

  it("exports complete order, client, zone, product, and total information", () => {
    const rows = buildOrderExportRows({
      order: {
        id: "ord-1",
        created_at: "2026-12-18T08:30:00Z",
        status: "completed",
        notes: "Entregar pela manhã",
      },
      company: {
        name: "Supermercado Central Lda",
        short_name: "Central",
        address: "Av. 24 de Julho, 120",
        reference: "Ao lado da farmácia",
      },
      zone: { area: "Maputo Cidade", name: "Polana" },
      createdByName: "joao.silva",
      items: [
        {
          product_id: "prod-1",
          product_code: "ART-001",
          product_name: "Bolacha Roma 200g",
          unit: "CX",
          quantity: 3,
        },
      ],
      products: [{ id: "prod-1", brand_id: "br-1", category_id: "cat-1", price: 450 }],
      brands: [{ id: "br-1", name: "Roma" }],
      categories: [{ id: "cat-1", name: "Bolachas" }],
    });

    expect(rows).toContainEqual(["Cliente", "Supermercado Central Lda"]);
    expect(rows).toContainEqual(["Zona", "Maputo Cidade"]);
    expect(rows).toContainEqual(["Subzona", "Polana"]);
    expect(rows).toContainEqual(["Responsável", "joao.silva"]);
    expect(rows).toContainEqual(["Anotações", "Entregar pela manhã"]);
    expect(rows).toContainEqual([
      "Artigo",
      "Descrição",
      "Qtd.",
      "Un.",
      "Pr. Unitario",
      "Valor",
    ]);
    expect(rows).toContainEqual([
      "ART-001",
      "Bolacha Roma 200g",
      3,
      "CX",
      450,
      1350,
    ]);
    expect(rows).toContainEqual(["TOTAL", "1 produto(s)", 3, "", "", 1350]);

    const blob = buildXlsx(rows);
    expect(blob.size).toBeGreaterThan(0);
    expect(blob.type).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  });
});