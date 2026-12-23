import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";

type Row = Record<string, unknown>;

type MockUser = {
  id: string;
  email: string;
  password: string;
  username: string;
  isAdmin: boolean;
  operationalRole?: "admin" | "vendedor" | "armazem_responsavel";
  active: boolean;
  createdAt: string;
};

type MockDbState = {
  tables: Record<string, Row[]>;
  users: MockUser[];
};

const STORAGE_KEY = "nespection_mock_db_v1";
const SESSION_KEY = "nespection_mock_session_v1";

function nowIso() {
  return new Date().toISOString();
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function makeUuid(seed?: string): string {
  if (seed) return seed;
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function createSeedState(): MockDbState {
  const created = nowIso();
  const zoneIds = {
    sommerschield: "10000000-0000-4000-8000-000000000001",
    polana: "10000000-0000-4000-8000-000000000002",
    malhangalene: "10000000-0000-4000-8000-000000000003",
  };
  const companyIds = {
    vip: "20000000-0000-4000-8000-000000000001",
    recheio: "20000000-0000-4000-8000-000000000002",
    premier: "20000000-0000-4000-8000-000000000003",
    laranjinha: "20000000-0000-4000-8000-000000000004",
  };
  const brandIds = {
    coca: "30000000-0000-4000-8000-000000000001",
    fanta: "30000000-0000-4000-8000-000000000002",
    nescafe: "30000000-0000-4000-8000-000000000003",
    oreo: "30000000-0000-4000-8000-000000000004",
    heinz: "30000000-0000-4000-8000-000000000005",
  };
  const catIds = {
    bebidas: "40000000-0000-4000-8000-000000000001",
    mercearia: "40000000-0000-4000-8000-000000000002",
    bolachas: "40000000-0000-4000-8000-000000000003",
    condimentos: "40000000-0000-4000-8000-000000000004",
  };
  const productIds = {
    p1: "50000000-0000-4000-8000-000000000001",
    p2: "50000000-0000-4000-8000-000000000002",
    p3: "50000000-0000-4000-8000-000000000003",
    p4: "50000000-0000-4000-8000-000000000004",
    p5: "50000000-0000-4000-8000-000000000005",
  };
  const adminId = "60000000-0000-4000-8000-000000000001";
  const vendedorId = "60000000-0000-4000-8000-000000000002";
  const armazenistaId = "60000000-0000-4000-8000-000000000003";
  const routeId = "70000000-0000-4000-8000-000000000001";
  const orderId = "80000000-0000-4000-8000-000000000001";

  return {
    users: [
      {
        id: adminId,
        email: `${adminId}@users.maxi.local`,
        password: "admin1234",
        username: "admin",
        isAdmin: true,
        operationalRole: "admin",
        active: true,
        createdAt: created,
      },
      {
        id: vendedorId,
        email: `${vendedorId}@users.maxi.local`,
        password: "vendedor1234",
        username: "vendedor",
        isAdmin: false,
        operationalRole: "vendedor",
        active: true,
        createdAt: created,
      },
      {
        id: armazenistaId,
        email: `${armazenistaId}@users.maxi.local`,
        password: "armazenista1234",
        username: "armazenista",
        isAdmin: false,
        operationalRole: "armazem_responsavel",
        active: true,
        createdAt: created,
      },
    ],
    tables: {
      user_profiles: [
        { user_id: adminId, username: "admin", created_at: created },
        { user_id: vendedorId, username: "vendedor", created_at: created },
        { user_id: armazenistaId, username: "armazenista", created_at: created },
      ],
      user_roles: [
        { id: makeUuid(), user_id: adminId, role: "staff" },
        { id: makeUuid(), user_id: adminId, role: "admin" },
        { id: makeUuid(), user_id: vendedorId, role: "staff" },
        { id: makeUuid(), user_id: armazenistaId, role: "staff" },
      ],
      zones: [
        { id: zoneIds.sommerschield, area: "Maputo Cidade", name: "Sommerschield", active: true, created_at: created },
        { id: zoneIds.polana, area: "Maputo Cidade", name: "Polana", active: true, created_at: created },
        { id: zoneIds.malhangalene, area: "Maputo Cidade", name: "Malhangalene", active: true, created_at: created },
      ],
      companies: [
        {
          id: companyIds.vip,
          name: "VIP Spar Sommerschield",
          short_name: "VIP Spar",
          address: "Av. Julius Nyerere, Sommerschield",
          reference: "Junto ao Polana Shopping",
          zone_id: zoneIds.sommerschield,
          active: true,
          created_at: created,
        },
        {
          id: companyIds.recheio,
          name: "Supermercado Recheio Maputo",
          short_name: "Recheio",
          address: "Av. 24 de Julho, Polana",
          reference: "Esquina com Av. Salvador Allende",
          zone_id: zoneIds.polana,
          active: true,
          created_at: created,
        },
        {
          id: companyIds.premier,
          name: "Premier Supermercado Malhangalene",
          short_name: "Premier",
          address: "Av. Eduardo Mondlane",
          reference: "Próximo ao cruzamento da Malhangalene",
          zone_id: zoneIds.malhangalene,
          active: true,
          created_at: created,
        },
        {
          id: companyIds.laranjinha,
          name: "Supermercado Laranjinha Polana",
          short_name: "Laranjinha",
          address: "Rua da Argélia, Polana",
          reference: "Frente ao jardim",
          zone_id: zoneIds.polana,
          active: true,
          created_at: created,
        },
      ],
      brands: [
        { id: brandIds.coca, name: "Coca-Cola", active: true, created_at: created },
        { id: brandIds.fanta, name: "Fanta", active: true, created_at: created },
        { id: brandIds.nescafe, name: "Nescafé", active: true, created_at: created },
        { id: brandIds.oreo, name: "Oreo", active: true, created_at: created },
        { id: brandIds.heinz, name: "Heinz", active: true, created_at: created },
      ],
      product_categories: [
        { id: catIds.bebidas, name: "Refrigerantes", description: null, active: true, created_at: created },
        { id: catIds.mercearia, name: "Mercearia", description: null, active: true, created_at: created },
        { id: catIds.bolachas, name: "Bolachas", description: null, active: true, created_at: created },
        { id: catIds.condimentos, name: "Condimentos", description: null, active: true, created_at: created },
      ],
      product_families: [],
      products: [
        {
          id: productIds.p1,
          code: "DEMO-001",
          name: "Coca-Cola Zero 500 ml",
          description: "Refrigerante de cola sem açúcar, garrafa 500 ml.",
          brand_id: brandIds.coca,
          category_id: catIds.bebidas,
          family_id: null,
          unit: "UN",
          price: 65,
          image_url: null,
          active: true,
          sort_order: 1,
          created_at: created,
          updated_at: created,
        },
        {
          id: productIds.p2,
          code: "DEMO-002",
          name: "Fanta Laranja 330 ml",
          description: "Refrigerante de laranja, lata 330 ml.",
          brand_id: brandIds.fanta,
          category_id: catIds.bebidas,
          family_id: null,
          unit: "UN",
          price: 55,
          image_url: null,
          active: true,
          sort_order: 2,
          created_at: created,
          updated_at: created,
        },
        {
          id: productIds.p3,
          code: "DEMO-003",
          name: "Nescafé Classic 100 g",
          description: "Café solúvel, frasco 100 g.",
          brand_id: brandIds.nescafe,
          category_id: catIds.mercearia,
          family_id: null,
          unit: "UN",
          price: 290,
          image_url: null,
          active: true,
          sort_order: 3,
          created_at: created,
          updated_at: created,
        },
        {
          id: productIds.p4,
          code: "DEMO-004",
          name: "Oreo Original 154 g",
          description: "Bolachas de chocolate com recheio de baunilha.",
          brand_id: brandIds.oreo,
          category_id: catIds.bolachas,
          family_id: null,
          unit: "UN",
          price: 120,
          image_url: null,
          active: true,
          sort_order: 4,
          created_at: created,
          updated_at: created,
        },
        {
          id: productIds.p5,
          code: "DEMO-005",
          name: "Heinz Tomato Ketchup 570 g",
          description: "Ketchup de tomate, frasco 570 g.",
          brand_id: brandIds.heinz,
          category_id: catIds.condimentos,
          family_id: null,
          unit: "UN",
          price: 245,
          image_url: null,
          active: true,
          sort_order: 5,
          created_at: created,
          updated_at: created,
        },
      ],
      daily_routes: [
        {
          id: routeId,
          assigned_user_id: vendedorId,
          created_by: adminId,
          route_date: todayIsoDate(),
          notes: "Rota inicial de demonstração em Maputo.",
          created_at: created,
          updated_at: created,
        },
      ],
      route_visits: [
        {
          id: "71000000-0000-4000-8000-000000000001",
          route_id: routeId,
          company_id: companyIds.vip,
          position: 1,
          status: "planned",
          notes: null,
          started_at: null,
          completed_at: null,
          created_at: created,
          updated_at: created,
        },
        {
          id: "71000000-0000-4000-8000-000000000002",
          route_id: routeId,
          company_id: companyIds.recheio,
          position: 2,
          status: "planned",
          notes: null,
          started_at: null,
          completed_at: null,
          created_at: created,
          updated_at: created,
        },
      ],
      orders: [
        {
          id: orderId,
          company_id: companyIds.vip,
          created_by: vendedorId,
          status: "submitted",
          route_visit_id: null,
          notes: "Encomenda de reposição semanal.",
          created_at: created,
          updated_at: created,
        },
      ],
      order_items: [
        {
          id: "81000000-0000-4000-8000-000000000001",
          order_id: orderId,
          product_id: productIds.p1,
          product_code: "DEMO-001",
          product_name: "Coca-Cola Zero 500 ml",
          unit: "UN",
          quantity: 12,
          created_at: created,
        },
        {
          id: "81000000-0000-4000-8000-000000000002",
          order_id: orderId,
          product_id: productIds.p3,
          product_code: "DEMO-003",
          product_name: "Nescafé Classic 100 g",
          unit: "UN",
          quantity: 6,
          created_at: created,
        },
      ],
      visits: [],
      visit_items: [],
      image_optimization_jobs: [],
      image_optimization_items: [],
    },
  };
}

const g = globalThis as Record<string, unknown>;

function normalizeMockRole(
  value: unknown,
  isAdmin: boolean,
): "admin" | "vendedor" | "armazem_responsavel" {
  if (isAdmin || value === "admin") return "admin";
  if (
    value === "armazem_responsavel" ||
    value === "armazem_pessoal" ||
    value === "entrega" ||
    value === "armazenista"
  ) {
    return "armazem_responsavel";
  }
  return "vendedor";
}

function ensureDefaultThreeLogins(state: MockDbState): boolean {
  let changed = false;
  const created = nowIso();
  const defaults: MockUser[] = [
    {
      id: "60000000-0000-4000-8000-000000000001",
      email: "60000000-0000-4000-8000-000000000001@users.maxi.local",
      password: "admin1234",
      username: "admin",
      isAdmin: true,
      operationalRole: "admin",
      active: true,
      createdAt: created,
    },
    {
      id: "60000000-0000-4000-8000-000000000002",
      email: "60000000-0000-4000-8000-000000000002@users.maxi.local",
      password: "vendedor1234",
      username: "vendedor",
      isAdmin: false,
      operationalRole: "vendedor",
      active: true,
      createdAt: created,
    },
    {
      id: "60000000-0000-4000-8000-000000000003",
      email: "60000000-0000-4000-8000-000000000003@users.maxi.local",
      password: "armazenista1234",
      username: "armazenista",
      isAdmin: false,
      operationalRole: "armazem_responsavel",
      active: true,
      createdAt: created,
    },
  ];
  const nextUsers = state.users.filter((u) => u.username !== "operador");
  if (nextUsers.length !== state.users.length) {
    state.users = nextUsers;
    changed = true;
  }
  for (const def of defaults) {
    const existing = state.users.find((u) => u.username === def.username);
    if (!existing) {
      state.users.push(def);
      changed = true;
    } else {
      const normalized = normalizeMockRole(existing.operationalRole ?? def.operationalRole, def.isAdmin);
      if (existing.operationalRole !== normalized || existing.isAdmin !== def.isAdmin) {
        existing.operationalRole = normalized;
        existing.isAdmin = def.isAdmin;
        changed = true;
      }
    }
  }
  const activeUserIds = new Set(state.users.map((u) => u.id));
  const profiles = (state.tables["user_profiles"] ?? []).filter((p) =>
    activeUserIds.has(String(p["user_id"])),
  );
  for (const u of state.users) {
    if (!profiles.some((p) => p["user_id"] === u.id)) {
      profiles.push({ user_id: u.id, username: u.username, created_at: u.createdAt });
      changed = true;
    }
  }
  state.tables["user_profiles"] = profiles;
  const roles = (state.tables["user_roles"] ?? []).filter((r) =>
    activeUserIds.has(String(r["user_id"])),
  );
  for (const u of state.users) {
    if (!roles.some((r) => r["user_id"] === u.id && r["role"] === "staff")) {
      roles.push({ id: makeUuid(), user_id: u.id, role: "staff" });
      changed = true;
    }
    if (u.isAdmin && !roles.some((r) => r["user_id"] === u.id && r["role"] === "admin")) {
      roles.push({ id: makeUuid(), user_id: u.id, role: "admin" });
      changed = true;
    }
  }
  state.tables["user_roles"] = roles;
  return changed;
}

function loadState(): MockDbState {
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MockDbState;
        if (ensureDefaultThreeLogins(parsed)) {
          saveState(parsed);
        }
        return parsed;
      }
    } catch {
      // ignore storage read error
    }
  }
  const existing = g["__nespectionMockState__"] as MockDbState | undefined;
  if (existing) {
    if (ensureDefaultThreeLogins(existing)) {
      saveState(existing);
    }
    return existing;
  }
  const seeded = createSeedState();
  g["__nespectionMockState__"] = seeded;
  saveState(seeded);
  return seeded;
}

