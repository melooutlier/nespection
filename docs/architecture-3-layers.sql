-- NESPECTION — Arquitetura em 3 Camadas (Referência SQL PostgreSQL)
-- Nota: Este ficheiro serve como especificação técnica do modelo normalizado
-- (Zonas -> Rotas/Paragens -> Visitas -> Encomendas). O runtime actual continua
-- compatível com as tabelas existentes sem alterar migrações geridas.

-- 1. CAMADA DE TERRITÓRIO (apenas agrupamento geográfico e filtros)
CREATE TABLE IF NOT EXISTS public.zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area text NOT NULL,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT zones_area_name_unique UNIQUE (area, name)
);

CREATE TABLE IF NOT EXISTS public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  short_name text,
  address text,
  reference text,
  zone_id uuid REFERENCES public.zones(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS clients_zone_id_idx ON public.clients (zone_id);
CREATE INDEX IF NOT EXISTS clients_active_name_idx ON public.clients (active, name);

-- 2. CAMADA DE AGENDA OPERACIONAL (ordem explícita 1..N, independente da seleção)
CREATE TABLE IF NOT EXISTS public.routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  data date NOT NULL,
  vendedor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  zona_id uuid REFERENCES public.zones(id) ON DELETE SET NULL,
  notes text,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS routes_data_vendedor_idx ON public.routes (data DESC, vendedor_id);

CREATE TABLE IF NOT EXISTS public.route_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id uuid NOT NULL REFERENCES public.routes(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  ordem integer NOT NULL CHECK (ordem >= 1),
  estado text NOT NULL DEFAULT 'pendente'
    CHECK (estado IN ('pendente', 'em_curso', 'concluida', 'ignorada', 'reagendada')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT route_stops_route_client_unique UNIQUE (route_id, client_id),
  CONSTRAINT route_stops_route_ordem_unique UNIQUE (route_id, ordem) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX IF NOT EXISTS route_stops_route_ordem_idx ON public.route_stops (route_id, ordem);

-- 3. CAMADA DE EXECUÇÃO (Visitas e Encomendas desacopladas por referência opcional)
CREATE TABLE IF NOT EXISTS public.visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_stop_id uuid REFERENCES public.route_stops(id) ON DELETE SET NULL,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  vendedor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  checkin_at timestamptz NOT NULL DEFAULT now(),
  checkout_at timestamptz,
  notas text,
  desfecho text CHECK (desfecho IN ('com_encomenda', 'sem_encomenda', 'ausente', 'reagendar')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS visits_route_stop_idx ON public.visits (route_stop_id);
CREATE INDEX IF NOT EXISTS visits_client_checkin_idx ON public.visits (client_id, checkin_at DESC);

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  visit_id uuid REFERENCES public.visits(id) ON DELETE SET NULL, -- NULL = fora de rota (ex.: telefone/WhatsApp)
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'submitted', 'completed', 'cancelled')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_visit_idx ON public.orders (visit_id);
CREATE INDEX IF NOT EXISTS orders_client_date_idx ON public.orders (client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_status_date_idx ON public.orders (status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  product_code text NOT NULL,
  product_name text NOT NULL,
  unit text NOT NULL DEFAULT 'UN',
  quantity numeric(14,2) NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON public.order_items (order_id);

/*
Regras de transição de estado e casos limite:
- route_stops.estado:
  pendente   -> em_curso | concluida | ignorada | reagendada
  em_curso   -> concluida | ignorada | reagendada | pendente
  concluida  -> (terminal: bloqueada para reordenação e alteração acidental)
  ignorada   -> pendente | em_curso | reagendada
  reagendada -> pendente | em_curso | ignorada
- Ao finalizar uma encomenda ligada a visit_id:
  orders.status passa a 'submitted' (lançamento posterior no Primavera pelo utilizador -> 'completed'),
  visits.desfecho = 'com_encomenda', visits.checkout_at = now(), route_stops.estado = 'concluida'.
- Encomenda em rascunho ('draft') não conclui visita nem aparece em Relatórios.
- Cliente ausente / sem encomenda / reagendar: fecha apenas a visita com o respectivo desfecho e actualiza a paragem.
- Reordenar paragens: apenas paragens não concluídas podem ser movidas; paragens concluídas mantêm a posição histórica.
*/
