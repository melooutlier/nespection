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
  checkProductStockForQuantity,
  computeCompanyMetrics,
  deductOrderItemsFromStock,
  encodeOrderMetaNote,
  formatDurationBetween,
  formatInvoiceNumber,
  getNextStage,
  getPermissionsForRole,
  getStockVisibility,
  hasPermission,
  isDuplicateInvoiceNumber,
  isValidNonAdminOperationalRole,
  normalizeOperationalRole,
  parseOrderMetaNote,
  ROLE_RESPONSIBILITIES,
  resolveOrderStage,
  validateCartAgainstStock,
  validateDeliveryConfirmation,
} from "@/lib/operations-platform";
import { createMockJwt, decodeMockJwt } from "@/integrations/supabase/mock-client";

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

    // Stage permissions (3 roles: admin, vendedor, armazem_responsavel)
    expect(canRoleAdvanceToStage("vendedor", "faturado")).toBe(false);
    expect(canRoleAdvanceToStage("armazem_responsavel", "faturado")).toBe(false);
    expect(canRoleAdvanceToStage("admin", "faturado")).toBe(true);

    expect(canRoleAdvanceToStage("armazem_responsavel", "recebido_armazem")).toBe(true);
    expect(canRoleAdvanceToStage("armazem_responsavel", "em_preparacao")).toBe(true);
    expect(canRoleAdvanceToStage("armazem_responsavel", "pronto_entrega")).toBe(true);
    expect(canRoleAdvanceToStage("armazem_responsavel", "saiu_entrega")).toBe(true);

    expect(canRoleAdvanceToStage("vendedor", "concluido")).toBe(false);
    expect(canRoleAdvanceToStage("armazem_responsavel", "concluido")).toBe(true);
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
    expect(canRoleIssueInvoice("armazem_responsavel", "faturado")).toBe(false);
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

  it("isolates order visibility across the 3 roles (admin, vendedor, armazenista)", () => {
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
    const outForDelivery = {
      created_by: "seller-1",
      status: "submitted",
      notes: encodeOrderMetaNote({ stage: "saiu_entrega" }, ""),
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
        role: "armazem_responsavel",
        userId: "wh-1",
        order: outForDelivery,
      }),
    ).toBe(true);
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

  it("enforces permission matrix and allowlist for exactly 3 roles (admin, vendedor, armazenista)", () => {
    // Allowlist accepts only vendedor and armazem_responsavel
    expect(isValidNonAdminOperationalRole("vendedor")).toBe(true);
    expect(isValidNonAdminOperationalRole("armazem_responsavel")).toBe(true);
    expect(isValidNonAdminOperationalRole("armazem_pessoal")).toBe(false);
    expect(isValidNonAdminOperationalRole("entrega")).toBe(false);
    expect(isValidNonAdminOperationalRole("admin")).toBe(false);
    expect(isValidNonAdminOperationalRole("superadmin")).toBe(false);
    expect(isValidNonAdminOperationalRole(null)).toBe(false);

    // Legacy normalization keeps old stored roles working cleanly
    expect(normalizeOperationalRole("armazem_pessoal")).toBe("armazem_responsavel");
    expect(normalizeOperationalRole("entrega")).toBe("armazem_responsavel");
    expect(normalizeOperationalRole("armazenista")).toBe("armazem_responsavel");
    expect(normalizeOperationalRole("admin", true)).toBe("admin");
    expect(normalizeOperationalRole("unknown")).toBe("vendedor");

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

    // Armazenista: warehouse, stock & delivery confirmation (05–09), no financials or user admin
    expect(getPermissionsForRole("armazem_responsavel")).toEqual([
      "orders.view_warehouse",
      "orders.receive_warehouse",
      "orders.prepare_warehouse",
      "orders.ready_warehouse",
      "orders.dispatch_delivery",
      "orders.view_delivery",
      "orders.confirm_delivery",
      "stock.manage",
      "calendar.view",
    ]);
    expect(hasPermission("armazem_responsavel", "orders.create")).toBe(false);
    expect(hasPermission("armazem_responsavel", "orders.confirm")).toBe(false);
    expect(hasPermission("armazem_responsavel", "financials.view")).toBe(false);
    expect(hasPermission("armazem_responsavel", "users.manage")).toBe(false);

    // Role responsibilities matrix covers exactly 3 roles
    expect(ROLE_RESPONSIBILITIES.map((r) => r.role)).toEqual([
      "admin",
      "vendedor",
      "armazem_responsavel",
    ]);
  });

  it("preserves operationalRole in mock JWT tokens so Armazenista logins keep their role", () => {
    const token = createMockJwt({
      sub: "u-armazem-1",
      username: "armazem_teste",
      email: "u-armazem-1@users.maxi.local",
      isAdmin: false,
      operationalRole: "armazem_responsavel",
    });
    const decoded = decodeMockJwt(token);
    expect(decoded?.operationalRole).toBe("armazem_responsavel");
    expect(decoded?.isAdmin).toBe(false);
  });

  it("exposes orders to Armazenista immediately after Admin dispatch through stages 04–09", () => {
    const baseOrder = {
      id: "ord-life-1",
      created_by: "seller-1",
      status: "submitted",
    };

    // Stage 04 invoiced, not yet dispatched: hidden from Armazenista
    const invoicedNotes = encodeOrderMetaNote(
      { stage: "faturado", invoiceNumber: "FT 2026/0099" },
      "Entregar na receção.",
    );
    expect(
      canUserViewOrderByRole({
        role: "armazem_responsavel",
        userId: "wh-1",
        order: { ...baseOrder, notes: invoicedNotes },
      }),
    ).toBe(false);

    // Admin dispatches to warehouse: immediately visible & unlockable
    const dispatchedNotes = encodeOrderMetaNote(
      {
        stage: "faturado",
        invoiceNumber: "FT 2026/0099",
        sentToWarehouseAt: "2026-12-28T10:00:00.000Z",
        sentToWarehouseBy: "admin",
      },
      "Entregar na receção.",
    );
    const parsed = parseOrderMetaNote(dispatchedNotes);
    expect(canAdvanceFromInvoicedToReceived(parsed.meta)).toBe(true);
    expect(
      canUserViewOrderByRole({
        role: "armazem_responsavel",
        userId: "wh-1",
        order: { ...baseOrder, notes: dispatchedNotes },
      }),
    ).toBe(true);

    // Armazenista keeps visibility across stages 05 -> 09
    for (const stage of [
      "recebido_armazem",
      "em_preparacao",
      "pronto_entrega",
      "saiu_entrega",
      "concluido",
    ] as const) {
      const stageNotes = encodeOrderMetaNote(
        {
          ...parsed.meta,
          stage,
        },
        parsed.visibleNote,
      );
      expect(
        canUserViewOrderByRole({
          role: "armazem_responsavel",
          userId: "wh-1",
          order: {
            ...baseOrder,
            status: stage === "concluido" ? "completed" : "submitted",
            notes: stageNotes,
          },
        }),
      ).toBe(true);
      expect(canRoleAdvanceToStage("armazem_responsavel", stage)).toBe(true);
    }
  });

  it("enforces uniform stock validation for orders, cart, and invoicing deductions", () => {
    const stockMap = {
      p_normal: { quantity: 20, lowThreshold: 10, updatedAt: "2026-12-28T09:00:00.000Z" },
      p_low: { quantity: 4, lowThreshold: 10, updatedAt: "2026-12-28T09:00:00.000Z" },
      p_empty: { quantity: 0, lowThreshold: 10, updatedAt: "2026-12-28T09:00:00.000Z" },
    };

    // Unconfigured product stays allowed for backward compatibility
    expect(
      checkProductStockForQuantity({
        record: undefined,
        requestedQuantity: 99,
        canViewExactQuantity: false,
      }),
    ).toMatchObject({ allowed: true, maxQuantity: null, tone: "unset" });

    // Out-of-stock product blocked for both roles with appropriate copy
    const emptySeller = checkProductStockForQuantity({
      record: stockMap.p_empty,
      requestedQuantity: 1,
      canViewExactQuantity: false,
    });
    expect(emptySeller.allowed).toBe(false);
    expect(emptySeller.maxQuantity).toBe(0);
    expect(emptySeller.reason).toBe("Produto indisponível de momento (sem stock).");

    const emptyAdmin = checkProductStockForQuantity({
      record: stockMap.p_empty,
      requestedQuantity: 1,
      canViewExactQuantity: true,
    });
    expect(emptyAdmin.allowed).toBe(false);
    expect(emptyAdmin.reason).toBe("Produto esgotado (0 unidades em stock).");

    // Normal stock hides exact number from seller even when exceeded
    const normalExceededSeller = checkProductStockForQuantity({
      record: stockMap.p_normal,
      requestedQuantity: 21,
      canViewExactQuantity: false,
    });
    expect(normalExceededSeller.allowed).toBe(false);
    expect(normalExceededSeller.maxQuantity).toBe(20);
    expect(normalExceededSeller.reason).toBe("Quantidade indisponível em stock para este pedido.");

    // Admin sees exact number when exceeded
    const normalExceededAdmin = checkProductStockForQuantity({
      record: stockMap.p_normal,
      requestedQuantity: 21,
      canViewExactQuantity: true,
    });
    expect(normalExceededAdmin.reason).toBe(
      "Quantidade superior ao stock disponível (20 unidades).",
    );

    // Low stock reveals remaining count to seller when exceeded
    const lowExceededSeller = checkProductStockForQuantity({
      record: stockMap.p_low,
      requestedQuantity: 5,
      canViewExactQuantity: false,
    });
    expect(lowExceededSeller.allowed).toBe(false);
    expect(lowExceededSeller.reason).toBe("Stock reduzido: restam apenas 4 unidades.");

    // Cart validation flags all offending items accurately
    const cartCheck = validateCartAgainstStock(
      [
        { product: { id: "p_normal", name: "Água" }, quantity: 5 },
        { product: { id: "p_low", name: "Óleo" }, quantity: 6 },
        { product: { id: "p_empty", name: "Arroz" }, quantity: 1 },
      ],
      stockMap,
      false,
    );
    expect(cartCheck.ok).toBe(false);
    expect(cartCheck.issues.map((i) => i.productId)).toEqual(["p_low", "p_empty"]);

    // Deduction clamps at 0 and reports shortage items for logging
    const deduction = deductOrderItemsFromStock(
      stockMap,
      [
        { product_id: "p_normal", product_name: "Água", quantity: 8 },
        { product_id: "p_low", product_name: "Óleo", quantity: 6 },
        { product_id: "p_unset", product_name: "Avulso", quantity: 3 },
      ],
      "2026-12-28T10:30:00.000Z",
    );
    expect(deduction.changedCount).toBe(2);
    expect(deduction.nextStockMap["p_normal"]?.quantity).toBe(12);
    expect(deduction.nextStockMap["p_low"]?.quantity).toBe(0);
    expect(deduction.shortageItems).toEqual([
      { productId: "p_low", productName: "Óleo", requested: 6, available: 4 },
    ]);
  });

  it("allows Armazenista to receive and advance through stages 05-09 after atomic invoice+warehouse dispatch", () => {
    const dispatchedAt = "2026-12-29T08:00:00.000Z";
    const encoded = encodeOrderMetaNote(
      {
        stage: "faturado",
        invoiceNumber: "FT 2026/0042",
        sentToWarehouseAt: dispatchedAt,
        sentToWarehouseBy: "admin",
        timeline: [
          {
            id: "ev_inv",
            stage: "faturado",
            at: dispatchedAt,
            actorName: "admin",
            actorRole: "admin",
            actionType: "transicao",
          },
          {
            id: "ev_wh",
            stage: "faturado",
            at: dispatchedAt,
            actorName: "admin",
            actorRole: "admin",
            actionType: "envio_armazem",
            note: "Envio explícito para o armazém confirmado",
          },
        ],
      },
      "Entregar na receção lateral",
    );

    const parsed = parseOrderMetaNote(encoded);
    expect(parsed.visibleNote).toBe("Entregar na receção lateral");
    expect(parsed.meta.invoiceNumber).toBe("FT 2026/0042");
    expect(parsed.meta.sentToWarehouseAt).toBe(dispatchedAt);
    expect(parsed.meta.timeline).toHaveLength(2);
    expect(parsed.meta.timeline?.[1]?.actionType).toBe("envio_armazem");
    expect(canAdvanceFromInvoicedToReceived(parsed.meta)).toBe(true);
    expect(
      canUserViewOrderByRole({
        role: "armazem_responsavel",
        userId: "u_armazem",
        order: { created_by: "u_vendedor", status: "submitted", notes: encoded },
      }),
    ).toBe(true);

    for (const stage of [
      "recebido_armazem",
      "em_preparacao",
      "pronto_entrega",
      "saiu_entrega",
      "concluido",
    ] as const) {
      expect(canRoleAdvanceToStage("armazem_responsavel", stage)).toBe(true);
    }

    // Without sentToWarehouseAt, order remains hidden and blocked for Armazenista
    const notDispatched = encodeOrderMetaNote(
      { stage: "faturado", invoiceNumber: "FT 2026/0043" },
      "",
    );
    const parsedNotDispatched = parseOrderMetaNote(notDispatched);
    expect(canAdvanceFromInvoicedToReceived(parsedNotDispatched.meta)).toBe(false);
    expect(
      canUserViewOrderByRole({
        role: "armazem_responsavel",
        userId: "u_armazem",
        order: { created_by: "u_vendedor", status: "submitted", notes: notDispatched },
      }),
    ).toBe(false);
  });
});

