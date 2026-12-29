import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Lock,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  canReorderStop,
  moveItemInArray,
  reorderStopsSafely,
  routeStopStatusLabel,
  type RouteStopStatus,
} from "@/lib/domain-architecture";
import { StatusBadge, type StatusBadgeTone } from "@/components/ui/status-badge";

export interface RouteEditorZoneOption {
  id: string;
  area: string;
  name: string;
}

export interface RouteEditorClientOption {
  id: string;
  name: string;
  address?: string | null;
  reference?: string | null;
  zone_id?: string | null;
}

export interface RouteEditorStopItem {
  key: string;
  clientId: string;
  clientName: string;
  zoneLabel?: string | null;
  address?: string | null;
  status: RouteStopStatus;
  rawStatus: string;
  notes?: string | null;
}

interface RouteStopOrderListProps {
  stops: RouteEditorStopItem[];
  onChange: (nextStops: RouteEditorStopItem[]) => void;
  allowRemove?: boolean;
  emptyText?: string;
}

function stopStatusTone(status: RouteStopStatus): StatusBadgeTone {
  switch (status) {
    case "concluida":
      return "emerald";
    case "em_curso":
      return "sky";
    case "reagendada":
      return "amber";
    case "ignorada":
    case "pendente":
      return "slate";
  }
}

