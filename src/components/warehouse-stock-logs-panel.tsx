import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ClipboardCheck,
  History,
  Package,
  RefreshCw,
  Search,
  Send,
  Truck,
  Warehouse,
} from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import {
  canAdvanceFromInvoicedToReceived,
  canRoleAdvanceToStage,
  canRoleSendToWarehouse,
  getNextStage,
  getStageDef,
  getStockVisibility,
  operationalRoleLabel,
  parseOrderMetaNote,
  resolveOrderStage,
  type AuditLogEntry,
  type OperationalRole,
  type OrderStageId,
  type StockRecord,
} from "@/lib/operations-platform";

type Product = Tables<"products">;
type Order = Tables<"orders">;
type Company = Tables<"companies">;

interface WarehouseStockLogsPanelProps {
  currentUserId: string;
  currentRole: OperationalRole;
  isAdmin: boolean;
  showBackHome?: boolean;
  orders: Order[];
  companies: Company[];
  products: Product[];
  stockMap: Record<string, StockRecord>;
  auditLogs: AuditLogEntry[];
  busy: boolean;
  getOrderDisplayId: (order: Order) => string;
  onAdvanceOrderStage: (order: Order, nextStage: OrderStageId, note: string) => Promise<void>;
  onSendToWarehouse: (order: Order) => Promise<void>;
  onOpenOrder: (orderId: string) => void;
  onSaveStock: (productId: string, quantity: number, lowThreshold: number) => void;
  onRefresh?: () => void;
  onBackHome: () => void;
}

