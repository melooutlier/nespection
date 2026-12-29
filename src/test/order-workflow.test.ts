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
