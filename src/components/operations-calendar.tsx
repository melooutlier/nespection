import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Package,
} from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import {
  parseVisitNoteOutcome,
  toRouteStopStatus,
} from "@/lib/domain-architecture";
import {
  canUserViewOrderByRole,
  deliveryConditionLabel,
  getStageDef,
  parseOrderMetaNote,
  resolveOrderStage,
  type OperationalRole,
  type OrderStageId,
} from "@/lib/operations-platform";

type Order = Tables<"orders">;
type Company = Tables<"companies">;
type DailyRoute = Tables<"daily_routes">;
type RouteVisit = Tables<"route_visits">;

interface UserOption {
  id: string;
  username: string;
  isAdmin: boolean;
  role?: OperationalRole;
}

interface OperationsCalendarProps {
  isAdmin: boolean;
  showBackHome?: boolean;
  currentUserId: string;
  currentRole?: OperationalRole;
  canViewFinancials?: boolean;
  orders: Order[];
  visits: RouteVisit[];
  routes: DailyRoute[];
  companies: Company[];
  users: UserOption[];
  getOrderDisplayId: (order: Order) => string;
  getOrderTotal: (orderId: string) => number;
  onOpenOrder: (orderId: string) => void;
  onOpenVisit: (visitId: string) => void;
  onBackHome: () => void;
}

type CalendarMode = "month" | "week" | "day";

interface CalendarEventItem {
  id: string;
  kind: "order" | "visit";
  dateKey: string;
  timeLabel: string;
  title: string;
  subtitle: string;
  badge: string;
  tone: "emerald" | "amber" | "sky" | "slate" | "red";
  targetId: string;
  expectedDelivery?: boolean;
}

const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

function toIsoDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMondayOfWeek(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function stageTone(stage: OrderStageId): CalendarEventItem["tone"] {
  if (stage === "concluido" || stage === "faturado") return "emerald";
  if (stage === "pendente_aprovacao" || stage === "pendente_primavera" || stage === "iniciado") {
    return "amber";
  }
  return "sky";
}

function toneClass(tone: CalendarEventItem["tone"]): string {
  switch (tone) {
    case "emerald":
      return "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100/80";
    case "amber":
      return "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100/80";
    case "sky":
      return "border-sky-200 bg-sky-50 text-sky-900 hover:bg-sky-100/80";
    case "red":
      return "border-red-200 bg-red-50 text-red-800 hover:bg-red-100/80";
    case "slate":
      return "border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200/70";
  }
}

export function OperationsCalendar({
  isAdmin,
  showBackHome = false,
  currentUserId,
  currentRole,
  canViewFinancials = true,
  orders,
  visits,
  routes,
  companies,
  users,
  getOrderDisplayId,
  getOrderTotal,
  onOpenOrder,
  onOpenVisit,
  onBackHome,
}: OperationsCalendarProps) {
  const effectiveRole: OperationalRole = currentRole ?? (isAdmin ? "admin" : "vendedor");
  const [mode, setMode] = useState<CalendarMode>("month");
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [companyFilter, setCompanyFilter] = useState("all");
  const [sellerFilter, setSellerFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const companyMap = useMemo(
    () => new Map(companies.map((c) => [c.id, c])),
    [companies],
  );
  const routeMap = useMemo(
    () => new Map(routes.map((r) => [r.id, r])),
    [routes],
  );
  const userMap = useMemo(
    () => new Map(users.map((u) => [u.id, u.username])),
    [users],
  );
  const sellerUsers = useMemo(
    () =>
      users.filter((u) =>
        u.role ? u.role === "vendedor" : !u.isAdmin,
      ),
    [users],
  );

  const todayKey = toIsoDateKey(new Date());

  const events = useMemo<CalendarEventItem[]>(() => {
    const items: CalendarEventItem[] = [];

    for (const order of orders) {
      if (order.status === "draft") continue;
      if (!canUserViewOrderByRole({ role: effectiveRole, userId: currentUserId, order })) continue;
      if (companyFilter !== "all" && order.company_id !== companyFilter) continue;
      if (sellerFilter !== "all" && order.created_by !== sellerFilter) continue;

      const stage = resolveOrderStage(order.status, order.notes);
      if (statusFilter === "visits") continue;
      if (
        statusFilter === "pending" &&
        !["iniciado", "pendente_primavera", "pendente_aprovacao"].includes(stage)
      ) {
        continue;
      }
      if (
        statusFilter === "warehouse" &&
        !["faturado", "recebido_armazem", "em_preparacao", "pronto_entrega", "saiu_entrega"].includes(stage)
      ) {
        continue;
      }
      if (statusFilter === "completed" && stage !== "concluido") continue;

      const { meta } = parseOrderMetaNote(order.notes);
      const companyName = companyMap.get(order.company_id)?.name ?? "Cliente";
      const stageDef = getStageDef(stage);
      const dateKey = order.created_at.slice(0, 10);
      const timeLabel = new Date(order.created_at).toLocaleTimeString("pt-MZ", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const total = getOrderTotal(order.id);
      const totalText = canViewFinancials
        ? `${total.toLocaleString("pt-MZ", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })} MT`
        : null;

      items.push({
        id: `ord-${order.id}`,
        kind: "order",
        dateKey,
        timeLabel,
        title: `${getOrderDisplayId(order)} · ${companyName}`,
        subtitle: [stageDef.label, totalText].filter(Boolean).join(" · "),
        badge: stageDef.label,
        tone: stageTone(stage),
        targetId: order.id,
      });

      if (meta.expectedDeliveryDate && /^\d{4}-\d{2}-\d{2}$/.test(meta.expectedDeliveryDate)) {
        items.push({
          id: `del-${order.id}`,
          kind: "order",
          dateKey: meta.expectedDeliveryDate,
          timeLabel: "Entrega",
          title: `Entrega prevista · ${companyName}`,
          subtitle: `${getOrderDisplayId(order)} · ${stageDef.label}`,
          badge: "Entrega",
          tone: "sky",
          targetId: order.id,
          expectedDelivery: true,
        });
      }

      if (meta.deliveryConfirmation?.confirmedAt) {
        items.push({
          id: `cfm-${order.id}`,
          kind: "order",
          dateKey: meta.deliveryConfirmation.confirmedAt.slice(0, 10),
          timeLabel: new Date(meta.deliveryConfirmation.confirmedAt).toLocaleTimeString("pt-MZ", {
            hour: "2-digit",
            minute: "2-digit",
          }),
          title: `Entregue · ${companyName}`,
          subtitle: `Recebido por ${meta.deliveryConfirmation.receivedBy} · ${deliveryConditionLabel(meta.deliveryConfirmation.condition)}${meta.deliveryConfirmation.notes ? ` — ${meta.deliveryConfirmation.notes}` : ""}`,
          badge: deliveryConditionLabel(meta.deliveryConfirmation.condition),
          tone: meta.deliveryConfirmation.condition === "completa" ? "emerald" : "amber",
          targetId: order.id,
        });
      }
    }

    for (const visit of visits) {
      const route = routeMap.get(visit.route_id);
      if (!isAdmin && route && route.assigned_user_id !== currentUserId) continue;
      if (companyFilter !== "all" && visit.company_id !== companyFilter) continue;
      if (sellerFilter !== "all" && route?.assigned_user_id !== sellerFilter) continue;

      const stopStatus = toRouteStopStatus(visit.status, visit.notes);
      const { outcome, note } = parseVisitNoteOutcome(visit.notes);
      const hasOrder = orders.some(
        (order) => order.route_visit_id === visit.id && order.status !== "draft",
      );
      if (statusFilter === "pending" || statusFilter === "warehouse" || statusFilter === "completed") {
        continue;
      }

      const refIso = visit.completed_at ?? visit.updated_at ?? visit.created_at;
      const dateKey =
        stopStatus === "pendente" || stopStatus === "em_curso"
          ? (route?.route_date ?? refIso.slice(0, 10))
          : refIso.slice(0, 10);

      const companyName = companyMap.get(visit.company_id)?.name ?? "Cliente";
      const sellerName = route ? userMap.get(route.assigned_user_id) ?? "" : "";
      const timeLabel = visit.completed_at
        ? new Date(visit.completed_at).toLocaleTimeString("pt-MZ", {
            hour: "2-digit",
            minute: "2-digit",
          })
        : "Rota";

      let badge = "Visita planeada";
      let tone: CalendarEventItem["tone"] = "slate";
      if (stopStatus === "reagendada" || outcome === "reagendar") {
        badge = "Reagendada";
        tone = "amber";
      } else if (outcome === "ausente") {
        badge = "Cliente ausente";
        tone = "red";
      } else if (stopStatus === "ignorada" || outcome === "sem_encomenda") {
        badge = "Sem encomenda";
        tone = "slate";
      } else if (stopStatus === "concluida") {
        badge = hasOrder ? "Visitada (c/ enc.)" : "Visitada";
        tone = "emerald";
      } else if (stopStatus === "em_curso") {
        badge = "Em visita";
        tone = "sky";
      }

      // Skip duplicating completed visits that already have a visible order card on same day unless filtering visits.
      if (hasOrder && statusFilter !== "visits") continue;

      items.push({
        id: `vis-${visit.id}`,
        kind: "visit",
        dateKey,
        timeLabel,
        title: companyName,
        subtitle: [badge, note || (sellerName ? `Resp.: ${sellerName}` : "")]
          .filter(Boolean)
          .join(" · "),
        badge,
        tone,
        targetId: visit.id,
      });
    }

    return items.sort((a, b) => a.timeLabel.localeCompare(b.timeLabel));
  }, [
    orders,
    visits,
    isAdmin,
    effectiveRole,
    canViewFinancials,
    currentUserId,
    companyFilter,
    sellerFilter,
    statusFilter,
    companyMap,
    routeMap,
    userMap,
    getOrderDisplayId,
    getOrderTotal,
  ]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const item of events) {
      const list = map.get(item.dateKey) ?? [];
      list.push(item);
      map.set(item.dateKey, list);
    }
    return map;
  }, [events]);

  const shiftPeriod = (direction: -1 | 1) => {
    const next = new Date(cursorDate);
    if (mode === "month") {
      next.setMonth(next.getMonth() + direction);
    } else if (mode === "week") {
      next.setDate(next.getDate() + direction * 7);
    } else {
      next.setDate(next.getDate() + direction);
    }
    setCursorDate(next);
  };

  const monthDays = useMemo(() => {
    const first = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const start = getMondayOfWeek(first);
    const days: Date[] = [];
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      days.push(d);
    }
    return days;
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const start = getMondayOfWeek(cursorDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursorDate]);

  const periodTitle = useMemo(() => {
    if (mode === "month") {
      return cursorDate.toLocaleDateString("pt-MZ", { month: "long", year: "numeric" });
    }
    if (mode === "week") {
      const start = weekDays[0]!;
      const end = weekDays[6]!;
      return `${start.toLocaleDateString("pt-MZ", { day: "2-digit", month: "short" })} — ${end.toLocaleDateString("pt-MZ", { day: "2-digit", month: "short", year: "numeric" })}`;
    }
    return cursorDate.toLocaleDateString("pt-MZ", {
      weekday: "long",
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  }, [mode, cursorDate, weekDays]);

  const currentDayKey = toIsoDateKey(cursorDate);
  const currentDayEvents = eventsByDate.get(currentDayKey) ?? [];

  const handleEventClick = (event: CalendarEventItem) => {
    if (event.kind === "order") {
      onOpenOrder(event.targetId);
    } else {
      onOpenVisit(event.targetId);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {showBackHome && (
            <button
              type="button"
              onClick={onBackHome}
              className="app-secondary-button mb-2 min-h-8 px-3 py-1 text-xs"
            >
              <ArrowLeft className="size-3.5" />
              Voltar ao menu principal
            </button>
          )}
          <h2 className="text-2xl font-bold tracking-tight text-app-text">
            Calendário de Encomendas e Visitas
          </h2>
          <p className="mt-0.5 text-sm text-app-muted">
            Consulte encomendas, datas previstas de entrega, visitas e reagendamentos por dia, semana ou mês.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-app-border bg-card p-1">
          {(["day", "week", "month"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setMode(option)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                mode === option
                  ? "bg-app-accent text-app-active-foreground"
                  : "text-app-muted hover:text-app-text"
              }`}
            >
              {option === "day" ? "Dia" : option === "week" ? "Semana" : "Mês"}
            </button>
          ))}
        </div>
      </div>

      <div className="app-card flex flex-wrap items-end gap-3 p-4">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => shiftPeriod(-1)}
            className="app-secondary-button size-9 px-0"
            aria-label="Período anterior"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursorDate(new Date())}
            className="app-secondary-button min-h-9 px-3 text-xs"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={() => shiftPeriod(1)}
            className="app-secondary-button size-9 px-0"
            aria-label="Próximo período"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
        <p className="min-w-[180px] flex-1 text-sm font-bold capitalize text-app-text">
          {periodTitle}
        </p>

        <select
          aria-label="Filtrar por empresa"
          className="app-select h-9 text-xs"
          value={companyFilter}
          onChange={(e) => setCompanyFilter(e.target.value)}
        >
          <option value="all">Todas as empresas</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        {isAdmin && (
          <select
            aria-label="Filtrar por vendedor"
            className="app-select h-9 text-xs"
            value={sellerFilter}
            onChange={(e) => setSellerFilter(e.target.value)}
          >
            <option value="all">Todos os vendedores</option>
            {sellerUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.username}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Filtrar por estado"
          className="app-select h-9 text-xs"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">Todos os estados</option>
          <option value="pending">Encomendas pendentes</option>
          <option value="warehouse">Faturadas / Armazém</option>
          <option value="completed">Concluídas</option>
          <option value="visits">Apenas visitas / reagendamentos</option>
        </select>
      </div>

      {mode === "month" && (
        <div className="app-card overflow-hidden">
          <div className="grid grid-cols-7 border-b border-app-border bg-app-shell/50 text-center text-xs font-semibold text-app-muted">
            {WEEKDAYS.map((day) => (
              <div key={day} className="px-2 py-2.5">
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-app-border">
            {monthDays.map((day) => {
              const key = toIsoDateKey(day);
              const inMonth = day.getMonth() === cursorDate.getMonth();
              const isToday = key === todayKey;
              const dayEvents = eventsByDate.get(key) ?? [];

              return (
                <div
                  key={key}
                  className={`min-h-[108px] p-1.5 sm:p-2 ${inMonth ? "bg-card" : "bg-app-shell/35"}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setCursorDate(day);
                      setMode("day");
                    }}
                    className={`mb-1 inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1 text-xs font-semibold tabular-nums transition ${
                      isToday
                        ? "bg-app-accent text-app-active-foreground"
                        : inMonth
                          ? "text-app-text hover:bg-muted"
                          : "text-app-muted/60 hover:bg-muted"
                    }`}
                  >
                    {day.getDate()}
                  </button>
                  <div className="space-y-1">
                    {dayEvents.slice(0, 3).map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => handleEventClick(ev)}
                        className={`flex w-full items-center gap-1 truncate rounded border px-1.5 py-0.5 text-left text-[10px] font-medium transition ${toneClass(ev.tone)}`}
                        title={`${ev.title} — ${ev.subtitle}`}
                      >
                        {ev.kind === "order" ? (
                          <Package className="size-3 shrink-0" />
                        ) : (
                          <MapPin className="size-3 shrink-0" />
                        )}
                        <span className="truncate">{ev.title}</span>
                      </button>
                    ))}
                    {dayEvents.length > 3 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCursorDate(day);
                          setMode("day");
                        }}
                        className="w-full px-1 text-left text-[10px] font-semibold text-app-muted hover:text-app-text"
                      >
                        +{dayEvents.length - 3} mais
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {mode === "week" && (
        <div className="grid gap-3 md:grid-cols-7">
          {weekDays.map((day) => {
            const key = toIsoDateKey(day);
            const isToday = key === todayKey;
            const dayEvents = eventsByDate.get(key) ?? [];
            return (
              <section key={key} className="app-card flex min-h-[240px] flex-col overflow-hidden">
                <div
                  className={`border-b border-app-border px-3 py-2 text-xs font-bold ${
                    isToday ? "bg-app-accent/15 text-success" : "bg-app-shell/50 text-app-text"
                  }`}
                >
                  {day.toLocaleDateString("pt-MZ", { weekday: "short", day: "2-digit" })}
                </div>
                <div className="flex-1 space-y-2 p-2">
                  {dayEvents.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => handleEventClick(ev)}
                      className={`w-full rounded-md border p-2 text-left text-[11px] transition ${toneClass(ev.tone)}`}
                    >
                      <p className="font-semibold leading-snug">{ev.title}</p>
                      <p className="mt-0.5 line-clamp-2 opacity-85">{ev.subtitle}</p>
                    </button>
                  ))}
                  {!dayEvents.length && (
                    <p className="py-6 text-center text-[11px] text-app-muted">Sem registos</p>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {mode === "day" && (
        <div className="app-card divide-y divide-app-border overflow-hidden">
          {currentDayEvents.length > 0 ? (
            currentDayEvents.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => handleEventClick(ev)}
                className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-muted/30"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={`grid size-9 shrink-0 place-items-center rounded-lg border ${toneClass(ev.tone)}`}
                  >
                    {ev.kind === "order" ? (
                      <Package className="size-4" />
                    ) : (
                      <MapPin className="size-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-app-text">{ev.title}</p>
                    <p className="mt-0.5 text-xs text-app-muted">{ev.subtitle}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span className="text-app-muted">{ev.timeLabel}</span>
                  <span className={`rounded-md border px-2.5 py-1 font-semibold ${toneClass(ev.tone)}`}>
                    {ev.badge}
                  </span>
                </div>
              </button>
            ))
          ) : (
            <div className="px-5 py-12 text-center text-sm text-app-muted">
              <CalendarIcon className="mx-auto mb-2 size-8 text-app-muted/50" />
              Sem encomendas ou visitas registadas para este dia.
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-3 text-xs text-app-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-amber-400" /> Pendente / Reagendada
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-sky-400" /> Armazém / Entrega prevista
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-emerald-500" /> Faturada / Concluída / Visitada
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-red-400" /> Cliente ausente
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-slate-300" /> Sem encomenda
        </span>
      </div>
    </div>
  );
}