function saveState(state: MockDbState) {
  g["__nespectionMockState__"] = state;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota error
    }
  }
}

export type MockJwtPayload = {
  sub: string;
  username: string;
  email: string;
  isAdmin: boolean;
  operationalRole?: "admin" | "vendedor" | "armazem_responsavel";
};

function encodeBase64Url(input: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(input, "utf8").toString("base64url");
  }
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64Url(input: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(input, "base64url").toString("utf8");
  }
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function createMockJwt(payload: MockJwtPayload): string {
  const header = encodeBase64Url(JSON.stringify({ alg: "none", typ: "JWT" }));
  const body = encodeBase64Url(JSON.stringify(payload));
  return `${header}.${body}.mock`;
}

export function decodeMockJwt(token: string): MockJwtPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const parsed = JSON.parse(decodeBase64Url(parts[1])) as Partial<MockJwtPayload>;
    if (!parsed.sub || !parsed.username) return null;
    const isAdmin = Boolean(parsed.isAdmin);
    return {
      sub: parsed.sub,
      username: parsed.username,
      email: parsed.email ?? `${parsed.sub}@users.maxi.local`,
      isAdmin,
      operationalRole: normalizeMockRole(parsed.operationalRole, isAdmin),
    };
  } catch {
    return null;
  }
}