export function RouteStopOrderList({
  stops,
  onChange,
  allowRemove = true,
  emptyText = "Adicione clientes à rota para definir a ordem explícita das paragens (1..N).",
}: RouteStopOrderListProps) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const handleMove = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= stops.length) return;
    const fromStop = stops[fromIndex];
    const toStop = stops[toIndex];
    if (!fromStop || !toStop) return;
    if (!canReorderStop(fromStop.status) || !canReorderStop(toStop.status)) return;

    const next = reorderStopsSafely(
      stops.map((s) => ({ ...s, status: s.rawStatus })),
      fromIndex,
      toIndex,
    ).map((item) => {
      const original = stops.find((s) => s.key === item.key)!;
      return original;
    });
    onChange(next);
  };

  const handleMoveFallback = (fromIndex: number, toIndex: number) => {
    const fromStop = stops[fromIndex];
    const toStop = stops[toIndex];
    if (!fromStop || !toStop) return;
    if (!canReorderStop(fromStop.status) || !canReorderStop(toStop.status)) return;
    onChange(moveItemInArray(stops, fromIndex, toIndex));
  };

  if (!stops.length) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-500">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {stops.map((stop, index) => {
        const locked = !canReorderStop(stop.status);
        const canMoveUp = index > 0 && !locked && canReorderStop(stops[index - 1]!.status);
        const canMoveDown =
          index < stops.length - 1 && !locked && canReorderStop(stops[index + 1]!.status);
        const isDragOver = dragOverIndex === index && draggedIndex !== null && draggedIndex !== index;

        return (
          <div
            key={stop.key}
            draggable={!locked}
            onDragStart={(event) => {
              if (locked) {
                event.preventDefault();
                return;
              }
              setDraggedIndex(index);
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", String(index));
            }}
            onDragOver={(event) => {
              if (locked || draggedIndex === null) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              if (dragOverIndex !== index) setDragOverIndex(index);
            }}
            onDragLeave={() => {
              if (dragOverIndex === index) setDragOverIndex(null);
            }}
            onDrop={(event) => {
              event.preventDefault();
              const source = draggedIndex ?? Number(event.dataTransfer.getData("text/plain"));
              setDraggedIndex(null);
              setDragOverIndex(null);
              if (Number.isNaN(source) || source === index) return;
              if (stop.rawStatus) {
                handleMove(source, index);
              } else {
                handleMoveFallback(source, index);
              }
            }}
            onDragEnd={() => {
              setDraggedIndex(null);
              setDragOverIndex(null);
            }}
            className={`relative flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
              locked
                ? "border-slate-200 bg-slate-50/80 opacity-85"
                : isDragOver
                  ? "border-emerald-400 bg-emerald-50/50"
                  : "border-slate-200/80 bg-white hover:border-slate-300"
            }`}
          >
            {index < stops.length - 1 && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-2.5 left-[2.375rem] h-2.5 w-px bg-slate-300"
              />
            )}
            <div
              className={`flex shrink-0 items-center gap-1.5 ${
                locked ? "text-slate-300" : "cursor-grab text-slate-400 active:cursor-grabbing"
              }`}
              title={locked ? "Paragem concluída (posição bloqueada)" : "Arraste para reordenar"}
            >
              {locked ? <Lock className="size-3.5" /> : <GripVertical className="size-4" />}
              <span
                className={`inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 text-xs font-semibold text-white tabular-nums ${
                  stop.status === "concluida"
                    ? "bg-emerald-600"
                    : stop.status === "em_curso"
                      ? "bg-sky-600"
                      : "bg-slate-900"
                }`}
              >
                {index + 1}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-sm font-semibold text-slate-900">{stop.clientName}</p>
                <StatusBadge label={routeStopStatusLabel(stop.status)} tone={stopStatusTone(stop.status)} />
              </div>
              {(stop.zoneLabel || stop.address) ? (
                <p className="truncate text-xs text-slate-500">
                  {[stop.zoneLabel, stop.address].filter(Boolean).join(" · ")}
                </p>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => handleMove(index, index - 1)}
                disabled={!canMoveUp}
                className="inline-flex size-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
                title="Subir paragem"
                aria-label={`Subir ${stop.clientName}`}
              >
                <ArrowUp className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleMove(index, index + 1)}
                disabled={!canMoveDown}
                className="inline-flex size-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
                title="Descer paragem"
                aria-label={`Descer ${stop.clientName}`}
              >
                <ArrowDown className="size-3.5" />
              </button>
              {allowRemove && !locked ? (
                <button
                  type="button"
                  onClick={() => onChange(stops.filter((item) => item.key !== stop.key))}
                  className="inline-flex size-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                  title="Remover paragem"
                  aria-label={`Remover ${stop.clientName}`}
                >
                  <Trash2 className="size-3.5" />
                </button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface RouteStopOrderEditorProps {
  clients: RouteEditorClientOption[];
  zones: RouteEditorZoneOption[];
  selectedClientIds: string[];
  onChangeSelectedClientIds: (ids: string[]) => void;
  zoneFilterId: string;
  onChangeZoneFilterId: (zoneId: string) => void;
}

export function RouteStopOrderEditor({
  clients,
  zones,
  selectedClientIds,
  onChangeSelectedClientIds,
  zoneFilterId,
  onChangeZoneFilterId,
}: RouteStopOrderEditorProps) {
  const [search, setSearch] = useState("");

  const zoneMap = useMemo(() => {
    return new Map(zones.map((zone) => [zone.id, `${zone.area} · ${zone.name}`]));
  }, [zones]);

  const clientMap = useMemo(() => {
    return new Map(clients.map((client) => [client.id, client]));
  }, [clients]);

  const selectedSet = useMemo(() => new Set(selectedClientIds), [selectedClientIds]);

  const availableClients = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("pt-MZ");
    return clients.filter((client) => {
      if (zoneFilterId && client.zone_id !== zoneFilterId) return false;
      if (!query) return true;
      const zoneText = client.zone_id ? zoneMap.get(client.zone_id) ?? "" : "";
      const haystack = `${client.name} ${client.address ?? ""} ${client.reference ?? ""} ${zoneText}`.toLocaleLowerCase("pt-MZ");
      return haystack.includes(query);
    });
  }, [clients, search, zoneFilterId, zoneMap]);

  const stopItems = useMemo<RouteEditorStopItem[]>(() => {
    const items: RouteEditorStopItem[] = [];
    for (const clientId of selectedClientIds) {
      const client = clientMap.get(clientId);
      if (!client) continue;
      items.push({
        key: clientId,
        clientId,
        clientName: client.name,
        zoneLabel: client.zone_id ? zoneMap.get(client.zone_id) ?? null : null,
        address: client.address ?? null,
        status: "pendente",
        rawStatus: "planned",
      });
    }
    return items;
  }, [selectedClientIds, clientMap, zoneMap]);

  const toggleClient = (clientId: string) => {
    if (selectedSet.has(clientId)) {
      onChangeSelectedClientIds(selectedClientIds.filter((id) => id !== clientId));
    } else {
      onChangeSelectedClientIds([...selectedClientIds, clientId]);
    }
  };

  const addAllFiltered = () => {
    const additions = availableClients
      .map((client) => client.id)
      .filter((id) => !selectedSet.has(id));
    if (additions.length) {
      onChangeSelectedClientIds([...selectedClientIds, ...additions]);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-slate-900">1. Seleccionar clientes</p>
            <p className="text-xs text-slate-500">
              A zona serve apenas para filtrar a carteira. Não define a ordem.
            </p>
          </div>
          <button
            type="button"
            onClick={addAllFiltered}
            disabled={!availableClients.some((c) => !selectedSet.has(c.id))}
            className="app-secondary-button h-8 shrink-0 px-2.5 text-xs disabled:opacity-40"
          >
            Adicionar visíveis
          </button>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Pesquisar cliente..."
              className="app-input h-9 pl-8 text-xs"
            />
          </div>
          <select
            value={zoneFilterId}
            onChange={(event) => onChangeZoneFilterId(event.target.value)}
            className="app-input h-9 text-xs"
            aria-label="Filtrar clientes por zona"
          >
            <option value="">Todas as zonas (opcional)</option>
            {zones.map((zone) => (
              <option key={zone.id} value={zone.id}>
                {zone.area} · {zone.name}
              </option>
            ))}
          </select>
        </div>

        <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {availableClients.map((client) => {
            const added = selectedSet.has(client.id);
            const zoneLabel = client.zone_id ? zoneMap.get(client.zone_id) : null;
            return (
              <button
                key={client.id}
                type="button"
                onClick={() => toggleClient(client.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm transition ${
                  added
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{client.name}</p>
                  <p className="truncate text-xs text-slate-500">
                    {[zoneLabel, client.address || client.reference].filter(Boolean).join(" · ") || "Sem zona definida"}
                  </p>
                </div>
                {added ? (
                  <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md bg-emerald-600 px-1.5 text-xs font-semibold text-white tabular-nums">
                    #{selectedClientIds.indexOf(client.id) + 1}
                  </span>
                ) : (
                  <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-500">
                    <Plus className="size-3.5" />
                  </span>
                )}
              </button>
            );
          })}
          {!availableClients.length ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Nenhum cliente encontrado para este filtro.
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              2. Ordem explícita das paragens ({stopItems.length})
            </p>
            <p className="text-xs text-slate-500">
              Use Subir/Descer ou arraste os cartões para definir a sequência 1..N.
            </p>
          </div>
          {stopItems.length > 0 ? (
            <button
              type="button"
              onClick={() => onChangeSelectedClientIds([])}
              className="text-xs font-medium text-slate-500 hover:text-red-600"
            >
              Limpar lista
            </button>
          ) : null}
        </div>

        <div className="max-h-[21rem] overflow-y-auto pr-1">
          <RouteStopOrderList
            stops={stopItems}
            onChange={(nextStops) => onChangeSelectedClientIds(nextStops.map((s) => s.clientId))}
          />
        </div>
      </div>
    </div>
  );
}
