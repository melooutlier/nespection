import { describe, expect, it } from "vitest";
import {
  canReorderStop,
  canTransitionStopStatus,
  encodeVisitNoteWithOutcome,
  getNextPendingStop,
  isRouteClosed,
  moveItemInArray,
  parseVisitNoteOutcome,
  reorderStopsSafely,
  toDbVisitStatus,
  toRouteStopStatus,
} from "@/lib/domain-architecture";

describe("domain-architecture (3-layer decoupled model)", () => {
  it("encodes and parses visit outcome tags cleanly inside notes", () => {
    const encoded = encodeVisitNoteWithOutcome("com_encomenda", "Entrega urgente");
    expect(encoded).toBe("[desfecho:com_encomenda] Entrega urgente");
    expect(parseVisitNoteOutcome(encoded)).toEqual({
      outcome: "com_encomenda",
      note: "Entrega urgente",
    });

    const outcomeOnly = encodeVisitNoteWithOutcome("ausente", "   ");
    expect(outcomeOnly).toBe("[desfecho:ausente]");
    expect(parseVisitNoteOutcome(outcomeOnly)).toEqual({
      outcome: "ausente",
      note: "",
    });

    // Re-encoding replaces any existing prefix cleanly instead of duplicating tags.
    expect(encodeVisitNoteWithOutcome("reagendar", encoded)).toBe(
      "[desfecho:reagendar] Entrega urgente",
    );
    expect(parseVisitNoteOutcome("Nota simples")).toEqual({
      outcome: null,
      note: "Nota simples",
    });
  });

  it("maps DB visit statuses and outcome tags to the 5 stop states", () => {
    expect(toRouteStopStatus("planned", null)).toBe("pendente");
    expect(toRouteStopStatus("in_progress", null)).toBe("em_curso");
    expect(toRouteStopStatus("completed", "[desfecho:com_encomenda]")).toBe("concluida");
    expect(toRouteStopStatus("not_visited", "[desfecho:ausente]")).toBe("ignorada");
    expect(toRouteStopStatus("not_visited", "[desfecho:reagendar]")).toBe("reagendada");

    expect(toDbVisitStatus("pendente")).toBe("planned");
    expect(toDbVisitStatus("em_curso")).toBe("in_progress");
    expect(toDbVisitStatus("concluida")).toBe("completed");
    expect(toDbVisitStatus("ignorada")).toBe("not_visited");
    expect(toDbVisitStatus("reagendada")).toBe("not_visited");
  });

  it("enforces state transitions and locks completed stops", () => {
    expect(canTransitionStopStatus("pendente", "em_curso")).toBe(true);
    expect(canTransitionStopStatus("pendente", "concluida")).toBe(true);
    expect(canTransitionStopStatus("em_curso", "ignorada")).toBe(true);
    expect(canTransitionStopStatus("concluida", "pendente")).toBe(false);
    expect(canTransitionStopStatus("concluida", "em_curso")).toBe(false);
    expect(canReorderStop("concluida")).toBe(false);
    expect(canReorderStop("pendente")).toBe(true);
  });

  it("reorders pending stops safely and refuses moving completed stops", () => {
    expect(moveItemInArray(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);

    const stops = [
      { id: "1", status: "completed", notes: "[desfecho:com_encomenda]" },
      { id: "2", status: "planned", notes: null },
      { id: "3", status: "planned", notes: null },
    ];

    // Cannot swap completed stop #1 with pending stop #2.
    expect(reorderStopsSafely(stops, 0, 1).map((s) => s.id)).toEqual(["1", "2", "3"]);
    // Pending stops #2 and #3 can be reordered freely.
    expect(reorderStopsSafely(stops, 1, 2).map((s) => s.id)).toEqual(["1", "3", "2"]);
  });

  it("identifies the next actionable stop and detects closed routes", () => {
    const activeStops = [
      { id: "a", position: 0, status: "completed", notes: null },
      { id: "b", position: 2, status: "planned", notes: null },
      { id: "c", position: 1, status: "planned", notes: null },
    ];
    expect(getNextPendingStop(activeStops)?.id).toBe("c");
    expect(isRouteClosed(activeStops)).toBe(false);

    const withInProgress = [
      ...activeStops,
      { id: "d", position: 3, status: "in_progress", notes: null },
    ];
    expect(getNextPendingStop(withInProgress)?.id).toBe("d");

    const closedStops = [
      { id: "a", position: 0, status: "completed", notes: "[desfecho:com_encomenda]" },
      { id: "b", position: 1, status: "not_visited", notes: "[desfecho:ausente]" },
      { id: "c", position: 2, status: "not_visited", notes: "[desfecho:reagendar]" },
    ];
    expect(getNextPendingStop(closedStops)).toBeNull();
    expect(isRouteClosed(closedStops)).toBe(true);
    expect(isRouteClosed([])).toBe(false);
  });
});