export function WarehouseStockLogsPanel({
  currentUserId,
  currentRole,
  isAdmin,
  showBackHome = false,
  orders,
  companies,
  products,
  stockMap,
  auditLogs,
  busy,
  getOrderDisplayId,
  onAdvanceOrderStage,
  onSendToWarehouse,
  onOpenOrder,
  onSaveStock,
  onRefresh,
  onBackHome,
}: WarehouseStockLogsPanelProps) {
  const [tab, setTab] = useState<"warehouse" | "delivery" | "stock" | "logs">("warehouse");
  const [stockSearch, setStockSearch] = useState("");
  const [logSearch, setLogSearch] = useState("");
  const [logRoleFilter, setLogRoleFilter] = useState("all");
  const [draftStock, setDraftStock] = useState<
    Record<string, { quantity: string; lowThreshold: string }>
  >({});

  const companyMap = useMemo(
    () => new Map(companies.map((c) => [c.id, c.name])),
    [companies],
  );

  const warehouseOrders = useMemo(() => {
    return orders
      .filter((order) => {
        if (order.status === "draft") return false;
        const stage = resolveOrderStage(order.status, order.notes);
        const { meta } = parseOrderMetaNote(order.notes);
        if (stage === "faturado") {
          return isAdmin || Boolean(meta.sentToWarehouseAt);
        }
        return [
          "recebido_armazem",
          "em_preparacao",
          "pronto_entrega",
          "saiu_entrega",
        ].includes(stage);
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [orders, isAdmin]);

  const awaitingAdminCount = useMemo(() => {
    return orders.filter((order) => {
      if (order.status === "draft") return false;
      const stage = resolveOrderStage(order.status, order.notes);
      const { meta } = parseOrderMetaNote(order.notes);
      if (stage === "iniciado" || stage === "pendente_primavera" || stage === "pendente_aprovacao") {
        return true;
      }
      if (stage === "faturado" && !meta.sentToWarehouseAt) {
        return true;
      }
      return false;
    }).length;
  }, [orders]);

  const deliveryOrders = useMemo(() => {
    return orders
      .filter((order) => {
        if (order.status === "draft") return false;
        const stage = resolveOrderStage(order.status, order.notes);
        if (stage !== "saiu_entrega" && stage !== "concluido") return false;
        return true;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [orders]);

  const filteredProducts = useMemo(() => {
    const q = stockSearch.trim().toLocaleLowerCase("pt-MZ");
    return products.filter((p) => {
      if (!q) return true;
      return `${p.name} ${p.code}`.toLocaleLowerCase("pt-MZ").includes(q);
    });
  }, [products, stockSearch]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLocaleLowerCase("pt-MZ");
    return auditLogs.filter((entry) => {
      if (logRoleFilter !== "all" && entry.actorRole !== logRoleFilter) return false;
      if (!q) return true;
      return `${entry.actorName} ${entry.action} ${entry.target ?? ""} ${entry.details ?? ""}`
        .toLocaleLowerCase("pt-MZ")
        .includes(q);
    });
  }, [auditLogs, logSearch, logRoleFilter]);

  const canSeeWarehouseQueue = isAdmin || currentRole === "armazem_responsavel";
  const canSeeDeliveryQueue = isAdmin || currentRole === "armazem_responsavel";
  const canManageStock = isAdmin || currentRole === "armazem_responsavel";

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
            Armazém, Stock & Logs
          </h2>
          <p className="mt-0.5 text-sm text-app-muted">
            Gestão da fila de preparação do armazém, expedição, entregas (05–09), controlo de stock e registo de atividades por utilizador.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRefresh && (
            <button
              type="button"
              disabled={busy}
              onClick={onRefresh}
              className="app-secondary-button min-h-9 gap-1.5 px-3 text-xs disabled:opacity-50"
            >
              <RefreshCw className="size-3.5" />
              Actualizar
            </button>
          )}
          <div className="inline-flex flex-wrap rounded-lg border border-app-border bg-card p-1">
          {canSeeWarehouseQueue && (
            <button
              type="button"
              onClick={() => setTab("warehouse")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                tab === "warehouse"
                  ? "bg-app-accent text-app-active-foreground"
                  : "text-app-muted hover:text-app-text"
              }`}
            >
              <ClipboardCheck className="size-3.5" />
              Armazém ({warehouseOrders.length})
            </button>
          )}
          {canSeeDeliveryQueue && (
            <button
              type="button"
              onClick={() => setTab("delivery")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                tab === "delivery"
                  ? "bg-app-accent text-app-active-foreground"
                  : "text-app-muted hover:text-app-text"
              }`}
            >
              <Truck className="size-3.5" />
              Entregas ({deliveryOrders.length})
            </button>
          )}
          {canManageStock && (
            <button
              type="button"
              onClick={() => setTab("stock")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                tab === "stock"
                  ? "bg-app-accent text-app-active-foreground"
                  : "text-app-muted hover:text-app-text"
              }`}
            >
              <Package className="size-3.5" />
              Stock
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab("logs")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                tab === "logs"
                  ? "bg-app-accent text-app-active-foreground"
                  : "text-app-muted hover:text-app-text"
              }`}
            >
              <History className="size-3.5" />
              Logs ({auditLogs.length})
            </button>
          )}
          </div>
        </div>
      </div>

      {tab === "warehouse" && canSeeWarehouseQueue && (
        <div className="app-card divide-y divide-app-border overflow-hidden">
          {warehouseOrders.length > 0 ? (
            warehouseOrders.map((order) => {
              const stage = resolveOrderStage(order.status, order.notes);
              const { meta } = parseOrderMetaNote(order.notes);
              const stageDef = getStageDef(stage);
              const nextStage = getNextStage(stage);
              const awaitingDispatch =
                stage === "faturado" && !canAdvanceFromInvoicedToReceived(meta);
              const canSend = canRoleSendToWarehouse(currentRole, stage, meta);
              const canAdvance =
                !awaitingDispatch &&
                nextStage &&
                nextStage.id !== "concluido" &&
                canRoleAdvanceToStage(currentRole, nextStage.id);
              const companyName = companyMap.get(order.company_id) ?? "Cliente";

              return (
                <div
                  key={order.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenOrder(order.id)}
                        className="font-bold text-app-text hover:text-success tabular-nums"
                      >
                        {getOrderDisplayId(order)}
                      </button>
                      <span className="font-semibold text-app-text">{companyName}</span>
                      <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                        {String(stageDef.step).padStart(2, "0")}. {stageDef.label}
                      </span>
                      {meta.invoiceNumber && (
                        <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums">
                          {meta.invoiceNumber}
                        </span>
                      )}
                      {awaitingDispatch ? (
                        <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          Aguarda envio ao Armazém
                        </span>
                      ) : stage === "faturado" && meta.sentToWarehouseAt ? (
                        <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Enviada ao Armazém
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-app-muted">
                      {new Date(order.created_at).toLocaleString("pt-MZ")} · {stageDef.description}
                      {meta.assignedWarehouseUserName
                        ? ` · Resp.: ${meta.assignedWarehouseUserName}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenOrder(order.id)}
                      className="app-secondary-button min-h-9 px-3 text-xs"
                    >
                      Ver timeline
                    </button>
                    {canSend && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onSendToWarehouse(order)}
                        className="app-button min-h-9 gap-1.5 px-3 text-xs disabled:opacity-50"
                      >
                        <Warehouse className="size-3.5" />
                        Enviar ao Armazém
                      </button>
                    )}
                    {nextStage && canAdvance && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onAdvanceOrderStage(order, nextStage.id, "")}
                        className="app-button min-h-9 gap-1.5 px-3 text-xs disabled:opacity-50"
                      >
                        <Send className="size-3.5" />
                        {nextStage.label}
                      </button>
                    )}
                    {stage === "saiu_entrega" &&
                      canRoleAdvanceToStage(currentRole, "concluido") && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onOpenOrder(order.id)}
                          className="app-button min-h-9 gap-1.5 px-3 text-xs disabled:opacity-50"
                        >
                          <Truck className="size-3.5" />
                          Confirmar Entrega
                        </button>
                      )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="space-y-1.5 px-5 py-12 text-center text-sm text-app-muted">
              <p className="font-medium text-app-text">
                Não existem encomendas enviadas para o armazém neste momento.
              </p>
              <p className="text-xs">
                As encomendas aparecem aqui assim que o Administrador aprovar/faturar e clicar em{" "}
                <span className="font-semibold">«Enviar ao Armazém»</span>.
              </p>
              {awaitingAdminCount > 0 && (
                <p className="text-xs font-medium text-amber-700">
                  {awaitingAdminCount === 1
                    ? "Existe 1 encomenda ainda nas etapas 01–04 a aguardar envio pelo Administrador."
                    : `Existem ${awaitingAdminCount} encomendas ainda nas etapas 01–04 a aguardar envio pelo Administrador.`}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "delivery" && canSeeDeliveryQueue && (
        <div className="app-card divide-y divide-app-border overflow-hidden">
          {deliveryOrders.length > 0 ? (
            deliveryOrders.map((order) => {
              const stage = resolveOrderStage(order.status, order.notes);
              const { meta } = parseOrderMetaNote(order.notes);
              const stageDef = getStageDef(stage);
              const companyName = companyMap.get(order.company_id) ?? "Cliente";

              return (
                <div
                  key={order.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenOrder(order.id)}
                        className="font-bold text-app-text hover:text-success tabular-nums"
                      >
                        {getOrderDisplayId(order)}
                      </button>
                      <span className="font-semibold text-app-text">{companyName}</span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          stage === "concluido"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-sky-200 bg-sky-50 text-sky-800"
                        }`}
                      >
                        {String(stageDef.step).padStart(2, "0")}. {stageDef.label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-app-muted">
                      {meta.assignedDeliveryUserName
                        ? `Equipa: ${meta.assignedDeliveryUserName} · `
                        : ""}
                      {meta.deliveryConfirmation
                        ? `Recebido por ${meta.deliveryConfirmation.receivedBy} em ${new Date(meta.deliveryConfirmation.confirmedAt).toLocaleString("pt-MZ")}`
                        : "Pronta para confirmação de entrega"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenOrder(order.id)}
                    className={
                      stage === "saiu_entrega"
                        ? "app-button min-h-9 px-3 text-xs"
                        : "app-secondary-button min-h-9 px-3 text-xs"
                    }
                  >
                    {stage === "saiu_entrega" ? "Confirmar Entrega" : "Ver detalhe"}
                  </button>
                </div>
              );
            })
          ) : (
            <div className="px-5 py-12 text-center text-sm text-app-muted">
              Não existem encomendas atribuídas para entrega neste momento.
            </div>
          )}
        </div>
      )}

      {tab === "stock" && canManageStock && (
        <div className="space-y-4">
          <div className="app-card p-4">
            <div className="relative max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-app-muted" />
              <input
                type="search"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Pesquisar produto por nome ou código..."
                className="app-input pl-9 text-sm"
              />
            </div>
            <p className="mt-2 text-xs text-app-muted">
              O vendedor vê apenas «Disponível» em stock normal e «Restam apenas X unidades» quando a quantidade atinge o limite de stock reduzido.
            </p>
          </div>

          <div className="app-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead className="border-b border-app-border bg-app-shell/40 text-xs font-semibold text-app-muted">
                  <tr>
                    <th className="px-5 py-3">Produto</th>
                    <th className="px-4 py-3">Estado atual</th>
                    <th className="px-4 py-3">Quantidade em stock</th>
                    <th className="px-4 py-3">Limite stock baixo</th>
                    <th className="px-5 py-3 text-right">Acção</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-app-border">
                  {filteredProducts.map((product) => {
                    const rec = stockMap[product.id];
                    const visibility = getStockVisibility(rec, true);
                    const draft = draftStock[product.id] ?? {
                      quantity: rec ? String(rec.quantity) : "0",
                      lowThreshold: rec ? String(rec.lowThreshold) : "10",
                    };
                    return (
                      <tr key={product.id} className="hover:bg-muted/20">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-app-text">{product.name}</p>
                          <p className="text-xs text-app-muted tabular-nums">
                            {product.code} · {product.unit}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              visibility.tone === "out"
                                ? "bg-destructive/10 text-destructive"
                                : visibility.tone === "low"
                                  ? "bg-amber-50 text-amber-800"
                                  : visibility.tone === "ok"
                                    ? "bg-app-accent/15 text-success"
                                    : "bg-muted text-app-muted"
                            }`}
                          >
                            {visibility.label}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            min={0}
                            aria-label={`Quantidade de ${product.name}`}
                            className="app-input h-9 w-24 py-1 text-xs tabular-nums"
                            value={draft.quantity}
                            onChange={(e) =>
                              setDraftStock((cur) => ({
                                ...cur,
                                [product.id]: { ...draft, quantity: e.target.value },
                              }))
                            }
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            min={1}
                            aria-label={`Limite stock baixo de ${product.name}`}
                            className="app-input h-9 w-24 py-1 text-xs tabular-nums"
                            value={draft.lowThreshold}
                            onChange={(e) =>
                              setDraftStock((cur) => ({
                                ...cur,
                                [product.id]: { ...draft, lowThreshold: e.target.value },
                              }))
                            }
                          />
                        </td>
                        <td className="px-5 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              const qty = Math.max(0, Math.floor(Number(draft.quantity) || 0));
                              const threshold = Math.max(
                                1,
                                Math.floor(Number(draft.lowThreshold) || 10),
                              );
                              onSaveStock(product.id, qty, threshold);
                            }}
                            className="app-secondary-button min-h-8 px-3 text-xs"
                          >
                            Guardar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "logs" && isAdmin && (
        <div className="space-y-4">
          <div className="app-card flex flex-wrap items-center gap-3 p-4">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-app-muted" />
              <input
                type="search"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Pesquisar utilizador, acção ou alvo..."
                className="app-input pl-9 text-sm"
              />
            </div>
            <select
              aria-label="Filtrar logs por perfil"
              className="app-select h-10 text-xs"
              value={logRoleFilter}
              onChange={(e) => setLogRoleFilter(e.target.value)}
            >
              <option value="all">Todos os perfis</option>
              <option value="admin">Administrador</option>
              <option value="vendedor">Vendedor</option>
              <option value="armazem_responsavel">Armazenista</option>
            </select>
          </div>

          <div className="app-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead className="border-b border-app-border bg-app-shell/40 font-semibold text-app-muted">
                  <tr>
                    <th className="px-5 py-3">Data / Hora</th>
                    <th className="px-4 py-3">Utilizador</th>
                    <th className="px-4 py-3">Perfil</th>
                    <th className="px-4 py-3">Acção</th>
                    <th className="px-5 py-3">Detalhe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-app-border">
                  {filteredLogs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-muted/20">
                      <td className="px-5 py-3 tabular-nums text-app-muted">
                        {new Date(entry.at).toLocaleString("pt-MZ")}
                      </td>
                      <td className="px-4 py-3 font-semibold text-app-text">
                        {entry.actorName}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-md border border-app-border bg-app-shell/50 px-2 py-0.5 font-medium text-app-text">
                          {operationalRoleLabel(entry.actorRole)}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-app-text">
                        {entry.action}
                        {entry.target ? ` · ${entry.target}` : ""}
                      </td>
                      <td className="px-5 py-3 text-app-muted">
                        {entry.details || "—"}
                      </td>
                    </tr>
                  ))}
                  {!filteredLogs.length && (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-sm text-app-muted">
                        Ainda não existem logs registados para este filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
