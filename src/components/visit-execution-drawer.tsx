import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  ShoppingCart,
  X,
} from "lucide-react";
import {
  parseVisitNoteOutcome,
  routeStopStatusLabel,
  visitOutcomeLabel,
  type RouteStopStatus,
  type VisitOutcome,
} from "@/lib/domain-architecture";

export interface ActiveVisitDrawerData {
  visitId: string;
  routeId: string;
  stopNumber: number;
  clientId: string;
  clientName: string;
  clientAddress?: string | null;
  clientReference?: string | null;
  zoneLabel?: string | null;
  stopStatus: RouteStopStatus;
  rawNotes: string | null;
  checkinAt: string | null;
  checkoutAt: string | null;
  linkedOrdersCount: number;
}

interface VisitExecutionDrawerProps {
  open: boolean;
  visit: ActiveVisitDrawerData | null;
  busy: boolean;
  onClose: () => void;
  onSaveNote: (visitId: string, note: string, outcome: VisitOutcome | null) => Promise<void>;
  onCreateOrder: (visit: ActiveVisitDrawerData, note: string) => Promise<void>;
  onCompleteWithoutOrder: (
    visitId: string,
    outcome: Exclude<VisitOutcome, "com_encomenda">,
    note: string,
  ) => Promise<void>;
}

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleTimeString("pt-MZ", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function badgeClass(status: RouteStopStatus): string {
  switch (status) {
    case "concluida":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "em_curso":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "reagendada":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "ignorada":
      return "bg-slate-100 text-slate-600 border-slate-200";
    case "pendente":
      return "bg-slate-50 text-slate-700 border-slate-200";
  }
}

export function VisitExecutionDrawer({
  open,
  visit,
  busy,
  onClose,
  onSaveNote,
  onCreateOrder,
  onCompleteWithoutOrder,
}: VisitExecutionDrawerProps) {
  const [note, setNote] = useState("");
  const [selectedOutcome, setSelectedOutcome] =
    useState<Exclude<VisitOutcome, "com_encomenda">>("sem_encomenda");
  const [confirmingClose, setConfirmingClose] = useState(false);

  const visitId = visit?.visitId ?? null;
  const rawNotes = visit?.rawNotes ?? null;

  useEffect(() => {
    if (!visitId) return;
    const parsed = parseVisitNoteOutcome(rawNotes);
    setNote(parsed.note);
    if (
      parsed.outcome === "sem_encomenda" ||
      parsed.outcome === "ausente" ||
      parsed.outcome === "reagendar"
    ) {
      setSelectedOutcome(parsed.outcome);
    } else {
      setSelectedOutcome("sem_encomenda");
    }
    setConfirmingClose(false);
  }, [visitId, rawNotes]);

  if (!open || !visit) return null;

  const parsedCurrent = parseVisitNoteOutcome(visit.rawNotes);
  const isClosed =
    visit.stopStatus === "concluida" ||
    visit.stopStatus === "ignorada" ||
    visit.stopStatus === "reagendada";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Execução da visita a ${visit.clientName}`}
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-6 items-center rounded-md bg-slate-900 px-2 text-xs font-semibold text-white tabular-nums">
                Paragem #{visit.stopNumber}
              </span>
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${badgeClass(visit.stopStatus)}`}
              >
                {routeStopStatusLabel(visit.stopStatus)}
              </span>
            </div>
            <h2 className="mt-2 truncate text-lg font-bold text-slate-900">
              {visit.clientName}
            </h2>
            {visit.zoneLabel || visit.clientAddress || visit.clientReference ? (
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                <MapPin className="size-3.5 shrink-0 text-slate-400" />
                <span className="truncate">
                  {[visit.zoneLabel, visit.clientAddress, visit.clientReference]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
            aria-label="Fechar painel da visita"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Check-in
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-900 tabular-nums">
                <Clock className="size-3.5 text-emerald-600" />
                {formatDateTime(visit.checkinAt)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Check-out
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-900 tabular-nums">
                <CheckCircle2 className="size-3.5 text-slate-400" />
                {formatDateTime(visit.checkoutAt)}
              </p>
            </div>
            {parsedCurrent.outcome ? (
              <div className="col-span-2 border-t border-slate-200 pt-2">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                  Desfecho registado
                </p>
                <p className="mt-0.5 text-sm font-semibold text-slate-800">
                  {visitOutcomeLabel(parsedCurrent.outcome)}
                </p>
              </div>
            ) : null}
          </div>

          {isClosed ? (
            <>
              <div className="space-y-2">
                <p className="text-sm font-semibold text-slate-900">Descrição / Nota da visita</p>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-sm text-slate-700 whitespace-pre-wrap">
                  {parsedCurrent.note || "Sem observações registadas."}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
                <p className="flex items-center gap-2 font-semibold">
                  {visit.stopStatus === "concluida" ? (
                    <CheckCircle2 className="size-4 text-emerald-600" />
                  ) : (
                    <Lock className="size-4 text-slate-500" />
                  )}
                  {visit.stopStatus === "concluida"
                    ? "Visita concluída"
                    : "Visita encerrada sem encomenda"}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {visit.stopStatus === "concluida" && visit.linkedOrdersCount > 0
                    ? `${visit.linkedOrdersCount} encomenda(s) associada(s) a esta paragem. Este registo está encerrado e disponível em Relatórios (apenas leitura).`
                    : "Este registo está fechado e disponível em Relatórios. Não é possível editar nem reabrir."}
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2">
                <label htmlFor="visit-quick-note" className="text-sm font-semibold text-slate-900">
                  Nota rápida da visita
                </label>
                <textarea
                  id="visit-quick-note"
                  rows={3}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Ex.: Responsável pediu reposição urgente, porta fechada, reagendar para amanhã..."
                  className="app-input min-h-[88px] resize-none py-2.5 text-sm"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onSaveNote(visit.visitId, note, parsedCurrent.outcome)}
                    className="app-secondary-button h-8 px-3 text-xs"
                  >
                    Guardar nota
                  </button>
                </div>
              </div>

              <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Fechar visita sem encomenda
                  </p>
                  <p className="text-xs text-slate-500">
                    Escolha o desfecho caso não seja criada uma encomenda nesta paragem.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(["sem_encomenda", "ausente", "reagendar"] as const).map((option) => {
                    const active = selectedOutcome === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => {
                          setSelectedOutcome(option);
                          setConfirmingClose(false);
                        }}
                        className={`rounded-md border px-2.5 py-2 text-xs font-medium transition ${
                          active
                            ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {visitOutcomeLabel(option)}
                      </button>
                    );
                  })}
                </div>

                {confirmingClose ? (
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <p className="font-semibold">
                      Confirmar fecho como &ldquo;{visitOutcomeLabel(selectedOutcome)}&rdquo;?
                    </p>
                    <p className="mt-1 text-amber-800">
                      A paragem ficará encerrada sem opção de edição e aparecerá registada em Relatórios.
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onCompleteWithoutOrder(visit.visitId, selectedOutcome, note)}
                        className="inline-flex h-8 flex-1 items-center justify-center rounded-md bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        Confirmar fecho
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmingClose(false)}
                        className="app-secondary-button h-8 px-3 text-xs"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmingClose(true)}
                    className="app-secondary-button h-10 w-full justify-center text-sm"
                  >
                    Concluir sem encomenda
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-4">
          {isClosed ? (
            <button
              type="button"
              onClick={onClose}
              className="app-secondary-button h-11 w-full justify-center text-sm font-semibold"
            >
              Fechar
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => onCreateOrder(visit, note)}
                className="app-button h-11 w-full justify-center gap-2 text-sm font-semibold"
              >
                <ShoppingCart className="size-4" />
                Criar encomenda
              </button>
              <p className="mt-2 text-center text-[11px] text-slate-500">
                Ao finalizar a encomenda, a visita e a paragem passam automaticamente para concluída.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
