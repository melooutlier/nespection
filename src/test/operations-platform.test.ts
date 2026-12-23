import { describe, expect, it } from "vitest";
import {
  canAdvanceFromInvoicedToReceived,
  canRoleAdvanceToStage,
  canRoleEditOrderContent,
  canRoleIssueInvoice,
  canRoleRejectOrder,
  canRoleSendToWarehouse,
  canRoleViewFinancials,
  canUserViewOrderByRole,
  computeCompanyMetrics,
  encodeOrderMetaNote,
  formatDurationBetween,
  formatInvoiceNumber,
  getNextStage,
  getPermissionsForRole,
  getStockVisibility,
  hasPermission,
  isDuplicateInvoiceNumber,
  isValidNonAdminOperationalRole,
  parseOrderMetaNote,
  ROLE_RESPONSIBILITIES,
  resolveOrderStage,
  validateDeliveryConfirmation,
} from "@/lib/operations-platform";

describe("operations-platform domain helpers & RBAC", () => {
  it("encodes and parses order workflow metadata without leaking JSON markers", () => {
    const encoded = encodeOrderMetaNote(
      {
        stage: "faturado",
        invoiceNumber: "FT 2026/0012",
        expectedDeliveryDate: "2026-12-30",
        sentToWarehouseAt: "2026-12-22T11:00:00.000Z",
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
    expect(parsed.meta.sentToWarehouseAt).toBe("2026-12-22T11:00:00.000Z");
    expect(parsed.meta.timeline).toHaveLength(1);
    expect(resolveOrderStage("submitted", encoded)).toBe("faturado");
  });

  it("enforces strict RBAC on stages 01–09, rejections, invoices, and financials", () => {
    // Legacy fallbacks
    expect(resolveOrderStage("draft", null)).toBe("iniciado");
    expect(resolveOrderStage("submitted", null)).toBe("pendente_primavera");
    expect(resolveOrderStage("completed", null)).toBe("concluido");

    // Stage permissions
    expect(canRoleAdvanceToStage("vendedor", "faturado")).toBe(false);
    expect(canRoleAdvanceToStage("armazem_pessoal", "faturado")).toBe(false);
    expect(canRoleAdvanceToStage("admin", "faturado")).toBe(true);

    expect(canRoleAdvanceToStage("armazem_pessoal", "recebido_armazem")).toBe(false);
    expect(canRoleAdvanceToStage("armazem_responsavel", "recebido_armazem")).toBe(true);
    expect(canRoleAdvanceToStage("armazem_pessoal", "em_preparacao")).toBe(true);
    expect(canRoleAdvanceToStage("armazem_pessoal", "pronto_entrega")).toBe(true);
    expect(canRoleAdvanceToStage("armazem_pessoal", "saiu_entrega")).toBe(false);
    expect(canRoleAdvanceToStage("armazem_responsavel", "saiu_entrega")).toBe(true);

    expect(canRoleAdvanceToStage("vendedor", "concluido")).toBe(false);
    expect(canRoleAdvanceToStage("entrega", "concluido")).toBe(true);
    expect(canRoleAdvanceToStage("admin", "concluido")).toBe(true);

    // Rejection & editing guards
    expect(canRoleRejectOrder("admin", "pendente_aprovacao")).toBe(true);
    expect(canRoleRejectOrder("vendedor", "pendente_aprovacao")).toBe(false);
    expect(canRoleEditOrderContent("vendedor", "pendente_primavera")).toBe(true);
    expect(canRoleEditOrderContent("vendedor", "faturado")).toBe(false);

    // Financial visibility & invoicing
    expect(canRoleViewFinancials("admin")).toBe(true);
    expect(canRoleViewFinancials("vendedor")).toBe(true);
    expect(canRoleViewFinancials("armazem_responsavel")).toBe(false);
    expect(canRoleViewFinancials("armazem_pessoal")).toBe(false);
    expect(canRoleViewFinancials("entrega")).toBe(false);
    expect(canRoleIssueInvoice("armazem_responsavel", "faturado")).toBe(false);
    expect(canRoleIssueInvoice("entrega", "saiu_entrega")).toBe(false);
    expect(canRoleIssueInvoice("admin", "pendente_aprovacao")).toBe(true);

    expect(getNextStage("pendente_aprovacao")?.id).toBe("faturado");
    expect(getNextStage("concluido")).toBeNull();
  });

  it("enforces anti-double-invoicing and explicit warehouse dispatch gate (04 -> 05)", () => {
    const existing = [
      { id: "o1", notes: encodeOrderMetaNote({ stage: "faturado", invoiceNumber: "FT 2026/0010" }, "") },
      { id: "o2", notes: encodeOrderMetaNote({ stage: "pendente_aprovacao" }, "") },
    ];
    expect(isDuplicateInvoiceNumber("ft 2026/0010", "o2", existing)).toBe(true);
    expect(isDuplicateInvoiceNumber("FT 2026/0010", "o1", existing)).toBe(false);
    expect(isDuplicateInvoiceNumber("FT 2026/0011", "o2", existing)).toBe(false);

    expect(canAdvanceFromInvoicedToReceived({ stage: "faturado" })).toBe(false);
    expect(canRoleSendToWarehouse("admin", "faturado", { stage: "faturado" })).toBe(true);
    expect(
      canAdvanceFromInvoicedToReceived({
        stage: "faturado",
        sentToWarehouseAt: "2026-12-22T12:00:00.000Z",
      }),
    ).toBe(true);
  });

  it("isolates order visibility per role including ENTREGA route assignment", () => {
    const undispatchedInvoiced = {
      created_by: "seller-1",
      status: "submitted",
      notes: encodeOrderMetaNote({ stage: "faturado" }, ""),
    };
    const dispatchedInvoiced = {
      created_by: "seller-1",
      status: "submitted",
      notes: encodeOrderMetaNote(
        { stage: "faturado", sentToWarehouseAt: "2026-12-22T12:00:00.000Z" },
        "",
      ),
    };
    const outForDeliveryDriverA = {
      created_by: "seller-1",
      status: "submitted",
      notes: encodeOrderMetaNote(
        { stage: "saiu_entrega", assignedDeliveryUserId: "driver-a" },
        "",
      ),
    };

    expect(
      canUserViewOrderByRole({
        role: "armazem_responsavel",
        userId: "wh-1",
        order: undispatchedInvoiced,
      }),
    ).toBe(false);
    expect(
      canUserViewOrderByRole({
        role: "armazem_responsavel",
        userId: "wh-1",
        order: dispatchedInvoiced,
      }),
    ).toBe(true);
    expect(
      canUserViewOrderByRole({
        role: "entrega",
        userId: "driver-a",
        order: outForDeliveryDriverA,
      }),
    ).toBe(true);
    expect(
      canUserViewOrderByRole({
        role: "entrega",
        userId: "driver-b",
        order: outForDeliveryDriverA,
      }),
    ).toBe(false);
    expect(
      canUserViewOrderByRole({
        role: "entrega",
        userId: "driver-a",
        order: dispatchedInvoiced,
      }),
    ).toBe(false);
    expect(
      canUserViewOrderByRole({
        role: "vendedor",
        userId: "seller-2",
        order: dispatchedInvoiced,
      }),
    ).toBe(false);
  });

  it("validates Stage 09 delivery confirmation requirements", () => {
    expect(
      validateDeliveryConfirmation({
        receivedBy: "",
        confirmedAt: "2026-12-22T14:00",
        condition: "completa",
        notes: "",
      }).ok,
    ).toBe(false);

    expect(
      validateDeliveryConfirmation({
        receivedBy: "Maria Silva",
        confirmedAt: "2026-12-22T14:00",
        condition: "parcial",
        notes: "",
      }).ok,
    ).toBe(false);

    expect(
      validateDeliveryConfirmation({
        receivedBy: "Maria Silva",
        confirmedAt: "2026-12-22T14:00",
        condition: "parcial",
        notes: "Faltaram 2 caixas",
      }).ok,
    ).toBe(true);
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

  it("enforces permission matrix and operational role allowlist across all roles", () => {
    // Allowlist rejects admin escalation and arbitrary values
    expect(isValidNonAdminOperationalRole("vendedor")).toBe(true);
    expect(isValidNonAdminOperationalRole("armazem_responsavel")).toBe(true);
    expect(isValidNonAdminOperationalRole("armazem_pessoal")).toBe(true);
    expect(isValidNonAdminOperationalRole("entrega")).toBe(true);
    expect(isValidNonAdminOperationalRole("admin")).toBe(false);
    expect(isValidNonAdminOperationalRole("superadmin")).toBe(false);
    expect(isValidNonAdminOperationalRole(null)).toBe(false);

    // Administrador: full control
    expect(hasPermission("admin", "users.manage")).toBe(true);
    expect(hasPermission("admin", "orders.confirm")).toBe(true);
    expect(hasPermission("admin", "reports.view_all")).toBe(true);
    expect(hasPermission("admin", "operations.view_all")).toBe(true);

    // Vendedor: commercial actions only
    expect(hasPermission("vendedor", "orders.create")).toBe(true);
    expect(hasPermission("vendedor", "orders.submit")).toBe(true);
    expect(hasPermission("vendedor", "visits.record")).toBe(true);
    expect(hasPermission("vendedor", "companies.view_own")).toBe(true);
    expect(hasPermission("vendedor", "users.manage")).toBe(false);
    expect(hasPermission("vendedor", "orders.confirm")).toBe(false);
    expect(hasPermission("vendedor", "orders.receive_warehouse")).toBe(false);
    expect(hasPermission("vendedor", "reports.view_all")).toBe(false);

    // Armazenista (Responsável): warehouse & stock only, no financials or user admin
    expect(hasPermission("armazem_responsavel", "orders.view_warehouse")).toBe(true);
    expect(hasPermission("armazem_responsavel", "orders.receive_warehouse")).toBe(true);
    expect(hasPermission("armazem_responsavel", "orders.prepare_warehouse")).toBe(true);
    expect(hasPermission("armazem_responsavel", "orders.ready_warehouse")).toBe(true);
    expect(hasPermission("armazem_responsavel", "orders.dispatch_delivery")).toBe(true);
    expect(hasPermission("armazem_responsavel", "stock.manage")).toBe(true);
    expect(hasPermission("armazem_responsavel", "orders.create")).toBe(false);
    expect(hasPermission("armazem_responsavel", "orders.confirm")).toBe(false);
    expect(hasPermission("armazem_responsavel", "financials.view")).toBe(false);
    expect(hasPermission("armazem_responsavel", "users.manage")).toBe(false);

    // Armazenista (Operador): picking & ready only, cannot confirm receipt (05) or dispatch (08)
    expect(hasPermission("armazem_pessoal", "orders.prepare_warehouse")).toBe(true);
    expect(hasPermission("armazem_pessoal", "orders.ready_warehouse")).toBe(true);
    expect(hasPermission("armazem_pessoal", "orders.receive_warehouse")).toBe(false);
    expect(hasPermission("armazem_pessoal", "orders.dispatch_delivery")).toBe(false);
    expect(hasPermission("armazem_pessoal", "financials.view")).toBe(false);

    // Equipa de Entrega: assigned deliveries only
    expect(getPermissionsForRole("entrega")).toEqual([
      "orders.view_delivery",
      "orders.confirm_delivery",
      "calendar.view",
    ]);
    expect(hasPermission("entrega", "orders.create")).toBe(false);
    expect(hasPermission("entrega", "financials.view")).toBe(false);

    // Role responsibilities matrix covers all 5 roles
    expect(ROLE_RESPONSIBILITIES.map((r) => r.role)).toEqual([
      "admin",
      "vendedor",
      "armazem_responsavel",
      "armazem_pessoal",
      "entrega",
    ]);
  });
});
