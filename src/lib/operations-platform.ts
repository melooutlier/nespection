import { parseVisitNoteOutcome, toRouteStopStatus } from "./domain-architecture";

export type OperationalRole = "admin" | "vendedor" | "armazem_responsavel";

export type AppPermission =
  | "users.manage"
  | "orders.create"
  | "orders.submit"
  | "orders.confirm"
  | "orders.reject"
  | "orders.dispatch_warehouse"
  | "orders.view_all"
  | "orders.view_own"
  | "orders.view_warehouse"
  | "orders.receive_warehouse"
  | "orders.prepare_warehouse"
  | "orders.ready_warehouse"
  | "orders.dispatch_delivery"
  | "orders.view_delivery"
  | "orders.confirm_delivery"
  | "visits.record"
  | "companies.manage_all"
  | "companies.view_own"
  | "calendar.view"
  | "reports.view_all"
  | "financials.view"
  | "stock.manage"
  | "operations.view_all";

export const ROLE_PERMISSIONS: Readonly<Record<OperationalRole, readonly AppPermission[]>> = {
  admin: [
    "users.manage",
    "orders.create",
    "orders.submit",
    "orders.confirm",
    "orders.reject",
    "orders.dispatch_warehouse",
    "orders.view_all",
    "orders.receive_warehouse",
    "orders.prepare_warehouse",
    "orders.ready_warehouse",
    "orders.dispatch_delivery",
    "orders.confirm_delivery",
    "visits.record",
    "companies.manage_all",
    "calendar.view",
    "reports.view_all",
    "financials.view",
    "stock.manage",
    "operations.view_all",
  ],
  vendedor: [
    "orders.create",
    "orders.submit",
    "orders.view_own",
    "visits.record",
    "companies.view_own",
    "calendar.view",
    "financials.view",
  ],
  armazem_responsavel: [
    "orders.view_warehouse",
    "orders.receive_warehouse",
    "orders.prepare_warehouse",
    "orders.ready_warehouse",
    "orders.dispatch_delivery",
    "orders.view_delivery",
    "orders.confirm_delivery",
    "stock.manage",
    "calendar.view",
  ],
};

export const ROLE_RESPONSIBILITIES: readonly {
  role: OperationalRole;
  title: string;
  items: readonly string[];
}[] = [
  {
    role: "admin",
    title: "Administrador",
    items: [
      "Gestão de utilizadores e permissões",
      "Confirmação, faturação e acompanhamento das encomendas",
      "Gestão de todos os estados e envio ao armazém",
      "Acesso aos relatórios, logs, stock e indicadores gerais",
    ],
  },
  {
    role: "vendedor",
    title: "Vendedor",
    items: [
      "Criação e submissão de encomendas",
      "Registo de visitas comerciais",
      "Consulta e gestão das empresas sob sua responsabilidade",
      "Acompanhamento das suas encomendas, calendário e histórico",
    ],
  },
  {
    role: "armazem_responsavel",
    title: "Armazenista",
    items: [
      "Consulta das encomendas destinadas ao armazém",
      "Confirmação da receção (05) e preparação (06–07)",
      "Gestão do stock e expedição para entrega (08)",
      "Confirmação da entrega ao cliente (09)",
    ],
  },
];

export function canBeAssignedToRoute(role: OperationalRole): boolean {
  return role === "vendedor";
}

export function isValidNonAdminOperationalRole(
  value: unknown,
): value is Exclude<OperationalRole, "admin"> {
  return value === "vendedor" || value === "armazem_responsavel";
}

export function normalizeOperationalRole(
  value: unknown,
  isAdmin = false,
): OperationalRole {
  if (isAdmin || value === "admin") return "admin";
  if (
    value === "armazem_responsavel" ||
    value === "armazem_pessoal" ||
    value === "entrega" ||
    value === "armazenista"
  ) {
    return "armazem_responsavel";
  }
  return "vendedor";
}

