import { parseVisitNoteOutcome, toRouteStopStatus } from "./domain-architecture";

export type OperationalRole =
  | "admin"
  | "vendedor"
  | "armazem_responsavel"
  | "armazem_pessoal";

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
    description: "Finalização da encomenda pelo vendedor",
    allowedRoles: ["vendedor", "admin"],
    dbStatus: "submitted",
  },
  {
    id: "pendente_aprovacao",
    step: 3,
    label: "Pendente de aprovação da direção",
    description: "Registo da encomenda no Primavera",
    allowedRoles: ["vendedor", "admin"],
    dbStatus: "submitted",
  },
  {
    id: "faturado",
    step: 4,
    label: "Faturado",
    description: "Aprovação e faturação pelo administrador",
    allowedRoles: ["admin"],
    dbStatus: "submitted",
  },
  {
    id: "recebido_armazem",
    step: 5,
    label: "Recebido",
    description: "Receção pelo armazém",
    allowedRoles: ["armazem_responsavel", "armazem_pessoal", "admin"],
    dbStatus: "submitted",
  },
  {
    id: "em_preparacao",
    step: 6,
    label: "Em preparação",
    description: "Preparação dos produtos",
    allowedRoles: ["armazem_responsavel", "armazem_pessoal", "admin"],
    dbStatus: "submitted",
  },
  {
    id: "pronto_entrega",
    step: 7,
    label: "Pronto para entrega",
    description: "Finalização da preparação",
    allowedRoles: ["armazem_responsavel", "armazem_pessoal", "admin"],
    dbStatus: "submitted",
  },
  {
    id: "saiu_entrega",
    step: 8,
    label: "Saiu para entrega",
    description: "Expedição da encomenda",
    allowedRoles: ["armazem_responsavel", "admin"],
    dbStatus: "submitted",
  },
  {
    id: "concluido",
    step: 9,
    label: "Concluído",
    description: "Confirmação da entrega ao cliente",
    allowedRoles: ["admin", "armazem_responsavel", "vendedor"],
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
}

export interface OrderMeta {
  stage?: OrderStageId | undefined;
  invoiceNumber?: string | undefined;
  expectedDeliveryDate?: string | undefined;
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

// ---------- Operational Roles ----------

export function operationalRoleLabel(role: OperationalRole): string {
  switch (role) {
    case "admin":
      return "Administrador";
    case "vendedor":
      return "Vendedor";
    case "armazem_responsavel":
      return "Responsável do Armazém";
    case "armazem_pessoal":
      return "Pessoal do Armazém";
  }
}

export function isWarehouseRole(role: OperationalRole): boolean {
  return role === "armazem_responsavel" || role === "armazem_pessoal";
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
  if (
    stored === "vendedor" ||
    stored === "armazem_responsavel" ||
    stored === "armazem_pessoal"
  ) {
    return stored;
  }
  return "vendedor";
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
      label: canViewExactQuantity ? "Sem registo" : "Disponível",
      tone: canViewExactQuantity ? "unset" : "ok",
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
      label: "Indisponível",
      tone: "out",
      showExactQuantity: false,
      quantity: null,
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

// ---------- Audit Logs ----------

export type AuditLogCategory = "encomenda" | "armazem" | "stock" | "visita" | "utilizador" | "fatura";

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
  orders: readonly { id: string; company_id: string; status: string; route_visit_id: string | null; created_at: string }[];
  visits: readonly { id: string; company_id: string; status: string; notes: string | null; completed_at: string | null; created_at: string }[];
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
