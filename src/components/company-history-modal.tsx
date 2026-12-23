import { useMemo, useState } from "react";
import { MapPin, Package, X } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import {
  parseVisitNoteOutcome,
  toRouteStopStatus,
  visitOutcomeLabel,
} from "@/lib/domain-architecture";
import {
  computeCompanyMetrics,
  deliveryConditionLabel,
  getStageDef,
  isDateInPeriod,
  parseOrderMetaNote,
  resolveOrderStage,
  type CompanyPeriodFilter,
} from "@/lib/operations-platform";

type Company = Tables<"companies">;
type Zone = Tables<"zones">;
type Order = Tables<"orders">;
type DailyRoute = Tables<"daily_routes">;
type RouteVisit = Tables<"route_visits">;

interface CompanyHistoryModalProps {
  open: boolean;
  company: Company | null;
  zones: Zone[];
  orders: Order[];
  visits: RouteVisit[];
  routes: DailyRoute[];
  users: { id: string; username: string }[];
  getOrderDisplayId: (order: Order) => string;
  getOrderTotal: (orderId: string) => number;
  canViewFinancials?: boolean;
  onClose: () => void;
}

export function CompanyHistoryModal({
  open,
  company,
  zones,
  orders,
  visits,
  routes,
  users,
  getOrderDisplayId,
  getOrderTotal,
  canViewFinancials = true,
  onClose,
}: CompanyHistoryModalProps) {
  const [period, setPeriod] = useState<CompanyPeriodFilter>("all");

  const metrics = useMemo(() => {
    if (!company) return null;
    return computeCompanyMetrics({
      companyId: company.id,
      orders,
      visits,
      period,
    });
  }, [company, orders, visits, period]);

  const timelineItems = useMemo(() => {
    if (!company) return [];
    const routeMap = new Map(routes.map((r) => [r.id, r]));
    const userMap = new Map(users.map((u) => [u.id, u.username]));

    const orderEntries = orders
      .filter(
        (o) =>
          o.company_id === company.id &&
          o.status !== "draft" &&
          isDateInPeriod(o.created_at, period),
      )
      .map((order) => {
        const stage = resolveOrderStage(order.status, order.notes);
        const stageDef = getStageDef(stage);
        const { meta, visibleNote } = parseOrderMetaNote(order.notes);
        const total = getOrderTotal(order.id);
        const deliveryInfo = meta.deliveryConfirmation
          ? `Recebido por ${meta.deliveryConfirmation.receivedBy} (${deliveryConditionLabel(meta.deliveryConfirmation.condition)})`
          : null;
        return {
          id: `o-${order.id}`,
          kind: "order" as const,
          at: order.created_at,
          title: `Encomenda ${getOrderDisplayId(order)}`,
          badge: stageDef.label,
          actor: userMap.get(order.created_by) ?? "Vendedor",
          detail: [
            canViewFinancials
              ? `${total.toLocaleString("pt-MZ", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })} MT`
              : null,
            deliveryInfo,
            visibleNote || null,
          ]
            .filter(Boolean)
            .join(" · "),
        };
      });

    const visitEntries = visits
      .filter((v) => {
        const refDate = v.completed_at ?? v.created_at;
        return v.company_id === company.id && isDateInPeriod(refDate, period);
      })
      .map((visit) => {
        const route = routeMap.get(visit.route_id);
        const state = toRouteStopStatus(visit.status, visit.notes);
        const { outcome, note } = parseVisitNoteOutcome(visit.notes);
        const badge = outcome
          ? visitOutcomeLabel(outcome)
          : state === "concluida"
            ? "Concluída"
            : state === "reagendada"
              ? "Reagendada"
              : state === "em_curso"
                ? "Em curso"
                : state === "ignorada"
                  ? "Sem encomenda"
                  : "Agendada";
        return {
          id: `v-${visit.id}`,
          kind: "visit" as const,
          at: visit.completed_at ?? route?.route_date ?? visit.created_at,
          title: route?.notes?.trim() || (route ? `Visita · Rota de ${route.route_date}` : "Visita comercial"),
          badge,
          actor: route ? userMap.get(route.assigned_user_id) ?? "Vendedor" : "Vendedor",
          detail: note || "Sem observações registadas.",
        };
      });

    return [...orderEntries, ...visitEntries].sort((a, b) => b.at.localeCompare(a.at));
  }, [company, orders, visits, routes, users, period, getOrderDisplayId, getOrderTotal, canViewFinancials]);

  if (!open || !company || !metrics) return null;

  const zone = company.zone_id ? zones.find((z) => z.id === company.zone_id) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-[1px] sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Histórico da empresa ${company.name}`}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-xl font-bold text-slate-900">{company.name}</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {[
                zone ? `${zone.area} · ${zone.name}` : "Sem zona",
                company.address,
                company.reference,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Filtrar período"
              value={period}
              onChange={(e) => setPeriod(e.target.value as CompanyPeriodFilter)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="all">Todo o período</option>
              <option value="month">Este mês</option>
              <option value="30d">Últimos 30 dias</option>
              <option value="90d">Últimos 90 dias</option>
            </select>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex size-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-100"
              aria-label="Fechar histórico da empresa"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-[11px] font-medium text-slate-500">Visitas realizadas</p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                {metrics.totalVisits}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
              <p className="text-[11px] font-medium text-emerald-700">Bem-sucedidas</p>
              <p className="mt-1 text-2xl font-bold text-emerald-800 tabular-nums">
                {metrics.successfulVisits}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-[11px] font-medium text-slate-500">Sem sucesso</p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                {metrics.unsuccessfulVisits}
              </p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5">
              <p className="text-[11px] font-medium text-amber-800">Reagendadas</p>
              <p className="mt-1 text-2xl font-bold text-amber-900 tabular-nums">
                {metrics.rescheduledVisits}
              </p>
            </div>
            <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-3.5">
              <p className="text-[11px] font-medium text-sky-800">Conversão</p>
              <p className="mt-1 text-2xl font-bold text-sky-900 tabular-nums">
                {metrics.conversionRate}%
              </p>
              <p className="text-[10px] text-sky-700 tabular-nums">
                {metrics.ordersFromVisits} enc. de visitas
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 text-xs text-slate-600">
            <span>
              Total de encomendas: <strong className="text-slate-900 tabular-nums">{metrics.totalOrders}</strong>
            </span>
            <span>·</span>
            <span>
              Pendentes: <strong className="text-slate-900 tabular-nums">{metrics.pendingOrders}</strong>
            </span>
            <span>·</span>
            <span>
              Concluídas: <strong className="text-slate-900 tabular-nums">{metrics.completedOrders}</strong>
            </span>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Timeline comercial cronológica
            </h3>
            {timelineItems.length > 0 ? (
              <div className="space-y-2">
                {timelineItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-md border ${
                          item.kind === "order"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-slate-50 text-slate-600"
                        }`}
                      >
                        {item.kind === "order" ? (
                          <Package className="size-4" />
                        ) : (
                          <MapPin className="size-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {item.badge}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600">{item.detail}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">Responsável: {item.actor}</p>
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {new Date(item.at).toLocaleString("pt-MZ")}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center text-xs text-slate-500">
                Sem atividades registadas para esta empresa no período seleccionado.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