type AuthListener = (event: string, session: unknown) => void;
const authListeners = new Set<AuthListener>();

function getStoredSession(): { access_token: string; refresh_token: string; user: Record<string, unknown> } | null {
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(SESSION_KEY);
      if (raw) return JSON.parse(raw) as { access_token: string; refresh_token: string; user: Record<string, unknown> };
    } catch {
      // ignore
    }
  }
  return (g["__nespectionMockSession__"] as { access_token: string; refresh_token: string; user: Record<string, unknown> } | null) ?? null;
}

function setStoredSession(session: { access_token: string; refresh_token: string; user: Record<string, unknown> } | null) {
  g["__nespectionMockSession__"] = session;
  if (typeof window !== "undefined") {
    try {
      if (session) window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else window.localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  }
}

function toSupabaseUser(payload: MockJwtPayload) {
  const operationalRole = normalizeMockRole(payload.operationalRole, payload.isAdmin);
  return {
    id: payload.sub,
    email: payload.email,
    user_metadata: { username: payload.username, display_name: payload.username },
    app_metadata: { provider: "email", operational_role: operationalRole },
    aud: "authenticated",
    created_at: nowIso(),
  };
}

function ensureUserInState(state: MockDbState, payload: MockJwtPayload): MockJwtPayload {
  const existing = state.users.find((u) => u.id === payload.sub);
  if (!existing) {
    state.users.push({
      id: payload.sub,
      email: payload.email,
      password: "",
      username: payload.username,
      isAdmin: payload.isAdmin,
      operationalRole: normalizeMockRole(payload.operationalRole, payload.isAdmin),
      active: true,
      createdAt: nowIso(),
    });
  }
  const effectiveUser = existing ?? state.users.find((u) => u.id === payload.sub);
  const resolvedPayload: MockJwtPayload = effectiveUser
    ? {
        sub: effectiveUser.id,
        username: effectiveUser.username,
        email: effectiveUser.email,
        isAdmin: effectiveUser.isAdmin,
        operationalRole: normalizeMockRole(effectiveUser.operationalRole, effectiveUser.isAdmin),
      }
    : payload;
  const profiles = state.tables["user_profiles"] ?? [];
  if (!profiles.some((p) => p["user_id"] === payload.sub)) {
    profiles.push({ user_id: payload.sub, username: payload.username, created_at: nowIso() });
    state.tables["user_profiles"] = profiles;
  }
  const roles = state.tables["user_roles"] ?? [];
  if (!roles.some((r) => r["user_id"] === payload.sub && r["role"] === "staff")) {
    roles.push({ id: makeUuid(), user_id: payload.sub, role: "staff" });
  }
  if (payload.isAdmin && !roles.some((r) => r["user_id"] === payload.sub && r["role"] === "admin")) {
    roles.push({ id: makeUuid(), user_id: payload.sub, role: "admin" });
  }
  state.tables["user_roles"] = roles;
  saveState(state);
  return resolvedPayload;
}

class MockQueryBuilder {
  private table: string;
  private op: "select" | "insert" | "update" | "delete" = "select";
  private filters: Array<(row: Row) => boolean> = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private limitCount: number | null = null;
  private singleMode: "single" | "maybeSingle" | null = null;
  private countOnly = false;
  private payload: Row | Row[] | null = null;
  private returnSelect = false;

  constructor(table: string) {
    this.table = table;
  }

  select(_columns?: string, options?: { count?: "exact"; head?: boolean }) {
    if (this.op === "select") {
      this.countOnly = Boolean(options?.head);
    } else {
      this.returnSelect = true;
    }
    return this;
  }

  insert(values: Row | Row[]) {
    this.op = "insert";
    this.payload = values;
    return this;
  }

  update(values: Row) {
    this.op = "update";
    this.payload = values;
    return this;
  }

  delete() {
    this.op = "delete";
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  neq(column: string, value: unknown) {
    this.filters.push((row) => row[column] !== value);
    return this;
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.orders.push({ column, ascending: options?.ascending !== false });
    return this;
  }

  limit(n: number) {
    this.limitCount = n;
    return this;
  }

  single() {
    this.singleMode = "single";
    return this;
  }

  maybeSingle() {
    this.singleMode = "maybeSingle";
    return this;
  }

  private async execute(): Promise<{ data: unknown; error: { message: string; code?: string } | null; count?: number }> {
    const state = loadState();
    const rows = state.tables[this.table] ?? [];
    state.tables[this.table] = rows;

    if (this.op === "insert") {
      const items = Array.isArray(this.payload) ? this.payload : this.payload ? [this.payload] : [];
      const inserted = items.map((item) => ({
        id: makeUuid(),
        created_at: nowIso(),
        updated_at: nowIso(),
        active: true,
        ...item,
      }));
      rows.push(...inserted);
      saveState(state);
      if (this.singleMode === "single") {
        return { data: inserted[0] ?? null, error: null };
      }
      if (this.singleMode === "maybeSingle") {
        return { data: inserted[0] ?? null, error: null };
      }
      return { data: this.returnSelect ? inserted : inserted, error: null };
    }

    if (this.op === "update") {
      const patch = (this.payload ?? {}) as Row;
      const updated: Row[] = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (row && this.filters.every((fn) => fn(row))) {
          const nextRow = { ...row, ...patch };
          rows[i] = nextRow;
          updated.push(nextRow);
        }
      }
      saveState(state);
      if (this.singleMode) return { data: updated[0] ?? null, error: null };
      return { data: updated, error: null };
    }

    if (this.op === "delete") {
      const kept: Row[] = [];
      const deleted: Row[] = [];
      for (const row of rows) {
        if (this.filters.every((fn) => fn(row))) deleted.push(row);
        else kept.push(row);
      }
      state.tables[this.table] = kept;
      saveState(state);
      return { data: deleted, error: null };
    }

    let result = rows.filter((row) => this.filters.every((fn) => fn(row)));
    if (this.orders.length > 0) {
      result = [...result].sort((a, b) => {
        for (const { column, ascending } of this.orders) {
          const av = a[column];
          const bv = b[column];
          if (av === bv) continue;
          if (av == null) return ascending ? 1 : -1;
          if (bv == null) return ascending ? -1 : 1;
          const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
          if (cmp !== 0) return ascending ? cmp : -cmp;
        }
        return 0;
      });
    }
    const totalCount = result.length;
    if (this.limitCount !== null) result = result.slice(0, this.limitCount);
    if (this.countOnly) return { data: null, error: null, count: totalCount };
    if (this.singleMode === "single") {
      if (!result[0]) return { data: null, error: { message: "Registo não encontrado." } };
      return { data: result[0], error: null };
    }
    if (this.singleMode === "maybeSingle") {
      return { data: result[0] ?? null, error: null };
    }
    return { data: result, error: null };
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: { data: unknown; error: { message: string; code?: string } | null; count?: number }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

function handleManageUsers(body: Record<string, unknown>, currentUserId?: string) {
  const state = loadState();
  const action = String(body["action"] ?? "");

  if (action === "list") {
    const users = state.users
      .map((u) => ({
        id: u.id,
        username: u.username,
        createdAt: u.createdAt,
        isAdmin: u.isAdmin,
        operationalRole: normalizeMockRole(u.operationalRole, u.isAdmin),
        active: u.active,
      }))
      .sort((a, b) => a.username.localeCompare(b.username));
    return { data: { users }, error: null };
  }

  if (action === "create") {
    const username = String(body["username"] ?? "");
    const password = String(body["password"] ?? "");
    const isAdmin = body["isAdmin"] === true;
    const operationalRole = normalizeMockRole(body["operationalRole"], isAdmin);
    if (state.users.some((u) => u.username === username)) {
      return { data: null, error: { message: "Nome de utilizador já existe." } };
    }
    const id = makeUuid();
    const createdAt = nowIso();
    const user: MockUser = {
      id,
      email: `${id}@users.maxi.local`,
      password,
      username,
      isAdmin,
      operationalRole,
      active: true,
      createdAt,
    };
    state.users.push(user);
    state.tables["user_profiles"] = [...(state.tables["user_profiles"] ?? []), { user_id: id, username, created_at: createdAt }];
    const roles = [...(state.tables["user_roles"] ?? []), { id: makeUuid(), user_id: id, role: "staff" }];
    if (isAdmin) roles.push({ id: makeUuid(), user_id: id, role: "admin" });
    state.tables["user_roles"] = roles;
    saveState(state);
    return { data: { user: { id, username, isAdmin, operationalRole, active: true } }, error: null };
  }

  if (action === "update") {
    const userId = String(body["userId"] ?? "");
    const username = String(body["username"] ?? "");
    const isAdmin = body["isAdmin"] === true;
    const active = body["active"] !== false;
    const idx = state.users.findIndex((u) => u.id === userId);
    if (idx === -1) return { data: null, error: { message: "Conta não encontrada." } };
    const existing = state.users[idx]!;
    const operationalRole = normalizeMockRole(
      body["operationalRole"] ?? existing.operationalRole,
      isAdmin,
    );
    state.users[idx] = { ...existing, username, isAdmin, operationalRole, active };
    state.tables["user_profiles"] = (state.tables["user_profiles"] ?? []).map((p) =>
      p["user_id"] === userId ? { ...p, username } : p,
    );
    const otherRoles = (state.tables["user_roles"] ?? []).filter((r) => r["user_id"] !== userId);
    otherRoles.push({ id: makeUuid(), user_id: userId, role: "staff" });
    if (isAdmin) otherRoles.push({ id: makeUuid(), user_id: userId, role: "admin" });
    state.tables["user_roles"] = otherRoles;
    saveState(state);
    return { data: { user: { id: userId, username, isAdmin, operationalRole, active } }, error: null };
  }

  if (action === "delete") {
    const userId = String(body["userId"] ?? "");
    if (userId === currentUserId) {
      return { data: null, error: { message: "Não pode eliminar a sua própria conta." } };
    }
    state.users = state.users.filter((u) => u.id !== userId);
    state.tables["user_profiles"] = (state.tables["user_profiles"] ?? []).filter((p) => p["user_id"] !== userId);
    state.tables["user_roles"] = (state.tables["user_roles"] ?? []).filter((r) => r["user_id"] !== userId);
    saveState(state);
    return { data: { success: true }, error: null };
  }

  return { data: null, error: { message: "Acção inválida." } };
}

const uploadedBlobUrls = new Map<string, string>();

export function createMockSupabaseClient(explicitUser?: MockJwtPayload): SupabaseClient<Database> {
  const client = {
    auth: {
      async getUser() {
        if (explicitUser) return { data: { user: toSupabaseUser(explicitUser) }, error: null };
        const session = getStoredSession();
        if (!session?.access_token) return { data: { user: null }, error: null };
        const payload = decodeMockJwt(session.access_token);
        if (!payload) return { data: { user: null }, error: null };
        const resolved = ensureUserInState(loadState(), payload);
        return { data: { user: toSupabaseUser(resolved) }, error: null };
      },
      async getSession() {
        const session = getStoredSession();
        return { data: { session }, error: null };
      },
      async setSession(tokens: { access_token: string; refresh_token: string }) {
        const payload = decodeMockJwt(tokens.access_token);
        if (!payload) return { data: { user: null, session: null }, error: { message: "Sessão inválida." } };
        const resolved = ensureUserInState(loadState(), payload);
        const user = toSupabaseUser(resolved);
        const session = { ...tokens, user };
        setStoredSession(session);
        for (const listener of authListeners) listener("SIGNED_IN", session);
        return { data: { user, session }, error: null };
      },
      async signOut() {
        setStoredSession(null);
        for (const listener of authListeners) listener("SIGNED_OUT", null);
        return { error: null };
      },
      onAuthStateChange(cb: AuthListener) {
        authListeners.add(cb);
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                authListeners.delete(cb);
              },
            },
          },
        };
      },
      async getClaims(token: string) {
        const payload = decodeMockJwt(token);
        if (!payload) return { data: null, error: { message: "Invalid token" } };
        return { data: { claims: payload }, error: null };
      },
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        const state = loadState();
        const user = state.users.find((u) => u.email === email && u.password === password && u.active);
        if (!user) return { data: { user: null, session: null }, error: { message: "Invalid credentials" } };
        const operationalRole = normalizeMockRole(user.operationalRole, user.isAdmin);
        const token = createMockJwt({ sub: user.id, username: user.username, email: user.email, isAdmin: user.isAdmin, operationalRole });
        const session = { access_token: token, refresh_token: `refresh_${user.id}`, user: toSupabaseUser({ sub: user.id, username: user.username, email: user.email, isAdmin: user.isAdmin, operationalRole }) };
        return { data: { user: session.user, session }, error: null };
      },
      admin: {
        async getUserById(id: string) {
          const user = loadState().users.find((u) => u.id === id);
          if (!user) return { data: { user: null }, error: { message: "Not found" } };
          const operationalRole = normalizeMockRole(user.operationalRole, user.isAdmin);
          return {
            data: {
              user: {
                id: user.id,
                email: user.email,
                banned_until: user.active ? null : "2099-01-01T00:00:00Z",
                user_metadata: { username: user.username, display_name: user.username },
                app_metadata: { provider: "email", operational_role: operationalRole },
              },
            },
            error: null,
          };
        },
        async createUser(args: { email: string; password: string; user_metadata?: { username?: string } }) {
          const state = loadState();
          const username = String(args.user_metadata?.username ?? "user");
          const id = makeUuid();
          const createdAt = nowIso();
          const user: MockUser = {
            id,
            email: args.email,
            password: args.password,
            username,
            isAdmin: false,
            active: true,
            createdAt,
          };
          state.users.push(user);
          saveState(state);
          return { data: { user: { id, email: args.email } }, error: null };
        },
        async deleteUser(id: string) {
          const state = loadState();
          state.users = state.users.filter((u) => u.id !== id);
          state.tables["user_profiles"] = (state.tables["user_profiles"] ?? []).filter((p) => p["user_id"] !== id);
          state.tables["user_roles"] = (state.tables["user_roles"] ?? []).filter((r) => r["user_id"] !== id);
          saveState(state);
          return { data: {}, error: null };
        },
      },
    },
    from(table: string) {
      return new MockQueryBuilder(table);
    },
    storage: {
      from(_bucket: string) {
        return {
          async upload(path: string, file: Blob) {
            if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
              uploadedBlobUrls.set(path, URL.createObjectURL(file));
            }
            return { data: { path }, error: null };
          },
          getPublicUrl(path: string) {
            return { data: { publicUrl: uploadedBlobUrls.get(path) ?? "" } };
          },
          async remove(paths: string[]) {
            for (const path of paths) uploadedBlobUrls.delete(path);
            return { data: [], error: null };
          },
        };
      },
    },
    functions: {
      async invoke(name: string, options?: { body?: Record<string, unknown> }) {
        if (name === "manage-users") {
          const session = getStoredSession();
          const payload = session?.access_token ? decodeMockJwt(session.access_token) : null;
          return handleManageUsers(options?.body ?? {}, payload?.sub);
        }
        return { data: null, error: { message: `Função ${name} não disponível offline.` } };
      },
    },
    rpc(name: string, args?: Record<string, unknown>) {
      if (name === "claim_first_admin") {
        const state = loadState();
        const userId = String(args?.["_user_id"] ?? "");
        const username = String(args?.["_username"] ?? "");
        const hasAdmin = state.users.some((u) => u.isAdmin);
        if (hasAdmin) return Promise.resolve({ data: null, error: { message: "Admin already exists" } });
        state.users = state.users.map((u) => (u.id === userId ? { ...u, isAdmin: true, username } : u));
        state.tables["user_profiles"] = [...(state.tables["user_profiles"] ?? []), { user_id: userId, username, created_at: nowIso() }];
        state.tables["user_roles"] = [
          ...(state.tables["user_roles"] ?? []),
          { id: makeUuid(), user_id: userId, role: "staff" },
          { id: makeUuid(), user_id: userId, role: "admin" },
        ];
        saveState(state);
        return Promise.resolve({ data: true, error: null });
      }
      if (name === "image_optimization_action") {
        return Promise.resolve({ data: [], error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    channel() {
      const ch = {
        on() {
          return ch;
        },
        subscribe(cb?: (status: string) => void) {
          cb?.("SUBSCRIBED");
          return ch;
        },
      };
      return ch;
    },
    removeChannel() {
      return Promise.resolve("ok");
    },
  };

  return client as unknown as SupabaseClient<Database>;
}