export function getPermissionsForRole(role: OperationalRole): readonly AppPermission[] {
  return ROLE_PERMISSIONS[role];
}

export function hasPermission(role: OperationalRole, permission: AppPermission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export type OrderStageId =
  | "iniciado"
  | "pendente_primavera"
  | "pendente_aprovacao"
  | "faturado"
  | "recebido_armazem"
  | "em_preparacao"
  | "pronto_entrega"
  | "saiu_entrega"
  | "concluido";

export type OrderExceptionType =
  | "rejeicao"
  | "rutura_stock"
  | "entrega_parcial"
  | "devolucao"
  | "atraso";

export type DeliveryCondition = "completa" | "parcial" | "devolucao" | "atraso";

export interface OrderStageDef {
  id: OrderStageId;
  step: number;
  label: string;
  description: string;
  allowedRoles: readonly OperationalRole[];
  dbStatus: "draft" | "submitted" | "completed";
}

export const ORDER_STAGES: readonly OrderStageDef[] = [
  {
    id: "iniciado",
    step: 1,
    label: "Iniciado",
    description: "Início da encomenda pelo vendedor",
    allowedRoles: ["vendedor", "admin"],
    dbStatus: "draft",
  },
  {
    id: "pendente_primavera",
    step: 2,
    label: "Pendente de registo no Primavera",
    description: "Vendedor exporta e lança no Primavera",
    allowedRoles: ["vendedor", "admin"],
    dbStatus: "submitted",
  },
  {
    id: "pendente_aprovacao",
    step: 3,
    label: "Pendente de aprovação da direção",
    description: "Revisão pela direção (aprovar ou devolver)",
    allowedRoles: ["vendedor", "admin"],
    dbStatus: "submitted",
  },
  {
    id: "faturado",
    step: 4,
    label: "Faturado",
    description: "Admin valida FT/GR e envia ao armazém",
    allowedRoles: ["admin"],
    dbStatus: "submitted",
  },
  {
    id: "recebido_armazem",
    step: 5,
    label: "Recebido",
    description: "Responsável de Armazém confirma receção",
    allowedRoles: ["armazem_responsavel", "admin"],
    dbStatus: "submitted",
  },
  {
    id: "em_preparacao",
    step: 6,
    label: "Em preparação",
    description: "Separação dos produtos no armazém",
    allowedRoles: ["armazem_responsavel", "admin"],
    dbStatus: "submitted",
  },
  {
    id: "pronto_entrega",
    step: 7,
    label: "Pronto para entrega",
    description: "Conferência final concluída",
    allowedRoles: ["armazem_responsavel", "admin"],
    dbStatus: "submitted",
  },
  {
    id: "saiu_entrega",
    step: 8,
    label: "Saiu para entrega",
    description: "Expedição para entrega ao cliente",
    allowedRoles: ["armazem_responsavel", "admin"],
    dbStatus: "submitted",
  },
  {
    id: "concluido",
    step: 9,
    label: "Concluído",
    description: "Entrega confirmada ao cliente",
    allowedRoles: ["armazem_responsavel", "admin"],
    dbStatus: "completed",
  },
];

export interface OrderTimelineEvent {
  id: string;
  stage: OrderStageId;
  at: string;
  actorName: string;
  actorRole: OperationalRole;
  note?: string | undefined;
  actionType?:
    | "transicao"
    | "rejeicao"
    | "envio_armazem"
    | "excecao"
    | "entrega"
    | undefined;
}

export interface OrderExceptionRecord {
  id: string;
  type: OrderExceptionType;
  at: string;
  actorName: string;
  actorRole: OperationalRole;
  reason: string;
  stage: OrderStageId;
}

export interface DeliveryConfirmation {
  receivedBy: string;
  confirmedAt: string;
  condition: DeliveryCondition;
  notes?: string | undefined;
  actorName: string;
  actorRole: OperationalRole;
}

export interface OrderMeta {
  stage?: OrderStageId | undefined;
  invoiceNumber?: string | undefined;
  expectedDeliveryDate?: string | undefined;
  sentToWarehouseAt?: string | undefined;
  sentToWarehouseBy?: string | undefined;
  assignedWarehouseUserId?: string | undefined;
  assignedWarehouseUserName?: string | undefined;
  assignedDeliveryUserId?: string | undefined;
  assignedDeliveryUserName?: string | undefined;
  lastRejectionReason?: string | undefined;
  deliveryConfirmation?: DeliveryConfirmation | undefined;
  exceptions?: OrderExceptionRecord[] | undefined;
  timeline?: OrderTimelineEvent[] | undefined;
}

const META_MARKER_REGEX = /<!--nsp:(\{[\s\S]*?\})-->/;

export function parseOrderMetaNote(rawNote: string | null | undefined): {
  meta: OrderMeta;
  visibleNote: string;
} {
  const input = rawNote ?? "";
  const match = input.match(META_MARKER_REGEX);
  if (!match || !match[1]) {
    return { meta: {}, visibleNote: input.trim() };
  }
  try {
    const parsed = JSON.parse(match[1]) as OrderMeta;
    const visibleNote = input.replace(META_MARKER_REGEX, "").trim();
    return {
      meta: parsed && typeof parsed === "object" ? parsed : {},
      visibleNote,
    };
  } catch {
    return { meta: {}, visibleNote: input.replace(META_MARKER_REGEX, "").trim() };
  }
}

export function encodeOrderMetaNote(
  meta: OrderMeta,
  visibleNote: string | null | undefined,
): string {
  const cleanVisible = (visibleNote ?? "").replace(META_MARKER_REGEX, "").trim();
  const marker = `<!--nsp:${JSON.stringify(meta)}-->`;
  return cleanVisible ? `${cleanVisible}\n${marker}` : marker;
}

export function getStageDef(stageId: OrderStageId): OrderStageDef {
  return ORDER_STAGES.find((s) => s.id === stageId) ?? ORDER_STAGES[1]!;
}

export function resolveOrderStage(
  dbStatus: string,
  rawNote: string | null | undefined,
): OrderStageId {
  const { meta } = parseOrderMetaNote(rawNote);
  if (meta.stage && ORDER_STAGES.some((s) => s.id === meta.stage)) {
    return meta.stage;
  }
  if (dbStatus === "draft") return "iniciado";
  if (dbStatus === "completed") return "concluido";
  return "pendente_primavera";
}

export function canRoleAdvanceToStage(
  role: OperationalRole,
  targetStage: OrderStageId,
): boolean {
  const def = getStageDef(targetStage);
  return def.allowedRoles.includes(role);
}

export function canRoleRejectOrder(
  role: OperationalRole,
  currentStage: OrderStageId,
): boolean {
  return role === "admin" && currentStage === "pendente_aprovacao";
}

export function canRoleSendToWarehouse(
  role: OperationalRole,
  currentStage: OrderStageId,
  meta: OrderMeta,
): boolean {
  return role === "admin" && currentStage === "faturado" && !meta.sentToWarehouseAt;
}

export function canRoleEditOrderContent(
  role: OperationalRole,
  currentStage: OrderStageId,
): boolean {
  if (role === "admin") return true;
  if (role === "vendedor") {
    return currentStage === "iniciado" || currentStage === "pendente_primavera";
  }
  return false;
}

export function canRoleViewFinancials(role: OperationalRole): boolean {
  return role === "admin" || role === "vendedor";
}

export function canRoleIssueInvoice(
  role: OperationalRole,
  currentStage: OrderStageId,
): boolean {
  if (role === "admin") return true;
  if (role === "vendedor") {
    return getStageDef(currentStage).step >= 4;
  }
  return false;
}

export function canAdvanceFromInvoicedToReceived(meta: OrderMeta): boolean {
  return Boolean(meta.sentToWarehouseAt);
}

export function isDuplicateInvoiceNumber(
  candidate: string,
  currentOrderId: string,
  allOrders: readonly { id: string; notes: string | null }[],
): boolean {
  const normalized = candidate.trim().replace(/\s+/g, " ").toUpperCase();
  if (!normalized) return false;
  return allOrders.some((order) => {
    if (order.id === currentOrderId) return false;
    const { meta } = parseOrderMetaNote(order.notes);
    if (!meta.invoiceNumber) return false;
    return meta.invoiceNumber.trim().replace(/\s+/g, " ").toUpperCase() === normalized;
  });
}

export function validateDeliveryConfirmation(input: {
  receivedBy: string;
  confirmedAt: string;
  condition: DeliveryCondition;
  notes?: string | undefined;
}): { ok: true } | { ok: false; error: string } {
  if (!input.receivedBy.trim()) {
    return { ok: false, error: "Indique o nome de quem recebeu a encomenda." };
  }
  if (!input.confirmedAt.trim() || Number.isNaN(new Date(input.confirmedAt).getTime())) {
    return { ok: false, error: "Indique uma data e hora válidas de confirmação." };
  }
  if (input.condition !== "completa" && !(input.notes ?? "").trim()) {
    return {
      ok: false,
      error: "As observações são obrigatórias para atraso, devolução ou entrega parcial.",
    };
  }
  return { ok: true };
}

export function canUserViewOrderByRole(params: {
  role: OperationalRole;
  userId: string;
  order: { created_by: string; status: string; notes: string | null };
}): boolean {
  const { role, userId, order } = params;
  if (role === "admin") return true;
  if (role === "vendedor") return order.created_by === userId;

  const stage = resolveOrderStage(order.status, order.notes);
  const { meta } = parseOrderMetaNote(order.notes);

  if (role === "armazem_responsavel") {
    // When the Admin assigns a specific warehouse operator, only that account
    // receives the order. Unassigned dispatches remain visible to all warehouse staff.
    if (meta.assignedWarehouseUserId && meta.assignedWarehouseUserId !== userId) {
      return false;
    }
    if (["recebido_armazem", "em_preparacao", "pronto_entrega", "saiu_entrega", "concluido"].includes(stage)) {
      return true;
    }
    // Only show invoiced orders explicitly dispatched by the Admin.
    if (stage === "faturado" && meta.sentToWarehouseAt) {
      return true;
    }
    return false;
  }

  return order.created_by === userId;
}

export function getNextStage(currentStage: OrderStageId): OrderStageDef | null {
  const idx = ORDER_STAGES.findIndex((s) => s.id === currentStage);
  if (idx < 0 || idx >= ORDER_STAGES.length - 1) return null;
  return ORDER_STAGES[idx + 1] ?? null;
}

export function formatInvoiceNumber(orderSequence: number, createdAt: string): string {
  const year = /^\d{4}/.test(createdAt) ? createdAt.slice(0, 4) : String(new Date().getFullYear());
  return `FT ${year}/${String(Math.max(1, orderSequence)).padStart(4, "0")}`;
}

export function formatDurationBetween(startIso: string, endIso: string): string {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return "—";
  const mins = Math.floor((end - start) / 60000);
  if (mins < 60) return `${Math.max(1, mins)} min`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

export function exceptionTypeLabel(type: OrderExceptionType): string {
  switch (type) {
    case "rejeicao":
      return "Devolvida / Rejeitada";
    case "rutura_stock":
      return "Rutura pós-faturação";
    case "entrega_parcial":
      return "Entrega parcial";
    case "devolucao":
      return "Devolução";
    case "atraso":
      return "Atraso";
  }
}

export function deliveryConditionLabel(condition: DeliveryCondition): string {
  switch (condition) {
    case "completa":
      return "Entrega completa";
    case "parcial":
      return "Entrega parcial";
    case "devolucao":
      return "Devolução";
    case "atraso":
      return "Com atraso";
  }
}

// ---------- Operational Roles ----------

export function operationalRoleLabel(role: OperationalRole | string): string {
  switch (normalizeOperationalRole(role)) {
    case "admin":
      return "Administrador";
    case "vendedor":
      return "Vendedor";
    case "armazem_responsavel":
      return "Armazenista";
  }
}

export function isWarehouseRole(role: OperationalRole): boolean {
  return role === "armazem_responsavel";
}

export function isOperationsRole(role: OperationalRole): boolean {
  return isWarehouseRole(role);
}

const ROLE_STORAGE_KEY = "nspection_user_operational_roles_v1";

export function loadOperationalRoleMap(): Record<string, OperationalRole> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(ROLE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, OperationalRole>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveOperationalRoleMap(map: Record<string, OperationalRole>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ROLE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function getEffectiveOperationalRole(
  userId: string,
  isAdmin: boolean,
  roleMap?: Record<string, OperationalRole>,
): OperationalRole {
  if (isAdmin) return "admin";
  const map = roleMap ?? loadOperationalRoleMap();
  const stored = map[userId];
  return stored ? normalizeOperationalRole(stored, false) : "vendedor";
}

// ---------- Stock Control ----------

export interface StockRecord {
  quantity: number;
  lowThreshold: number;
  updatedAt: string;
}

const STOCK_STORAGE_KEY = "nspection_product_stock_v1";

export function loadStockMap(): Record<string, StockRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STOCK_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StockRecord>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveStockMap(map: Record<string, StockRecord>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STOCK_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export type StockTone = "ok" | "low" | "out" | "unset";

export interface StockVisibility {
  label: string;
  tone: StockTone;
  showExactQuantity: boolean;
  quantity: number | null;
  lowThreshold: number;
}

export function getStockVisibility(
  record: StockRecord | undefined,
  canViewExactQuantity: boolean,
): StockVisibility {
  if (!record) {
    return {
      label: "Stock não registado",
      tone: "unset",
      showExactQuantity: false,
      quantity: null,
      lowThreshold: 10,
    };
  }
  const qty = Math.max(0, Math.floor(record.quantity));
  const threshold = Math.max(1, Math.floor(record.lowThreshold || 10));

  if (canViewExactQuantity) {
    if (qty <= 0) {
      return {
        label: `Esgotado (0)`,
        tone: "out",
        showExactQuantity: true,
        quantity: 0,
        lowThreshold: threshold,
      };
    }
    if (qty <= threshold) {
      return {
        label: `Stock baixo: ${qty}`,
        tone: "low",
        showExactQuantity: true,
        quantity: qty,
        lowThreshold: threshold,
      };
    }
    return {
      label: `Em stock: ${qty}`,
      tone: "ok",
      showExactQuantity: true,
      quantity: qty,
      lowThreshold: threshold,
    };
  }

  // Vendedor visibility rule: hide exact quantities in normal stock!
  if (qty <= 0) {
    return {
      label: "Restam 0 unidades",
      tone: "out",
      showExactQuantity: true,
      quantity: 0,
      lowThreshold: threshold,
    };
  }
  if (qty <= threshold) {
    return {
      label: `Restam apenas ${qty} ${qty === 1 ? "unidade" : "unidades"}`,
      tone: "low",
      showExactQuantity: true,
      quantity: qty,
      lowThreshold: threshold,
    };
  }
  return {
    label: "Disponível",
    tone: "ok",
    showExactQuantity: false,
    quantity: null,
    lowThreshold: threshold,
  };
}

export interface StockQuantityCheck {
  allowed: boolean;
  maxQuantity: number | null;
  availableQuantity: number | null;
  tone: StockTone;
  reason?: string | undefined;
}

export function checkProductStockForQuantity(params: {
  record: StockRecord | undefined;
  requestedQuantity: number;
  canViewExactQuantity: boolean;
}): StockQuantityCheck {
  const { record, requestedQuantity, canViewExactQuantity } = params;
  if (!record) {
    return {
      allowed: true,
      maxQuantity: null,
      availableQuantity: null,
      tone: "unset",
    };
  }
  const available = Math.max(0, Math.floor(record.quantity));
  const threshold = Math.max(1, Math.floor(record.lowThreshold || 10));
  const requested = Math.max(0, Math.floor(requestedQuantity));
  const tone: StockTone = available <= 0 ? "out" : available <= threshold ? "low" : "ok";

  if (available <= 0) {
    // Zero stock is a sales warning, not an automatic prohibition:
    // the seller may accept an order for a future replenishment date.
    return {
      allowed: true,
      maxQuantity: null,
      availableQuantity: 0,
      tone: "out",
      reason: "Produto sem stock. Confirme com o cliente a previsão de chegada antes de avançar.",
    };
  }

  if (requested > available) {
    const unitLabel = available === 1 ? "unidade" : "unidades";
    return {
      allowed: false,
      maxQuantity: available,
      availableQuantity: available,
      tone,
      reason: canViewExactQuantity
        ? `Quantidade superior ao stock disponível (${available} ${unitLabel}).`
        : tone === "low"
          ? `Stock reduzido: restam apenas ${available} ${unitLabel}.`
          : "Quantidade indisponível em stock para este pedido.",
    };
  }

  return {
    allowed: true,
    maxQuantity: available,
    availableQuantity: available,
    tone,
  };
}

export interface CartStockIssue {
  productId: string;
  productName: string;
  requested: number;
  maxQuantity: number;
  tone: StockTone;
  reason: string;
}

export interface CartStockValidationResult {
  ok: boolean;
  issues: CartStockIssue[];
}

export function validateCartAgainstStock(
  items: readonly { product: { id: string; name: string }; quantity: number }[],
  stockMap: Readonly<Record<string, StockRecord>>,
  canViewExactQuantity: boolean,
): CartStockValidationResult {
  const issues: CartStockIssue[] = [];
  for (const item of items) {
    const check = checkProductStockForQuantity({
      record: stockMap[item.product.id],
      requestedQuantity: item.quantity,
      canViewExactQuantity,
    });
    if (!check.allowed && check.maxQuantity !== null) {
      issues.push({
        productId: item.product.id,
        productName: item.product.name,
        requested: item.quantity,
        maxQuantity: check.maxQuantity,
        tone: check.tone,
        reason: check.reason ?? "Stock insuficiente para a quantidade seleccionada.",
      });
    }
  }
  return { ok: issues.length === 0, issues };
}

export interface StockDeductionResult {
  nextStockMap: Record<string, StockRecord>;
  changedCount: number;
  shortageItems: {
    productId: string;
    productName: string;
    requested: number;
    available: number;
  }[];
}

export function deductOrderItemsFromStock(
  stockMap: Readonly<Record<string, StockRecord>>,
  items: readonly { product_id: string | null; product_name: string; quantity: number }[],
  nowIso: string,
): StockDeductionResult {
  const nextStockMap: Record<string, StockRecord> = { ...stockMap };
  let changedCount = 0;
  const shortageItems: StockDeductionResult["shortageItems"] = [];

  for (const item of items) {
    if (!item.product_id || !nextStockMap[item.product_id]) continue;
    const rec = nextStockMap[item.product_id]!;
    const available = Math.max(0, Math.floor(rec.quantity));
    const requested = Math.max(0, Math.floor(item.quantity));
    if (requested > available) {
      shortageItems.push({
        productId: item.product_id,
        productName: item.product_name,
        requested,
        available,
      });
    }
    nextStockMap[item.product_id] = {
      ...rec,
      quantity: Math.max(0, available - requested),
      updatedAt: nowIso,
    };
    changedCount += 1;
  }

  return { nextStockMap, changedCount, shortageItems };
}

// ---------- Audit Logs ----------

export type AuditLogCategory =
  | "encomenda"
  | "armazem"
  | "entrega"
  | "stock"
  | "visita"
  | "utilizador"
  | "fatura";

export interface AuditLogEntry {
  id: string;
  at: string;
  actorId: string;
  actorName: string;
  actorRole: OperationalRole;
  category: AuditLogCategory;
  action: string;
  target?: string | undefined;
  details?: string | undefined;
}

const LOGS_STORAGE_KEY = "nspection_audit_logs_v1";
const MAX_AUDIT_LOGS = 500;

export function loadAuditLogs(): AuditLogEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AuditLogEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAuditLogs(logs: AuditLogEntry[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(logs.slice(0, MAX_AUDIT_LOGS)));
  } catch {
    // ignore quota errors
  }
}

export function createAuditLogEntry(
  input: Omit<AuditLogEntry, "id" | "at">,
): AuditLogEntry {
  return {
    ...input,
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    at: new Date().toISOString(),
  };
}

// ---------- Company Performance Metrics (5 & 5.1) ----------

export type CompanyPeriodFilter = "all" | "month" | "30d" | "90d";

export interface CompanyMetricsSummary {
  totalVisits: number;
  successfulVisits: number;
  unsuccessfulVisits: number;
  rescheduledVisits: number;
  ordersFromVisits: number;
  totalOrders: number;
  pendingOrders: number;
  completedOrders: number;
  conversionRate: number;
}

export function isDateInPeriod(dateIso: string, period: CompanyPeriodFilter): boolean {
  if (period === "all") return true;
  const date = new Date(dateIso);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  if (period === "month") {
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  }
  const days = period === "30d" ? 30 : 90;
  return now.getTime() - date.getTime() <= days * 86400000;
}

export function computeCompanyMetrics(params: {
  companyId: string;
  orders: readonly {
    id: string;
    company_id: string;
    status: string;
    route_visit_id: string | null;
    created_at: string;
  }[];
  visits: readonly {
    id: string;
    company_id: string;
    status: string;
    notes: string | null;
    completed_at: string | null;
    created_at: string;
  }[];
  period: CompanyPeriodFilter;
}): CompanyMetricsSummary {
  const companyOrders = params.orders.filter(
    (order) =>
      order.company_id === params.companyId &&
      order.status !== "draft" &&
      isDateInPeriod(order.created_at, params.period),
  );
  const companyVisits = params.visits.filter((visit) => {
    const refDate = visit.completed_at ?? visit.created_at;
    return visit.company_id === params.companyId && isDateInPeriod(refDate, params.period);
  });

  let totalVisits = 0;
  let successfulVisits = 0;
  let unsuccessfulVisits = 0;
  let rescheduledVisits = 0;

  for (const visit of companyVisits) {
    const state = toRouteStopStatus(visit.status, visit.notes);
    if (state === "pendente" || state === "em_curso") continue;
    totalVisits += 1;
    const { outcome } = parseVisitNoteOutcome(visit.notes);
    if (state === "concluida" || outcome === "com_encomenda") {
      successfulVisits += 1;
    } else if (state === "reagendada" || outcome === "reagendar") {
      rescheduledVisits += 1;
    } else {
      unsuccessfulVisits += 1;
    }
  }

  const ordersFromVisits = companyOrders.filter((order) => Boolean(order.route_visit_id)).length;
  const completedOrders = companyOrders.filter((order) => order.status === "completed").length;
  const pendingOrders = companyOrders.filter((order) => order.status === "submitted").length;
  const conversionRate =
    totalVisits > 0 ? Math.round((ordersFromVisits / totalVisits) * 100) : 0;

  return {
    totalVisits,
    successfulVisits,
    unsuccessfulVisits,
    rescheduledVisits,
    ordersFromVisits,
    totalOrders: companyOrders.length,
    pendingOrders,
    completedOrders,
    conversionRate,
  };
}
