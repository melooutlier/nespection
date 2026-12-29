import { describe, expect, it } from "vitest";
import {
  buildOrderExportRows,
  buildXlsx,
  canStartOrder,
  filterOrders,
  orderDay,
} from "@/lib/order-workflow";
import {
  canBeAssignedToRoute,
  canUserViewOrderByRole,
  checkProductStockForQuantity,
  getStockVisibility,
  encodeOrderMetaNote,
} from "@/lib/operations-platform";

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

  it("exports strictly Artigo, Descrição, Qtd., Un., Pr. Unitario, Valor columns", () => {
    const rows = buildOrderExportRows({
      items: [
        {
          product_id: "prod-1",
          product_code: "ART-001",
          product_name: "Bolacha Roma 200g",
          unit: "CX",
          quantity: 3,
        },
      ],
      products: [{ id: "prod-1", price: 450 }],
    });

    expect(rows).toEqual([
      ["Artigo", "Descrição", "Qtd.", "Un.", "Pr. Unitario", "Valor"],
      ["ART-001", "Bolacha Roma 200g", 3, "CX", 450, 1350],
    ]);

    const blob = buildXlsx(rows);
    expect(blob.size).toBeGreaterThan(0);
    expect(blob.type).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  });
});
describe("Seller stock visibility and backorders", () => {
  it("shows exact remaining quantity to sellers when stock is 10 or less", () => {
    const stock = { quantity: 7, lowThreshold: 10, updatedAt: "2026-12-29T08:00:00.000Z" };
    const visibility = getStockVisibility(stock, false);
    expect(visibility.label).toContain("7");
    expect(visibility.tone).toBe("low");
    expect(visibility.showExactQuantity).toBe(true);
  });

  it("shows sellers that zero stock means zero remaining units", () => {
    const visibility = getStockVisibility(
      { quantity: 0, lowThreshold: 10, updatedAt: "2026-12-29T08:00:00.000Z" },
      false,
    );
    expect(visibility.label).toBe("Restam 0 unidades");
    expect(visibility.showExactQuantity).toBe(true);
    expect(visibility.tone).toBe("out");
  });

  it("does not silently treat an unregistered stock value as available", () => {
    const visibility = getStockVisibility(undefined, false);
    expect(visibility.label).toBe("Stock não registado");
    expect(visibility.tone).toBe("unset");
  });

  it("allows a zero-stock product to be included after the seller confirms the warning", () => {
    const check = checkProductStockForQuantity({
      record: { quantity: 0, lowThreshold: 10, updatedAt: "2026-12-29T08:00:00.000Z" },
      requestedQuantity: 1,
      canViewExactQuantity: false,
    });
    expect(check.allowed).toBe(true);
    expect(check.tone).toBe("out");
    expect(check.availableQuantity).toBe(0);
  });
});

describe("Operational role access", () => {
  it("allows only sellers to be assigned to customer visit routes", () => {
    expect(canBeAssignedToRoute("vendedor")).toBe(true);
    expect(canBeAssignedToRoute("armazem_responsavel")).toBe(false);
    expect(canBeAssignedToRoute("admin")).toBe(false);
  });

  it("shows a dispatched order only to its assigned warehouse operator", () => {
    const order = {
      created_by: "seller-1",
      status: "submitted",
      notes: encodeOrderMetaNote(
        {
          stage: "faturado",
          sentToWarehouseAt: "2026-12-29T08:00:00.000Z",
          assignedWarehouseUserId: "warehouse-1",
        },
        null,
      ),
    };
    expect(
      canUserViewOrderByRole({
        role: "armazem_responsavel",
        userId: "warehouse-1",
        order,
      }),
    ).toBe(true);
    expect(
      canUserViewOrderByRole({
        role: "armazem_responsavel",
        userId: "warehouse-2",
        order,
      }),
    ).toBe(false);
  });

  it("keeps warehouse orders hidden until the administrator dispatches them", () => {
    const order = {
      created_by: "seller-1",
      status: "submitted",
      notes: encodeOrderMetaNote({ stage: "faturado" }, null),
    };
    expect(
      canUserViewOrderByRole({
        role: "armazem_responsavel",
        userId: "warehouse-1",
        order,
      }),
    ).toBe(false);
  });
});
