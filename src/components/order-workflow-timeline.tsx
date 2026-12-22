import { useState } from "react";
import {
  CheckCircle2,
  Clock,
  FileText,
  Send,
  UserCheck,
} from "lucide-react";
import {
  ORDER_STAGES,
  canRoleAdvanceToStage,
  formatDurationBetween,
  getNextStage,
  getStageDef,
  operationalRoleLabel,
  type OperationalRole,
  type OrderMeta,
  type OrderStageId,
} from "@/lib/operations-platform";

interface OrderWorkflowTimelineProps {
  orderId: string;
  orderCreatedAt: string;
  currentStage: OrderStageId;
  meta: OrderMeta;
  currentRole: OperationalRole;
  busy: boolean;
  onAdvanceStage: (nextStage: OrderStageId, note: string, expectedDeliveryDate?: string) => Promise<void>;
  onUpdateExpectedDelivery: (date: string) => Promise<void>;
  onOpenInvoice: () => void;
}

export function OrderWorkflowTimeline({
  orderCreatedAt,
  currentStage,
  meta,
  currentRole,
  busy,
  onAdvanceStage,
  onUpdateExpectedDelivery,
  onOpenInvoice,
}: OrderWorkflowTimelineProps) {
  const [stepNote, setStepNote] = useState("");
  const [deliveryDate, setDeliveryDate] = useState(meta.expectedDeliveryDate ?? "");

  const currentDef = getStageDef(currentStage);
  const nextStage = getNextStage(currentStage);
  const canAdvance = nextStage ? canRoleAdvanceToStage(currentRole, nextStage.id) : false;
  const canEditDelivery = currentRole === "admin" || currentRole === "vendedor";
  const canIssueInvoice =
    currentRole === "admin" ||
    ["faturado", "recebido_armazem", "em_preparacao", "pronto_entrega", "saiu_entrega", "concluido"].includes(
      currentStage,
    );

  const timeline = meta.timeline ?? [];

  return (
    <div className="space-y-5 border-t border-app-border bg-app-shell/25 px-5 py-5 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-app-text">
            Fluxo Operacional & Timeline ({currentDef.step}/9)
          </h3>
          <p className="mt-0.5 text-xs text-app-muted">
            Estado atual: <strong className="text-app-text">{currentDef.label}</strong> —{" "}
            {currentDef.description}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canIssueInvoice && (
            <button
              type="button"
              onClick={onOpenInvoice}
              className="app-secondary-button min-h-9 gap-1.5 px-3 text-xs"
            >
              <FileText className="size-3.5" />
              Emitir Fatura
            </button>
          )}
          {meta.invoiceNumber && (
            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 tabular-nums">
              {meta.invoiceNumber}
            </span>
          )}
        </div>
      </div>

      {/* Horizontal 9-stage progress strip */}
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-9">
        {ORDER_STAGES.map((stage) => {
          const completed = stage.step < currentDef.step || currentStage === "concluido";
          const isCurrent = stage.id === currentStage && currentStage !== "concluido";
          return (
            <div
              key={stage.id}
              className={`rounded-md border px-2 py-2 text-center transition ${
                completed
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : isCurrent
                    ? "border-app-accent bg-app-accent/15 text-app-text ring-1 ring-app-accent/30"
                    : "border-app-border bg-card text-app-muted"
              }`}
              title={`${stage.step}. ${stage.label} — ${stage.description}`}
            >
              <p className="text-[10px] font-bold tabular-nums">
                {String(stage.step).padStart(2, "0")}
              </p>
              <p className="mt-0.5 truncate text-[10px] font-medium">{stage.label}</p>
            </div>
          );
        })}
      </div>

      {/* Action panel for advancing stage + expected delivery date */}
      <div className="grid gap-3 rounded-lg border border-app-border bg-card p-4 lg:grid-cols-[minmax(0,1fr)_220px]">
        <div className="space-y-2.5">
          {nextStage ? (
            canAdvance ? (
              <>
                <p className="text-xs font-semibold text-app-text">
                  Próxima etapa: <span className="text-success">{nextStage.step}. {nextStage.label}</span>
                  <span className="ml-1.5 font-normal text-app-muted">({nextStage.description})</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={stepNote}
                    onChange={(e) => setStepNote(e.target.value)}
                    placeholder="Observação ou motivo de atraso (opcional)..."
                    className="app-input min-w-[200px] flex-1 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      await onAdvanceStage(nextStage.id, stepNote, deliveryDate || undefined);
                      setStepNote("");
                    }}
                    className="app-button min-h-9 gap-1.5 px-3.5 text-xs disabled:opacity-50"
                  >
                    <Send className="size-3.5" />
                    {nextStage.id === "faturado"
                      ? "Confirmar e Faturar"
                      : `Avançar para: ${nextStage.label}`}
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 text-xs text-app-muted">
                <UserCheck className="size-4 shrink-0 text-app-muted" />
                <span>
                  A etapa seguinte (<strong>{nextStage.label}</strong>) só pode ser executada por:{" "}
                  <strong>{nextStage.allowedRoles.map(operationalRoleLabel).join(" / ")}</strong>.
                </span>
              </div>
            )
          ) : (
            <div className="flex items-center gap-2 text-xs font-semibold text-success">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>Ciclo operacional concluído (9/9 etapas finalizadas).</span>
            </div>
          )}
        </div>

        <label className="text-xs font-semibold text-app-text">
          Data prevista de entrega
          <div className="mt-1 flex gap-1.5">
            <input
              type="date"
              disabled={!canEditDelivery || busy}
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className="app-input h-9 flex-1 py-1.5 text-xs disabled:opacity-60"
            />
            {canEditDelivery && (
              <button
                type="button"
                disabled={busy || deliveryDate === (meta.expectedDeliveryDate ?? "")}
                onClick={() => void onUpdateExpectedDelivery(deliveryDate)}
                className="app-secondary-button h-9 px-2.5 text-xs disabled:opacity-40"
              >
                OK
              </button>
            )}
          </div>
        </label>
      </div>

      {/* Individual chronological audit timeline */}
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-app-muted">
          Histórico de atualizações
        </p>
        {timeline.length > 0 ? (
          <div className="space-y-2">
            {timeline.map((event, idx) => {
              const stageInfo = getStageDef(event.stage);
              const prevTime = idx > 0 ? timeline[idx - 1]!.at : orderCreatedAt;
              const dwell = idx > 0 ? formatDurationBetween(prevTime, event.at) : "Início";
              return (
                <div
                  key={event.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-app-border bg-card px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-5 items-center rounded bg-slate-900 px-1.5 text-[10px] font-bold text-white tabular-nums">
                        {String(stageInfo.step).padStart(2, "0")}
                      </span>
                      <span className="font-semibold text-app-text">{stageInfo.label}</span>
                      <span className="text-app-muted">
                        · {event.actorName} ({operationalRoleLabel(event.actorRole)})
                      </span>
                    </div>
                    {event.note && (
                      <p className="mt-1 text-slate-600">{event.note}</p>
                    )}
                  </div>
                  <div className="text-right text-[11px] text-app-muted tabular-nums">
                    <p>{new Date(event.at).toLocaleString("pt-MZ")}</p>
                    <p className="mt-0.5 inline-flex items-center gap-1">
                      <Clock className="size-3" />
                      {dwell}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-app-border bg-card px-4 py-3 text-xs text-app-muted">
            Encomenda registada em {new Date(orderCreatedAt).toLocaleString("pt-MZ")}. As próximas transições de estado ficarão registadas aqui com responsável, hora e tempo por etapa.
          </p>
        )}
      </div>
    </div>
  );
}
