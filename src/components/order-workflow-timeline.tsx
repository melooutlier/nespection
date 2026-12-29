import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  RotateCcw,
  Send,
  Truck,
  UserCheck,
  Warehouse,
} from "lucide-react";
import {
  ORDER_STAGES,
  canAdvanceFromInvoicedToReceived,
  canRoleAdvanceToStage,
  canRoleIssueInvoice,
  canRoleRejectOrder,
  canRoleSendToWarehouse,
  deliveryConditionLabel,
  exceptionTypeLabel,
  formatDurationBetween,
  getNextStage,
  getStageDef,
  isDuplicateInvoiceNumber,
  operationalRoleLabel,
  validateDeliveryConfirmation,
  type DeliveryCondition,
  type OperationalRole,
  type OrderExceptionType,
  type OrderMeta,
  type OrderStageId,
} from "@/lib/operations-platform";

export interface StaffAssigneeOption {
  id: string;
  username: string;
  role: OperationalRole;
}

interface OrderWorkflowTimelineProps {
  orderId: string;
  orderCreatedAt: string;
  currentStage: OrderStageId;
  meta: OrderMeta;
  currentRole: OperationalRole;
  suggestedInvoiceNumber: string;
  allOrdersForDuplicateCheck: { id: string; notes: string | null }[];
  staffOptions: StaffAssigneeOption[];
  busy: boolean;
  onAdvanceStage: (
    nextStage: OrderStageId,
    note: string,
    options?: {
      expectedDeliveryDate?: string | undefined;
      invoiceNumber?: string | undefined;
      assignedDeliveryUserId?: string | undefined;
      assignedDeliveryUserName?: string | undefined;
      sendToWarehouse?: boolean | undefined;
    },
  ) => Promise<void>;
  onRejectOrder: (reason: string) => Promise<void>;
  onSendToWarehouse: (
    assignedWarehouseUserId?: string,
    assignedWarehouseUserName?: string,
    note?: string,
  ) => Promise<void>;
  onConfirmDelivery: (payload: {
    receivedBy: string;
    confirmedAt: string;
    condition: DeliveryCondition;
    notes: string;
  }) => Promise<void>;
  onRecordException: (type: OrderExceptionType, reason: string) => Promise<void>;
  onUpdateExpectedDelivery: (date: string) => Promise<void>;
  onOpenInvoice: () => void;
}

function toLocalDateTimeInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function OrderWorkflowTimeline({
  orderId,
  orderCreatedAt,
  currentStage,
  meta,
  currentRole,
  suggestedInvoiceNumber,
  allOrdersForDuplicateCheck,
  staffOptions,
  busy,
  onAdvanceStage,
  onRejectOrder,
  onSendToWarehouse,
  onConfirmDelivery,
  onRecordException,
  onUpdateExpectedDelivery,
  onOpenInvoice,
}: OrderWorkflowTimelineProps) {
  const [stepNote, setStepNote] = useState("");
  const [deliveryDate, setDeliveryDate] = useState(meta.expectedDeliveryDate ?? "");
  const [invoiceRef, setInvoiceRef] = useState(meta.invoiceNumber ?? suggestedInvoiceNumber);
  const [invoiceError, setInvoiceError] = useState("");
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [warehouseAssigneeId, setWarehouseAssigneeId] = useState(
    meta.assignedWarehouseUserId ?? "",
  );
  const [deliveryAssigneeId, setDeliveryAssigneeId] = useState(
    meta.assignedDeliveryUserId ?? "",
  );
  const [receivedBy, setReceivedBy] = useState(meta.deliveryConfirmation?.receivedBy ?? "");
  const [confirmedAt, setConfirmedAt] = useState(() =>
    toLocalDateTimeInput(meta.deliveryConfirmation?.confirmedAt),
  );
  const [deliveryCondition, setDeliveryCondition] = useState<DeliveryCondition>(
    meta.deliveryConfirmation?.condition ?? "completa",
  );
  const [deliveryNotes, setDeliveryNotes] = useState(meta.deliveryConfirmation?.notes ?? "");
  const [deliveryError, setDeliveryError] = useState("");
  const [showExceptionBox, setShowExceptionBox] = useState(false);
  const [exceptionType, setExceptionType] = useState<OrderExceptionType>("rutura_stock");
  const [exceptionReason, setExceptionReason] = useState("");

  useEffect(() => {
    setDeliveryDate(meta.expectedDeliveryDate ?? "");
    setInvoiceRef(meta.invoiceNumber ?? suggestedInvoiceNumber);
    setInvoiceError("");
    setDeliveryError("");
  }, [orderId, meta.expectedDeliveryDate, meta.invoiceNumber, suggestedInvoiceNumber]);

  const currentDef = getStageDef(currentStage);
  const nextStage = getNextStage(currentStage);
  const canAdvanceRole = nextStage ? canRoleAdvanceToStage(currentRole, nextStage.id) : false;
  const canReject = canRoleRejectOrder(currentRole, currentStage);
  const canSendWarehouse = canRoleSendToWarehouse(currentRole, currentStage, meta);
  const blockedWaitingWarehouseDispatch =
    nextStage?.id === "recebido_armazem" && !canAdvanceFromInvoicedToReceived(meta);
  const canEditDeliveryDate = currentRole === "admin" || (currentRole === "vendedor" && currentDef.step <= 3);
  const canIssueInvoice = canRoleIssueInvoice(currentRole, currentStage);
  const canViewInvoice = canIssueInvoice || (currentRole === "armazem_responsavel" && Boolean(meta.invoiceNumber));
  const canRecordException = currentRole === "admin" || currentRole === "armazem_responsavel";

  const warehouseUsers = staffOptions.filter((s) => s.role === "armazem_responsavel");
  const deliveryUsers = staffOptions.filter((s) => s.role === "armazem_responsavel");

  const timeline = meta.timeline ?? [];
  const exceptions = meta.exceptions ?? [];
  const lastEventAt = timeline.length > 0 ? timeline[timeline.length - 1]!.at : orderCreatedAt;
  const nowIso = new Date().toISOString();
  const liveCurrentDwell =
    currentStage === "concluido" ? null : formatDurationBetween(lastEventAt, nowIso);

  const handleAdvanceClick = async (sendToWarehouse = false) => {
    if (!nextStage) return;
    if (nextStage.id === "faturado") {
      const trimmedRef = invoiceRef.trim();
      if (!trimmedRef) {
        setInvoiceError("Indique a referência/número do documento FT/GR para evitar dupla faturação.");
        return;
      }
      if (isDuplicateInvoiceNumber(trimmedRef, orderId, allOrdersForDuplicateCheck)) {
        setInvoiceError(`A referência «${trimmedRef}» já está registada noutra encomenda.`);
        return;
      }
      setInvoiceError("");
      await onAdvanceStage(nextStage.id, stepNote, {
        expectedDeliveryDate: deliveryDate || undefined,
        invoiceNumber: trimmedRef,
        sendToWarehouse,
      });
      setStepNote("");
      return;
    }

    if (nextStage.id === "saiu_entrega") {
      const chosen = deliveryUsers.find((u) => u.id === deliveryAssigneeId);
      await onAdvanceStage(nextStage.id, stepNote, {
        expectedDeliveryDate: deliveryDate || undefined,
        assignedDeliveryUserId: chosen?.id,
        assignedDeliveryUserName: chosen?.username,
      });
      setStepNote("");
      return;
    }

    await onAdvanceStage(nextStage.id, stepNote, {
      expectedDeliveryDate: deliveryDate || undefined,
    });
    setStepNote("");
  };

  const handleDeliverySubmit = async () => {
    const check = validateDeliveryConfirmation({
      receivedBy,
      confirmedAt,
      condition: deliveryCondition,
      notes: deliveryNotes,
    });
    if (!check.ok) {
      setDeliveryError(check.error);
      return;
    }
    setDeliveryError("");
    await onConfirmDelivery({
      receivedBy: receivedBy.trim(),
      confirmedAt: new Date(confirmedAt).toISOString(),
      condition: deliveryCondition,
      notes: deliveryNotes.trim(),
    });
  };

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
            {liveCurrentDwell && (
              <span className="ml-2 inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 tabular-nums">
                <Clock className="size-3" />
                Nesta etapa há {liveCurrentDwell}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canRecordException && (
            <button
              type="button"
              onClick={() => setShowExceptionBox((v) => !v)}
              className="app-secondary-button min-h-9 gap-1.5 px-3 text-xs"
            >
              <AlertTriangle className="size-3.5 text-amber-600" />
              Registar exceção
            </button>
          )}
          {canViewInvoice && (
            <button
              type="button"
              onClick={onOpenInvoice}
              className="app-secondary-button min-h-9 gap-1.5 px-3 text-xs"
            >
              <FileText className="size-3.5" />
              {currentRole === "armazem_responsavel" ? "Ver Fatura" : "Emitir Fatura"}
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

      {/* Controlled dispatch / read-only / rejection indicators */}
      {meta.lastRejectionReason && currentStage === "pendente_primavera" && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
          <RotateCcw className="mt-0.5 size-4 shrink-0 text-red-600" />
          <div>
            <p className="font-semibold">Encomenda devolvida pela direção</p>
            <p className="mt-0.5">{meta.lastRejectionReason}</p>
          </div>
        </div>
      )}

      {meta.sentToWarehouseAt && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900">
          <Warehouse className="size-4 shrink-0 text-emerald-700" />
          <span>
            Enviada ao armazém em{" "}
            <strong className="tabular-nums">
              {new Date(meta.sentToWarehouseAt).toLocaleString("pt-MZ")}
            </strong>
            {meta.sentToWarehouseBy ? ` por ${meta.sentToWarehouseBy}` : ""}.
            {meta.assignedWarehouseUserName
              ? ` Responsável atribuído: ${meta.assignedWarehouseUserName}.`
              : ""}
            {currentStage === "faturado"
              ? " Disponível para o Armazenista avançar para 05 - Recebido."
              : ""}
          </span>
        </div>
      )}

      {meta.assignedDeliveryUserName && currentDef.step >= 8 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-sky-200 bg-sky-50/70 px-4 py-2.5 text-xs text-sky-900">
          <Truck className="size-4 shrink-0 text-sky-700" />
          <span>
            Atribuída à entrega: <strong>{meta.assignedDeliveryUserName}</strong>
          </span>
        </div>
      )}

      {/* Record exception panel (preserves history) */}
      {showExceptionBox && canRecordException && (
        <div className="space-y-2.5 rounded-lg border border-amber-200 bg-amber-50/60 p-4 text-xs">
          <p className="font-semibold text-amber-950">
            Registar exceção operacional (não apaga o histórico)
          </p>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Tipo de exceção"
              value={exceptionType}
              onChange={(e) => setExceptionType(e.target.value as OrderExceptionType)}
              className="app-select h-9 bg-white text-xs"
            >
              <option value="rutura_stock">Rutura pós-faturação</option>
              <option value="atraso">Atraso operacional</option>
              <option value="entrega_parcial">Entrega parcial</option>
              <option value="devolucao">Devolução</option>
              {currentRole === "admin" && <option value="rejeicao">Rejeição / Observação</option>}
            </select>
            <input
              type="text"
              value={exceptionReason}
              onChange={(e) => setExceptionReason(e.target.value)}
              placeholder="Descreva o motivo ou ocorrência..."
              className="app-input min-w-[220px] flex-1 bg-white py-2 text-xs"
            />
            <button
              type="button"
              disabled={busy || !exceptionReason.trim()}
              onClick={async () => {
                await onRecordException(exceptionType, exceptionReason.trim());
                setExceptionReason("");
                setShowExceptionBox(false);
              }}
              className="app-button min-h-9 px-3.5 text-xs disabled:opacity-50"
            >
              Guardar exceção
            </button>
          </div>
        </div>
      )}

      {/* Controlled Admin send-to-warehouse gate on Stage 04 */}
      {canSendWarehouse && (
        <div className="space-y-2.5 rounded-lg border border-emerald-300 bg-emerald-50/80 p-4 text-xs">
          <p className="font-bold text-emerald-950">
            Passo obrigatório antes da receção no Armazém (04 → 05)
          </p>
          <p className="text-emerald-900">
            Confirme o envio desta encomenda faturada ({meta.invoiceNumber ?? "s/ ref."}) para o
            armazém. A transição para <strong>05 - Recebido</strong> permanece bloqueada até este
            envio explícito.
          </p>
          <div className="flex flex-wrap gap-2">
            {warehouseUsers.length > 0 && (
              <select
                aria-label="Armazenista designado (opcional)"
                value={warehouseAssigneeId}
                onChange={(e) => setWarehouseAssigneeId(e.target.value)}
                className="app-select h-9 bg-white text-xs"
              >
                <option value="">Armazenista (qualquer)</option>
                {warehouseUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.username} ({operationalRoleLabel(u.role)})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const chosen = warehouseUsers.find((u) => u.id === warehouseAssigneeId);
                await onSendToWarehouse(chosen?.id, chosen?.username, stepNote.trim() || undefined);
                setStepNote("");
              }}
              className="app-button min-h-9 gap-1.5 px-4 text-xs disabled:opacity-50"
            >
              <Warehouse className="size-3.5" />
              Enviar para o Armazém
            </button>
          </div>
        </div>
      )}

      {/* Action panel for advancing stage + expected delivery date */}
      <div className="grid gap-3 rounded-lg border border-app-border bg-card p-4 lg:grid-cols-[minmax(0,1fr)_220px]">
        <div className="space-y-3">
          {nextStage ? (
            blockedWaitingWarehouseDispatch ? (
              <div className="flex items-start gap-2 text-xs text-amber-800">
                <Warehouse className="mt-0.5 size-4 shrink-0" />
                <span>
                  A aguardar envio explícito do Administrador para o Armazém antes de confirmar a
                  etapa <strong>05 - Recebido</strong>.
                </span>
              </div>
            ) : canAdvanceRole ? (
              nextStage.id === "concluido" ? (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-app-text">
                    Confirmação de Entrega (Etapa 09)
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="text-[11px] font-medium text-app-muted">
                      Nome de quem recebeu *
                      <input
                        type="text"
                        value={receivedBy}
                        onChange={(e) => setReceivedBy(e.target.value)}
                        placeholder="Ex.: Carlos M."
                        className="app-input mt-1 py-2 text-xs"
                      />
                    </label>
                    <label className="text-[11px] font-medium text-app-muted">
                      Data e hora da confirmação *
                      <input
                        type="datetime-local"
                        value={confirmedAt}
                        onChange={(e) => setConfirmedAt(e.target.value)}
                        className="app-input mt-1 py-2 text-xs"
                      />
                    </label>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[180px_minmax(0,1fr)]">
                    <label className="text-[11px] font-medium text-app-muted">
                      Resultado da entrega
                      <select
                        value={deliveryCondition}
                        onChange={(e) => setDeliveryCondition(e.target.value as DeliveryCondition)}
                        className="app-select mt-1 h-9 w-full text-xs"
                      >
                        <option value="completa">Entrega completa</option>
                        <option value="parcial">Entrega parcial</option>
                        <option value="atraso">Com atraso</option>
                        <option value="devolucao">Devolução</option>
                      </select>
                    </label>
                    <label className="text-[11px] font-medium text-app-muted">
                      Observações {deliveryCondition !== "completa" ? "*" : "(opcional)"}
                      <input
                        type="text"
                        value={deliveryNotes}
                        onChange={(e) => setDeliveryNotes(e.target.value)}
                        placeholder={
                          deliveryCondition !== "completa"
                            ? "Obrigatório para atraso, devolução ou entrega parcial..."
                            : "Notas da entrega (opcional)..."
                        }
                        className="app-input mt-1 py-2 text-xs"
                      />
                    </label>
                  </div>
                  {deliveryError && (
                    <p className="text-xs font-medium text-destructive">{deliveryError}</p>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeliverySubmit()}
                    className="app-button min-h-9 gap-1.5 px-4 text-xs disabled:opacity-50"
                  >
                    <CheckCircle2 className="size-3.5" />
                    Confirmar Entrega (Concluído)
                  </button>
                </div>
              ) : (
                <>
                  <p className="text-xs font-semibold text-app-text">
                    Próxima etapa:{" "}
                    <span className="text-success">
                      {String(nextStage.step).padStart(2, "0")}. {nextStage.label}
                    </span>
                    <span className="ml-1.5 font-normal text-app-muted">
                      ({nextStage.description})
                    </span>
                  </p>

                  {nextStage.id === "faturado" && (
                    <div className="space-y-1.5 rounded-md border border-app-border bg-app-shell/35 p-3">
                      <label className="block text-[11px] font-semibold text-app-text">
                        Referência / Número do documento FT/GR (Primavera ou interno) *
                        <input
                          type="text"
                          value={invoiceRef}
                          onChange={(e) => {
                            setInvoiceRef(e.target.value);
                            setInvoiceError("");
                          }}
                          placeholder="Ex.: FT 2026/0012"
                          className="app-input mt-1 bg-card py-2 text-xs tabular-nums"
                        />
                      </label>
                      {invoiceError && (
                        <p className="text-xs font-medium text-destructive">{invoiceError}</p>
                      )}
                      <p className="text-[11px] text-app-muted">
                        Anti-dupla faturação: o número não pode repetir outra encomenda e bloqueia
                        edições do vendedor após aprovação.
                      </p>
                    </div>
                  )}

                  {nextStage.id === "saiu_entrega" && deliveryUsers.length > 0 && (
                    <label className="block text-[11px] font-semibold text-app-text">
                      Responsável pela entrega (opcional)
                      <select
                        value={deliveryAssigneeId}
                        onChange={(e) => setDeliveryAssigneeId(e.target.value)}
                        className="app-select mt-1 h-9 w-full max-w-xs text-xs"
                      >
                        <option value="">Qualquer armazenista</option>
                        {deliveryUsers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.username} ({operationalRoleLabel(u.role)})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={stepNote}
                      onChange={(e) => setStepNote(e.target.value)}
                      placeholder="Observação ou motivo de atraso (opcional)..."
                      className="app-input min-w-[200px] flex-1 py-2 text-xs"
                    />
                    {nextStage.id === "faturado" && currentRole === "admin" ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAdvanceClick(true)}
                          className="app-button min-h-9 gap-1.5 px-3.5 text-xs disabled:opacity-50"
                        >
                          <Warehouse className="size-3.5" />
                          Faturar e Enviar ao Armazém
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAdvanceClick(false)}
                          className="app-secondary-button min-h-9 gap-1.5 px-3.5 text-xs disabled:opacity-50"
                        >
                          <Send className="size-3.5" />
                          Aprovar e Faturar
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAdvanceClick(false)}
                        className="app-button min-h-9 gap-1.5 px-3.5 text-xs disabled:opacity-50"
                      >
                        <Send className="size-3.5" />
                        {nextStage.id === "faturado"
                          ? "Aprovar e Faturar"
                          : `Avançar: ${nextStage.label}`}
                      </button>
                    )}
                    {canReject && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setShowRejectBox((v) => !v)}
                        className="app-secondary-button min-h-9 gap-1.5 border-red-200 px-3 text-xs text-destructive hover:bg-red-50"
                      >
                        <RotateCcw className="size-3.5" />
                        Devolver / Rejeitar
                      </button>
                    )}
                  </div>

                  {canReject && showRejectBox && (
                    <div className="flex flex-wrap gap-2 rounded-md border border-red-200 bg-red-50/70 p-3">
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Motivo obrigatório para devolver ao vendedor..."
                        className="app-input min-w-[200px] flex-1 bg-white py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy || !rejectReason.trim()}
                        onClick={async () => {
                          await onRejectOrder(rejectReason.trim());
                          setRejectReason("");
                          setShowRejectBox(false);
                        }}
                        className="inline-flex min-h-9 items-center rounded-lg bg-destructive px-3 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        Confirmar devolução
                      </button>
                    </div>
                  )}
                </>
              )
            ) : (
              <div className="flex items-center gap-2 text-xs text-app-muted">
                <UserCheck className="size-4 shrink-0 text-app-muted" />
                <span>
                  {currentRole === "vendedor" && currentDef.step >= 4 ? (
                    <>
                      Modo apenas leitura após faturação. Próxima etapa (
                      <strong>{nextStage.label}</strong>) gerida por:{" "}
                      <strong>{nextStage.allowedRoles.map(operationalRoleLabel).join(" / ")}</strong>.
                    </>
                  ) : (
                    <>
                      A etapa seguinte (<strong>{nextStage.label}</strong>) só pode ser executada
                      por:{" "}
                      <strong>{nextStage.allowedRoles.map(operationalRoleLabel).join(" / ")}</strong>.
                    </>
                  )}
                </span>
              </div>
            )
          ) : (
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-success">
                <CheckCircle2 className="size-4 shrink-0" />
                <span>Ciclo operacional concluído (9/9 etapas finalizadas).</span>
              </div>
              {meta.deliveryConfirmation && (
                <p className="text-slate-600">
                  Recebido por <strong>{meta.deliveryConfirmation.receivedBy}</strong> em{" "}
                  <span className="tabular-nums">
                    {new Date(meta.deliveryConfirmation.confirmedAt).toLocaleString("pt-MZ")}
                  </span>{" "}
                  · {deliveryConditionLabel(meta.deliveryConfirmation.condition)}
                  {meta.deliveryConfirmation.notes
                    ? ` — ${meta.deliveryConfirmation.notes}`
                    : ""}
                </p>
              )}
            </div>
          )}
        </div>

        <label className="text-xs font-semibold text-app-text">
          Data prevista de entrega
          <div className="mt-1 flex gap-1.5">
            <input
              type="date"
              disabled={!canEditDeliveryDate || busy}
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className="app-input h-9 flex-1 py-1.5 text-xs disabled:opacity-60"
            />
            {canEditDeliveryDate && (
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

      {/* Exceptions history (preserved without deletion) */}
      {exceptions.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
            Exceções e ocorrências ({exceptions.length})
          </p>
          <div className="space-y-1.5">
            {exceptions.map((ex) => (
              <div
                key={ex.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-950"
              >
                <div>
                  <span className="font-semibold">{exceptionTypeLabel(ex.type)}</span>
                  <span className="text-amber-800">
                    {" "}
                    · {ex.actorName} ({operationalRoleLabel(ex.actorRole)})
                  </span>
                  <p className="mt-0.5 text-amber-900">{ex.reason}</p>
                </div>
                <span className="text-[11px] text-amber-800 tabular-nums">
                  {new Date(ex.at).toLocaleString("pt-MZ")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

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
                      <span
                        className={`inline-flex h-5 items-center rounded px-1.5 text-[10px] font-bold text-white tabular-nums ${
                          event.actionType === "rejeicao" || event.actionType === "excecao"
                            ? "bg-amber-600"
                            : event.actionType === "envio_armazem"
                              ? "bg-emerald-700"
                              : "bg-slate-900"
                        }`}
                      >
                        {String(stageInfo.step).padStart(2, "0")}
                      </span>
                      <span className="font-semibold text-app-text">
                        {event.actionType === "rejeicao"
                          ? "Devolvida ao Primavera"
                          : event.actionType === "envio_armazem"
                            ? "Enviada para o Armazém"
                            : event.actionType === "excecao"
                              ? "Exceção registada"
                              : event.actionType === "entrega"
                                ? "Entrega confirmada"
                                : stageInfo.label}
                      </span>
                      <span className="text-app-muted">
                        · {event.actorName} ({operationalRoleLabel(event.actorRole)})
                      </span>
                    </div>
                    {event.note && <p className="mt-1 text-slate-600">{event.note}</p>}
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
            Encomenda registada em {new Date(orderCreatedAt).toLocaleString("pt-MZ")}. As próximas
            transições de estado ficarão registadas aqui com responsável, hora e tempo por etapa.
          </p>
        )}
      </div>
    </div>
  );
}
