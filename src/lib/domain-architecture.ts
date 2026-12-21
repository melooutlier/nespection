export type RouteStopStatus =
  | "pendente"
  | "em_curso"
  | "concluida"
  | "ignorada"
  | "reagendada";

export type VisitOutcome =
  | "com_encomenda"
  | "sem_encomenda"
  | "ausente"
  | "reagendar";

export type OrderLifecycleStatus =
  | "draft"
  | "submitted"
  | "completed"
  | "cancelled";

export interface ZoneRecord {
  id: string;
  area: string;
  name: string;
  active: boolean;
  created_at: string;
}

export interface ClientRecord {
  id: string;
  name: string;
  short_name: string | null;
  address: string | null;
  reference: string | null;
  zone_id: string | null;
  active: boolean;
  created_at: string;
}

export interface RouteRecord {
  id: string;
  nome: string;
  data: string;
  vendedor_id: string;
  zona_id: string | null;
  notes: string | null;
  created_by: string;
  created_at: string;
}

export interface RouteStopRecord {
  id: string;
  route_id: string;
  client_id: string;
  ordem: number;
  estado: RouteStopStatus;
  visit_id: string | null;
}

export interface VisitRecord {
  id: string;
  route_stop_id: string;
  client_id: string;
  checkin_at: string | null;
  checkout_at: string | null;
  notas: string | null;
  desfecho: VisitOutcome | null;
}

export interface OrderRecord {
  id: string;
  client_id: string;
  visit_id: string | null;
  created_by: string;
  status: OrderLifecycleStatus;
  notes: string | null;
  created_at: string;
}

export interface OrderItemRecord {
  id: string;
  order_id: string;
  product_id: string | null;
  product_code: string;
  product_name: string;
  unit: string;
  quantity: number;
}

const OUTCOME_TAG_REGEX = /^\[desfecho:(com_encomenda|sem_encomenda|ausente|reagendar)\]\s*/i;

export function encodeVisitNoteWithOutcome(
  outcome: VisitOutcome | null,
  rawNote: string | null | undefined,
): string | null {
  const cleanNote = (rawNote ?? "").replace(OUTCOME_TAG_REGEX, "").trim();
  if (!outcome) return cleanNote || null;
  return cleanNote ? `[desfecho:${outcome}] ${cleanNote}` : `[desfecho:${outcome}]`;
}

export function parseVisitNoteOutcome(rawNote: string | null | undefined): {
  outcome: VisitOutcome | null;
  note: string;
} {
  const value = rawNote ?? "";
  const match = value.match(OUTCOME_TAG_REGEX);
  if (!match || !match[1]) {
    return { outcome: null, note: value.trim() };
  }
  const outcome = match[1].toLowerCase() as VisitOutcome;
  return {
    outcome,
    note: value.slice(match[0].length).trim(),
  };
}

export function toDbVisitStatus(stopStatus: RouteStopStatus): "planned" | "in_progress" | "completed" | "not_visited" {
  switch (stopStatus) {
    case "pendente":
      return "planned";
    case "em_curso":
      return "in_progress";
    case "concluida":
      return "completed";
    case "ignorada":
    case "reagendada":
      return "not_visited";
  }
}

export function toRouteStopStatus(
  dbStatus: string,
  rawNote?: string | null,
): RouteStopStatus {
  const { outcome } = parseVisitNoteOutcome(rawNote);
  if (dbStatus === "completed") return "concluida";
  if (dbStatus === "in_progress") return "em_curso";
  if (dbStatus === "not_visited") {
    return outcome === "reagendar" ? "reagendada" : "ignorada";
  }
  return "pendente";
}

export function routeStopStatusLabel(status: RouteStopStatus): string {
  switch (status) {
    case "pendente":
      return "Pendente";
    case "em_curso":
      return "Em curso";
    case "concluida":
      return "Concluída";
    case "ignorada":
      return "Ignorada";
    case "reagendada":
      return "Reagendada";
  }
}

export function visitOutcomeLabel(outcome: VisitOutcome): string {
  switch (outcome) {
    case "com_encomenda":
      return "Com encomenda";
    case "sem_encomenda":
      return "Sem encomenda";
    case "ausente":
      return "Cliente ausente";
    case "reagendar":
      return "Reagendar visita";
  }
}

const ALLOWED_STOP_TRANSITIONS: Record<RouteStopStatus, readonly RouteStopStatus[]> = {
  pendente: ["em_curso", "concluida", "ignorada", "reagendada"],
  em_curso: ["concluida", "ignorada", "reagendada", "pendente"],
  concluida: [],
  ignorada: ["pendente", "em_curso", "reagendada"],
  reagendada: ["pendente", "em_curso", "ignorada"],
};

export function canTransitionStopStatus(
  from: RouteStopStatus,
  to: RouteStopStatus,
): boolean {
  if (from === to) return true;
  return ALLOWED_STOP_TRANSITIONS[from].includes(to);
}

export function canReorderStop(status: RouteStopStatus): boolean {
  return status !== "concluida";
}

export function moveItemInArray<T>(
  list: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return [...list];
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  if (moved === undefined) return [...list];
  copy.splice(toIndex, 0, moved);
  return copy;
}

export function reorderStopsSafely<T extends { status: string; notes?: string | null }>(
  stops: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  const fromItem = stops[fromIndex];
  const toItem = stops[toIndex];
  if (!fromItem || !toItem) return [...stops];
  if (
    !canReorderStop(toRouteStopStatus(fromItem.status, fromItem.notes)) ||
    !canReorderStop(toRouteStopStatus(toItem.status, toItem.notes))
  ) {
    return [...stops];
  }
  return moveItemInArray(stops, fromIndex, toIndex);
}

export function getNextPendingStop<T extends { position: number; status: string; notes?: string | null }>(
  stops: readonly T[],
): T | null {
  const sorted = [...stops].sort((a, b) => a.position - b.position);
  return (
    sorted.find((stop) => {
      const state = toRouteStopStatus(stop.status, stop.notes);
      return state === "em_curso";
    }) ??
    sorted.find((stop) => {
      const state = toRouteStopStatus(stop.status, stop.notes);
      return state === "pendente";
    }) ??
    null
  );
}

export function isRouteClosed(
  stops: readonly { status: string; notes?: string | null }[],
): boolean {
  if (!stops.length) return false;
  return stops.every((stop) => {
    const state = toRouteStopStatus(stop.status, stop.notes);
    return state === "concluida" || state === "ignorada" || state === "reagendada";
  });
}
