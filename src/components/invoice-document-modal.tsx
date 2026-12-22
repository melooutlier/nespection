import { useState } from "react";
import { FileText, Printer, X } from "lucide-react";

export interface InvoiceLineItem {
  code: string;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
}

interface InvoiceDocumentModalProps {
  open: boolean;
  onClose: () => void;
  invoiceNumber: string;
  issueDate: string;
  clientName: string;
  clientAddress?: string | null | undefined;
  clientReference?: string | null | undefined;
  zoneLabel?: string | null | undefined;
  sellerName?: string | null | undefined;
  notes?: string | null | undefined;
  items: InvoiceLineItem[];
  onRecordPrint?: ((docType: string) => void) | undefined;
}

function formatMzn(value: number): string {
  return `${value.toLocaleString("pt-MZ", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} MT`;
}

export function InvoiceDocumentModal({
  open,
  onClose,
  invoiceNumber,
  issueDate,
  clientName,
  clientAddress,
  clientReference,
  zoneLabel,
  sellerName,
  notes,
  items,
  onRecordPrint,
}: InvoiceDocumentModalProps) {
  const [docType, setDocType] = useState<"fatura" | "guia">("fatura");
  const [ivaMode, setIvaMode] = useState<"excluded" | "included" | "exempt">("excluded");

  if (!open) return null;

  const baseSubtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const ivaRate = 0.16;
  const netTotal = ivaMode === "included" ? baseSubtotal / (1 + ivaRate) : baseSubtotal;
  const ivaAmount =
    ivaMode === "exempt"
      ? 0
      : ivaMode === "included"
        ? baseSubtotal - netTotal
        : baseSubtotal * ivaRate;
  const grandTotal = ivaMode === "excluded" ? baseSubtotal + ivaAmount : baseSubtotal;

  const titleLabel = docType === "fatura" ? "FATURA" : "GUIA DE REMESSA";
  const displayNumber =
    docType === "fatura" ? invoiceNumber : invoiceNumber.replace(/^FT\b/, "GR");

  const handlePrint = () => {
    onRecordPrint?.(titleLabel);
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-[1px] sm:p-6 print:static print:bg-white print:p-0"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${titleLabel} ${displayNumber}`}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl print:max-h-none print:max-w-none print:rounded-none print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <FileText className="size-4 text-emerald-600" />
            <select
              aria-label="Tipo de documento"
              value={docType}
              onChange={(e) => setDocType(e.target.value as "fatura" | "guia")}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="fatura">Fatura (FT)</option>
              <option value="guia">Guia de Remessa (GR)</option>
            </select>
            <select
              aria-label="Regime de IVA"
              value={ivaMode}
              onChange={(e) => setIvaMode(e.target.value as "excluded" | "included" | "exempt")}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="excluded">IVA 16% acresce</option>
              <option value="included">IVA 16% incluído</option>
              <option value="exempt">Isento de IVA</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="app-button min-h-8 gap-1.5 px-3 py-1.5 text-xs"
            >
              <Printer className="size-3.5" />
              Imprimir / PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex size-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Fechar pré-visualização"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-white p-6 text-slate-900 sm:p-10 print:overflow-visible print:p-6">
          <div className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-slate-900 pb-6">
            <div>
              <p className="text-2xl font-extrabold tracking-tight text-slate-900">NESPECTION</p>
              <p className="mt-1 text-xs text-slate-500">
                Gestão Comercial, Faturação e Operações
              </p>
              <p className="text-xs text-slate-500">Moçambique · Documento Comercial</p>
            </div>
            <div className="text-right">
              <p className="text-lg font-bold tracking-wide text-emerald-700">{titleLabel}</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-slate-900">
                {displayNumber}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                Emissão: {new Date(issueDate).toLocaleString("pt-MZ")}
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-4 rounded-lg border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Cliente / Empresa
              </p>
              <p className="mt-1 text-sm font-bold text-slate-900">{clientName}</p>
              {clientAddress && <p className="mt-0.5 text-xs text-slate-600">{clientAddress}</p>}
              {zoneLabel && <p className="mt-0.5 text-xs text-slate-600">Zona: {zoneLabel}</p>}
              {clientReference && (
                <p className="mt-0.5 text-xs text-slate-500">Ref.: {clientReference}</p>
              )}
            </div>
            <div className="sm:text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Vendedor / Responsável
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{sellerName || "—"}</p>
              <p className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Moeda
              </p>
              <p className="mt-0.5 text-xs font-semibold text-slate-800">Metical (MZN / MT)</p>
            </div>
          </div>

          <table className="mt-6 w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b-2 border-slate-900 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                <th className="py-2 pr-3">Código</th>
                <th className="py-2 pr-3">Descrição</th>
                <th className="py-2 pr-3 text-right">Qtd.</th>
                <th className="py-2 pr-3">Un.</th>
                <th className="py-2 pr-3 text-right">Pr. Unit.</th>
                <th className="py-2 text-right">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.map((item, idx) => (
                <tr key={`${item.code}-${idx}`}>
                  <td className="py-2.5 pr-3 font-medium tabular-nums text-slate-700">
                    {item.code}
                  </td>
                  <td className="py-2.5 pr-3 font-medium text-slate-900">{item.description}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{item.quantity}</td>
                  <td className="py-2.5 pr-3 text-slate-600">{item.unit}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">
                    {formatMzn(item.unitPrice)}
                  </td>
                  <td className="py-2.5 text-right font-semibold tabular-nums">
                    {formatMzn(item.quantity * item.unitPrice)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-6 flex justify-end">
            <div className="w-full max-w-xs space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs tabular-nums">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal (s/ IVA)</span>
                <span>{formatMzn(netTotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>
                  {ivaMode === "exempt" ? "IVA (Isento)" : "IVA (16%)"}
                </span>
                <span>{formatMzn(ivaAmount)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-bold text-slate-900">
                <span>Total a Pagar</span>
                <span>{formatMzn(grandTotal)}</span>
              </div>
            </div>
          </div>

          {notes && (
            <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-xs">
              <p className="font-semibold text-slate-700">Observações</p>
              <p className="mt-1 whitespace-pre-wrap text-slate-600">{notes}</p>
            </div>
          )}

          <div className="mt-12 grid grid-cols-2 gap-10 pt-4 text-center text-xs text-slate-500">
            <div>
              <div className="border-t border-slate-400 pt-2">Emitido por (NESPECTION)</div>
            </div>
            <div>
              <div className="border-t border-slate-400 pt-2">Recebido por (Cliente)</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
