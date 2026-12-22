import { describe, expect, it } from "vitest";
import {
  canRoleAdvanceToStage,
  computeCompanyMetrics,
  encodeOrderMetaNote,
  formatDurationBetween,
  formatInvoiceNumber,
  getNextStage,
  getStockVisibility,
  parseOrderMetaNote,
  resolveOrderStage,
} from "@/lib/operations-platform";

describe("operations-platform domain helpers", () => {
  it("encodes and parses order workflow metadata without leaking JSON markers", () => {
    const encoded = encodeOrderMetaNote(
      {
        stage: "faturado",
        invoiceNumber: "FT 2026/0012",
        expectedDeliveryDate: "2026-12-30",
        timeline: [
          {
            id: "ev_1",
            stage: "faturado",
            at: "2026-12-22T10:00:00.000Z",
            actorName: "zeid",
            actorRole: "admin",
            note: "Aprovado e faturado",
          },
        ],
      },
      "Entregar no portão lateral.",
    );

    const parsed = parseOrderMetaNote(encoded);
    expect(parsed.visibleNote).toBe("Entregar no portão lateral.");
    expect(parsed.meta.stage).toBe("faturado");
    expect(parsed.meta.invoiceNumber).toBe("FT 2026/0012");
    expect(parsed.meta.expectedDeliveryDate).toBe("2026-12-30");
    expect(parsed.meta.timeline).toHaveLength(1);
    expect(resolveOrderStage("submitted", encoded)).toBe("faturado");
  });

  it("enforces role permissions on the 9-stage operational workflow", () => {
    expect(resolveOrderStage("draft", null)).toBe("iniciado");
    expect(resolveOrderStage("submitted", null)).toBe("pendente_primavera");
    expect(resolveOrderStage("completed", null)).toBe("concluido");

    expect(canRoleAdvanceToStage("vendedor", "faturado")).toBe(false);
    expect(canRoleAdvanceToStage("armazem_pessoal", "faturado")).toBe(false);
    expect(canRoleAdvanceToStage("admin", "faturado")).toBe(true);

    expect(canRoleAdvanceToStage("armazem_pessoal", "recebido_armazem")).toBe(true);
    expect(canRoleAdvanceToStage("armazem_pessoal", "em_preparacao")).toBe(true);
    expect(canRoleAdvanceToStage("armazem_pessoal", "pronto_entrega")).toBe(true);
    expect(canRoleAdvanceToStage("armazem_pessoal", "saiu_entrega")).toBe(false);
    expect(canRoleAdvanceToStage("armazem_responsavel", "saiu_entrega")).toBe(true);

    expect(getNextStage("pendente_aprovacao")?.id).toBe("faturado");
    expect(getNextStage("concluido")).toBeNull();
  });

  it("hides exact stock quantities from vendedor unless stock is low or empty", () => {
    const normalStock = { quantity: 45, lowThreshold: 10, updatedAt: "2026-12-22T09:00:00.000Z" };
    const lowStock = { quantity: 7, lowThreshold: 10, updatedAt: "2026-12-22T09:00:00.000Z" };
    const emptyStock = { quantity: 0, lowThreshold: 10, updatedAt: "2026-12-22T09:00:00.000Z" };

    expect(getStockVisibility(normalStock, true).label).toBe("Em stock: 45");
    expect(getStockVisibility(normalStock, false).label).toBe("Disponível");
    expect(getStockVisibility(normalStock, false).showExactQuantity).toBe(false);

    expect(getStockVisibility(lowStock, false).label).toBe("Restam apenas 7 unidades");
    expect(getStockVisibility(lowStock, false).showExactQuantity).toBe(true);

    expect(getStockVisibility(emptyStock, false).label).toBe("Indisponível");
    expect(getStockVisibility(emptyStock, true).label).toBe("Esgotado (0)");
  });

  it("formats Primavera invoice numbers and dwell times accurately", () => {
    expect(formatInvoiceNumber(1, "2026-12-22T08:00:00.000Z")).toBe("FT 2026/0001");
    expect(formatInvoiceNumber(42, "2026-05-01T08:00:00.000Z")).toBe("FT 2026/0042");
    expect(
      formatDurationBetween("2026-12-22T08:00:00.000Z", "2026-12-22T08:25:00.000Z"),
    ).toBe("25 min");
    expect(
      formatDurationBetween("2026-12-22T08:00:00.000Z", "2026-12-22T10:15:00.000Z"),
    ).toBe("2h 15m");
  });

  it("computes company visit KPIs and conversion rate", () => {
    const now = new Date().toISOString();
    const summary = computeCompanyMetrics({
      companyId: "c1",
      period: "all",
      orders: [
        { id: "o1", company_id: "c1", status: "completed", route_visit_id: "v1", created_at: now },
        { id: "o2", company_id: "c1", status: "submitted", route_visit_id: null, created_at: now },
        { id: "o3", company_id: "c1", status: "draft", route_visit_id: null, created_at: now },
      ],
      visits: [
        {
          id: "v1",
          company_id: "c1",
          status: "completed",
          notes: "[desfecho:com_encomenda] Pedido fechado",
          completed_at: now,
          created_at: now,
        },
        {
          id: "v2",
          company_id: "c1",
          status: "not_visited",
          notes: "[desfecho:reagendar] Reagendada para próxima semana",
          completed_at: now,
          created_at: now,
        },
        {
          id: "v3",
          company_id: "c1",
          status: "not_visited",
          notes: "[desfecho:ausente] Cliente ausente",
          completed_at: now,
          created_at: now,
        },
        {
          id: "v4",
          company_id: "c1",
          status: "planned",
          notes: null,
          completed_at: null,
          created_at: now,
        },
      ],
    });

    expect(summary.totalVisits).toBe(3);
    expect(summary.successfulVisits).toBe(1);
    expect(summary.rescheduledVisits).toBe(1);
    expect(summary.unsuccessfulVisits).toBe(1);
    expect(summary.ordersFromVisits).toBe(1);
    expect(summary.totalOrders).toBe(2);
    expect(summary.conversionRate).toBe(33);
  });
});
