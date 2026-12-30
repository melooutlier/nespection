import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeft,
  Bell,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Clock3,
  Download,
  Eye,
  Home,
  Inbox,
  LogOut,
  MapPin,
  Menu,
  MoreHorizontal,
  Plus,
  Search,
  Store,
  X,
  BarChart3,
  Building2,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  FileText,
  History,
  Languages,
  LayoutDashboard,
  LayoutGrid,
  List,
  Package,
  Route as RouteIcon,
  ShoppingCart,
  UserRound,
  Users,
  Pencil,
  ShieldCheck,
  Trash2,
  Truck,
  Warehouse,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge, type StatusBadgeTone } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  createIdempotencyKey,
  formatCurrencyMT,
  getAvatarToneClass,
  getInitials,
  pluralizePt,
} from "@/lib/formatters";
import {
  buildOrderExportRows,
  buildXlsx,
  canStartOrder,
  filterOrders,
  orderDay,
} from "@/lib/order-workflow";
import { useServerFn } from "@tanstack/react-start";
import { RestoreProductImagesButton } from "@/components/restore-product-images-button";
import { HorizontalBrandStrip } from "@/components/horizontal-brand-strip";
import { completeOrderFn, submitOrderFn } from "@/lib/order-finalize.functions";
import { manageZoneFn } from "@/lib/zones.functions";
import { deleteCompanyFn } from "@/lib/companies.functions";
import { createRouteFn, rescheduleVisitFn, saveRouteStopsOrderFn } from "@/lib/routes.functions";
import {
  advanceOrderStageFn,
  confirmOrderDeliveryFn,
  getMyPermissionsFn,
  listOperationalRolesFn,
  listOperationalOrdersFn,
  listProductStockFn,
  saveProductStockFn,
  recordOrderExceptionFn,
  rejectOrderFn,
  sendOrderToWarehouseFn,
  setUserOperationalRoleFn,
  updateExpectedDeliveryFn,
} from "@/lib/rbac.functions";
import {
  RouteStopOrderEditor,
  RouteStopOrderList,
  type RouteEditorStopItem,
} from "@/components/route-stop-order-editor";
import {
  VisitExecutionDrawer,
  type ActiveVisitDrawerData,
} from "@/components/visit-execution-drawer";
import {
  encodeVisitNoteWithOutcome,
  getNextPendingStop,
  isRouteClosed,
  parseVisitNoteOutcome,
  routeStopStatusLabel,
  toDbVisitStatus,
  toRouteStopStatus,
  visitOutcomeLabel,
  type RouteStopStatus,
  type VisitOutcome,
} from "@/lib/domain-architecture";
import { OperationsCalendar } from "@/components/operations-calendar";
import { InvoiceDocumentModal } from "@/components/invoice-document-modal";
import { OrderWorkflowTimeline } from "@/components/order-workflow-timeline";
import { CompanyHistoryModal } from "@/components/company-history-modal";
import { WarehouseStockLogsPanel } from "@/components/warehouse-stock-logs-panel";
import {
  ROLE_RESPONSIBILITIES,
  canAdvanceFromInvoicedToReceived,
  canBeAssignedToRoute,
  canRoleAdvanceToStage,
  canRoleIssueInvoice,
  canRoleViewFinancials,
  canUserViewOrderByRole,
  checkProductStockForQuantity,
  createAuditLogEntry,
  deductOrderItemsFromStock,
  deliveryConditionLabel,
  encodeOrderMetaNote,
  exceptionTypeLabel,
  formatInvoiceNumber,
  getEffectiveOperationalRole,
  getStageDef,
  getStockVisibility,
  isDuplicateInvoiceNumber,
  isOperationsRole,
  isWarehouseRole,
  loadAuditLogs,
  loadOperationalRoleMap,
  loadStockMap,
  normalizeOperationalRole,
  operationalRoleLabel,
  parseOrderMetaNote,
  resolveOrderStage,
  saveAuditLogs,
  saveOperationalRoleMap,
  saveStockMap,
  validateCartAgainstStock,
  validateDeliveryConfirmation,
  type AuditLogCategory,
  type AuditLogEntry,
  type DeliveryCondition,
  type OperationalRole,
  type OrderExceptionType,
  type OrderMeta,
  type OrderStageId,
  type StockRecord,
} from "@/lib/operations-platform";

type Company = Tables<"companies">;
type Zone = Tables<"zones">;
type Product = Tables<"products">;
type Brand = Tables<"brands">;
type Category = Tables<"product_categories">;
type Order = Tables<"orders">;
type OrderItem = Tables<"order_items">;
type DailyRoute = Tables<"daily_routes">;
type RouteVisit = Tables<"route_visits">;
type AppUser = {
  id: string;
  username: string;
  isAdmin: boolean;
  active: boolean;
  createdAt: string;
};
type Page =
  | "home"
  | "dashboard"
  | "orders"
  | "routes"
  | "zones"
  | "client"
  | "catalog"
  | "products"
  | "brands"
  | "categories"
  | "companies"
  | "users"
  | "history"
  | "calendar"
  | "operations";

export const Route = createFileRoute("/_authenticated/")({
  validateSearch: (search: Record<string, unknown>): {
    orderDate?: string; orderStatus?: string; orderCompany?: string;
  } => ({
    ...(typeof search["orderDate"] === "string" ? { orderDate: search["orderDate"] } : {}),
    ...(typeof search["orderStatus"] === "string" ? { orderStatus: search["orderStatus"] } : {}),
    ...(typeof search["orderCompany"] === "string" ? { orderCompany: search["orderCompany"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "NESPECTION | Gestão de operações" },
      {
        name: "description",
        content: "Gestão de encomendas, catálogo e rotas da equipa NESPECTION.",
      },
      { property: "og:title", content: "NESPECTION | Gestão de operações" },
      {
        property: "og:description",
        content: "Gestão de encomendas, catálogo e rotas da equipa NESPECTION.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Workspace,
});

function Workspace() {
  const orderSearch = Route.useSearch();
  const navigate = Route.useNavigate();
  const submitOrderServer = useServerFn(submitOrderFn);
  const completeOrderServer = useServerFn(completeOrderFn);
  const manageZoneServer = useServerFn(manageZoneFn);
  const deleteCompanyServer = useServerFn(deleteCompanyFn);
  const createRouteServer = useServerFn(createRouteFn);
  const saveRouteStopsOrderServer = useServerFn(saveRouteStopsOrderFn);
  const rescheduleVisitServer = useServerFn(rescheduleVisitFn);
  const getMyPermissionsServer = useServerFn(getMyPermissionsFn);
  const listOperationalRolesServer = useServerFn(listOperationalRolesFn);
  const listOperationalOrdersServer = useServerFn(listOperationalOrdersFn);
  const listProductStockServer = useServerFn(listProductStockFn);
  const saveProductStockServer = useServerFn(saveProductStockFn);
  const setUserOperationalRoleServer = useServerFn(setUserOperationalRoleFn);
  const advanceOrderStageServer = useServerFn(advanceOrderStageFn);
  const rejectOrderServer = useServerFn(rejectOrderFn);
  const sendOrderToWarehouseServer = useServerFn(sendOrderToWarehouseFn);
  const confirmOrderDeliveryServer = useServerFn(confirmOrderDeliveryFn);
  const recordOrderExceptionServer = useServerFn(recordOrderExceptionFn);
  const updateExpectedDeliveryServer = useServerFn(updateExpectedDeliveryFn);
  const historyFilter = orderSearch.orderCompany ?? "all";
  const historyStatus = orderSearch.orderStatus ?? "all";
  const [userId, setUserId] = useState("");
  const [username, setUsername] = useState("Utilizador");
  const [isAdmin, setIsAdmin] = useState(false);
  const [page, setPage] = useState<Page>("home");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [catalogExpanded, setCatalogExpanded] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [selectedArea, setSelectedArea] = useState("");
  const [activeZoneArea, setActiveZoneArea] = useState<string | null>(null);
  const [activeSubzoneId, setActiveSubzoneId] = useState<string | null>(null);
  const [subzoneClientSearch, setSubzoneClientSearch] = useState("");
  const [activeReportOrderId, setActiveReportOrderId] = useState<string | null>(null);
  const [activeReportVisitId, setActiveReportVisitId] = useState<string | null>(null);
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleAssignedUser, setRescheduleAssignedUser] = useState("");
  const [reportIdSearch, setReportIdSearch] = useState("");
  const [reportPage, setReportPage] = useState(1);
  const [roleMap, setRoleMap] = useState<Record<string, OperationalRole>>({});
  const [stockMap, setStockMap] = useState<Record<string, StockRecord>>({});
  const [stockStorageMode, setStockStorageMode] = useState<"database" | "local">("database");
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [historyCompany, setHistoryCompany] = useState<Company | null>(null);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [showRouteForm, setShowRouteForm] = useState(false);
  const [brandMenu, setBrandMenu] = useState<string | null>(null);
  const [showNotes, setShowNotes] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [showBrandForm, setShowBrandForm] = useState(false);
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [showRoleGuide, setShowRoleGuide] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [language, setLanguage] = useState<"pt" | "en">(() =>
    typeof window !== "undefined" && window.localStorage.getItem("nespection-language") === "en"
      ? "en"
      : "pt",
  );
  const translations: Record<string, string> = {
    "Cliente da encomenda": "Order client",
    "Seleccione o cliente antes de escolher produtos.": "Choose the client before selecting products.",
    "Novo cliente": "New client",
    "Criar cliente e continuar": "Create client and continue",
    "Primeiro, seleccione o cliente onde será realizada a vistoria.": "First, select the client where the inspection will take place.",
    "Esvazie o carrinho para mudar de cliente.": "Empty the cart to change the company.",
    "Filtrar por cliente": "Filter by company",
    "Data das encomendas": "Order date",
    "Estado das encomendas": "Order status",
    "Todos os estados": "All statuses",
    "Concluídas": "Completed",
    "Canceladas": "Cancelled",
    "Hoje": "Today",
    "Mostrar encomendas anteriores": "Show previous orders",
    "Encomendas do dia. As anteriores estão ocultas.": "Today's orders. Previous orders are hidden.",
    "Consulte as encomendas do período seleccionado.": "View orders for the selected period.",
    "Marcar como concluída": "Mark as completed",
    "Painel de controlo": "Dashboard",
    Clientes: "Clients",
    "Relatórios de Encomendas": "Order reports",
    "Criar produto": "Create product",
    "Criar cliente": "Create client",
    "Nome completo": "Full name",
    "Nome curto": "Short name",
    Endereço: "Address",
    Referência: "Reference",
    Produtos: "Products",
    Encomendas: "Orders",
    Rotas: "Routes",
    "Produtos e marcas": "Products & brands",
    Utilizadores: "Users",
    "Histórico e relatórios": "Order reports",
    Histórico: "History",
    "Gestão de Encomendas e Rotas": "Orders & Routes Management",
    Administrador: "Administrator",
    Utilizador: "User",
    Sair: "Sign out",
    "A carregar NESPECTION…": "Loading NESPECTION…",
    "Bem-vindo ao NESPECTION": "Welcome to NESPECTION",
    "Controle encomendas, rotas, produtos e clientes num único lugar.":
      "Manage orders, routes, products and companies in one place.",
    "Acesso rápido": "Quick access",
    "Abrir secção": "Open section",
    "Encomendas guardadas": "Saved orders",
    "Produtos activos": "Active products",
    "Clientes activos": "Active clients",
    Operação: "Operations",
    "Acompanhe encomendas, atribua rotas diárias e mantenha o catálogo actualizado.":
      "Track orders, assign daily routes and keep the catalogue up to date.",
    "Escolha os produtos e adicione-os ao carrinho para finalizar.":
      "Choose products and add them to the cart to check out.",
    "Pesquisar produto (nome, código ou referência)": "Search product (name, code or reference)",
    Todos: "All",
    "Exportar Excel": "Export Excel",
    "Confirmar conclusão": "Confirm completion",
    Cancelar: "Cancel",
    Confirmar: "Confirm",
    Guardar: "Save",
    Editar: "Edit",
    Remover: "Remove",
    Eliminar: "Delete",
    Adicionar: "Add",
    Cadastrar: "Create",
    Criar: "Create",
    "Guardar produto": "Save product",
    "Guardar alterações": "Save changes",
    "Criar utilizador": "Create user",
    "Nome de utilizador": "Username",
    "Palavra-passe inicial": "Initial password",
    "Acesso administrativo": "Administrator access",
    "Conta activa": "Active account",
    "Todos os clientes": "All clients",
    "Fotografia do produto (opcional)": "Product photo (optional)",
    "Carregue uma imagem; será optimizada automaticamente (máximo 20 MB).":
      "Upload an image; it will be optimized automatically (max. 20 MB).",
    "Categorias / tipos": "Categories / types",
    "Nome da categoria": "Category name",
    Marcas: "Brands",
    "Nome da marca": "Brand name",
    "Editar produto": "Edit product",
    "Cadastrar produto": "Register product",
    "Código / Artigo": "Code / Item",
    "Nome do produto": "Product name",
    "Descrição adicional": "Additional description",
    "Unidade (ex.: UN)": "Unit (e.g. UN)",
    "Seleccionar categoria / tipo": "Select category / type",
    "Seleccionar marca": "Select brand",
    "Imagem seleccionada:": "Selected image:",
    Catálogo: "Catalogue",
    Activo: "Active",
    Inactivo: "Inactive",
    Desactivar: "Deactivate",
    Activar: "Activate",
    "Nome do cliente": "Client name",
    Activa: "Active",
    Inactiva: "Inactive",
    Desactivado: "Disabled",
    "Palavra-passe": "Password",
    "Consulte todas as encomendas do sistema.": "View all system orders.",
    "Consulte as suas encomendas anteriores.": "View your previous orders.",
    "Ainda não existem encomendas neste histórico.": "There are no orders in this history yet.",
    "Confirmar acção": "Confirm action",
    "A operação": "Operations",
    Paragem: "Stop",
    Planeada: "Planned",
    "Em curso": "In progress",
    Concluída: "Completed",
    "Não realizada": "Not visited",
    "Não existe uma rota atribuída para esta data.": "No route is assigned for this date.",
    "Escolha o responsável e pelo menos um cliente.":
      "Choose an assignee and at least one company.",
    "Seleccione o cliente da encomenda.": "Select the order's client.",
    "Adicione pelo menos um produto.": "Add at least one product.",
    "Produto adicionado ao carrinho.": "Product added to cart.",
    "Encomenda guardada com sucesso.": "Order saved successfully.",
    "Não foi possível carregar os dados.": "Could not load data.",
    "Rota diária atribuída.": "Daily route assigned.",
    "Estado da visita actualizado.": "Visit status updated.",
    "Cliente cadastrado.": "Client registered.",
    "Cliente eliminado.": "Client deleted.",
    "Marca removida.": "Brand removed.",
    "Categoria removida.": "Category removed.",
    "Produto actualizado.": "Product updated.",
    "Produto adicionado ao catálogo.": "Product added to catalogue.",
    "Conta actualizada.": "Account updated.",
    "Conta criada.": "Account created.",
    produtos: "products",
    "Todas as categorias": "All categories",
    "Categoria:": "Category:",
    "Ordenar por:": "Sort by:",
    Nome: "Name",
    Código: "Code",
    "O seu carrinho": "Your cart",
    "O carrinho está vazio. Adicione produtos ao catálogo para continuar.":
      "Your cart is empty. Add products to the catalogue to continue.",
    Cliente: "Client",
    "Seleccionar cliente": "Select client",
    "Continuar a escolher produtos": "Continue choosing products",
    "Rotas por dia": "Daily routes",
    "Os clientes são atribuídos pelo administrador. O utilizador acompanha e actualiza as visitas.":
      "Companies are assigned by the administrator. The user tracks and updates visits.",
    "Data da rota": "Route date",
    "Atribuir rota diária": "Assign daily route",
    "Seleccionar responsável": "Select assignee",
    "Seleccione os clientes pela ordem em que devem ser visitados.":
      "Select companies in the order they should be visited.",
    "Guardar rota": "Save route",
    "Cancelar edição": "Cancel editing",
    "A fotografia actual será mantida se não escolher outra.":
      "The current photo will be kept unless you choose another.",
    "Sem marca": "No brand",
    "Fotografia do produto": "Product photo",
    "Categoria / tipo": "Category / type",
    "Vista em grelha": "Grid view",
    "Vista em lista": "List view",
    Grelha: "Grid",
    Lista: "List",
    "Fechar carrinho": "Close cart",
    "Não existem produtos activos para esta pesquisa ou categoria.":
      "No active products match this search or category.",
    Estado: "Status",
    Encomenda: "Order",
    Data: "Date",
    Quantidade: "Quantity",
    "Código do produto": "Product code",
    "Nome do cliente actualizado.": "Client name updated.",
    "Seleccione um ficheiro de imagem válido.": "Please select a valid image file.",
    "A imagem não pode ultrapassar 5 MB.": "The image must not exceed 5 MB.",
    "Produto removido do catálogo.": "Product removed from catalogue.",
    "Estado da encomenda actualizado.": "Order status updated.",
    "Não foi possível finalizar a encomenda.": "Could not complete the order.",
    "Não foi possível criar a rota.": "Could not create the route.",
    "Não foi possível guardar a conta.": "Could not save the account.",
    "Não foi possível carregar a imagem: ": "Could not upload image: ",
    "Tem a certeza de que pretende eliminar o cliente ": "Are you sure you want to delete company ",
    "Remover a marca ": "Remove brand ",
    "Remover a categoria ": "Remove category ",
    "Tem a certeza de que pretende remover ": "Are you sure you want to remove ",
  };
  const t = (value: string) => (language === "en" ? (translations[value] ?? value) : value);
  useEffect(() => {
    window.localStorage.setItem("nespection-language", language);
    document.documentElement.lang = language;
  }, [language]);
  const [loading, setLoading] = useState(true);
  const initialized = useRef(false);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);
  const [routes, setRoutes] = useState<DailyRoute[]>([]);
  const [routeVisits, setRouteVisits] = useState<RouteVisit[]>([]);
  const [selectedVisit, setSelectedVisit] = useState<RouteVisit | null>(null);
  const [visitNote, setVisitNote] = useState("");
  const [activeVisitId, setActiveVisitId] = useState<string | null>(null);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [search, setSearch] = useState("");
  const [brandFilter, setBrandFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [cart, setCart] = useState<{ product: Product; quantity: number }[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [catalogView, setCatalogView] = useState<"grid" | "list">("grid");
  const [productSort, setProductSort] = useState("name");
  const [companyId, setCompanyId] = useState("");
  const [pendingOrderCompanyName, setPendingOrderCompanyName] = useState("");
  const [orderClientSearch, setOrderClientSearch] = useState("");
  const [showOrderClientForm, setShowOrderClientForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [routeDate, setRouteDate] = useState(new Date().toISOString().slice(0, 10));
  const [routeName, setRouteName] = useState("");
  const [routeZoneFilterId, setRouteZoneFilterId] = useState("");
  const [assignedUser, setAssignedUser] = useState("");
  const [routeCompanyIds, setRouteCompanyIds] = useState<string[]>([]);
  const [editingOrderRouteId, setEditingOrderRouteId] = useState<string | null>(null);
  const [editingOrderStops, setEditingOrderStops] = useState<RouteEditorStopItem[]>([]);
  const [visitDrawerOpen, setVisitDrawerOpen] = useState(false);
  const [newCompany, setNewCompany] = useState("");
  const [newCompanyShortName, setNewCompanyShortName] = useState("");
  const [newCompanyAddress, setNewCompanyAddress] = useState("");
  const [newCompanyReference, setNewCompanyReference] = useState("");
  const [newCompanyZone, setNewCompanyZone] = useState("");
  const [newZoneArea, setNewZoneArea] = useState("");
  const [newZoneName, setNewZoneName] = useState("");
  const [creatingMainZone, setCreatingMainZone] = useState(false);
  const [showZoneForm, setShowZoneForm] = useState(false);
  const [editingZone, setEditingZone] = useState<Zone | null>(null);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [editedCompanyName, setEditedCompanyName] = useState("");
  const [editedCompanyShortName, setEditedCompanyShortName] = useState("");
  const [editedCompanyAddress, setEditedCompanyAddress] = useState("");
  const [editedCompanyReference, setEditedCompanyReference] = useState("");
  const [editedCompanyZone, setEditedCompanyZone] = useState("");
  const [showCompanyForm, setShowCompanyForm] = useState(false);
  const [companyDeleteTarget, setCompanyDeleteTarget] = useState<{
    company: Company;
    orderCount: number;
    visitCount: number;
  } | null>(null);
  const [newBrand, setNewBrand] = useState("");
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [productForm, setProductForm] = useState({
    code: "",
    name: "",
    description: "",
    unit: "UN",
    brand_id: "",
    category_id: "",
    price: "0",
    image_url: "",
  });
  const [productImageFile, setProductImageFile] = useState<File | null>(null);
  const [productImagePreview, setProductImagePreview] = useState("");
  useEffect(() => {
    if (!productImageFile) {
      setProductImagePreview("");
      return;
    }
    const previewUrl = URL.createObjectURL(productImageFile);
    setProductImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [productImageFile]);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const productFormRef = useRef<HTMLFormElement | null>(null);
  const [catalogNameFilter, setCatalogNameFilter] = useState("");
  const [adminBrandFilter, setAdminBrandFilter] = useState("all");
  const [adminCategoryFilter, setAdminCategoryFilter] = useState("all");
  const [adminProductSort, setAdminProductSort] = useState<"name" | "code">("name");
  const [adminProductView, setAdminProductView] = useState<"grid" | "list">("list");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newUserAdmin, setNewUserAdmin] = useState(false);
  const [newUserOperationalRole, setNewUserOperationalRole] = useState<OperationalRole>("vendedor");
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [showUserForm, setShowUserForm] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    title?: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: "destructive" | "warning" | "primary";
    action: () => Promise<void> | void;
  } | null>(null);

  useEffect(() => {
    if (!confirmation) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirmation(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmation]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        window.location.assign("/welcome");
        return;
      }
      setUserId(auth.user.id);
      const [
        profileRes,
        rolesRes,
        companiesRes,
        zonesRes,
        productsRes,
        brandsRes,
        categoriesRes,
        ordersRes,
        itemsRes,
        routesRes,
        routeVisitsRes,
      ] = await Promise.all([
        supabase.from("user_profiles").select("username").eq("user_id", auth.user.id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", auth.user.id),
        supabase.from("companies").select("*").order("name"),
        supabase.from("zones").select("*").order("area").order("name"),
        supabase.from("products").select("*").order("sort_order").order("name"),
        supabase.from("brands").select("*").order("name"),
        supabase.from("product_categories").select("*").order("name"),
        supabase.from("orders").select("*").order("created_at", { ascending: false }),
        supabase.from("order_items").select("*").order("created_at"),
        supabase.from("daily_routes").select("*").order("route_date", { ascending: false }),
        supabase.from("route_visits").select("*").order("position"),
      ]);
      const firstError = [
        profileRes.error,
        rolesRes.error,
        companiesRes.error,
        productsRes.error,
        brandsRes.error,
        categoriesRes.error,
        ordersRes.error,
        itemsRes.error,
        routesRes.error,
        routeVisitsRes.error,
      ].find(Boolean);
      if (firstError) throw firstError;
      const admin = (rolesRes.data ?? []).some((r) => r.role === "admin");
      setIsAdmin(admin);
      if (!initialized.current) {
        setPage(admin ? "dashboard" : "home");
        initialized.current = true;
      }
      setUsername(
        profileRes.data?.username ?? String(auth.user.user_metadata?.["username"] ?? "Utilizador"),
      );
      setCompanies(companiesRes.data ?? []);
      setZones(zonesRes.data ?? []);
      setProducts(productsRes.data ?? []);
      setBrands(brandsRes.data ?? []);
      setCategories(categoriesRes.data ?? []);
      const operationalOrders = await listOperationalOrdersServer();
      setOrders(
        operationalOrders.mode === "server"
          ? operationalOrders.orders
          : ordersRes.data ?? [],
      );
      setOrderItems(
        operationalOrders.mode === "server"
          ? operationalOrders.orderItems
          : itemsRes.data ?? [],
      );
      setRoutes(routesRes.data ?? []);
      setRouteVisits(routeVisitsRes.data ?? []);
      const rawMetaOperationalRole = auth.user.app_metadata?.["operational_role"];
      if (admin || typeof rawMetaOperationalRole === "string") {
        const metaOperationalRole = normalizeOperationalRole(rawMetaOperationalRole, admin);
        setRoleMap((current) => {
          const next = { ...current, [auth.user.id]: metaOperationalRole };
          saveOperationalRoleMap(next);
          return next;
        });
      }
      if (admin) {
        const { data: userData, error: userError } = await supabase.functions.invoke<{
          users: AppUser[];
        }>("manage-users", { body: { action: "list" } });
        if (userError) throw userError;
        const listedUsers = userData?.users ?? [];
        setUsers(listedUsers);
        setRoleMap((current) => {
          const next = { ...current };
          for (const u of listedUsers) {
            const rawRole = (u as AppUser & { operationalRole?: string }).operationalRole;
            if (u.isAdmin || typeof rawRole === "string") {
              next[u.id] = normalizeOperationalRole(rawRole, u.isAdmin);
            }
          }
          saveOperationalRoleMap(next);
          return next;
        });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível carregar os dados.");
    } finally {
      setLoading(false);
    }
  }, [listOperationalOrdersServer]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeCompanies = companies.filter((company) => company.active);
  const filteredProducts = useMemo(
    () =>
      products.filter((product) => {
        const term = search.trim().toLocaleLowerCase("pt-MZ");
        const brandName = brands.find((brand) => brand.id === product.brand_id)?.name ?? "";
        return (
          product.active &&
          (!term ||
            `${product.code} ${product.name} ${product.description ?? ""} ${brandName}`
              .toLocaleLowerCase("pt-MZ")
              .includes(term)) &&
          (brandFilter === "all" || product.brand_id === brandFilter) &&
          (categoryFilter === "all" || product.category_id === categoryFilter)
        );
      }),
    [products, brands, search, brandFilter, categoryFilter],
  );
  const filteredAdminProducts = useMemo(() => {
    const term = catalogNameFilter.trim().toLocaleLowerCase("pt-MZ");
    return products
      .filter((product) => {
        const brandName = brands.find((brand) => brand.id === product.brand_id)?.name ?? "";
        return (
          (!term ||
            `${product.code} ${product.name} ${product.description ?? ""} ${brandName}`
              .toLocaleLowerCase("pt-MZ")
              .includes(term)) &&
          (adminBrandFilter === "all" || product.brand_id === adminBrandFilter) &&
          (adminCategoryFilter === "all" || product.category_id === adminCategoryFilter)
        );
      })
      .sort((a, b) =>
        adminProductSort === "code"
          ? a.code.localeCompare(b.code, "pt")
          : a.name.localeCompare(b.name, "pt"),
      );
  }, [products, brands, catalogNameFilter, adminBrandFilter, adminCategoryFilter, adminProductSort]);

  function addToCart(product: Product) {
    if (!companyId && !pendingOrderCompanyName.trim()) {
      toast.error(t("Seleccione o cliente antes de escolher produtos."));
      return;
    }
    const latestStockMap = stockMap;
    const existingQty = cart.find((item) => item.product.id === product.id)?.quantity ?? 0;
    const stockRecord = latestStockMap[product.id];
    const stockCheck = checkProductStockForQuantity({
      record: stockRecord,
      requestedQuantity: existingQty + 1,
      canViewExactQuantity: canViewExactStock,
    });
    if (!stockCheck.allowed) {
      toast.error(stockCheck.reason ?? "Quantidade indisponível em stock.");
      return;
    }
    const appendProductToCart = () => {
      setCart((current) => {
        const existing = current.find((item) => item.product.id === product.id);
        return existing
          ? current.map((item) =>
              item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item,
            )
          : [...current, { product, quantity: 1 }];
      });
      toast.success(t("Produto adicionado ao carrinho."));
    };
    if ((!stockRecord || stockRecord.quantity <= 0) && existingQty === 0) {
      setConfirmation({
        title: "Produto sem stock disponível",
        message: `${product.name} ${stockRecord ? "está sem stock (0 unidades)" : "não tem stock registado"}. Pode continuar com a encomenda se o cliente aceitar aguardar pela reposição. Confirme a previsão de chegada antes de avançar. Pretende incluir este produto na encomenda?`,
        confirmLabel: "Incluir na encomenda",
        cancelLabel: "Cancelar",
        tone: "warning",
        action: appendProductToCart,
      });
      return;
    }
    appendProductToCart();
  }

  function updateCartItemQuantity(product: Product, nextQuantity: number) {
    const safeQty = Math.max(0, Math.floor(nextQuantity));
    if (safeQty === 0) {
      setCart((current) => current.filter((item) => item.product.id !== product.id));
      return;
    }
    const latestStockMap = stockMap;
    const currentQty = cart.find((item) => item.product.id === product.id)?.quantity ?? 0;
    if (safeQty > currentQty) {
      const stockCheck = checkProductStockForQuantity({
        record: latestStockMap[product.id],
        requestedQuantity: safeQty,
        canViewExactQuantity: canViewExactStock,
      });
      if (!stockCheck.allowed) {
        toast.error(stockCheck.reason ?? "Quantidade indisponível em stock.");
        return;
      }
    }
    setCart((current) =>
      current.map((item) =>
        item.product.id === product.id ? { ...item, quantity: safeQty } : item,
      ),
    );
  }

  async function finalizeOrder() {
    const companyNameTrimmed = pendingOrderCompanyName.trim();
    if (!companyId && !companyNameTrimmed) {
      toast.error(t("Seleccione o cliente da encomenda."));
      return;
    }
    if (!cart.length) {
      toast.error(t("Adicione pelo menos um produto."));
      return;
    }
    const latestStockMap = stockMap;
    const stockValidation = validateCartAgainstStock(cart, latestStockMap, canViewExactStock);
    if (!stockValidation.ok) {
      const firstIssue = stockValidation.issues[0]!;
      setCartOpen(true);
      toast.error(
        stockValidation.issues.length === 1
          ? `${firstIssue.productName}: ${firstIssue.reason}`
          : `${stockValidation.issues.length} produtos ultrapassam o stock disponível. Ajuste o carrinho antes de finalizar.`,
      );
      return;
    }
    const completedFromVisitId = activeVisitId;
    const currentVisitNote = visitNote.trim() || null;
    setBusy(true);
    let draftOrderId: string | null = null;
    let provisionalCompanyId: string | null = null;
    try {
      const orderIdempotencyKey = createIdempotencyKey("ord");
      const serverResult = await submitOrderServer({
        data: {
          ...(companyId ? { companyId } : {}),
          ...(!companyId && companyNameTrimmed ? { newCompanyName: companyNameTrimmed } : {}),
          routeVisitId: completedFromVisitId,
          notes: completedFromVisitId ? currentVisitNote : null,
          idempotencyKey: orderIdempotencyKey,
          items: cart.map(({ product, quantity }) => ({
            productId: product.id,
            productCode: product.code,
            productName: product.name,
            unit: product.unit,
            quantity,
          })),
        },
      });

      if (serverResult.mode === "server") {
        if (serverResult.provisionalCompany) {
          const addedCompany = serverResult.provisionalCompany;
          setCompanies((current) =>
            current.some((entry) => entry.id === addedCompany.id)
              ? current
              : [...current, addedCompany].sort((a, b) => a.name.localeCompare(b.name, "pt")),
          );
        }
      } else {
        let effectiveUserId = userId;
        if (!effectiveUserId) {
          const { data: authData } = await supabase.auth.getUser();
          effectiveUserId = authData.user?.id ?? "";
        }
        if (!effectiveUserId) {
          throw new Error("Sessão expirada. Entre novamente para finalizar a encomenda.");
        }
        let orderCompanyId = companyId;
        if (!orderCompanyId && companyNameTrimmed) {
          const existingCompany = companies.find(
            (entry) =>
              entry.name.trim().toLocaleLowerCase("pt-MZ") ===
              companyNameTrimmed.toLocaleLowerCase("pt-MZ"),
          );
          if (existingCompany) {
            if (!existingCompany.active) {
              throw new Error("Esta empresa encontra-se desactivada.");
            }
            orderCompanyId = existingCompany.id;
          } else {
            const { data: provisionalCompany, error: companyError } = await supabase
              .from("companies")
              .insert({
                name: companyNameTrimmed,
                short_name: null,
                address: null,
                reference: null,
                zone_id: null,
              })
              .select("*")
              .single();
            if (companyError) throw companyError;
            provisionalCompanyId = provisionalCompany.id;
            orderCompanyId = provisionalCompany.id;
          }
        }
        const { data: order, error } = await supabase
          .from("orders")
          .insert({
            company_id: orderCompanyId,
            created_by: effectiveUserId,
            status: "draft",
            route_visit_id: completedFromVisitId,
            notes: completedFromVisitId ? currentVisitNote : null,
          })
          .select()
          .single();
        if (error) throw error;
        draftOrderId = order.id;
        const rows = cart.map(({ product, quantity }) => ({
          order_id: order.id,
          product_id: product.id,
          product_code: product.code,
          product_name: product.name,
          unit: product.unit,
          quantity,
        }));
        const { error: itemsError } = await supabase.from("order_items").insert(rows);
        if (itemsError) throw itemsError;
        const { error: submitError } = await supabase
          .from("orders")
          .update({ status: "submitted" })
          .eq("id", order.id);
        if (submitError) throw submitError;
        draftOrderId = null;
        if (completedFromVisitId) {
          const visitNow = new Date().toISOString();
          const existingVisit = routeVisits.find((visit) => visit.id === completedFromVisitId);
          const encodedNote = encodeVisitNoteWithOutcome(
            "com_encomenda",
            currentVisitNote ?? existingVisit?.notes,
          );
          const { error: visitCompleteError } = await supabase
            .from("route_visits")
            .update({
              status: "completed",
              started_at: existingVisit?.started_at ?? visitNow,
              completed_at: visitNow,
              notes: encodedNote,
              updated_at: visitNow,
            })
            .eq("id", completedFromVisitId);
          if (visitCompleteError) throw visitCompleteError;
        }
        if (provisionalCompanyId) {
          setCompanies((current) =>
            [
              ...current,
              {
                id: provisionalCompanyId!,
                name: companyNameTrimmed,
                short_name: null,
                address: null,
                reference: null,
                zone_id: null,
                active: true,
                created_at: new Date().toISOString(),
              } as Company,
            ].sort((a, b) => a.name.localeCompare(b.name, "pt")),
          );
        }
      }

      setCart([]);
      setCompanyId("");
      setPendingOrderCompanyName("");
      setActiveVisitId(null);
      setCartOpen(false);
      setVisitDrawerOpen(false);
      if (completedFromVisitId) {
        const visitNow = new Date().toISOString();
        const encodedNote = encodeVisitNoteWithOutcome(
          "com_encomenda",
          currentVisitNote ?? routeVisits.find((visit) => visit.id === completedFromVisitId)?.notes,
        );
        setRouteVisits((current) =>
          current.map((visit) =>
            visit.id === completedFromVisitId
              ? {
                  ...visit,
                  status: "completed",
                  started_at: visit.started_at ?? visitNow,
                  completed_at: visitNow,
                  notes: encodedNote,
                }
              : visit,
          ),
        );
        setSelectedVisit((current) =>
          current?.id === completedFromVisitId
            ? {
                ...current,
                status: "completed",
                started_at: current.started_at ?? visitNow,
                completed_at: visitNow,
                notes: encodedNote,
              }
            : current,
        );
        setPage("routes");
        toast.success("Encomenda finalizada! Visita e paragem concluídas automaticamente.");
      } else {
        setPage("history");
        void navigate({
          search: (previous) => ({
            ...previous,
            orderDate: orderDay(),
            orderStatus: "all",
            orderCompany: "all",
          }),
        });
        toast.success(t("Encomenda guardada com sucesso."));
      }
      appendLog(
        "encomenda",
        "Encomenda submetida",
        companies.find((entry) => entry.id === companyId)?.name || companyNameTrimmed || "Cliente",
        `${cart.length} ${cart.length === 1 ? "artigo" : "artigos"}${completedFromVisitId ? " · a partir de visita" : " · encomenda direta"}`,
      );
      await loadData();
    } catch (error) {
      if (draftOrderId) {
        await supabase.from("orders").delete().eq("id", draftOrderId);
      }
      if (provisionalCompanyId) {
        await supabase.from("companies").delete().eq("id", provisionalCompanyId);
      }
      const message =
        error instanceof Error
          ? error.message
          : error &&
              typeof error === "object" &&
              "message" in error &&
              typeof (error as { message: unknown }).message === "string"
            ? (error as { message: string }).message
            : "Não foi possível finalizar a encomenda.";
      toast.error(message);
      await loadData();
    } finally {
      setBusy(false);
    }
  }

  async function exportOrder(order: Order) {
    const company = companies.find((entry) => entry.id === order.company_id);
    const items = orderItems.filter((item) => item.order_id === order.id);
    const rows = buildOrderExportRows({ items, products });
    const blob = buildXlsx(rows);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      `Encomenda-${company?.name ?? "Maxi"}-${order.created_at.slice(0, 10)}.xlsx`.replace(
        /[^a-zA-Z0-9._-]/g,
        "_",
      );
    link.click();
    URL.revokeObjectURL(url);
  }

  async function createRoute() {
    const uniqueCompanyIds = Array.from(new Set(routeCompanyIds.filter(Boolean)));
    if (!assignedUser || !uniqueCompanyIds.length) {
      toast.error(t("Escolha o responsável e pelo menos um cliente."));
      return;
    }
    const existingRoute = routes.find((r) => r.route_date === routeDate) ?? null;
    const replaceExisting = Boolean(existingRoute);
    setBusy(true);
    let createdRouteId: string | null = null;
    try {
      const serverResult = await createRouteServer({
        data: {
          routeDate,
          assignedUserId: assignedUser,
          name: routeName.trim() || null,
          companyIds: uniqueCompanyIds,
          replaceExisting,
        },
      });

      let updated = false;
      if (serverResult.mode === "server") {
        updated = serverResult.updated;
      } else {
        const now = new Date().toISOString();
        if (!existingRoute) {
          const effectiveCreatorId = userId || (await supabase.auth.getUser()).data.user?.id || "";
          const { data: route, error } = await supabase
            .from("daily_routes")
            .insert({
              route_date: routeDate,
              assigned_user_id: assignedUser,
              created_by: effectiveCreatorId,
              notes: routeName.trim() || null,
            })
            .select()
            .single();
          if (error) throw error;
          createdRouteId = route.id;
          const { error: visitsError } = await supabase.from("route_visits").insert(
            uniqueCompanyIds.map((id, index) => ({
              route_id: route.id,
              company_id: id,
              position: index,
            })),
          );
          if (visitsError) throw visitsError;
          createdRouteId = null;
        } else {
          updated = true;
          const { error: updateErr } = await supabase
            .from("daily_routes")
            .update({
              assigned_user_id: assignedUser,
              notes: routeName.trim() || existingRoute.notes,
              updated_at: now,
            })
            .eq("id", existingRoute.id);
          if (updateErr) throw updateErr;

          const existingList = routeVisits
            .filter((v) => v.route_id === existingRoute.id)
            .sort((a, b) => a.position - b.position);
          const existingByCompany = new Map(existingList.map((row) => [row.company_id, row]));
          const isClosedStop = (status: string, notes: string | null) => {
            const state = toRouteStopStatus(status, notes);
            return state === "concluida" || state === "ignorada" || state === "reagendada";
          };
          const lockedCompanyIds = existingList
            .filter((row) => isClosedStop(row.status, row.notes))
            .map((row) => row.company_id);
          const mergedCompanyIds = [
            ...lockedCompanyIds,
            ...uniqueCompanyIds.filter((id) => !lockedCompanyIds.includes(id)),
          ];
          const mergedSet = new Set(mergedCompanyIds);

          for (const row of existingList) {
            if (!mergedSet.has(row.company_id) && !isClosedStop(row.status, row.notes)) {
              const { error: delErr } = await supabase
                .from("route_visits")
                .delete()
                .eq("id", row.id);
              if (delErr) throw delErr;
            }
          }

          for (let index = 0; index < mergedCompanyIds.length; index += 1) {
            const cId = mergedCompanyIds[index];
            if (!cId) continue;
            const current = existingByCompany.get(cId);
            if (current) {
              if (current.position !== index) {
                const { error: posErr } = await supabase
                  .from("route_visits")
                  .update({ position: index, updated_at: now })
                  .eq("id", current.id);
                if (posErr) throw posErr;
              }
            } else {
              const { error: insErr } = await supabase.from("route_visits").insert({
                route_id: existingRoute.id,
                company_id: cId,
                position: index,
              });
              if (insErr) throw insErr;
            }
          }
        }
      }

      setRouteCompanyIds([]);
      setRouteName("");
      setRouteZoneFilterId("");
      setShowRouteForm(false);
      toast.success(
        updated ? "Rota do dia actualizada com sucesso." : t("Rota diária atribuída."),
      );
      await loadData();
    } catch (error) {
      if (createdRouteId) {
        await supabase.from("daily_routes").delete().eq("id", createdRouteId);
      }
      const message =
        error instanceof Error
          ? error.message
          : error &&
              typeof error === "object" &&
              "message" in error &&
              typeof (error as { message: unknown }).message === "string"
            ? (error as { message: string }).message
            : "Não foi possível criar a rota.";
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  function startEditingRouteOrder(routeId: string) {
    const stops = routeVisits
      .filter((visit) => visit.route_id === routeId)
      .sort((a, b) => a.position - b.position)
      .map<RouteEditorStopItem>((visit) => {
        const company = companies.find((c) => c.id === visit.company_id);
        const zone = company?.zone_id ? zones.find((z) => z.id === company.zone_id) : null;
        return {
          key: visit.id,
          clientId: visit.company_id,
          clientName: company?.name ?? "Cliente",
          zoneLabel: zone ? `${zone.area} · ${zone.name}` : null,
          address: company?.address ?? null,
          status: toRouteStopStatus(visit.status, visit.notes),
          rawStatus: visit.status,
          notes: visit.notes,
        };
      });
    setEditingOrderRouteId(routeId);
    setEditingOrderStops(stops);
  }

  async function saveEditedRouteOrder() {
    if (!editingOrderRouteId || !editingOrderStops.length) return;
    const orderedVisitIds = editingOrderStops.map((stop) => stop.key);
    setBusy(true);
    try {
      const serverResult = await saveRouteStopsOrderServer({
        data: { routeId: editingOrderRouteId, orderedVisitIds },
      });
      if (serverResult.mode === "client") {
        const now = new Date().toISOString();
        for (let index = 0; index < orderedVisitIds.length; index += 1) {
          const visitId = orderedVisitIds[index];
          if (!visitId) continue;
          const { error } = await supabase
            .from("route_visits")
            .update({ position: index, updated_at: now })
            .eq("id", visitId);
          if (error) throw error;
        }
      }
      setRouteVisits((current) =>
        current.map((visit) => {
          const nextPos = orderedVisitIds.indexOf(visit.id);
          return nextPos >= 0 ? { ...visit, position: nextPos } : visit;
        }),
      );
      setEditingOrderRouteId(null);
      setEditingOrderStops([]);
      toast.success("Ordem das paragens actualizada.");
      await loadData();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível guardar a ordem das paragens.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveVisitNotes(overrideNote?: string, overrideOutcome?: VisitOutcome | null) {
    if (!selectedVisit) return;
    const parsedExisting = parseVisitNoteOutcome(selectedVisit.notes);
    const noteText = overrideNote !== undefined ? overrideNote : visitNote;
    const outcomeToKeep =
      overrideOutcome !== undefined ? overrideOutcome : parsedExisting.outcome;
    const encodedNote = encodeVisitNoteWithOutcome(outcomeToKeep, noteText);
    const now = new Date().toISOString();
    setBusy(true);
    try {
      const { error } = await supabase
        .from("route_visits")
        .update({ notes: encodedNote, updated_at: now })
        .eq("id", selectedVisit.id);
      if (error) throw error;
      setVisitNote(noteText.trim());
      setSelectedVisit((current) =>
        current?.id === selectedVisit.id ? { ...current, notes: encodedNote } : current,
      );
      setRouteVisits((current) =>
        current.map((item) =>
          item.id === selectedVisit.id ? { ...item, notes: encodedNote } : item,
        ),
      );
      toast.success("Anotações guardadas.");
      await loadData();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível guardar as anotações.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function openRouteVisit(visit: RouteVisit) {
    let currentVisit = visit;
    const stopStatus = toRouteStopStatus(visit.status, visit.notes);
    // Atomic check-in guard: only planned visits can transition to in_progress (idempotent against double-tap).
    if (stopStatus === "pendente") {
      const now = new Date().toISOString();
      const { data: updatedVisit, error } = await supabase
        .from("route_visits")
        .update({ status: "in_progress", started_at: visit.started_at ?? now, updated_at: now })
        .eq("id", visit.id)
        .eq("status", "planned")
        .select("*")
        .maybeSingle();
      if (error) {
        toast.error(error.message);
        return;
      }
      currentVisit = updatedVisit ?? {
        ...visit,
        status: "in_progress",
        started_at: visit.started_at ?? now,
      };
      setRouteVisits((current) =>
        current.map((item) => (item.id === visit.id ? currentVisit : item)),
      );
    }
    setSelectedVisit(currentVisit);
    setVisitNote(parseVisitNoteOutcome(currentVisit.notes).note);
    setShowNotes(false);
    setVisitDrawerOpen(true);
  }

  async function handleDrawerCreateOrder(visitData: ActiveVisitDrawerData, note: string) {
    const cleanNote = note.trim();
    const visitRecord = routeVisits.find((item) => item.id === visitData.visitId);
    if (visitRecord && cleanNote !== parseVisitNoteOutcome(visitRecord.notes).note) {
      await saveVisitNotes(cleanNote, parseVisitNoteOutcome(visitRecord.notes).outcome);
    }
    setCart([]);
    setPendingOrderCompanyName("");
    setCompanyId(visitData.clientId);
    setActiveVisitId(visitData.visitId);
    setVisitNote(cleanNote);
    setVisitDrawerOpen(false);
    setPage("orders");
  }

  async function handleDrawerCompleteWithoutOrder(
    visitId: string,
    outcome: Exclude<VisitOutcome, "com_encomenda">,
    note: string,
  ) {
    const visitRecord = routeVisits.find((item) => item.id === visitId);
    if (!visitRecord) return;
    const stopStatus: RouteStopStatus = outcome === "reagendar" ? "reagendada" : "ignorada";
    const dbStatus = toDbVisitStatus(stopStatus);
    const encodedNote = encodeVisitNoteWithOutcome(outcome, note);
    await updateRouteVisit(visitRecord, dbStatus, encodedNote);
    setVisitDrawerOpen(false);
    setSelectedVisit(null);
    setActiveVisitId(null);
    setVisitNote("");
  }

  async function handleRescheduleVisit(sourceVisit: RouteVisit) {
    const targetDate = rescheduleDate.trim();
    const assignedUserId = rescheduleAssignedUser.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      toast.error("Seleccione uma data válida para reagendar.");
      return;
    }
    if (!assignedUserId) {
      toast.error("Escolha o vendedor responsável para a nova data.");
      return;
    }
    setBusy(true);
    let createdRouteId: string | null = null;
    try {
      const serverResult = await rescheduleVisitServer({
        data: {
          sourceVisitId: sourceVisit.id,
          targetDate,
          assignedUserId,
        },
      });

      let alreadyScheduled = false;
      if (serverResult.mode === "server") {
        alreadyScheduled = serverResult.alreadyScheduled;
      } else {
        const now = new Date().toISOString();
        let targetRoute = routes.find((r) => r.route_date === targetDate) ?? null;
        if (!targetRoute) {
          const effectiveCreatorId = userId || (await supabase.auth.getUser()).data.user?.id || "";
          const { data: insertedRoute, error: insertRouteError } = await supabase
            .from("daily_routes")
            .insert({
              route_date: targetDate,
              assigned_user_id: assignedUserId,
              created_by: effectiveCreatorId,
              notes: null,
            })
            .select("*")
            .single();
          if (insertRouteError || !insertedRoute) throw insertRouteError ?? new Error("Erro ao criar rota.");
          targetRoute = insertedRoute;
          createdRouteId = insertedRoute.id;
        }

        const existingTargetStops = routeVisits.filter((v) => v.route_id === targetRoute.id);
        const alreadyInRoute = existingTargetStops.some(
          (v) => v.company_id === sourceVisit.company_id,
        );
        alreadyScheduled = alreadyInRoute;
        if (!alreadyInRoute) {
          const nextPosition = existingTargetStops.length
            ? Math.max(...existingTargetStops.map((v) => v.position)) + 1
            : 0;
          const { error: insertVisitError } = await supabase.from("route_visits").insert({
            route_id: targetRoute.id,
            company_id: sourceVisit.company_id,
            position: nextPosition,
            status: "planned",
            notes: "Reagendada da visita anterior.",
          });
          if (insertVisitError) throw insertVisitError;
        }
        createdRouteId = null;

        const currentNote = sourceVisit.notes ?? "";
        const marker = `Reagendada para ${targetDate}`;
        const updatedSourceNote = currentNote.includes(marker)
          ? currentNote
          : currentNote.trim()
            ? `${currentNote.trim()}\n[${marker}]`
            : `[desfecho:reagendar] [${marker}]`;
        await supabase
          .from("route_visits")
          .update({ notes: updatedSourceNote, updated_at: now })
          .eq("id", sourceVisit.id);
      }

      setRescheduleModalOpen(false);
      setActiveReportVisitId(null);
      setRouteDate(targetDate);
      setShowRouteForm(false);
      await loadData();
      setPage("routes");
      toast.success(
        alreadyScheduled
          ? `Este cliente já estava na rota de ${targetDate}.`
          : `Visita reagendada para ${targetDate}! Pode adicionar clientes ou ajustar a ordem na rota.`,
      );
    } catch (error) {
      if (createdRouteId) {
        await supabase.from("daily_routes").delete().eq("id", createdRouteId);
      }
      const message =
        error instanceof Error
          ? error.message
          : error &&
              typeof error === "object" &&
              "message" in error &&
              typeof (error as { message: unknown }).message === "string"
            ? (error as { message: string }).message
            : "Não foi possível reagendar a visita.";
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function updateRouteVisit(
    visit: RouteVisit,
    status: RouteVisit["status"],
    encodedNoteOverride?: string | null,
  ) {
    const now = new Date().toISOString();
    const noteToSave =
      encodedNoteOverride !== undefined
        ? encodedNoteOverride
        : selectedVisit?.id === visit.id
          ? encodeVisitNoteWithOutcome(
              parseVisitNoteOutcome(visit.notes).outcome,
              visitNote,
            )
          : visit.notes;
    setBusy(true);
    try {
      const { error } = await supabase
        .from("route_visits")
        .update({
          status,
          notes: noteToSave,
          started_at:
            status === "in_progress" ? (visit.started_at ?? now) : visit.started_at,
          completed_at:
            status === "completed"
              ? (visit.completed_at ?? now)
              : status === "not_visited"
                ? now
                : null,
          updated_at: now,
        })
        .eq("id", visit.id);
      if (error) throw error;
      const nextCompletedAt =
        status === "completed"
          ? (visit.completed_at ?? now)
          : status === "not_visited"
            ? now
            : null;
      const nextStartedAt =
        status === "in_progress" || status === "completed"
          ? (visit.started_at ?? now)
          : visit.started_at;
      setSelectedVisit((current) =>
        current?.id === visit.id
          ? {
              ...current,
              status,
              notes: noteToSave,
              completed_at: nextCompletedAt,
              started_at: nextStartedAt,
            }
          : current,
      );
      setRouteVisits((current) =>
        current.map((item) =>
          item.id === visit.id
            ? {
                ...item,
                status,
                notes: noteToSave,
                completed_at: nextCompletedAt,
                started_at: nextStartedAt,
              }
            : item,
        ),
      );
      if (status === "completed") setShowNotes(false);
      toast.success(
        status === "completed"
          ? "Visita concluída."
          : status === "not_visited"
            ? "Visita encerrada sem encomenda e registada nos relatórios."
            : t("Estado da visita actualizado."),
      );
      await loadData();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível actualizar a visita.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function createZone(): Promise<boolean> {
    const targetArea = newZoneArea.trim();
    const targetName = newZoneName.trim();
    if (!targetArea || !targetName) {
      toast.error("Indique a zona principal e o nome da subzona.");
      return false;
    }
    const isEditing = Boolean(editingZone);
    setBusy(true);
    try {
      const serverResult = await manageZoneServer({
        data: editingZone
          ? { action: "update", id: editingZone.id, area: targetArea, name: targetName }
          : { action: "create", area: targetArea, name: targetName },
      });

      if (serverResult.mode === "client") {
        const duplicate = zones.some(
          (zone) =>
            zone.id !== editingZone?.id &&
            zone.area.trim().toLocaleLowerCase("pt-MZ") === targetArea.toLocaleLowerCase("pt-MZ") &&
            zone.name.trim().toLocaleLowerCase("pt-MZ") === targetName.toLocaleLowerCase("pt-MZ"),
        );
        if (duplicate) {
          throw new Error("Já existe uma subzona com este nome nesta zona principal.");
        }
        const query = editingZone
          ? supabase
              .from("zones")
              .update({ area: targetArea, name: targetName })
              .eq("id", editingZone.id)
          : supabase.from("zones").insert({ area: targetArea, name: targetName });
        const { error } = await query;
        if (error) throw error;
      }

      if (activeZoneArea !== null) {
        setActiveZoneArea(targetArea);
      }
      setNewZoneArea("");
      setNewZoneName("");
      setEditingZone(null);
      await loadData();
      toast.success(isEditing ? "Subzona actualizada." : "Subzona criada.");
      return true;
    } catch (error) {
      const rawMessage =
        error instanceof Error
          ? error.message
          : error &&
              typeof error === "object" &&
              "message" in error &&
              typeof (error as { message: unknown }).message === "string"
            ? (error as { message: string }).message
            : "Não foi possível guardar a zona.";
      const message =
        rawMessage.includes("zones_area_name_unique") ||
        rawMessage.toLowerCase().includes("duplicate key")
          ? "Já existe uma subzona com este nome nesta zona principal."
          : rawMessage;
      toast.error(message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function toggleZone(zone: Zone) {
    setBusy(true);
    try {
      const serverResult = await manageZoneServer({
        data: { action: "toggle", id: zone.id, active: !zone.active },
      });
      if (serverResult.mode === "client") {
        const { error } = await supabase
          .from("zones")
          .update({ active: !zone.active })
          .eq("id", zone.id);
        if (error) throw error;
      }
      toast.success(zone.active ? "Subzona desactivada." : "Subzona activada.");
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível actualizar a subzona.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteZone(zone: Zone) {
    setConfirmation({
      message: `Remover a subzona "${zone.name}"? Os clientes associados serão preservados, mas ficarão sem subzona atribuída.`,
      action: async () => {
        setBusy(true);
        try {
          const serverResult = await manageZoneServer({
            data: { action: "delete", id: zone.id },
          });
          if (serverResult.mode === "client") {
            const { error } = await supabase.from("zones").delete().eq("id", zone.id);
            if (error) throw error;
          }
          if (activeSubzoneId === zone.id) {
            setActiveSubzoneId(null);
            setSubzoneClientSearch("");
          }
          const remainingInArea = zones.filter(
            (entry) => entry.area === zone.area && entry.id !== zone.id,
          );
          if (!remainingInArea.length && activeZoneArea === zone.area) {
            setActiveZoneArea(null);
          }
          toast.success("Subzona removida.");
          await loadData();
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Não foi possível remover a subzona.");
        } finally {
          setBusy(false);
        }
      },
    });
  }

  async function addCompany() {
    if (!newCompany.trim()) return;
    const { error } = await supabase.from("companies").insert({
      name: newCompany.trim(),
      short_name: newCompanyShortName.trim() || null,
      address: newCompanyAddress.trim() || null,
      reference: newCompanyReference.trim() || null,
      zone_id: newCompanyZone || null,
    });
    if (error) toast.error(error.message);
    else {
      setNewCompany("");
      setNewCompanyShortName("");
      setNewCompanyAddress("");
      setNewCompanyReference("");
      setNewCompanyZone("");
      await loadData();
      toast.success("Cliente criado.");
    }
  }

  async function createOrderClient() {
    if (!newCompany.trim()) {
      toast.error("Indique o nome completo do cliente.");
      return;
    }
    setCart([]);
    setCartOpen(false);
    setPendingOrderCompanyName(newCompany.trim());
    setCompanyId("");
    setActiveVisitId(null);
    setNewCompany("");
    setShowOrderClientForm(false);
    setOrderClientSearch("");
    setPage("orders");
    toast.success("Cliente temporário seleccionado. Só será registado ao finalizar a encomenda.");
  }

  async function toggleCompany(company: Company) {
    const { error } = await supabase
      .from("companies")
      .update({ active: !company.active })
      .eq("id", company.id);
    if (error) toast.error(error.message);
    else await loadData();
  }

  async function saveCompanyEdit() {
    if (!editingCompany || !editedCompanyName.trim()) return;
    const { error } = await supabase
      .from("companies")
      .update({
        name: editedCompanyName.trim(),
        short_name: editedCompanyShortName.trim() || null,
        address: editedCompanyAddress.trim() || null,
        reference: editedCompanyReference.trim() || null,
        zone_id: editedCompanyZone || null,
      })
      .eq("id", editingCompany.id);
    if (error) toast.error(error.message);
    else {
      toast.success("Cliente actualizado.");
      setEditingCompany(null);
      setEditedCompanyName("");
      await loadData();
    }
  }

  async function deleteCompany(company: Company) {
    const localOrders = orders.filter((order) => order.company_id === company.id);
    const localVisits = routeVisits.filter((visit) => visit.company_id === company.id);
    if (localOrders.length > 0 || localVisits.length > 0) {
      setCompanyDeleteTarget({
        company,
        orderCount: localOrders.length,
        visitCount: localVisits.length,
      });
      return;
    }

    setConfirmation({
      message:
        'Tem a certeza de que pretende eliminar o cliente "' +
        company.name +
        '"? Esta acção não pode ser desfeita.',
      action: async () => {
        setBusy(true);
        try {
          const serverResult = await deleteCompanyServer({
            data: { id: company.id, cascade: false },
          });
          if (serverResult.mode === "server") {
            if (!serverResult.deleted) {
              setCompanyDeleteTarget({
                company,
                orderCount: serverResult.orderCount,
                visitCount: serverResult.visitCount,
              });
              return;
            }
          } else {
            const { error } = await supabase.from("companies").delete().eq("id", company.id);
            if (error) {
              if (error.code === "23503") {
                setCompanyDeleteTarget({
                  company,
                  orderCount: localOrders.length,
                  visitCount: localVisits.length,
                });
                return;
              }
              throw error;
            }
          }
          toast.success(t("Cliente eliminado."));
          await loadData();
        } catch (error) {
          toast.error(
            error instanceof Error ? error.message : "Não foi possível eliminar o cliente.",
          );
        } finally {
          setBusy(false);
        }
      },
    });
  }

  async function confirmCascadeDeleteCompany(company: Company) {
    setBusy(true);
    try {
      const serverResult = await deleteCompanyServer({
        data: { id: company.id, cascade: true },
      });
      if (serverResult.mode === "client") {
        const companyOrders = orders.filter((order) => order.company_id === company.id);
        for (const order of companyOrders) {
          const { error: itemsError } = await supabase
            .from("order_items")
            .delete()
            .eq("order_id", order.id);
          if (itemsError) throw itemsError;
        }
        const { error: ordersError } = await supabase
          .from("orders")
          .delete()
          .eq("company_id", company.id);
        if (ordersError) throw ordersError;
        const { error: visitsError } = await supabase
          .from("route_visits")
          .delete()
          .eq("company_id", company.id);
        if (visitsError) throw visitsError;
        const { error } = await supabase.from("companies").delete().eq("id", company.id);
        if (error) throw error;
      }
      setCompanyDeleteTarget(null);
      toast.success(t("Cliente eliminado."));
      await loadData();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível eliminar o cliente.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function addBrand() {
    if (!newBrand.trim()) return;
    const query = editingBrand
      ? supabase.from("brands").update({ name: newBrand.trim() }).eq("id", editingBrand.id)
      : supabase.from("brands").insert({ name: newBrand.trim() });
    const { error } = await query;
    if (error) toast.error(error.message);
    else {
      setNewBrand("");
      setEditingBrand(null);
      await loadData();
      toast.success(editingBrand ? "Marca actualizada." : "Marca criada.");
    }
  }

  async function addCategory() {
    if (!newCategory.trim()) return;
    const query = editingCategory
      ? supabase
          .from("product_categories")
          .update({ name: newCategory.trim() })
          .eq("id", editingCategory.id)
      : supabase.from("product_categories").insert({ name: newCategory.trim() });
    const { error } = await query;
    if (error) toast.error(error.message);
    else {
      setNewCategory("");
      setEditingCategory(null);
      await loadData();
      toast.success(editingCategory ? "Categoria actualizada." : "Categoria criada.");
    }
  }

  async function toggleBrand(brand: Brand) {
    const { error } = await supabase
      .from("brands")
      .update({ active: !brand.active })
      .eq("id", brand.id);
    if (error) toast.error(error.message);
    else {
      toast.success(brand.active ? "Marca desactivada." : "Marca activada.");
      await loadData();
    }
  }

  async function toggleCategory(category: Category) {
    const { error } = await supabase
      .from("product_categories")
      .update({ active: !category.active })
      .eq("id", category.id);
    if (error) toast.error(error.message);
    else {
      toast.success(category.active ? "Categoria desactivada." : "Categoria activada.");
      await loadData();
    }
  }

  async function deleteBrand(brand: Brand) {
    setConfirmation({
      message: `Remover a marca "${brand.name}"? Os produtos associados deixarão de ter marca, mas serão preservados.`,
      action: async () => {
        const { error } = await supabase.from("brands").delete().eq("id", brand.id);
        if (error) toast.error(error.message);
        else {
          if (brandFilter === brand.id) setBrandFilter("all");
          if (adminBrandFilter === brand.id) setAdminBrandFilter("all");
          if (productForm.brand_id === brand.id)
            setProductForm((current) => ({ ...current, brand_id: "" }));
          toast.success(t("Marca removida."));
          await loadData();
        }
      },
    });
  }

  async function deleteCategory(category: Category) {
    setConfirmation({
      message: `Remover a categoria "${category.name}"? Os produtos associados serão preservados sem categoria.`,
      action: async () => {
        const { error } = await supabase.from("product_categories").delete().eq("id", category.id);
        if (error) toast.error(error.message);
        else {
          if (categoryFilter === category.id) setCategoryFilter("all");
          if (adminCategoryFilter === category.id) setAdminCategoryFilter("all");
          if (productForm.category_id === category.id)
            setProductForm((current) => ({ ...current, category_id: "" }));
          toast.success(t("Categoria removida."));
          await loadData();
        }
      },
    });
  }

  async function addProduct(event: FormEvent) {
    event.preventDefault();
    let imageUrl = productForm.image_url || null;
    if (productImageFile) {
      const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
      if (!allowedTypes.includes(productImageFile.type)) {
        toast.error(t("Seleccione um ficheiro de imagem válido."));
        return;
      }
      if (productImageFile.size > 20 * 1024 * 1024) {
        toast.error("A imagem original não pode ultrapassar 20 MB.");
        return;
      }

      let imageToUpload = productImageFile;
      if (productImageFile.type !== "image/gif") {
        try {
          const bitmap = await createImageBitmap(productImageFile);
          const maxDimension = 1800;
          const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Não foi possível optimizar a imagem.");
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          bitmap.close();
          const optimizedBlob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/webp", 0.92),
          );
          if (!optimizedBlob || optimizedBlob.type !== "image/webp")
            throw new Error("Não foi possível converter a imagem.");
          imageToUpload = new File(
            [optimizedBlob],
            productImageFile.name.replace(/\.[^.]+$/, "") + ".webp",
            { type: "image/webp", lastModified: Date.now() },
          );
        } catch (error) {
          toast.error(
            error instanceof Error ? error.message : "Não foi possível optimizar a imagem.",
          );
          return;
        }
      }

      if (imageToUpload.size > 5 * 1024 * 1024) {
        toast.error("A imagem optimizada ainda ultrapassa 5 MB. Escolha uma imagem mais pequena.");
        return;
      }
      const extension = imageToUpload.type === "image/webp" ? "webp" : "gif";
      const imagePath = "products/" + crypto.randomUUID() + "." + extension;
      const { error: uploadError } = await supabase.storage
        .from("product-images")
        .upload(imagePath, imageToUpload, {
          cacheControl: "3600",
          upsert: false,
          contentType: imageToUpload.type,
        });
      if (uploadError) {
        toast.error("Não foi possível carregar a imagem: " + uploadError.message);
        return;
      }
      imageUrl = supabase.storage.from("product-images").getPublicUrl(imagePath).data.publicUrl;
    }
    const payload = {
      ...productForm,
      price: Number(productForm.price || 0),
      brand_id: productForm.brand_id || null,
      category_id: productForm.category_id || null,
      image_url: imageUrl,
      description: productForm.description || null,
    };
    const { error } = editingProduct
      ? await supabase
          .from("products")
          .update({ ...payload, updated_at: new Date().toISOString() })
          .eq("id", editingProduct.id)
      : await supabase.from("products").insert(payload);
    if (error) toast.error(error.message);
    else {
      setProductForm({
        code: "",
        name: "",
        description: "",
        unit: "UN",
        brand_id: "",
        category_id: "",
        price: "0",
        image_url: "",
      });
      setEditingProduct(null);
      setShowProductForm(false);
      setProductImageFile(null);
      await loadData();
      toast.success(editingProduct ? "Produto actualizado." : "Produto adicionado ao catálogo.");
    }
  }

  async function toggleProduct(product: Product) {
    const { error } = await supabase
      .from("products")
      .update({ active: !product.active })
      .eq("id", product.id);
    if (error) toast.error(error.message);
    else await loadData();
  }

  function startProductEdit(product: Product) {
    setEditingProduct(product);
    setShowProductForm(true);
    setProductImageFile(null);
    setProductForm({
      code: product.code,
      name: product.name,
      description: product.description ?? "",
      unit: product.unit,
      brand_id: product.brand_id ?? "",
      category_id: product.category_id ?? "",
      price: String(product.price ?? 0),
      image_url: product.image_url ?? "",
    });
  }

  async function removeProductImage() {
    if (!editingProduct || !productForm.image_url) return;
    setConfirmation({
      message: "Tem a certeza de que pretende eliminar a imagem deste produto?",
      action: async () => {
        const imageUrl = productForm.image_url;
        try {
          const marker = "/storage/v1/object/public/product-images/";
          const pathname = new URL(imageUrl).pathname;
          const markerIndex = pathname.indexOf(marker);
          if (markerIndex >= 0) {
            const storagePath = decodeURIComponent(pathname.slice(markerIndex + marker.length));
            const { error: storageError } = await supabase.storage
              .from("product-images")
              .remove([storagePath]);
            if (storageError) throw storageError;
          }
          const { error } = await supabase
            .from("products")
            .update({ image_url: null, updated_at: new Date().toISOString() })
            .eq("id", editingProduct.id);
          if (error) throw error;
          setProductForm((current) => ({ ...current, image_url: "" }));
          setEditingProduct((current) => (current ? { ...current, image_url: null } : null));
          setProductImageFile(null);
          await loadData();
          toast.success("Imagem eliminada com sucesso.");
        } catch (error) {
          toast.error(
            error instanceof Error ? error.message : "Não foi possível eliminar a imagem.",
          );
        }
      },
    });
  }

  function cancelProductEdit() {
    setEditingProduct(null);
    setShowProductForm(false);
    setProductImageFile(null);
    setProductForm({
      code: "",
      name: "",
      description: "",
      unit: "UN",
      brand_id: "",
      category_id: "",
      price: "0",
      image_url: "",
    });
  }

  async function deleteProduct(product: Product) {
    const referencedCount = orderItems.filter((item) => item.product_id === product.id).length;
    if (referencedCount > 0) {
      setConfirmation({
        message:
          `"${product.name}" tem ${pluralizePt(referencedCount, "encomenda associada", "encomendas associadas")}. ` +
          "Para preservar o histórico, o produto será desactivado em vez de eliminado permanentemente.",
        action: async () => {
          const { error } = await supabase
            .from("products")
            .update({ active: false })
            .eq("id", product.id);
          if (error) toast.error(error.message);
          else {
            if (editingProduct?.id === product.id) cancelProductEdit();
            toast.success("Produto desactivado (histórico preservado).");
            await loadData();
          }
        },
      });
      return;
    }

    setConfirmation({
      message:
        'Tem a certeza de que pretende remover "' +
        product.name +
        '" do catálogo? Os registos das encomendas antigas serão preservados.',
      action: async () => {
        const { error } = await supabase.from("products").delete().eq("id", product.id);
        if (error) toast.error(error.message);
        else {
          if (editingProduct?.id === product.id) cancelProductEdit();
          toast.success(t("Produto removido do catálogo."));
          await loadData();
        }
      },
    });
  }

  async function updateOrderStatus(order: Order, status: Order["status"]) {
    setBusy(true);
    try {
      if (status === "completed" && !isAdmin) {
        const result = await completeOrderServer({ data: { orderId: order.id } });
        if (result.mode === "client") {
          const { error } = await supabase
            .from("orders")
            .update({ status: "completed", updated_at: new Date().toISOString() })
            .eq("id", order.id);
          if (error) throw error;
        }
      } else {
        const { error } = await supabase
          .from("orders")
          .update({ status, updated_at: new Date().toISOString() })
          .eq("id", order.id);
        if (error) throw error;
      }
      setOrders((current) =>
        current.map((entry) => (entry.id === order.id ? { ...entry, status } : entry)),
      );
      toast.success(
        status === "completed"
          ? "Encomenda marcada como concluída."
          : t("Estado da encomenda actualizado."),
      );
      await loadData();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : error &&
              typeof error === "object" &&
              "message" in error &&
              typeof (error as { message: unknown }).message === "string"
            ? (error as { message: string }).message
            : "Não foi possível actualizar o estado da encomenda.";
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function saveUser(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const targetIsAdmin = editingUser ? editingUser.isAdmin : newUserAdmin;
      const chosenRole: OperationalRole =
        newUserOperationalRole === "admin" ? "vendedor" : newUserOperationalRole;
      const payload = editingUser
        ? {
            action: "update",
            userId: editingUser.id,
            username: editingUser.username,
            isAdmin: editingUser.isAdmin,
            active: editingUser.active,
            ...(targetIsAdmin ? {} : { operationalRole: chosenRole }),
          }
        : {
            action: "create",
            username: newUsername,
            password: newPassword,
            isAdmin: newUserAdmin,
            ...(targetIsAdmin ? {} : { operationalRole: chosenRole }),
          };
      const { data: manageResult, error } = await supabase.functions.invoke("manage-users", {
        body: payload,
      });
      if (error) throw error;
      const savedUserId =
        (manageResult as { user?: { id?: string } } | null)?.user?.id ?? editingUser?.id;
      if (savedUserId && !targetIsAdmin) {
        const srvRole = await setUserOperationalRoleServer({
          data: { targetUserId: savedUserId, operationalRole: chosenRole },
        }).catch(() => ({ mode: "client" as const }));
        setRoleMap((current) => {
          const next = { ...current, [savedUserId]: chosenRole };
          saveOperationalRoleMap(next);
          return next;
        });
        appendLog(
          "utilizador",
          editingUser ? "Conta e perfil actualizados" : "Conta criada com perfil operacional",
          editingUser ? editingUser.username : newUsername,
          `${operationalRoleLabel(chosenRole)}${srvRole.mode === "server" ? " (validado no servidor)" : ""}`,
        );
      }
      setEditingUser(null);
      setNewUsername("");
      setNewPassword("");
      setNewUserAdmin(false);
      setNewUserOperationalRole("vendedor");
      await loadData();
      toast.success(editingUser ? "Conta actualizada." : "Conta criada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível guardar a conta.");
    } finally {
      setBusy(false);
    }
  }

  const refreshStock = useCallback(async () => {
    try {
      const result = await listProductStockServer();
      if (result.mode === "server") {
        const next: Record<string, StockRecord> = {};
        for (const row of result.stock) {
          next[row.product_id] = { quantity: row.quantity, lowThreshold: row.low_threshold, updatedAt: row.updated_at };
        }
        setStockStorageMode("database");
        setStockMap(next);
        return;
      }
      setStockStorageMode("local");
      setStockMap(loadStockMap());
    } catch {
      // Keep the last known stock when the server is temporarily unavailable.
    }
  }, [listProductStockServer]);

  const refreshOrders = useCallback(async () => {
    try {
      const operationalOrders = await listOperationalOrdersServer();
      if (operationalOrders.mode === "server") {
        setOrders(operationalOrders.orders);
        setOrderItems(operationalOrders.orderItems);
        return;
      }

      const [ordersRes, itemsRes] = await Promise.all([
        supabase.from("orders").select("*").order("created_at", { ascending: false }),
        supabase.from("order_items").select("*").order("created_at"),
      ]);
      if (!ordersRes.error && ordersRes.data) setOrders(ordersRes.data);
      if (!itemsRes.error && itemsRes.data) setOrderItems(itemsRes.data);
    } catch {
      // Keep current state when offline or transient failure
    }
  }, [listOperationalOrdersServer]);

  useEffect(() => {
    setRoleMap(loadOperationalRoleMap());
    void refreshStock();
    setAuditLogs(loadAuditLogs());
    const syncLocalState = () => {
      void refreshOrders();
      void refreshStock();
      setAuditLogs(loadAuditLogs());
      setRoleMap(loadOperationalRoleMap());
    };
    const handleStorageSync = (event: StorageEvent) => {
      if (!event.key || event.key === "nespection_mock_db_v1") {
        void refreshOrders();
      }
       if (!event.key || event.key === "nspection_audit_logs_v1") {
        setAuditLogs(loadAuditLogs());
      }
      if (!event.key || event.key === "nspection_user_operational_roles_v1") {
        setRoleMap(loadOperationalRoleMap());
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncLocalState();
      }
    };
    window.addEventListener("storage", handleStorageSync);
    window.addEventListener("focus", syncLocalState);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    // Keep separate logins in sync even when both screens remain open.
    const syncInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshOrders();
        void refreshStock();
      }
    }, 60_000);
    return () => {
      window.clearInterval(syncInterval);
      window.removeEventListener("storage", handleStorageSync);
      window.removeEventListener("focus", syncLocalState);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshOrders, refreshStock]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void (async () => {
      try {
        const mine = await getMyPermissionsServer();
        if (!cancelled && mine.mode === "server") {
          setRoleMap((current) => {
            const next = { ...current, [userId]: mine.identity.operationalRole };
            saveOperationalRoleMap(next);
            return next;
          });
        }
        if (isAdmin) {
          const allRoles = await listOperationalRolesServer();
          if (!cancelled && allRoles.mode === "server") {
            setRoleMap(allRoles.roleMap);
            saveOperationalRoleMap(allRoles.roleMap);
          }
        }
      } catch {
        // Fallback smoothly to cached role map when backend metadata sync is unavailable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, isAdmin, getMyPermissionsServer, listOperationalRolesServer]);

  const currentOperationalRole = getEffectiveOperationalRole(userId, isAdmin, roleMap);
  const historyDate =
    orderSearch.orderDate ?? (isWarehouseRole(currentOperationalRole) ? "" : orderDay());
  const canViewExactStock = isAdmin || isWarehouseRole(currentOperationalRole);
  const canViewFinancials = canRoleViewFinancials(currentOperationalRole);

  const appendLog = useCallback(
    (category: AuditLogCategory, action: string, target?: string, details?: string) => {
      const entry = createAuditLogEntry({
        actorId: userId || "sistema",
        actorName: username || "Utilizador",
        actorRole: getEffectiveOperationalRole(userId, isAdmin, roleMap),
        category,
        action,
        target,
        details,
      });
      setAuditLogs((current) => {
        const next = [entry, ...current].slice(0, 500);
        saveAuditLogs(next);
        return next;
      });
    },
    [userId, username, isAdmin, roleMap],
  );

  const getOrderTotalById = useCallback(
    (orderId: string) => {
      const items = orderItems.filter((item) => item.order_id === orderId);
      return items.reduce((sum, item) => {
        const product = item.product_id
          ? products.find((entry) => entry.id === item.product_id)
          : undefined;
        const unitPrice = Number(product?.price ?? 0);
        return sum + unitPrice * item.quantity;
      }, 0);
    },
    [orderItems, products],
  );

  const chronologicalOrderIds = useMemo(() => {
    const map = new Map<string, string>();
    [...orders]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .forEach((order, index) => {
        map.set(order.id, `#${1001 + index}`);
      });
    return map;
  }, [orders]);

  const getGlobalOrderDisplayId = useCallback(
    (order: Order) =>
      chronologicalOrderIds.get(order.id) ?? `#${order.id.slice(0, 4).toUpperCase()}`,
    [chronologicalOrderIds],
  );

  const getGlobalOrderSequence = useCallback(
    (order: Order) => {
      const label = chronologicalOrderIds.get(order.id);
      const parsed = label ? Number(label.replace("#", "")) - 1000 : 1;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    },
    [chronologicalOrderIds],
  );

  const fetchLatestOrderRow = useCallback(
    async (order: Order): Promise<Order> => {
      try {
        const { data, error } = await supabase
          .from("orders")
          .select("*")
          .eq("id", order.id)
          .maybeSingle();
        if (!error && data) return data;
      } catch {
        // Fallback to local snapshot when offline or transient failure
      }
      return orders.find((entry) => entry.id === order.id) ?? order;
    },
    [orders],
  );

  async function handleAdvanceOrderStage(
    order: Order,
    nextStage: OrderStageId,
    note: string,
    options?: {
      expectedDeliveryDate?: string | undefined;
      invoiceNumber?: string | undefined;
      assignedDeliveryUserId?: string | undefined;
      assignedDeliveryUserName?: string | undefined;
      sendToWarehouse?: boolean | undefined;
    },
  ) {
    setBusy(true);
    try {
      const latestOrder = await fetchLatestOrderRow(order);
      const nowIso = new Date().toISOString();
      const { meta, visibleNote } = parseOrderMetaNote(latestOrder.notes);
      const nextDef = getStageDef(nextStage);
      const shouldSendToWarehouse =
        Boolean(options?.sendToWarehouse) && nextStage === "faturado" && isAdmin;

      if (!canRoleAdvanceToStage(currentOperationalRole, nextStage)) {
        throw new Error("O seu perfil não tem permissão para executar esta etapa.");
      }
      if (nextStage === "recebido_armazem" && !canAdvanceFromInvoicedToReceived(meta)) {
        throw new Error(
          "A encomenda precisa primeiro de ser enviada explicitamente para o Armazém pelo Administrador.",
        );
      }

      const serverResult = await advanceOrderStageServer({
        data: {
          orderId: latestOrder.id,
          nextStage,
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(options?.expectedDeliveryDate
            ? { expectedDeliveryDate: options.expectedDeliveryDate }
            : {}),
          ...(options?.invoiceNumber ? { invoiceNumber: options.invoiceNumber } : {}),
          ...(options?.assignedDeliveryUserId
            ? { assignedDeliveryUserId: options.assignedDeliveryUserId }
            : {}),
          ...(options?.assignedDeliveryUserName
            ? { assignedDeliveryUserName: options.assignedDeliveryUserName }
            : {}),
        },
      });

      let updatedOrderRow: Order;
      let invoiceNumber = meta.invoiceNumber;
      let didSendToWarehouse = false;

      if (serverResult.mode === "server") {
        updatedOrderRow = serverResult.order;
        invoiceNumber = serverResult.invoiceNumber ?? meta.invoiceNumber;
        if (shouldSendToWarehouse) {
          const dispatchResult = await sendOrderToWarehouseServer({
            data: {
              orderId: updatedOrderRow.id,
              ...(note.trim() ? { note: note.trim() } : {}),
            },
          });
          if (dispatchResult.mode === "server") {
            updatedOrderRow = dispatchResult.order;
            didSendToWarehouse = true;
          }
        }
      } else {
        if (nextStage === "faturado") {
          const candidateRef = (
            options?.invoiceNumber ??
            meta.invoiceNumber ??
            formatInvoiceNumber(getGlobalOrderSequence(latestOrder), latestOrder.created_at)
          ).trim();
          if (!candidateRef) {
            throw new Error("Indique a referência do documento FT/GR para faturar.");
          }
          if (isDuplicateInvoiceNumber(candidateRef, latestOrder.id, orders)) {
            throw new Error(`Já existe outra encomenda faturada com a referência ${candidateRef}.`);
          }
          invoiceNumber = candidateRef;
        }

        const nextTimeline: OrderMeta["timeline"] = [
          ...(meta.timeline ?? []),
          {
            id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            stage: nextStage,
            at: nowIso,
            actorName: username || "Utilizador",
            actorRole: currentOperationalRole,
            actionType: "transicao",
            ...(note.trim() ? { note: note.trim() } : {}),
          },
        ];
        if (shouldSendToWarehouse) {
          didSendToWarehouse = true;
          nextTimeline.push({
            id: `ev_${Date.now()}_w_${Math.random().toString(36).slice(2, 6)}`,
            stage: "faturado",
            at: nowIso,
            actorName: username || "Administrador",
            actorRole: currentOperationalRole,
            actionType: "envio_armazem",
            note: ["Envio explícito para o armazém confirmado", note.trim() || null]
              .filter(Boolean)
              .join(" · "),
          });
        }

        const nextMeta: OrderMeta = {
          ...meta,
          stage: nextStage,
          ...(invoiceNumber ? { invoiceNumber } : {}),
          ...(shouldSendToWarehouse
            ? {
                sentToWarehouseAt: nowIso,
                sentToWarehouseBy: username || "Administrador",
              }
            : {}),
          ...(options?.expectedDeliveryDate
            ? { expectedDeliveryDate: options.expectedDeliveryDate }
            : {}),
          ...(options?.assignedDeliveryUserId
            ? {
                assignedDeliveryUserId: options.assignedDeliveryUserId,
                assignedDeliveryUserName: options.assignedDeliveryUserName,
              }
            : {}),
          timeline: nextTimeline,
        };
        const encodedNotes = encodeOrderMetaNote(nextMeta, visibleNote);
        const { data: persisted, error } = await supabase
          .from("orders")
          .update({
            notes: encodedNotes,
            status: nextDef.dbStatus,
            updated_at: nowIso,
          })
          .eq("id", latestOrder.id)
          .select("*")
          .maybeSingle();
        if (error) throw error;
        updatedOrderRow = persisted ?? {
          ...latestOrder,
          notes: encodedNotes,
          status: nextDef.dbStatus,
          updated_at: nowIso,
        };
      }

      setOrders((current) =>
        current.map((entry) => (entry.id === order.id ? updatedOrderRow : entry)),
      );

      // Decrement stock automatically upon admin approval / invoicing
      if (nextStage === "faturado") {
        const itemsForOrder = orderItems.filter((item) => item.order_id === order.id);
        if (itemsForOrder.length > 0) {
          const deduction = deductOrderItemsFromStock(stockMap, itemsForOrder, nowIso);
          if (deduction.changedCount > 0) {
            const changedIds = new Set(
              itemsForOrder
                .map((item) => item.product_id)
                .filter((id): id is string => Boolean(id)),
            );
            const stockRecords = Object.entries(deduction.nextStockMap)
              .filter(([productId]) => changedIds.has(productId))
              .map(([productId, record]) => ({
                productId,
                quantity: record.quantity,
                lowThreshold: record.lowThreshold,
              }));
            if (stockRecords.length > 0) {
              const savedStock = await saveProductStockServer({ data: { records: stockRecords } });
              if (savedStock.mode === "server") {
                setStockStorageMode("database");
                await refreshStock();
              } else {
                setStockStorageMode("local");
                saveStockMap(deduction.nextStockMap);
                setStockMap(deduction.nextStockMap);
              }
            }
            appendLog(
              "stock",
              "Stock deduzido por faturação",
              invoiceNumber ?? getGlobalOrderDisplayId(order),
              `${deduction.changedCount} ${deduction.changedCount === 1 ? "artigo actualizado" : "artigos actualizados"}${
                deduction.shortageItems.length > 0
                  ? ` · ${deduction.shortageItems.length} com saldo insuficiente`
                  : ""
              }`,
            );
          }
          if (deduction.shortageItems.length > 0) {
            const firstShortage = deduction.shortageItems[0]!;
            appendLog(
              "stock",
              "Alerta de rutura na faturação",
              invoiceNumber ?? getGlobalOrderDisplayId(order),
              deduction.shortageItems
                .map((s) => `${s.productName} (pedido ${s.requested}, disponível ${s.available})`)
                .join("; "),
            );
            toast.warning(
              `Stock insuficiente em ${deduction.shortageItems.length} ${
                deduction.shortageItems.length === 1 ? "artigo" : "artigos"
              } (ex.: ${firstShortage.productName}: pedido ${firstShortage.requested}, disponível ${firstShortage.available}). Saldo ajustado para 0.`,
            );
          }
        }
      }

      appendLog(
        nextStage === "faturado"
          ? "fatura"
          : nextDef.step >= 5 && nextDef.step <= 8
            ? "armazem"
            : nextDef.step === 9
              ? "entrega"
              : "encomenda",
        `Estado: ${nextDef.label}`,
        getGlobalOrderDisplayId(order),
        note.trim() || nextDef.description,
      );
      if (didSendToWarehouse) {
        appendLog(
          "armazem",
          "Encomenda enviada ao Armazém",
          invoiceNumber ?? getGlobalOrderDisplayId(order),
          "Disponível para receção",
        );
        toast.success(
          "Encomenda faturada e enviada para o armazém — já disponível para o Armazenista.",
        );
      } else {
        toast.success(`Encomenda actualizada para: ${nextDef.label}.`);
      }
    } catch (error) {
      void refreshOrders();
      toast.error(
        error instanceof Error ? error.message : "Não foi possível actualizar o estado da encomenda.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRejectOrder(order: Order, reason: string) {
    setBusy(true);
    try {
      if (!isAdmin) throw new Error("Apenas o Administrador pode devolver/rejeitar encomendas.");
      const cleanReason = reason.trim();
      if (!cleanReason) throw new Error("Indique o motivo da devolução.");
      const latestOrder = await fetchLatestOrderRow(order);
      const serverResult = await rejectOrderServer({
        data: { orderId: latestOrder.id, reason: cleanReason },
      });
      let updatedRow: Order;
      if (serverResult.mode === "server") {
        updatedRow = serverResult.order;
      } else {
        const nowIso = new Date().toISOString();
        const { meta, visibleNote } = parseOrderMetaNote(latestOrder.notes);
        const nextMeta: OrderMeta = {
          ...meta,
          stage: "pendente_primavera",
          lastRejectionReason: cleanReason,
          exceptions: [
            ...(meta.exceptions ?? []),
            {
              id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              type: "rejeicao",
              at: nowIso,
              actorName: username || "Administrador",
              actorRole: currentOperationalRole,
              reason: cleanReason,
              stage: "pendente_aprovacao",
            },
          ],
          timeline: [
            ...(meta.timeline ?? []),
            {
              id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              stage: "pendente_primavera",
              at: nowIso,
              actorName: username || "Administrador",
              actorRole: currentOperationalRole,
              actionType: "rejeicao",
              note: `Devolvida pela direção: ${cleanReason}`,
            },
          ],
        };
        const encodedNotes = encodeOrderMetaNote(nextMeta, visibleNote);
        const { error } = await supabase
          .from("orders")
          .update({ notes: encodedNotes, status: "submitted", updated_at: nowIso })
          .eq("id", latestOrder.id);
        if (error) throw error;
        updatedRow = { ...latestOrder, notes: encodedNotes, updated_at: nowIso };
      }
      setOrders((current) =>
        current.map((entry) => (entry.id === latestOrder.id ? updatedRow : entry)),
      );
      appendLog(
        "encomenda",
        "Encomenda devolvida ao Primavera",
        getGlobalOrderDisplayId(latestOrder),
        cleanReason,
      );
      toast.success("Encomenda devolvida ao vendedor com o motivo registado.");
    } catch (error) {
      void refreshOrders();
      toast.error(error instanceof Error ? error.message : "Não foi possível devolver a encomenda.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSendOrderToWarehouse(
    order: Order,
    assignedWarehouseUserId?: string,
    assignedWarehouseUserName?: string,
    note?: string,
  ) {
    setBusy(true);
    try {
      if (!isAdmin) throw new Error("Apenas o Administrador pode enviar encomendas ao armazém.");
      const latestOrder = await fetchLatestOrderRow(order);
      const serverResult = await sendOrderToWarehouseServer({
        data: {
          orderId: latestOrder.id,
          ...(assignedWarehouseUserId ? { assignedWarehouseUserId } : {}),
          ...(assignedWarehouseUserName ? { assignedWarehouseUserName } : {}),
          ...(note ? { note } : {}),
        },
      });
      const { meta, visibleNote } = parseOrderMetaNote(latestOrder.notes);
      let updatedRow: Order;
      if (serverResult.mode === "server") {
        updatedRow = serverResult.order;
      } else {
        const nowIso = new Date().toISOString();
        const nextMeta: OrderMeta = {
          ...meta,
          stage: "faturado",
          sentToWarehouseAt: nowIso,
          sentToWarehouseBy: username || "Administrador",
          ...(assignedWarehouseUserId
            ? { assignedWarehouseUserId, assignedWarehouseUserName }
            : {}),
          timeline: [
            ...(meta.timeline ?? []),
            {
              id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              stage: "faturado",
              at: nowIso,
              actorName: username || "Administrador",
              actorRole: currentOperationalRole,
              actionType: "envio_armazem",
              note: [
                "Envio explícito para o armazém confirmado",
                assignedWarehouseUserName ? `Resp.: ${assignedWarehouseUserName}` : null,
                note || null,
              ]
                .filter(Boolean)
                .join(" · "),
            },
          ],
        };
        const encodedNotes = encodeOrderMetaNote(nextMeta, visibleNote);
        const { data: persisted, error } = await supabase
          .from("orders")
          .update({ notes: encodedNotes, status: "submitted", updated_at: nowIso })
          .eq("id", latestOrder.id)
          .select("*")
          .maybeSingle();
        if (error) throw error;
        updatedRow = persisted ?? {
          ...latestOrder,
          notes: encodedNotes,
          status: "submitted",
          updated_at: nowIso,
        };
      }
      setOrders((current) =>
        current.map((entry) => (entry.id === latestOrder.id ? updatedRow : entry)),
      );
      appendLog(
        "armazem",
        "Encomenda enviada ao Armazém",
        meta.invoiceNumber ?? getGlobalOrderDisplayId(latestOrder),
        assignedWarehouseUserName ? `Atribuída a ${assignedWarehouseUserName}` : "Disponível para receção",
      );
      toast.success("Encomenda enviada para o armazém — já disponível para o Armazenista.");
    } catch (error) {
      void refreshOrders();
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar para o armazém.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmOrderDelivery(
    order: Order,
    payload: {
      receivedBy: string;
      confirmedAt: string;
      condition: DeliveryCondition;
      notes: string;
    },
  ) {
    setBusy(true);
    try {
      const check = validateDeliveryConfirmation(payload);
      if (!check.ok) throw new Error(check.error);
      if (!canRoleAdvanceToStage(currentOperationalRole, "concluido")) {
        throw new Error("O seu perfil não pode confirmar entregas.");
      }
      const latestOrder = await fetchLatestOrderRow(order);
      const serverResult = await confirmOrderDeliveryServer({
        data: {
          orderId: latestOrder.id,
          receivedBy: payload.receivedBy,
          confirmedAt: payload.confirmedAt,
          condition: payload.condition,
          ...(payload.notes ? { notes: payload.notes } : {}),
        },
      });
      let updatedRow: Order;
      if (serverResult.mode === "server") {
        updatedRow = serverResult.order;
      } else {
        const nowIso = new Date().toISOString();
        const { meta, visibleNote } = parseOrderMetaNote(latestOrder.notes);
        const nextExceptions = [...(meta.exceptions ?? [])];
        if (payload.condition !== "completa") {
          nextExceptions.push({
            id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type:
              payload.condition === "parcial"
                ? "entrega_parcial"
                : payload.condition === "devolucao"
                  ? "devolucao"
                  : "atraso",
            at: nowIso,
            actorName: username || "Armazenista",
            actorRole: currentOperationalRole,
            reason: payload.notes,
            stage: "concluido",
          });
        }
        const nextMeta: OrderMeta = {
          ...meta,
          stage: "concluido",
          deliveryConfirmation: {
            receivedBy: payload.receivedBy,
            confirmedAt: payload.confirmedAt,
            condition: payload.condition,
            notes: payload.notes || undefined,
            actorName: username || "Armazenista",
            actorRole: currentOperationalRole,
          },
          exceptions: nextExceptions,
          timeline: [
            ...(meta.timeline ?? []),
            {
              id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              stage: "concluido",
              at: nowIso,
              actorName: username || "Armazenista",
              actorRole: currentOperationalRole,
              actionType: "entrega",
              note: `Recebido por ${payload.receivedBy} · ${deliveryConditionLabel(payload.condition)}${payload.notes ? ` — ${payload.notes}` : ""}`,
            },
          ],
        };
        const encodedNotes = encodeOrderMetaNote(nextMeta, visibleNote);
        const { error } = await supabase
          .from("orders")
          .update({ notes: encodedNotes, status: "completed", updated_at: nowIso })
          .eq("id", latestOrder.id);
        if (error) throw error;
        updatedRow = {
          ...latestOrder,
          notes: encodedNotes,
          status: "completed",
          updated_at: nowIso,
        };
      }
      setOrders((current) =>
        current.map((entry) => (entry.id === latestOrder.id ? updatedRow : entry)),
      );
      appendLog(
        "entrega",
        `Entrega confirmada (${deliveryConditionLabel(payload.condition)})`,
        getGlobalOrderDisplayId(latestOrder),
        `Recebido por ${payload.receivedBy}`,
      );
      toast.success("Entrega confirmada e encomenda concluída.");
    } catch (error) {
      void refreshOrders();
      toast.error(error instanceof Error ? error.message : "Não foi possível confirmar a entrega.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRecordOrderException(
    order: Order,
    type: OrderExceptionType,
    reason: string,
  ) {
    setBusy(true);
    try {
      const cleanReason = reason.trim();
      if (!cleanReason) throw new Error("Descreva o motivo da exceção.");
      const latestOrder = await fetchLatestOrderRow(order);
      const serverResult = await recordOrderExceptionServer({
        data: { orderId: latestOrder.id, type, reason: cleanReason },
      });
      let updatedRow: Order;
      if (serverResult.mode === "server") {
        updatedRow = serverResult.order;
      } else {
        const nowIso = new Date().toISOString();
        const { meta, visibleNote } = parseOrderMetaNote(latestOrder.notes);
        const currentStage = resolveOrderStage(latestOrder.status, latestOrder.notes);
        const nextMeta: OrderMeta = {
          ...meta,
          exceptions: [
            ...(meta.exceptions ?? []),
            {
              id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              type,
              at: nowIso,
              actorName: username || "Utilizador",
              actorRole: currentOperationalRole,
              reason: cleanReason,
              stage: currentStage,
            },
          ],
          timeline: [
            ...(meta.timeline ?? []),
            {
              id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              stage: currentStage,
              at: nowIso,
              actorName: username || "Utilizador",
              actorRole: currentOperationalRole,
              actionType: "excecao",
              note: `${exceptionTypeLabel(type)}: ${cleanReason}`,
            },
          ],
        };
        const encodedNotes = encodeOrderMetaNote(nextMeta, visibleNote);
        const { error } = await supabase
          .from("orders")
          .update({ notes: encodedNotes, updated_at: nowIso })
          .eq("id", latestOrder.id);
        if (error) throw error;
        updatedRow = { ...latestOrder, notes: encodedNotes, updated_at: nowIso };
      }
      setOrders((current) =>
        current.map((entry) => (entry.id === latestOrder.id ? updatedRow : entry)),
      );
      appendLog(
        "encomenda",
        `Exceção: ${exceptionTypeLabel(type)}`,
        getGlobalOrderDisplayId(latestOrder),
        cleanReason,
      );
      toast.success("Exceção registada no histórico da encomenda.");
    } catch (error) {
      void refreshOrders();
      toast.error(error instanceof Error ? error.message : "Não foi possível registar a exceção.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateExpectedDelivery(order: Order, date: string) {
    setBusy(true);
    try {
      const latestOrder = await fetchLatestOrderRow(order);
      const serverResult = await updateExpectedDeliveryServer({
        data: { orderId: latestOrder.id, date },
      });
      let updatedRow: Order;
      if (serverResult.mode === "server") {
        updatedRow = serverResult.order;
      } else {
        const nowIso = new Date().toISOString();
        const { meta, visibleNote } = parseOrderMetaNote(latestOrder.notes);
        const nextMeta: OrderMeta = {
          ...meta,
          expectedDeliveryDate: date || undefined,
        };
        const encodedNotes = encodeOrderMetaNote(nextMeta, visibleNote);
        const { error } = await supabase
          .from("orders")
          .update({ notes: encodedNotes, updated_at: nowIso })
          .eq("id", latestOrder.id);
        if (error) throw error;
        updatedRow = { ...latestOrder, notes: encodedNotes, updated_at: nowIso };
      }
      setOrders((current) =>
        current.map((entry) => (entry.id === latestOrder.id ? updatedRow : entry)),
      );
      appendLog(
        "encomenda",
        "Data prevista de entrega definida",
        getGlobalOrderDisplayId(latestOrder),
        date || "Removida",
      );
      toast.success("Data prevista de entrega guardada.");
    } catch (error) {
      void refreshOrders();
      toast.error(
        error instanceof Error ? error.message : "Não foi possível guardar a data prevista.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveStock(productId: string, quantity: number, lowThreshold: number) {
    const product = products.find((p) => p.id === productId);
    const updatedAt = new Date().toISOString();
    try {
      const result = await saveProductStockServer({ data: { records: [{ productId, quantity, lowThreshold }] } });
      if (result.mode === "server") {
        setStockStorageMode("database");
        await refreshStock();
      } else {
        const next = { ...stockMap, [productId]: { quantity, lowThreshold, updatedAt } };
        setStockStorageMode("local");
        saveStockMap(next);
        setStockMap(next);
      }
      appendLog("stock", "Stock actualizado", product?.name ?? productId, `Qtd.: ${quantity} · Limite baixo: ${lowThreshold}`);
      toast.success(`Stock de ${product?.name ?? "produto"} actualizado.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível guardar o stock partilhado.");
    }
  }

  async function handleChangeUserOperationalRole(targetUser: AppUser, nextRole: OperationalRole) {
    if (nextRole === "admin") return;
    setBusy(true);
    try {
      const { error: manageError } = await supabase.functions.invoke("manage-users", {
        body: {
          action: "update",
          userId: targetUser.id,
          username: targetUser.username,
          isAdmin: targetUser.isAdmin,
          active: targetUser.active,
          operationalRole: nextRole,
        },
      });
      if (manageError) throw manageError;
      const serverResult = await setUserOperationalRoleServer({
        data: { targetUserId: targetUser.id, operationalRole: nextRole },
      });
      setUsers((current) =>
        current.map((entry) =>
          entry.id === targetUser.id ? { ...entry, operationalRole: nextRole } : entry,
        ),
      );
      setRoleMap((current) => {
        const next = { ...current, [targetUser.id]: nextRole };
        saveOperationalRoleMap(next);
        return next;
      });
      appendLog(
        "utilizador",
        "Perfil operacional alterado",
        targetUser.username,
        `${operationalRoleLabel(nextRole)}${serverResult.mode === "server" ? " (validado no servidor)" : ""}`,
      );
      toast.success(`Perfil de ${targetUser.username}: ${operationalRoleLabel(nextRole)}.`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível alterar o perfil do utilizador.",
      );
    } finally {
      setBusy(false);
    }
  }

  const visibleOrders = orders.filter((order) =>
    canUserViewOrderByRole({ role: currentOperationalRole, userId, order }),
  );
  const reportOrders = filterOrders(visibleOrders, {
    company: historyFilter, date: historyDate, status: historyStatus,
  });
  const nav: { id: Page; label: string; icon: typeof Package }[] = isAdmin
    ? [
        { id: "dashboard", label: "Dashboard", icon: Home },
        { id: "calendar", label: "Calendário", icon: CalendarDays },
        { id: "orders", label: "Encomendas", icon: ClipboardList },
        { id: "operations", label: "Armazém & Logs", icon: Warehouse },
        { id: "routes", label: "Rotas", icon: RouteIcon },
        { id: "history", label: "Relatórios", icon: BarChart3 },
        { id: "catalog", label: "Catálogo", icon: Package },
        { id: "companies", label: "Clientes", icon: Users },
        { id: "zones", label: "Zonas", icon: Building2 },
        { id: "users", label: "Utilizadores", icon: UserRound },
      ]
    : isWarehouseRole(currentOperationalRole)
      ? [
          { id: "home", label: "Início", icon: Home },
          { id: "operations", label: "Armazém", icon: Warehouse },
          { id: "calendar", label: "Calendário", icon: CalendarDays },
            { id: "history", label: "Relatórios", icon: BarChart3 },
          ]
        : [
            { id: "home", label: "Início", icon: Home },
            { id: "orders", label: "Iniciar encomenda", icon: ClipboardList },
            { id: "routes", label: "Rotas", icon: RouteIcon },
            { id: "calendar", label: "Calendário", icon: CalendarDays },
            { id: "history", label: "Relatórios", icon: BarChart3 },
          ];

  const signOut = () => void supabase.auth.signOut().then(() => window.location.assign("/auth"));
  const navigatePage = (target: Page) => {
    if (page === "orders" || target === "orders") {
      setCart([]);
      setCartOpen(false);
      setCompanyId("");
      setPendingOrderCompanyName("");
      setActiveVisitId(null);
      setOrderClientSearch("");
    }
    setPage(target);
    setBrandMenu(null);
    if (target === "zones") {
      setActiveZoneArea(null);
      setActiveSubzoneId(null);
      setSubzoneClientSearch("");
    }
    if (target === "history" || page === "history") {
      setActiveReportOrderId(null);
      setActiveReportVisitId(null);
      setRescheduleModalOpen(false);
      setInvoiceModalOpen(false);
      setReportIdSearch("");
      setReportPage(1);
    }
    if (target === "orders" || target === "operations" || target === "history" || target === "calendar") {
      void refreshStock();
    }
    if (target === "operations" || target === "history" || target === "calendar") {
      void refreshOrders();
    }
    if (!["products", "brands", "categories"].includes(target)) setCatalogExpanded(false);
    if (window.innerWidth < 768) setSidebarOpen(false);
  };
  const areaNames = [...new Set(zones.map((zone) => zone.area))];
  const currentArea = areaNames.includes(selectedArea)
    ? selectedArea
    : (areaNames[0] ?? "Sem zona atribuída");
  const pendingVisits = routeVisits.filter(
    (visit) => visit.status === "planned" || visit.status === "in_progress",
  );
  const nonDraftOrders = orders.filter((order) => order.status !== "draft");
  const ordersAwaitingAdminCount = nonDraftOrders.filter((order) => {
    const stage = resolveOrderStage(order.status, order.notes);
    const { meta } = parseOrderMetaNote(order.notes);
    return (
      stage === "pendente_aprovacao" ||
      stage === "iniciado" ||
      stage === "pendente_primavera" ||
      (stage === "faturado" && !meta.sentToWarehouseAt)
    );
  }).length;
  const warehouseActiveCount = nonDraftOrders.filter((order) => {
    const stage = resolveOrderStage(order.status, order.notes);
    const { meta } = parseOrderMetaNote(order.notes);
    if (stage === "faturado") return Boolean(meta.sentToWarehouseAt);
    return stage === "recebido_armazem" || stage === "em_preparacao" || stage === "pronto_entrega";
  }).length;
  const deliveryReadyCount = nonDraftOrders.filter(
    (order) => resolveOrderStage(order.status, order.notes) === "saiu_entrega",
  ).length;
  const lowStockCount = products.filter((product) => {
    if (!product.active) return false;
    const rec = stockMap[product.id];
    return rec ? rec.quantity <= rec.lowThreshold : false;
  }).length;
  const navGroups: { title: string; items: { id: Page; label: string; icon: typeof Package; count?: number }[] }[] = [
    {
      title: "Visão geral",
      items: [
        { id: "dashboard", label: "Dashboard", icon: Home },
        { id: "calendar", label: "Calendário", icon: CalendarDays },
      ],
    },
    {
      title: "Operações",
      items: [
        { id: "orders", label: "Encomendas", icon: ClipboardList },
        {
          id: "operations",
          label: "Armazém & Logs",
          icon: Warehouse,
          ...(warehouseActiveCount + deliveryReadyCount > 0
            ? { count: warehouseActiveCount + deliveryReadyCount }
            : {}),
        },
        { id: "routes", label: "Rotas", icon: RouteIcon },
        {
          id: "history",
          label: "Relatórios",
          icon: BarChart3,
          ...(ordersAwaitingAdminCount > 0 ? { count: ordersAwaitingAdminCount } : {}),
        },
      ],
    },
    {
      title: "Comercial",
      items: [
        { id: "catalog", label: "Catálogo", icon: Package },
        { id: "companies", label: "Clientes", icon: Users },
        { id: "zones", label: "Zonas", icon: Building2 },
      ],
    },
    {
      title: "Administração",
      items: [{ id: "users", label: "Utilizadores", icon: UserRound }],
    },
  ];
  const pageBreadcrumb: Record<Page, { group: string; label: string }> = {
    home: { group: "Início", label: "Resumo" },
    dashboard: { group: "Visão geral", label: "Dashboard" },
    calendar: { group: "Visão geral", label: "Calendário" },
    orders: { group: "Operações", label: "Encomendas" },
    operations: { group: "Operações", label: isAdmin ? "Armazém & Logs" : "Armazém" },
    routes: { group: "Operações", label: "Rotas" },
    client: { group: "Operações", label: "Detalhe da visita" },
    history: { group: "Operações", label: "Relatórios" },
    catalog: { group: "Comercial", label: "Catálogo" },
    products: { group: "Comercial / Catálogo", label: "Produtos" },
    brands: { group: "Comercial / Catálogo", label: "Marcas" },
    categories: { group: "Comercial / Catálogo", label: "Categorias" },
    companies: { group: "Comercial", label: "Clientes" },
    zones: { group: "Comercial", label: "Zonas" },
    users: { group: "Administração", label: "Utilizadores" },
  };
  const activeCrumb = pageBreadcrumb[page] ?? { group: "NESPECTION", label: "" };

  if (loading)
    return (
      <main className="grid min-h-screen place-items-center bg-app-shell text-app-text">
        {t("A carregar NESPECTION…")}
      </main>
    );

  return (
    <main className="nespection-workspace min-h-screen bg-app-shell text-app-text">
      <div className="min-h-screen">
        <div className="flex min-h-screen">
          {isAdmin && sidebarOpen && (
            <button
              aria-label="Fechar menu"
              className="fixed inset-0 z-30 bg-foreground/30 md:hidden"
              onClick={() => setSidebarOpen(false)}
            />
          )}
          {isAdmin && (
            <aside
              className={`${sidebarOpen ? "flex" : "hidden"} fixed top-0 z-40 h-dvh w-[232px] shrink-0 flex-col bg-app-nav text-app-nav-foreground shadow-xl md:sticky md:shadow-none`}
            >
              <div className="flex h-[68px] shrink-0 items-center justify-between gap-2.5 border-b border-white/10 px-4">
                <button
                  type="button"
                  onClick={() => navigatePage("dashboard")}
                  className="flex items-center gap-2.5 text-left"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-green text-brand-green-foreground shadow-sm">
                    <Package className="size-5" strokeWidth={2} />
                  </span>
                  <span className="font-display text-base font-bold tracking-tight">NESPECTION</span>
                </button>
                <button
                  type="button"
                  aria-label="Fechar menu"
                  onClick={() => setSidebarOpen(false)}
                  className="grid size-8 place-items-center rounded-lg text-app-nav-foreground/80 transition hover:bg-app-nav-hover md:hidden"
                >
                  <X className="size-4" />
                </button>
              </div>
              <nav aria-label="Menu principal" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
                {navGroups.map((group) => (
                  <div key={group.title} className="space-y-1">
                    <p className="px-3 pb-1 text-[11px] font-medium tracking-wide text-app-nav-foreground/50">
                      {group.title}
                    </p>
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      if (item.id === "catalog") {
                        const catalogActive = ["products", "brands", "categories"].includes(page);
                        return (
                          <div key={item.id}>
                            <button
                              onClick={() => setCatalogExpanded((value) => !value)}
                              aria-expanded={catalogExpanded}
                              className={`relative flex min-h-10 w-full items-center gap-2.5 rounded-[0.625rem] px-3 text-left text-[13px] font-medium transition ${catalogActive ? "bg-emerald-500/15 text-emerald-400 font-semibold" : "text-app-nav-foreground/75 hover:bg-app-nav-hover hover:text-app-nav-foreground"}`}
                            >
                              {catalogActive && (
                                <span
                                  aria-hidden="true"
                                  className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-emerald-400"
                                />
                              )}
                              <Icon
                                className={`size-4 shrink-0 ${catalogActive ? "text-emerald-400" : "text-app-nav-foreground/65"}`}
                              />
                              <span className="flex-1 whitespace-nowrap">{t("Catálogo")}</span>
                            </button>
                            {catalogExpanded && (
                              <div className="mt-0.5 space-y-0.5 py-0.5">
                                {[
                                  { id: "products" as Page, label: "Produtos" },
                                  { id: "brands" as Page, label: "Marcas" },
                                  { id: "categories" as Page, label: "Categorias" },
                                ].map((child) => (
                                  <button
                                    key={child.id}
                                    onClick={() => navigatePage(child.id)}
                                    className={`min-h-9 w-full rounded-[0.5rem] pl-9 pr-3 text-left text-[13px] transition ${page === child.id ? "bg-emerald-500/15 font-semibold text-emerald-400" : "text-app-nav-foreground/70 hover:bg-app-nav-hover hover:text-app-nav-foreground"}`}
                                  >
                                    {t(child.label)}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      }
                      const isActive = page === item.id || (page === "client" && item.id === "routes");
                      return (
                        <button
                          key={item.id}
                          onClick={() => navigatePage(item.id)}
                          className={`relative flex min-h-10 w-full items-center gap-2.5 rounded-[0.625rem] px-3 text-left text-[13px] font-medium transition ${isActive ? "bg-emerald-500/15 text-emerald-400 font-semibold" : "text-app-nav-foreground/75 hover:bg-app-nav-hover hover:text-app-nav-foreground"}`}
                        >
                          {isActive && (
                            <span
                              aria-hidden="true"
                              className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-emerald-400"
                            />
                          )}
                          <Icon
                            className={`size-4 shrink-0 ${isActive ? "text-emerald-400" : "text-app-nav-foreground/65"}`}
                          />
                          <span className="min-w-0 flex-1 truncate">{t(item.label)}</span>
                          {item.count ? (
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums ${isActive ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-app-nav-foreground/75"}`}
                            >
                              {item.count}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </nav>
              <div className="shrink-0 border-t border-white/10 p-3">
                <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-app-nav-foreground">
                      {username}
                    </p>
                    <p className="truncate text-[11px] text-app-nav-foreground/60">
                      {operationalRoleLabel(currentOperationalRole)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={signOut}
                    aria-label={t("Sair")}
                    title={t("Sair")}
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-app-nav-foreground/70 transition hover:bg-app-nav-hover hover:text-app-nav-foreground"
                  >
                    <LogOut className="size-4" />
                  </button>
                </div>
              </div>
            </aside>
          )}
          <div className="min-w-0 flex-1">
            <header className="sticky top-0 z-30 flex h-[60px] items-center justify-between gap-3 border-b border-app-border bg-card/95 px-3 backdrop-blur sm:px-6 lg:px-8">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                {isAdmin ? (
                  <>
                    <button
                      type="button"
                      aria-label="Abrir menu"
                      onClick={() => setSidebarOpen((value) => !value)}
                      className="grid size-9 shrink-0 place-items-center rounded-[0.625rem] border border-app-border bg-card text-app-text transition hover:bg-muted md:hidden"
                    >
                      <Menu className="size-[18px]" />
                    </button>
                    <button
                      type="button"
                      aria-label={sidebarOpen ? "Recolher menu lateral" : "Expandir menu lateral"}
                      onClick={() => setSidebarOpen((value) => !value)}
                      className="hidden size-8 shrink-0 place-items-center rounded-full border border-app-border bg-card text-app-muted transition hover:border-app-accent/60 hover:bg-muted hover:text-app-text md:grid"
                    >
                      {sidebarOpen ? (
                        <ChevronLeft className="size-4" />
                      ) : (
                        <ChevronRight className="size-4" />
                      )}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigatePage("home")}
                    className="flex shrink-0 items-center gap-2.5 rounded-lg px-1 py-1 text-left transition hover:bg-muted/60"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-green text-brand-green-foreground shadow-sm">
                      <Package className="size-4" strokeWidth={2} />
                    </span>
                    <span className="font-display text-sm font-bold tracking-tight text-app-text whitespace-nowrap">
                      NESPECTION
                    </span>
                  </button>
                )}
                <div className="relative w-full max-w-[16rem] sm:max-w-xs md:max-w-sm">
                  <input
                    type="search"
                    value={globalSearch}
                    onFocus={() => setGlobalSearchOpen(true)}
                    onBlur={() => {
                      window.setTimeout(() => setGlobalSearchOpen(false), 160);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setGlobalSearch("");
                        setGlobalSearchOpen(false);
                      }
                    }}
                    onChange={(e) => {
                      setGlobalSearch(e.target.value);
                      setGlobalSearchOpen(true);
                    }}
                    placeholder={t("Pesquisar encomenda, cliente ou produto")}
                    aria-label={t("Pesquisar")}
                    className="app-input min-h-9 py-1.5 pr-9 pl-3.5 text-[13px]"
                  />
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-app-muted"
                  />
                  {globalSearchOpen &&
                    globalSearch.trim().length > 0 &&
                    (() => {
                      const q = globalSearch.trim().toLowerCase();
                      const matchedOrders = visibleOrders
                        .filter((o) => o.status !== "draft")
                        .filter((o) => {
                          const c = companies.find((comp) => comp.id === o.company_id);
                          const { meta } = parseOrderMetaNote(o.notes);
                          return `${getGlobalOrderDisplayId(o)} ${meta.invoiceNumber ?? ""} ${c?.name ?? ""} ${c?.short_name ?? ""}`
                            .toLowerCase()
                            .includes(q);
                        })
                        .slice(0, 5);
                      const matchedCompanies = companies
                        .filter((c) =>
                          `${c.name} ${c.short_name ?? ""} ${c.reference ?? ""}`
                            .toLowerCase()
                            .includes(q),
                        )
                        .slice(0, 4);
                      const matchedProducts = isAdmin
                        ? products
                            .filter((p) =>
                              `${p.name} ${p.code}`.toLowerCase().includes(q),
                            )
                            .slice(0, 4)
                        : [];
                      const hasAny =
                        matchedOrders.length > 0 ||
                        matchedCompanies.length > 0 ||
                        matchedProducts.length > 0;
                      return (
                        <div className="app-card absolute left-0 right-0 top-11 z-50 max-h-80 overflow-y-auto p-1.5 shadow-lg">
                          {!hasAny ? (
                            <p className="px-3 py-4 text-center text-xs text-app-muted">
                              Sem resultados para «{globalSearch.trim()}».
                            </p>
                          ) : (
                            <div className="space-y-1">
                              {matchedOrders.length > 0 && (
                                <div>
                                  <p className="px-2.5 pt-1 pb-0.5 text-[11px] font-semibold text-app-muted">
                                    Encomendas
                                  </p>
                                  {matchedOrders.map((o) => {
                                    const c = companies.find((comp) => comp.id === o.company_id);
                                    const { meta } = parseOrderMetaNote(o.notes);
                                    return (
                                      <button
                                        key={o.id}
                                        type="button"
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          setActiveReportVisitId(null);
                                          setActiveReportOrderId(o.id);
                                          setPage("history");
                                          setGlobalSearch("");
                                          setGlobalSearchOpen(false);
                                        }}
                                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-muted"
                                      >
                                        <span className="truncate font-semibold text-app-text">
                                          <span className="tabular-nums">
                                            {getGlobalOrderDisplayId(o)}
                                          </span>{" "}
                                          · {c?.short_name || c?.name || "Cliente"}
                                        </span>
                                        <span className="shrink-0 text-[11px] text-app-muted tabular-nums">
                                          {meta.invoiceNumber || "Ver"}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                              {matchedCompanies.length > 0 && (
                                <div>
                                  <p className="px-2.5 pt-1.5 pb-0.5 text-[11px] font-semibold text-app-muted">
                                    Clientes
                                  </p>
                                  {matchedCompanies.map((c) => (
                                    <button
                                      key={c.id}
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        setActiveReportOrderId(null);
                                        setActiveReportVisitId(null);
                                        setReportPage(1);
                                        setPage("history");
                                        void navigate({
                                          search: (previous) => ({
                                            ...previous,
                                            orderDate: "",
                                            orderStatus: "all",
                                            orderCompany: c.id,
                                          }),
                                        });
                                        setGlobalSearch("");
                                        setGlobalSearchOpen(false);
                                      }}
                                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-muted"
                                    >
                                      <span className="truncate font-semibold text-app-text">
                                        {c.short_name || c.name}
                                      </span>
                                      <span className="shrink-0 text-[11px] text-app-muted">
                                        {c.reference || "Histórico"}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}
                              {matchedProducts.length > 0 && (
                                <div>
                                  <p className="px-2.5 pt-1.5 pb-0.5 text-[11px] font-semibold text-app-muted">
                                    Produtos
                                  </p>
                                  {matchedProducts.map((p) => (
                                    <button
                                      key={p.id}
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        navigatePage("products");
                                        setGlobalSearch("");
                                        setGlobalSearchOpen(false);
                                      }}
                                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-muted"
                                    >
                                      <span className="truncate font-semibold text-app-text">
                                        {p.name}
                                      </span>
                                      <span className="shrink-0 text-[11px] text-app-muted tabular-nums">
                                        {p.code}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                </div>
                {activeCrumb.label && (
                  <div className="hidden min-w-0 items-center gap-1.5 text-xs text-app-muted xl:flex">
                    <span className="truncate whitespace-nowrap">{activeCrumb.group}</span>
                    <span aria-hidden="true">/</span>
                    <span className="truncate whitespace-nowrap font-semibold text-app-text">
                      {t(activeCrumb.label)}
                    </span>
                  </div>
                )}
              </div>
              <div className="relative flex shrink-0 items-center gap-2 sm:gap-3">
                <button
                  aria-label="Notificações"
                  aria-expanded={notificationsOpen}
                  onClick={() => {
                    setNotificationsOpen((value) => !value);
                    setProfileOpen(false);
                  }}
                  className="app-icon-button relative !size-9 rounded-full"
                >
                  <Bell className="size-[17px]" />
                  {pendingVisits.length > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-app-accent px-1 text-[10px] font-bold leading-4 text-primary-foreground tabular-nums">
                      {pendingVisits.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => {
                    setProfileOpen((value) => !value);
                    setNotificationsOpen(false);
                  }}
                  aria-label="Menu da conta"
                  aria-expanded={profileOpen}
                  className="flex items-center gap-2 rounded-full border border-app-border bg-card py-1 pl-1 pr-2.5 text-xs font-semibold transition hover:bg-muted"
                >
                  <span className="grid size-7 place-items-center rounded-full bg-app-text text-card">
                    <UserRound className="size-4" />
                  </span>
                  <span className="hidden max-w-28 truncate sm:inline sm:max-w-36">{username}</span>
                  <ChevronDown className="size-3.5 text-app-muted" />
                </button>
                {profileOpen && (
                  <div className="app-card absolute right-0 top-11 z-50 w-56 p-3 shadow-lg">
                    <p className="truncate text-sm font-semibold">{username}</p>
                    <p className="mb-3 text-xs text-app-muted">
                      {operationalRoleLabel(currentOperationalRole)}
                    </p>
                    <label className="flex items-center justify-between text-xs text-app-muted">
                      Idioma
                      <select
                        aria-label="Language"
                        value={language}
                        onChange={(e) => setLanguage(e.target.value as "pt" | "en")}
                        className="rounded-md border border-app-border bg-card px-2 py-1 text-xs text-app-text"
                      >
                        <option value="pt">Português</option>
                        <option value="en">English</option>
                      </select>
                    </label>
                    <button
                      onClick={signOut}
                      className="mt-3 flex w-full items-center gap-2 rounded-md p-2 text-left text-sm transition hover:bg-muted"
                    >
                      <LogOut className="size-4" />
                      {t("Sair")}
                    </button>
                  </div>
                )}
                {notificationsOpen && (
                  <div className="app-card absolute right-0 top-11 z-50 w-72 p-4 shadow-lg">
                    <h3 className="font-semibold">Visitas pendentes</h3>
                    <p className="mt-2 text-sm text-app-muted">
                      {pendingVisits.length
                        ? `${pendingVisits.length} visitas por concluir.`
                        : "Não existem visitas pendentes."}
                    </p>
                    <button
                      onClick={() => {
                        navigatePage("routes");
                        setNotificationsOpen(false);
                      }}
                      className="mt-3 text-sm font-semibold text-app-blue"
                    >
                      Ver rotas →
                    </button>
                  </div>
                )}
              </div>
            </header>
            <div className="mx-auto max-w-[1480px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
              <section className="min-w-0">
                {page === "home" &&
                  (!isAdmin ? (
                    <div className="mx-auto max-w-5xl space-y-6 py-4 sm:py-8">
                      <div>
                        <h2 className="text-2xl font-bold tracking-tight text-app-text sm:text-3xl">
                          {t("Bem-vindo ao NESPECTION")}, {username}
                        </h2>
                        <p className="mt-1 text-sm text-app-muted">
                          {isWarehouseRole(currentOperationalRole)
                            ? "Resumo do setor de armazém e atalhos rápidos."
                            : "Resumo do seu dia comercial e atalhos rápidos."}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        {(isWarehouseRole(currentOperationalRole)
                          ? [
                              {
                                label: "Em fila no armazém",
                                value: warehouseActiveCount,
                                hint: "Etapas 04 a 07",
                              },
                              {
                                label: "Prontas para entrega",
                                value: deliveryReadyCount,
                                hint: "Etapa 08",
                              },
                              {
                                label: "Stock baixo ou esgotado",
                                value: lowStockCount,
                                hint: "Produtos ativos",
                              },
                            ]
                          : [
                              {
                                label: "Visitas pendentes",
                                value: pendingVisits.length,
                                hint: "Rotas em aberto",
                              },
                              {
                                label: "Encomendas em curso",
                                value: visibleOrders.filter((o) => o.status === "submitted").length,
                                hint: "A acompanhar",
                              },
                              {
                                label: "Concluídas",
                                value: visibleOrders.filter((o) => o.status === "completed").length,
                                hint: "Total histórico",
                              },
                            ]
                        ).map((stat) => (
                          <div key={stat.label} className="app-card px-5 py-4">
                            <p className="text-xs font-medium text-app-muted">{stat.label}</p>
                            <p className="mt-1.5 text-2xl font-bold text-app-text tabular-nums">
                              {stat.value}
                            </p>
                            <p className="mt-0.5 text-xs text-app-muted">{stat.hint}</p>
                          </div>
                        ))}
                      </div>

                      <div className="space-y-2.5">
                        <h3 className="text-sm font-semibold text-app-text">Áreas de trabalho</h3>
                        <div
                          className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${
                            isOperationsRole(currentOperationalRole)
                              ? "lg:grid-cols-3"
                              : "lg:grid-cols-4"
                          }`}
                        >
                          {(isWarehouseRole(currentOperationalRole)
                            ? [
                                {
                                  id: "operations" as Page,
                                  title: "Armazém",
                                  subtitle: "Receção, preparação e stock",
                                  icon: Warehouse,
                                },
                                {
                                  id: "calendar" as Page,
                                  title: "Calendário",
                                  subtitle: "Encomendas e datas previstas",
                                  icon: CalendarDays,
                                },
                                {
                                  id: "history" as Page,
                                  title: "Relatórios",
                                  subtitle: "Consultar encomendas do setor",
                                  icon: BarChart3,
                                },
                              ]
                            : [
                                {
                                  id: "orders" as Page,
                                  title: "Iniciar encomenda",
                                  subtitle: "Novo pedido para cliente",
                                  icon: ClipboardList,
                                },
                                {
                                  id: "routes" as Page,
                                  title: "Rotas",
                                  subtitle: "Paragens e visitas do dia",
                                  icon: RouteIcon,
                                },
                                {
                                  id: "calendar" as Page,
                                  title: "Calendário",
                                  subtitle: "Encomendas, entregas e visitas",
                                  icon: CalendarDays,
                                },
                                {
                                  id: "history" as Page,
                                  title: "Relatórios",
                                  subtitle: "Consultar e exportar pedidos",
                                  icon: BarChart3,
                                },
                              ]
                          ).map((card) => {
                            const CardIcon = card.icon;
                            return (
                              <button
                                key={card.id}
                                type="button"
                                onClick={() => navigatePage(card.id)}
                                className="app-card-interactive group flex flex-col justify-between gap-4 p-5 text-left"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <CardIcon className="size-5 text-success" strokeWidth={2} />
                                  <ChevronRight className="size-4 text-app-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-app-text" />
                                </div>
                                <div>
                                  <h4 className="text-base font-bold text-app-text">{card.title}</h4>
                                  <p className="mt-0.5 text-xs text-app-muted">{card.subtitle}</p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4 sm:space-y-6">
                      <div>
                        <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
                          {t("Bem-vindo ao NESPECTION")}, {username}
                        </h2>
                        <p className="mt-1 text-xs text-app-muted sm:text-sm">
                          {t("Controle encomendas, rotas, produtos e clientes num único lugar.")}
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                        {[
                          { label: t("Encomendas"), value: visibleOrders.length },
                          { label: t("Rotas"), value: routes.length },
                          { label: t("Produtos"), value: products.filter((p) => p.active).length },
                          { label: t("Clientes"), value: activeCompanies.length },
                        ].map((metric) => (
                          <div
                            key={metric.label}
                            className="app-card flex aspect-[1.65/1] flex-col justify-center px-3.5 py-3 sm:aspect-auto sm:p-5"
                          >
                            <p className="text-xs leading-tight text-app-muted sm:text-sm">
                              {metric.label}
                            </p>
                            <p className="mt-1 text-2xl font-bold tabular-nums sm:mt-2 sm:text-3xl">
                              {metric.value}
                            </p>
                          </div>
                        ))}
                      </div>
                      <div>
                        <h3 className="mb-2 text-sm font-bold sm:mb-3 sm:text-base">
                          {t("Acesso rápido")}
                        </h3>
                        <div className="grid grid-cols-1 gap-2.5 sm:gap-3 md:grid-cols-2">
                          {nav
                            .filter((item) => item.id !== "dashboard")
                            .map((item) => {
                              const Icon = ICONS[item.id] ?? Package;
                              return (
                                <button
                                  key={item.id}
                                  onClick={() =>
                                    setPage(item.id === "catalog" ? "products" : item.id)
                                  }
                                  className="app-card-interactive flex min-h-14 items-center gap-3.5 px-4 py-3.5 text-left sm:min-h-16 sm:gap-4 sm:px-5 sm:py-4"
                                >
                                  <Icon className="size-7 shrink-0 text-success sm:size-9 lg:size-6" />
                                  <span className="min-w-0 flex-1 text-base font-semibold leading-tight sm:text-lg lg:text-sm">
                                    {t(item.label)}
                                  </span>
                                  <ChevronRight className="size-5 shrink-0 text-app-muted sm:size-6 lg:size-5" />
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    </div>
                  ))}
                {page === "dashboard" &&
                  isAdmin &&
                  (() => {
                    const completedRoutes = routes.filter((route) => {
                      const visits = routeVisits.filter((visit) => visit.route_id === route.id);
                      return (
                        visits.length > 0 && visits.every((visit) => visit.status === "completed")
                      );
                    }).length;
                    const routePercent = routes.length
                      ? Math.round((completedRoutes / routes.length) * 100)
                      : 0;
                    const completedVisits = routeVisits.filter(
                      (visit) => visit.status === "completed",
                    ).length;
                    const visitPercent = routeVisits.length
                      ? Math.round((completedVisits / routeVisits.length) * 100)
                      : 0;
                    const recentOrders = [...nonDraftOrders]
                      .sort(
                        (a, b) =>
                          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
                      )
                      .slice(0, 6);
                    const formatOrderTime = (value: string) => {
                      const date = new Date(value);
                      const today = new Date();
                      const sameDay = date.toDateString() === today.toDateString();
                      const yesterday = new Date(today);
                      yesterday.setDate(today.getDate() - 1);
                      const label = sameDay
                        ? "Hoje"
                        : date.toDateString() === yesterday.toDateString()
                          ? "Ontem"
                          : date.toLocaleDateString("pt-MZ", { day: "2-digit", month: "2-digit" });
                      return (
                        label +
                        ", " +
                        date.toLocaleTimeString("pt-MZ", { hour: "2-digit", minute: "2-digit" })
                      );
                    };
                    const openReportsFiltered = (status: string, orderDate = "") => {
                      setActiveReportOrderId(null);
                      setActiveReportVisitId(null);
                      setReportPage(1);
                      setPage("history");
                      void navigate({
                        search: (previous) => ({
                          ...previous,
                          orderDate,
                          orderStatus: status,
                          orderCompany: "all",
                        }),
                      });
                    };
                    return (
                      <div className="space-y-6">
                        <div className="flex flex-wrap items-end justify-between gap-3">
                          <div>
                            <h2 className="text-2xl font-bold tracking-tight text-app-text">
                              Dashboard
                            </h2>
                            <p className="mt-0.5 text-sm text-app-muted">
                              Visão geral e pendências da operação.
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => navigatePage("operations")}
                              className="app-secondary-button"
                            >
                              <Warehouse className="size-4" />
                              Abrir armazém
                              <ChevronRight className="size-3.5 opacity-70" />
                            </button>
                            <button
                              type="button"
                              onClick={() => navigatePage("orders")}
                              className="app-button"
                            >
                              <Plus className="size-4" />
                              Nova encomenda
                              <ChevronRight className="size-3.5 opacity-80" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                          <button
                            type="button"
                            onClick={() => openReportsFiltered("submitted", "")}
                            className="app-card-interactive flex flex-col justify-between p-5 text-left"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-xs font-semibold text-app-muted">
                                Por aprovar ou enviar
                              </p>
                              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                                <Clock3 className="size-4" />
                              </span>
                            </div>
                            <p className="mt-2 text-3xl font-bold tracking-tight text-app-text tabular-nums">
                              {ordersAwaitingAdminCount}
                            </p>
                            <div className="mt-3 space-y-1.5">
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                                <div
                                  className="h-full rounded-full bg-amber-500 transition-all duration-300"
                                  style={{
                                    width: `${nonDraftOrders.length > 0 ? Math.min(100, Math.round((ordersAwaitingAdminCount / nonDraftOrders.length) * 100)) : 0}%`,
                                  }}
                                />
                              </div>
                              <p className="text-xs text-app-muted">Etapas 01 a 04</p>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => openReportsFiltered("all", "")}
                            className="app-card-interactive flex flex-col justify-between p-5 text-left"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-xs font-semibold text-app-muted">
                                Total de encomendas
                              </p>
                              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                                <ClipboardList className="size-4" />
                              </span>
                            </div>
                            <p className="mt-2 text-3xl font-bold tracking-tight text-app-text tabular-nums">
                              {nonDraftOrders.length}
                            </p>
                            <div className="mt-3 space-y-1.5">
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                                <div
                                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                                  style={{ width: nonDraftOrders.length > 0 ? "100%" : "0%" }}
                                />
                              </div>
                              <p className="text-xs text-app-muted">
                                {pluralizePt(activeCompanies.length, "cliente activo", "clientes activos")}
                              </p>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => navigatePage("routes")}
                            className="app-card-interactive flex flex-col justify-between p-5 text-left"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-xs font-semibold text-app-muted">Rotas concluídas</p>
                              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
                                <RouteIcon className="size-4" />
                              </span>
                            </div>
                            <p className="mt-2 text-3xl font-bold tracking-tight text-app-text tabular-nums">
                              {routePercent}%
                            </p>
                            <div className="mt-3 space-y-1.5">
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                                <div
                                  className="h-full rounded-full bg-sky-500 transition-all duration-300"
                                  style={{ width: `${routePercent}%` }}
                                />
                              </div>
                              <p className="text-xs text-app-muted tabular-nums">
                                {completedRoutes} de {pluralizePt(routes.length, "rota", "rotas")}
                              </p>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => navigatePage("routes")}
                            className="app-card-interactive flex flex-col justify-between p-5 text-left"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-xs font-semibold text-app-muted">
                                Visitas concluídas
                              </p>
                              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400">
                                <CheckCircle2 className="size-4" />
                              </span>
                            </div>
                            <p className="mt-2 text-3xl font-bold tracking-tight text-app-text tabular-nums">
                              {visitPercent}%
                            </p>
                            <div className="mt-3 space-y-1.5">
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                                <div
                                  className="h-full rounded-full bg-violet-500 transition-all duration-300"
                                  style={{ width: `${visitPercent}%` }}
                                />
                              </div>
                              <p className="text-xs text-app-muted tabular-nums">
                                {completedVisits} de {pluralizePt(routeVisits.length, "visita", "visitas")}
                              </p>
                            </div>
                          </button>
                        </div>

                        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.75fr)_minmax(280px,1fr)]">
                          <section className="app-card overflow-hidden">
                            <div className="flex items-center justify-between border-b border-app-border px-5 py-3.5">
                              <h3 className="text-sm font-bold text-app-text">
                                Encomendas recentes
                              </h3>
                              <button
                                type="button"
                                onClick={() => openReportsFiltered("all", "")}
                                className="app-secondary-button min-h-8 gap-1 px-3 py-1 text-xs"
                              >
                                Ver todas <ChevronRight className="size-3.5 opacity-70" />
                              </button>
                            </div>
                            {recentOrders.length > 0 ? (
                              <div className="overflow-x-auto">
                                <table className="w-full min-w-[620px] border-collapse text-left text-[13px]">
                                  <thead className="app-table-head">
                                    <tr>
                                      <th className="px-4 py-3">ID</th>
                                      <th className="px-4 py-3">Cliente</th>
                                      <th className="px-4 py-3">Estado</th>
                                      <th className="px-4 py-3">Documento</th>
                                      <th className="px-4 py-3">Data</th>
                                      <th className="px-4 py-3 text-right">Ação</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-app-border">
                                    {recentOrders.map((order) => {
                                      const client = companies.find(
                                        (company) => company.id === order.company_id,
                                      );
                                      const clientName = client?.short_name || client?.name || "Cliente";
                                      const stage = resolveOrderStage(order.status, order.notes);
                                      const stageDef = getStageDef(stage);
                                      const { meta } = parseOrderMetaNote(order.notes);
                                      const badgeTone: StatusBadgeTone =
                                        order.status === "completed"
                                          ? "emerald"
                                          : order.status === "cancelled"
                                            ? "rose"
                                            : stage === "saiu_entrega"
                                              ? "sky"
                                              : stage === "faturado" && !meta.sentToWarehouseAt
                                                ? "amber"
                                                : stageDef.step >= 5
                                                  ? "sky"
                                                  : "amber";
                                      const openOrder = () => {
                                        setActiveReportVisitId(null);
                                        setActiveReportOrderId(order.id);
                                        setPage("history");
                                      };
                                      return (
                                        <tr key={order.id} className="app-table-row">
                                          <td className="px-4 py-3 font-medium text-app-text tabular-nums">
                                            {getGlobalOrderDisplayId(order)}
                                          </td>
                                          <td className="px-4 py-3">
                                            <div className="flex items-center gap-2.5">
                                              <span
                                                aria-hidden="true"
                                                className={`grid size-8 shrink-0 place-items-center rounded-full border text-[11px] font-bold ${getAvatarToneClass(clientName)}`}
                                              >
                                                {getInitials(clientName)}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={openOrder}
                                                className="app-table-link max-w-[180px] truncate"
                                              >
                                                {clientName}
                                              </button>
                                            </div>
                                          </td>
                                          <td className="px-4 py-3">
                                            <StatusBadge
                                              label={`${String(stageDef.step).padStart(2, "0")}. ${stageDef.label}`}
                                              tone={badgeTone}
                                            />
                                          </td>
                                          <td className="px-4 py-3 text-xs text-app-muted tabular-nums">
                                            {meta.invoiceNumber || "—"}
                                          </td>
                                          <td className="px-4 py-3 text-xs text-app-muted tabular-nums">
                                            {formatOrderTime(order.created_at)}
                                          </td>
                                          <td className="px-4 py-3 text-right">
                                            <button
                                              type="button"
                                              aria-label={`Abrir encomenda ${getGlobalOrderDisplayId(order)}`}
                                              title="Abrir encomenda"
                                              onClick={openOrder}
                                              className="app-icon-button"
                                            >
                                              <Eye className="size-4" />
                                            </button>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <div className="px-5 py-10 text-center">
                                <p className="text-sm text-app-muted">
                                  Ainda não existem encomendas registadas.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => navigatePage("orders")}
                                  className="app-button mt-4 min-h-9 px-4 text-xs"
                                >
                                  Criar primeira encomenda
                                  <ChevronRight className="size-3.5 opacity-80" />
                                </button>
                              </div>
                            )}
                          </section>

                          <div className="space-y-4">
                            <section className="app-card overflow-hidden">
                              <div className="border-b border-app-border px-5 py-3.5">
                                <h3 className="text-sm font-bold text-app-text">
                                  Atenção necessária
                                </h3>
                              </div>
                              <div className="divide-y divide-app-border">
                                {[
                                  {
                                    label: "Aguardam aprovação ou envio",
                                    count: ordersAwaitingAdminCount,
                                    onClick: () => openReportsFiltered("submitted", ""),
                                  },
                                  {
                                    label: "Em preparação no armazém",
                                    count: warehouseActiveCount,
                                    onClick: () => navigatePage("operations"),
                                  },
                                  {
                                    label: "Stock baixo ou esgotado",
                                    count: lowStockCount,
                                    onClick: () => navigatePage("operations"),
                                  },
                                  {
                                    label: "Visitas pendentes",
                                    count: pendingVisits.length,
                                    onClick: () => navigatePage("routes"),
                                  },
                                ].map((item) => (
                                  <button
                                    key={item.label}
                                    type="button"
                                    onClick={item.onClick}
                                    className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-sm transition-colors hover:bg-muted/35"
                                  >
                                    <span className="text-app-text">{item.label}</span>
                                    <span
                                      className={`font-bold tabular-nums ${
                                        item.count > 0 ? "text-app-text" : "text-app-muted"
                                      }`}
                                    >
                                      {item.count}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </section>

                            <section className="app-card space-y-4 p-5">
                              <h3 className="text-sm font-bold text-app-text">
                                Progresso operacional
                              </h3>
                              <div>
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-medium text-app-text">Rotas</span>
                                  <span className="text-app-muted tabular-nums">
                                    {completedRoutes} / {routes.length} ({routePercent}%)
                                  </span>
                                </div>
                                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                                  <div
                                    className="h-full rounded-full bg-app-accent transition-[width] duration-200"
                                    style={{ width: `${routePercent}%` }}
                                  />
                                </div>
                              </div>
                              <div>
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-medium text-app-text">Visitas</span>
                                  <span className="text-app-muted tabular-nums">
                                    {completedVisits} / {routeVisits.length} ({visitPercent}%)
                                  </span>
                                </div>
                                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                                  <div
                                    className="h-full rounded-full bg-app-accent transition-[width] duration-200"
                                    style={{ width: `${visitPercent}%` }}
                                  />
                                </div>
                              </div>
                            </section>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                {page === "orders" && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        {(!isAdmin || (activeVisitId && selectedVisit)) && (
                          <div className="mb-2 flex flex-wrap items-center gap-2">
                            {!isAdmin && (
                              <button
                                type="button"
                                onClick={() => navigatePage("home")}
                                className="app-secondary-button min-h-8 px-3 py-1 text-xs"
                              >
                                <ArrowLeft className="size-3.5" />
                                Voltar ao menu principal
                              </button>
                            )}
                            {activeVisitId && selectedVisit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCart([]);
                                  setCartOpen(false);
                                  setCompanyId("");
                                  setPendingOrderCompanyName("");
                                  setActiveVisitId(null);
                                  setOrderClientSearch("");
                                  setPage("client");
                                }}
                                className="app-secondary-button min-h-8 px-3 py-1 text-xs"
                              >
                                <ArrowLeft className="size-3.5" />
                                Voltar à visita
                              </button>
                            )}
                          </div>
                        )}
                        <h2 className="text-2xl font-bold tracking-tight text-app-text">
                          {!companyId && !pendingOrderCompanyName ? t("Cliente da encomenda") : t("Catálogo")}
                        </h2>
                        <p className="mt-1 text-sm text-app-muted">
                          {!companyId && !pendingOrderCompanyName
                            ? isAdmin
                              ? "Seleccione um cliente para iniciar a encomenda."
                              : "Seleccione um cliente existente ou crie um novo cliente para iniciar a encomenda."
                            : "Explore nosso catálogo de produtos"}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {!companyId && !pendingOrderCompanyName && !isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setNewCompany("");
                              setShowOrderClientForm(true);
                            }}
                            className="app-button min-h-9 px-3.5 py-2 text-xs sm:text-sm"
                          >
                            <Plus className="size-4" />
                            Criar cliente
                          </button>
                        )}
                        {(companyId || pendingOrderCompanyName) && (
                          <div className="inline-flex max-w-[min(60vw,320px)] items-center gap-2 rounded-xl border border-app-accent/30 bg-app-accent/10 px-3 py-2">
                            <Store className="size-4 shrink-0 text-app-accent" />
                            <span className="min-w-0">
                              <span className="block text-[10px] font-medium uppercase tracking-wide text-app-muted">Encomenda para</span>
                              <span className="block truncate text-sm font-bold text-app-text">
                                {pendingOrderCompanyName || companies.find((company) => company.id === companyId)?.short_name ||
                                  companies.find((company) => company.id === companyId)?.name || "Cliente"}
                              </span>
                            </span>
                            {!activeVisitId && (
                              <button type="button" onClick={() => { setCart([]); setCartOpen(false); setCompanyId(""); setPendingOrderCompanyName(""); setActiveVisitId(null); setOrderClientSearch(""); }}
                                className="ml-1 shrink-0 rounded-md px-1.5 py-1 text-xs font-semibold text-app-accent hover:bg-app-accent/10">
                                Alterar
                              </button>
                            )}
                          </div>
                        )}
                        {(companyId || pendingOrderCompanyName) && <button
                          onClick={() => {
                            void refreshStock();
                            setCartOpen(true);
                          }}
                          aria-label={`Abrir carrinho, ${cart.reduce((sum, item) => sum + item.quantity, 0)} unidades`}
                          title="Abrir carrinho"
                          className="relative grid size-12 place-items-center rounded-xl bg-app-accent text-primary-foreground shadow-sm transition hover:bg-app-accent-hover"
                        >
                          <ShoppingCart className="h-6 w-6" aria-hidden="true" />
                          <span className="absolute -right-2 -top-2 grid min-h-6 min-w-6 place-items-center rounded-full border-2 border-card bg-card px-1 text-xs font-bold text-success">
                            {cart.reduce((sum, item) => sum + item.quantity, 0)}
                          </span>
                        </button>}
                      </div>
                    </div>
                    {!companyId && !pendingOrderCompanyName && (() => {
                      const normalizedQuery = orderClientSearch.trim().toLocaleLowerCase("pt-MZ");
                      const matchingCompanies = activeCompanies.filter((company) => {
                        const zone = zones.find((entry) => entry.id === company.zone_id);
                        return `${company.name} ${company.short_name ?? ""} ${company.address ?? ""} ${zone?.area ?? ""} ${zone?.name ?? ""}`
                          .toLocaleLowerCase("pt-MZ")
                          .includes(normalizedQuery);
                      });
                      return (
                        <>
                          <section className="app-card overflow-hidden">
                            <div className="flex flex-col gap-3 border-b border-app-border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                              <div className="relative flex-1">
                                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-app-muted" />
                                <input
                                  id="order-company"
                                  type="search"
                                  autoComplete="off"
                                  aria-label="Pesquisar cliente"
                                  className="app-input bg-app-shell/60 py-2.5 pl-10 pr-10"
                                  placeholder="Pesquisar cliente por nome, zona ou endereço…"
                                  value={orderClientSearch}
                                  onChange={(event) => setOrderClientSearch(event.target.value)}
                                />
                                {orderClientSearch && (
                                  <button
                                    type="button"
                                    aria-label="Limpar pesquisa"
                                    onClick={() => setOrderClientSearch("")}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-app-muted transition hover:bg-muted hover:text-app-text"
                                  >
                                    <X className="size-4" />
                                  </button>
                                )}
                              </div>
                              <p className="shrink-0 whitespace-nowrap text-xs font-medium text-app-muted tabular-nums">
                                {matchingCompanies.length}{" "}
                                {matchingCompanies.length === 1 ? "cliente" : "clientes"}
                              </p>
                            </div>
                            {matchingCompanies.length > 0 ? (
                              <div className="max-h-[min(60vh,540px)] divide-y divide-app-border overflow-y-auto">
                                {matchingCompanies.map((company) => {
                                  const zone = zones.find((entry) => entry.id === company.zone_id);
                                  const metaParts = [
                                    company.short_name && company.short_name !== company.name
                                      ? company.name
                                      : null,
                                    zone ? `${zone.area} · ${zone.name}` : null,
                                    company.address || null,
                                  ].filter(Boolean);
                                  return (
                                    <button
                                      key={company.id}
                                      type="button"
                                      onClick={() => {
                                        setCart([]);
                                        setCartOpen(false);
                                        setCompanyId(company.id);
                                        setPendingOrderCompanyName("");
                                        setActiveVisitId(null);
                                        setOrderClientSearch("");
                                        setPage("orders");
                                      }}
                                      className="group flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-app-accent sm:px-5"
                                    >
                                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-app-accent/12 text-success transition-transform duration-150 group-hover:scale-[1.03]">
                                        <Store className="size-5" />
                                      </span>
                                      <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-semibold text-app-text">
                                          {company.short_name || company.name}
                                        </span>
                                        <span className="mt-0.5 block truncate text-xs text-app-muted">
                                          {metaParts.length > 0
                                            ? metaParts.join(" · ")
                                            : "Cliente registado"}
                                        </span>
                                      </span>
                                      <ChevronRight className="size-4 shrink-0 text-app-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-app-accent" />
                                    </button>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
                                <span className="grid size-11 place-items-center rounded-xl bg-muted text-app-muted">
                                  <Store className="size-5" />
                                </span>
                                <div>
                                  <p className="text-sm font-semibold text-app-text">
                                    Nenhum cliente encontrado
                                  </p>
                                  <p className="mt-0.5 text-xs text-app-muted">
                                    {normalizedQuery
                                      ? "Tente pesquisar por outro nome ou limpe a pesquisa."
                                      : "Ainda não existem clientes activos registados."}
                                  </p>
                                </div>
                                {normalizedQuery && (
                                  <button
                                    type="button"
                                    onClick={() => setOrderClientSearch("")}
                                    className="app-secondary-button min-h-9 px-3 text-xs"
                                  >
                                    Limpar pesquisa
                                  </button>
                                )}
                              </div>
                            )}
                          </section>
                          {!isAdmin && showOrderClientForm && (
                            <div
                              className="fixed inset-0 z-[95] grid place-items-center overflow-y-auto bg-foreground/50 p-4 backdrop-blur-[2px]"
                              onMouseDown={(event) => {
                                if (event.target === event.currentTarget) {
                                  setShowOrderClientForm(false);
                                }
                              }}
                            >
                              <form
                                onSubmit={(event) => {
                                  event.preventDefault();
                                  void createOrderClient();
                                }}
                                className="my-auto w-full max-w-md overflow-hidden rounded-2xl border border-app-border bg-card shadow-2xl"
                              >
                                <div className="flex items-start justify-between gap-4 border-b border-app-border px-5 py-4">
                                  <div>
                                    <h3 className="text-lg font-bold text-app-text">
                                      Criar novo cliente
                                    </h3>
                                    <p className="mt-1 text-xs text-app-muted">
                                      Introduza apenas o nome para avançar para o catálogo.
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    aria-label="Fechar formulário"
                                    onClick={() => setShowOrderClientForm(false)}
                                    className="grid size-8 shrink-0 place-items-center rounded-lg text-app-muted transition hover:bg-muted"
                                  >
                                    <X className="size-4" />
                                  </button>
                                </div>
                                <div className="p-5">
                                  <label
                                    htmlFor="order-new-company-name"
                                    className="mb-1.5 block text-sm font-semibold text-app-text"
                                  >
                                    Nome da empresa <span className="text-destructive">*</span>
                                  </label>
                                  <input
                                    id="order-new-company-name"
                                    required
                                    autoFocus
                                    maxLength={140}
                                    className="app-input"
                                    placeholder="Escreva o nome da empresa"
                                    value={newCompany}
                                    onChange={(event) => setNewCompany(event.target.value)}
                                  />
                                </div>
                                <div className="flex flex-col-reverse gap-2 border-t border-app-border bg-app-shell/60 px-5 py-4 sm:flex-row sm:justify-end">
                                  <button
                                    type="button"
                                    onClick={() => setShowOrderClientForm(false)}
                                    className="app-secondary-button"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={busy || !newCompany.trim()}
                                    className="app-button"
                                  >
                                    {busy ? (
                                      "A guardar…"
                                    ) : (
                                      <>
                                        <Check className="size-4" /> Criar e avançar
                                      </>
                                    )}
                                  </button>
                                </div>
                              </form>
                            </div>
                          )}
                        </>
                      );
                    })()}
                    {companyId || pendingOrderCompanyName.trim() ? (
                    <>
                    <div className="app-card space-y-3 p-3 sm:p-4">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-app-muted" />
                        <input
                          type="search"
                          aria-label={t("Pesquisar produto (nome, código ou referência)")}
                          className="app-input rounded-xl bg-app-shell/60 py-2.5 pl-10 pr-10"
                          placeholder={t("Pesquisar produto (nome, código ou referência)")}
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                        {search && (
                          <button
                            type="button"
                            aria-label="Limpar pesquisa"
                            onClick={() => setSearch("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-app-muted transition hover:bg-muted hover:text-app-text"
                          >
                            <X className="size-4" />
                          </button>
                        )}
                      </div>
                      <HorizontalBrandStrip
                        brands={brands.filter(
                          (brand) =>
                            brandFilter === brand.id ||
                            products.some(
                              (product) => product.active && product.brand_id === brand.id,
                            ),
                        )}
                        selectedBrandId={brandFilter}
                        onSelect={setBrandFilter}
                        allLabel={t("Todos")}
                        ariaLabel="Filtrar catálogo por marca"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs text-app-muted">
                        <strong className="font-semibold tabular-nums text-app-text">
                          {filteredProducts.length}
                        </strong>{" "}
                        {t("produtos")}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-xs font-medium text-app-muted sm:text-sm">
                          {t("Categoria:")}
                        </label>
                        <select
                          aria-label="Filtrar por categoria"
                          className="app-select"
                          value={categoryFilter}
                          onChange={(e) => setCategoryFilter(e.target.value)}
                        >
                          <option value="all">{t("Todas as categorias")}</option>
                          {categories
                            .filter(
                              (category) =>
                                categoryFilter === category.id ||
                                products.some(
                                  (product) =>
                                    product.active && product.category_id === category.id,
                                ),
                            )
                            .map((category) => (
                              <option key={category.id} value={category.id}>
                                {category.name}
                              </option>
                            ))}
                        </select>
                        <label className="text-xs font-medium text-app-muted sm:text-sm">
                          {t("Ordenar por:")}
                        </label>
                        <select
                          aria-label={t("Ordenar por:")}
                          className="app-select"
                          value={productSort}
                          onChange={(e) => setProductSort(e.target.value)}
                        >
                          <option value="name">{t("Nome")}</option>
                          <option value="code">{t("Código")}</option>
                        </select>
                        <div className="flex rounded-lg border border-app-border bg-card p-1">
                          <button
                            type="button"
                            aria-label={t("Vista em grelha")}
                            title={t("Grelha")}
                            onClick={() => setCatalogView("grid")}
                            className={`rounded-md p-1.5 transition ${catalogView === "grid" ? "bg-app-accent/15 text-success" : "text-app-muted hover:text-app-text"}`}
                          >
                            <LayoutGrid className="size-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={t("Vista em lista")}
                            title={t("Lista")}
                            onClick={() => setCatalogView("list")}
                            className={`rounded-md p-1.5 transition ${catalogView === "list" ? "bg-app-accent/15 text-success" : "text-app-muted hover:text-app-text"}`}
                          >
                            <List className="size-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                    <div
                      className={
                        catalogView === "grid"
                          ? "grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
                          : "space-y-2.5"
                      }
                    >
                      {[...filteredProducts]
                        .sort((a, b) =>
                          productSort === "code"
                            ? a.code.localeCompare(b.code, "pt")
                            : a.name.localeCompare(b.name, "pt"),
                        )
                        .map((product) => {
                          const selected = cart.find((item) => item.product.id === product.id);
                          const stockRecord = stockMap[product.id];
                          const stockInfo = getStockVisibility(stockRecord, canViewExactStock);
                          const selectedQty = selected?.quantity ?? 0;
                          const nextQtyCheck = checkProductStockForQuantity({
                            record: stockRecord,
                            requestedQuantity: selectedQty + 1,
                            canViewExactQuantity: canViewExactStock,
                          });
                          const isOutOfStock = stockInfo.tone === "out";
                          const atStockLimit = !isOutOfStock && !nextQtyCheck.allowed;
                          const showStockBadge = true;
                          const canSelectClient =
                            Boolean(pendingOrderCompanyName.trim()) ||
                            canStartOrder(companyId, companies);
                          return (
                            <article
                              key={product.id}
                              className={`relative overflow-hidden rounded-xl border border-app-border bg-card text-card-foreground shadow-xs transition hover:border-app-accent/70 hover:shadow-sm ${selected ? "border-app-accent ring-1 ring-app-accent/25" : ""} ${isOutOfStock ? "opacity-75" : ""} ${catalogView === "list" ? "flex items-center gap-3 p-2.5" : ""}`}
                            >
                              {selected && (
                                <span className="absolute right-2 top-2 z-10 grid size-5 place-items-center rounded-full bg-app-accent text-primary-foreground shadow-xs">
                                  <Check className="size-3.5" strokeWidth={2.75} />
                                </span>
                              )}
                              <div
                                className={
                                  catalogView === "grid"
                                    ? "product-photo flex h-36 items-center justify-center overflow-hidden p-2 sm:h-44"
                                    : "product-photo flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-app-border/60 p-1.5"
                                }
                              >
                                {product.image_url ? (
                                  <img
                                    loading="lazy"
                                    width={800}
                                    height={800}
                                    src={product.image_url}
                                    alt={product.name}
                                    className="block h-full w-full object-contain"
                                  />
                                ) : (
                                  <Package className="size-8 text-app-border" />
                                )}
                              </div>
                              <div
                                className={
                                  catalogView === "grid"
                                    ? "min-w-0 space-y-1 border-t border-app-border/60 p-2.5"
                                    : "min-w-0 flex-1 space-y-1"
                                }
                              >
                                <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-primary">
                                  Cód.: {product.code}
                                </p>
                                <h3
                                  title={product.name}
                                  className="line-clamp-2 min-h-8 break-words text-xs font-semibold leading-4 text-card-foreground"
                                >
                                  {product.name}
                                </h3>
                                <p className="truncate text-[10px] text-muted-foreground">
                                  {brands.find((b) => b.id === product.brand_id)?.name ??
                                    "Sem marca"}{" "}
                                  · {product.unit}
                                </p>
                                <p className="text-xs font-bold tabular-nums text-success">
                                  {Number(product.price ?? 0).toLocaleString("pt-MZ", {
                                    style: "currency",
                                    currency: "MZN",
                                  })}
                                </p>
                                {showStockBadge && (
                                  <p
                                    className={`truncate text-[10px] font-semibold ${
                                      stockInfo.tone === "out"
                                        ? "text-destructive"
                                        : stockInfo.tone === "low"
                                          ? "text-amber-700"
                                          : stockInfo.tone === "ok"
                                            ? "text-emerald-700"
                                            : "text-app-muted"
                                    }`}
                                  >
                                    {stockInfo.label}
                                  </p>
                                )}
                                {atStockLimit && selectedQty > 0 && (
                                  <p className="truncate text-[10px] font-medium text-amber-700">
                                    Limite de stock atingido
                                  </p>
                                )}
                                <div
                                  className={
                                    catalogView === "grid"
                                      ? "mt-1.5 flex items-center justify-between gap-1 rounded-lg border border-app-border bg-muted/70 p-0.5"
                                      : "mt-1.5 flex w-fit items-center gap-2 rounded-lg border border-app-border bg-muted/70 p-0.5"
                                  }
                                >
                                  <Button
                                    variant="outline"
                                    size="icon"
                                    title={`Diminuir ${product.name}`}
                                    aria-label={`Diminuir ${product.name}`}
                                    disabled={!selected}
                                    onClick={() => updateCartItemQuantity(product, selectedQty - 1)}
                                    className="size-7 shrink-0 rounded-md p-0 text-base disabled:opacity-30"
                                  >
                                    −
                                  </Button>
                                  <span className="min-w-5 text-center text-xs font-semibold tabular-nums">
                                    {selectedQty}
                                  </span>
                                  <Button
                                    size="icon"
                                    title={
                                      isOutOfStock
                                        ? "Indisponível — sem stock"
                                        : atStockLimit
                                          ? (nextQtyCheck.reason ?? "Limite de stock atingido")
                                          : `Adicionar ${product.name}`
                                    }
                                    aria-label={`Adicionar ${product.name}`}
                                    disabled={!canSelectClient || atStockLimit}
                                    onClick={() => addToCart(product)}
                                    className="size-7 shrink-0 rounded-md p-0 text-base disabled:opacity-40"
                                  >
                                    +
                                  </Button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                    </div>
                    {!filteredProducts.length && (
                      <Empty
                        text={t("Não existem produtos activos para esta pesquisa ou categoria.")}
                      />
                    )}
                    </>
                    ) : null}
                    {cartOpen && (() => {
                      const cartStockValidation = validateCartAgainstStock(
                        cart,
                        stockMap,
                        canViewExactStock,
                      );
                      const issueByProductId = new Map(
                        cartStockValidation.issues.map((issue) => [issue.productId, issue]),
                      );
                      return (
                        <div
                          className="fixed inset-0 z-50 flex justify-end bg-foreground/45 backdrop-blur-[1px]"
                          onClick={() => setCartOpen(false)}
                        >
                          <section
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="cart-title"
                            className="h-dvh w-full max-w-[380px] overflow-y-auto bg-card p-5 shadow-2xl"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center justify-between gap-3 border-b border-app-border pb-4">
                              <div>
                                <h3 id="cart-title" className="text-xl font-bold">
                                  Seu Carrinho
                                </h3>
                                <p className="text-sm text-app-muted tabular-nums">
                                  {cart.length} produtos ·{" "}
                                  {cart.reduce((sum, item) => sum + item.quantity, 0)} unidades
                                </p>
                              </div>
                              <button
                                aria-label={t("Fechar carrinho")}
                                onClick={() => setCartOpen(false)}
                                className="grid size-9 place-items-center rounded-full bg-muted text-app-text transition hover:bg-muted/80"
                              >
                                <X className="size-4" />
                              </button>
                            </div>
                            <div className="divide-y divide-app-border">
                              {cart.map(({ product, quantity }) => {
                                const stockRecord = stockMap[product.id];
                                const stockInfo = getStockVisibility(stockRecord, canViewExactStock);
                                const nextQtyCheck = checkProductStockForQuantity({
                                  record: stockRecord,
                                  requestedQuantity: quantity + 1,
                                  canViewExactQuantity: canViewExactStock,
                                });
                                const stockIssue = issueByProductId.get(product.id);
                                const showStockBadge =
                                  stockInfo.tone !== "unset" || canViewExactStock;
                                return (
                                  <div
                                    key={product.id}
                                    className={`flex items-center gap-3 py-4 ${stockIssue ? "rounded-lg bg-destructive/5 px-2" : ""}`}
                                  >
                                    <div className="product-photo flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-app-border/60 p-1">
                                      {product.image_url ? (
                                        <img
                                          loading="lazy"
                                          width={800}
                                          height={800}
                                          src={product.image_url}
                                          alt=""
                                          className="block h-full w-full object-contain"
                                        />
                                      ) : (
                                        <Package className="size-7 text-app-border" />
                                      )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <p className="text-sm font-semibold">{product.name}</p>
                                      <p className="text-xs text-app-muted">
                                        {Number(product.price ?? 0).toLocaleString("pt-MZ", {
                                          minimumFractionDigits: 2,
                                        })}{" "}
                                        MT
                                      </p>
                                      {showStockBadge && (
                                        <p
                                          className={`mt-0.5 text-[11px] font-semibold ${
                                            stockInfo.tone === "out"
                                              ? "text-destructive"
                                              : stockInfo.tone === "low"
                                                ? "text-amber-700"
                                                : stockInfo.tone === "ok"
                                                  ? "text-emerald-700"
                                                  : "text-app-muted"
                                          }`}
                                        >
                                          {stockInfo.label}
                                        </p>
                                      )}
                                      {stockIssue && (
                                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                          <p className="text-[11px] font-medium text-destructive">
                                            {stockIssue.reason}
                                          </p>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateCartItemQuantity(product, stockIssue.maxQuantity)
                                            }
                                            className="rounded border border-destructive/40 bg-card px-1.5 py-0.5 text-[10px] font-semibold text-destructive hover:bg-destructive/10"
                                          >
                                            {stockIssue.maxQuantity > 0
                                              ? `Ajustar para ${stockIssue.maxQuantity}`
                                              : "Remover"}
                                          </button>
                                        </div>
                                      )}
                                      <div className="mt-2 flex items-center gap-2">
                                        <button
                                          onClick={() =>
                                            updateCartItemQuantity(product, quantity - 1)
                                          }
                                          className="size-7 rounded-lg border"
                                        >
                                          −
                                        </button>
                                        <span className="min-w-5 text-center text-sm font-semibold">
                                          {quantity}
                                        </span>
                                        <button
                                          disabled={!nextQtyCheck.allowed}
                                          title={
                                            !nextQtyCheck.allowed
                                              ? (nextQtyCheck.reason ?? "Limite de stock atingido")
                                              : `Aumentar ${product.name}`
                                          }
                                          onClick={() =>
                                            updateCartItemQuantity(product, quantity + 1)
                                          }
                                          className="size-7 rounded-lg border disabled:cursor-not-allowed disabled:opacity-40"
                                        >
                                          +
                                        </button>
                                      </div>
                                    </div>
                                    <button
                                      onClick={() =>
                                        setCart((c) => c.filter((i) => i.product.id !== product.id))
                                      }
                                      className="text-xs font-semibold text-destructive"
                                    >
                                      {t("Remover")}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                            {!cart.length && (
                              <p className="py-8 text-center text-sm text-app-muted">
                                {t(
                                  "O carrinho está vazio. Adicione produtos ao catálogo para continuar.",
                                )}
                              </p>
                            )}
                            {!cartStockValidation.ok && (
                              <div
                                role="alert"
                                className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
                              >
                                {cartStockValidation.issues.length === 1
                                  ? "Um produto no carrinho ultrapassa o stock disponível. Ajuste a quantidade ou remova-o antes de finalizar."
                                  : `${cartStockValidation.issues.length} produtos no carrinho ultrapassam o stock disponível. Ajuste as quantidades antes de finalizar.`}
                              </div>
                            )}
                            <div className="mt-4 flex justify-between border-t border-app-border pt-4 text-sm font-bold">
                              <span>Total</span>
                              <span>
                                {cart
                                  .reduce(
                                    (total, item) =>
                                      total + Number(item.product.price ?? 0) * item.quantity,
                                    0,
                                  )
                                  .toLocaleString("pt-MZ", {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}{" "}
                                MT
                              </span>
                            </div>
                            <div className="mt-4">
                              <p className="text-sm font-semibold text-app-text">Cliente</p>
                              <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-app-border bg-app-shell/60 px-3 py-3 text-sm font-semibold text-app-text">
                                <Store className="size-4 shrink-0 text-app-accent" />
                                <span className="min-w-0 truncate">
                                  {pendingOrderCompanyName.trim() ||
                                    companies.find((c) => c.id === companyId)?.name ||
                                    "—"}
                                </span>
                              </div>
                            </div>
                            <div className="mt-5 flex flex-col gap-2">
                              <button
                                onClick={() => setCartOpen(false)}
                                className="rounded-xl border px-4 py-3 text-sm font-semibold"
                              >
                                {t("Continuar a escolher produtos")}
                              </button>
                              <button
                                disabled={
                                  busy ||
                                  !cart.length ||
                                  !cartStockValidation.ok ||
                                  (!pendingOrderCompanyName.trim() &&
                                    !canStartOrder(companyId, companies))
                                }
                                onClick={() => void finalizeOrder()}
                                className="rounded-xl bg-app-accent px-5 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                              >
                                {busy ? "A guardar…" : "Finalizar Encomenda"}
                              </button>
                            </div>
                          </section>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {page === "routes" && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        {!isAdmin && (
                          <button
                            type="button"
                            onClick={() => navigatePage("home")}
                            className="app-secondary-button mb-2 min-h-8 px-3 py-1 text-xs"
                          >
                            <ArrowLeft className="size-3.5" />
                            Voltar ao menu principal
                          </button>
                        )}
                        <h2 className="text-2xl font-bold">Rotas</h2>
                        <p className="text-sm text-app-muted">
                          {isAdmin
                            ? "Planos de visita com ordem explícita de paragens (1..N)"
                            : "Consulte a próxima paragem, inicie a visita e registe o desfecho"}
                        </p>
                      </div>
                      {isAdmin && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => navigatePage("zones")}
                            className="app-secondary-button"
                          >
                            <MapPin className="size-4" />
                            Gerir zonas
                          </button>
                          <button
                            onClick={() => {
                              setShowRouteForm((value) => {
                                const next = !value;
                                if (next) {
                                  const existingForDay = routes.find((r) => r.route_date === routeDate);
                                  if (existingForDay) {
                                    setAssignedUser(existingForDay.assigned_user_id);
                                    setRouteName(existingForDay.notes ?? "");
                                    setRouteCompanyIds(
                                      routeVisits
                                        .filter((v) => v.route_id === existingForDay.id)
                                        .sort((a, b) => a.position - b.position)
                                        .map((v) => v.company_id),
                                    );
                                  }
                                }
                                return next;
                              });
                            }}
                            className="app-button"
                          >
                            <Plus className="size-4" />
                            {showRouteForm ? "Fechar formulário" : "Criar Rota"}
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="app-card p-4">
                      <label className="flex flex-wrap items-center gap-3 text-sm font-semibold">
                        <span>{t("Data da rota")}</span>
                        <input
                          type="date"
                          className="rounded-lg border border-app-border bg-card px-3 py-2 text-sm font-normal outline-none focus:border-app-accent"
                          value={routeDate}
                          onChange={(e) => setRouteDate(e.target.value)}
                        />
                      </label>
                    </div>
                    {isAdmin && showRouteForm && (() => {
                      const existingRouteForDate = routes.find((r) => r.route_date === routeDate) ?? null;
                      return (
                        <div className="app-card space-y-4 p-4 sm:p-5">
                          <div>
                            <h3 className="font-bold">
                              {existingRouteForDate
                                ? `Actualizar rota de ${routeDate}`
                                : t("Atribuir rota diária")}
                            </h3>
                            <p className="text-xs text-app-muted">
                              A zona é apenas um filtro de apoio. A ordem das paragens é definida explicitamente na lista à direita.
                            </p>
                          </div>
                          {existingRouteForDate && (
                            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                              Já existe uma rota atribuída para <strong>{routeDate}</strong>. Ao guardar, as paragens desta data serão actualizadas mantendo as visitas já concluídas.
                            </div>
                          )}
                          <div className="grid gap-3 md:grid-cols-2">
                            <label className="text-xs font-semibold text-app-text">
                              Nome do plano de visita (opcional)
                              <input
                                type="text"
                                className="app-input mt-1.5 py-2"
                                placeholder="Ex.: Baixa & Polana — Manhã"
                                value={routeName}
                                onChange={(e) => setRouteName(e.target.value)}
                              />
                            </label>
                            <label className="text-xs font-semibold text-app-text">
                              Vendedor responsável
                              <select
                                className="app-select mt-1.5 w-full py-2.5"
                                value={assignedUser}
                                onChange={(e) => setAssignedUser(e.target.value)}
                              >
                                <option value="">{t("Seleccionar responsável")}</option>
                                {users
                                  .filter(
                                    (u) =>
                                      u.active &&
                                      !u.isAdmin &&
                                      canBeAssignedToRoute(
                                        getEffectiveOperationalRole(u.id, u.isAdmin, roleMap),
                                      ),
                                  )
                                  .sort((a, b) => a.username.localeCompare(b.username, "pt-MZ"))
                                  .map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.username}
                                    </option>
                                  ))}
                              </select>
                            </label>
                          </div>
                          <RouteStopOrderEditor
                            clients={activeCompanies}
                            zones={zones.filter((zone) => zone.active)}
                            selectedClientIds={routeCompanyIds}
                            onChangeSelectedClientIds={setRouteCompanyIds}
                            zoneFilterId={routeZoneFilterId}
                            onChangeZoneFilterId={setRouteZoneFilterId}
                          />
                          <div className="flex flex-wrap justify-end gap-2 border-t border-app-border pt-4">
                            <button
                              type="button"
                              onClick={() => {
                                setShowRouteForm(false);
                                setRouteCompanyIds([]);
                                setRouteName("");
                              }}
                              className="app-secondary-button"
                            >
                              {t("Cancelar")}
                            </button>
                            <button
                              disabled={busy || !assignedUser || !routeCompanyIds.length}
                              onClick={() => void createRoute()}
                              className="app-button disabled:opacity-50"
                            >
                              {existingRouteForDate
                                ? `Actualizar rota (${routeCompanyIds.length})`
                                : `Publicar rota (${routeCompanyIds.length})`}
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                    {routes
                      .filter(
                        (r) =>
                          r.route_date === routeDate && (isAdmin || r.assigned_user_id === userId),
                      )
                      .map((route) => {
                        const stops = routeVisits
                          .filter((visit) => visit.route_id === route.id)
                          .sort((a, b) => a.position - b.position);
                        const closed = isRouteClosed(stops);
                        const nextStop = getNextPendingStop(stops);
                        const isEditingOrder = editingOrderRouteId === route.id;
                        const completedCount = stops.filter(
                          (stop) => toRouteStopStatus(stop.status, stop.notes) === "concluida",
                        ).length;

                        return (
                          <div key={route.id} className="app-card p-4 sm:p-5">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-base font-bold">
                                    {route.notes?.trim() || `Rota de ${route.route_date}`}
                                  </h3>
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${closed ? "bg-app-accent/15 text-success" : "bg-app-orange/15 text-warning-foreground"}`}
                                  >
                                    {closed ? "Rota encerrada" : "Em execução"}
                                  </span>
                                </div>
                                <p className="mt-1 text-xs text-app-muted tabular-nums">
                                  {route.route_date} · Responsável:{" "}
                                  {users.find((u) => u.id === route.assigned_user_id)?.username ??
                                    (route.assigned_user_id === userId
                                      ? username
                                      : "Utilizador atribuído")}{" "}
                                  · {completedCount}/{stops.length} concluídas
                                </p>
                              </div>
                              {isAdmin && stops.length > 1 && (
                                <div className="flex items-center gap-2">
                                  {isEditingOrder ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                          setEditingOrderRouteId(null);
                                          setEditingOrderStops([]);
                                        }}
                                        className="app-secondary-button min-h-9 px-3 text-xs"
                                      >
                                        {t("Cancelar")}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void saveEditedRouteOrder()}
                                        className="app-button min-h-9 px-3 text-xs"
                                      >
                                        Guardar ordem
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => startEditingRouteOrder(route.id)}
                                      className="app-secondary-button min-h-9 px-3 text-xs"
                                    >
                                      Editar ordem
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>

                            {isEditingOrder ? (
                              <div className="mt-4 space-y-2">
                                <p className="text-xs text-app-muted">
                                  Use Subir/Descer ou arraste para reordenar. Paragens já concluídas ficam bloqueadas.
                                </p>
                                <RouteStopOrderList
                                  stops={editingOrderStops}
                                  onChange={setEditingOrderStops}
                                  allowRemove={false}
                                />
                              </div>
                            ) : (
                              <div className="mt-4 space-y-2.5">
                                {stops.map((visit, index) => {
                                  const company = companies.find((c) => c.id === visit.company_id);
                                  const zone = company?.zone_id
                                    ? zones.find((z) => z.id === company.zone_id)
                                    : null;
                                  const stopStatus = toRouteStopStatus(visit.status, visit.notes);
                                  const { outcome, note } = parseVisitNoteOutcome(visit.notes);
                                  const isNext = !closed && nextStop?.id === visit.id;
                                  const hasOrder = orders.some(
                                    (order) =>
                                      order.route_visit_id === visit.id && order.status !== "draft",
                                  );

                                  return (
                                    <div
                                      key={visit.id}
                                      className={`relative flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                                        isNext
                                          ? "border-app-accent/60 bg-app-accent/[0.04]"
                                          : "border-app-border bg-card"
                                      }`}
                                    >
                                      {index < stops.length - 1 && (
                                        <span
                                          aria-hidden="true"
                                          className="pointer-events-none absolute -bottom-2.5 left-[1.7rem] h-2.5 w-px bg-slate-300 dark:bg-slate-600"
                                        />
                                      )}
                                      <div className="flex min-w-0 flex-1 items-start gap-3">
                                        <span
                                          className={`mt-0.5 inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md px-1.5 text-xs font-bold tabular-nums ${
                                            stopStatus === "concluida"
                                              ? "bg-emerald-600 text-white"
                                              : isNext
                                                ? "bg-app-accent text-app-active-foreground"
                                                : "bg-slate-900 text-white dark:bg-slate-700"
                                          }`}
                                        >
                                          {index + 1}
                                        </span>
                                        <div className="min-w-0">
                                          <div className="flex flex-wrap items-center gap-2">
                                            <p className="truncate font-semibold text-app-text">
                                              {company?.name ?? "Cliente"}
                                            </p>
                                            {isNext && (
                                              <StatusBadge label="Próxima paragem" tone="emerald" />
                                            )}
                                            <StatusBadge
                                              label={routeStopStatusLabel(stopStatus)}
                                              tone={
                                                stopStatus === "concluida"
                                                  ? "emerald"
                                                  : stopStatus === "em_curso"
                                                    ? "sky"
                                                    : stopStatus === "reagendada"
                                                      ? "amber"
                                                      : "slate"
                                              }
                                            />
                                          </div>
                                          <p className="mt-0.5 text-xs text-app-muted">
                                            {zone ? `${zone.area} / ${zone.name}` : "Sem zona"}
                                            {outcome ? ` · ${visitOutcomeLabel(outcome)}` : ""}
                                            {hasOrder ? " · Com encomenda" : ""}
                                          </p>
                                          {note ? (
                                            <p className="mt-1 truncate text-xs text-slate-500">
                                              Nota: {note}
                                            </p>
                                          ) : null}
                                        </div>
                                      </div>

                                      {stopStatus === "concluida" ? (
                                        <button
                                          type="button"
                                          onClick={() => void openRouteVisit(visit)}
                                          className="inline-flex items-center gap-1.5 rounded-lg bg-app-accent/10 px-3 py-2 text-xs font-semibold text-success transition hover:bg-app-accent/20"
                                        >
                                          <Check className="size-3.5" />
                                          Ver resumo
                                        </button>
                                      ) : stopStatus === "ignorada" || stopStatus === "reagendada" ? (
                                        <button
                                          type="button"
                                          onClick={() => void openRouteVisit(visit)}
                                          className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-muted/60 px-3 py-2 text-xs font-semibold text-app-muted transition hover:bg-muted"
                                        >
                                          {outcome ? visitOutcomeLabel(outcome) : "Encerrada"}
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => void openRouteVisit(visit)}
                                          className={
                                            isNext
                                              ? "app-button min-h-9 px-3.5 text-xs"
                                              : "app-secondary-button min-h-9 px-3.5 text-xs"
                                          }
                                        >
                                          {stopStatus === "em_curso"
                                            ? "Continuar visita"
                                            : "Iniciar visita"}
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    {!routes.some(
                      (r) =>
                        r.route_date === routeDate && (isAdmin || r.assigned_user_id === userId),
                    ) && <Empty text={t("Não existe uma rota atribuída para esta data.")} />}
                  </div>
                )}

                {page === "products" && isAdmin && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-2xl font-bold">Catálogo</h2>
                        <p className="text-sm text-app-muted">Explore nosso catálogo de produtos</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <RestoreProductImagesButton />
                        <button
                        onClick={() => {
                          if (editingProduct) {
                            cancelProductEdit();
                          } else {
                            setShowProductForm(true);
                          }
                        }}
                        className="rounded-xl bg-app-accent px-4 py-2.5 text-sm font-semibold text-primary-foreground"
                      >
                        + Criar Produto
                        </button>
                      </div>
                    </div>
                    {showProductForm && (
                      <div
                        className="fixed inset-0 z-[90] grid place-items-center bg-foreground/50 p-3"
                        onMouseDown={(e) => {
                          if (e.target === e.currentTarget) {
                            setShowProductForm(false);
                            cancelProductEdit();
                          }
                        }}
                      >
                        <form
                          ref={productFormRef}
                          onSubmit={addProduct}
                          role="dialog"
                          aria-modal="true"
                          aria-label={editingProduct ? "Editar produto" : "Adicionar novo produto"}
                          className="max-h-[90dvh] w-full max-w-5xl overflow-y-auto rounded-2xl border bg-card p-4 shadow-2xl"
                        >
                          <div className="mb-3 flex items-center justify-between">
                            <h3 className="text-lg font-bold">
                              {t(editingProduct ? "Editar produto" : "Adicionar novo produto")}
                            </h3>
                            <button
                              type="button"
                              aria-label="Fechar"
                              onClick={() => {
                                setShowProductForm(false);
                                cancelProductEdit();
                              }}
                              className="grid size-8 place-items-center rounded-lg text-app-muted transition hover:bg-muted"
                            >
                              <X className="size-4" />
                            </button>
                          </div>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            <input
                              required
                              className="min-w-0 rounded-lg border px-3 py-2 text-sm"
                              placeholder={t("Nome do produto")}
                              aria-label={t("Nome do produto")}
                              value={productForm.name}
                              onChange={(e) =>
                                setProductForm((p) => ({ ...p, name: e.target.value }))
                              }
                            />
                            <input
                              required
                              className="min-w-0 rounded-lg border px-3 py-2 text-sm"
                              placeholder={t("Código / Artigo")}
                              aria-label={t("Código / Artigo")}
                              value={productForm.code}
                              onChange={(e) =>
                                setProductForm((p) => ({ ...p, code: e.target.value }))
                              }
                            />
                            <select
                              required
                              className="min-w-0 rounded-lg border bg-card px-3 py-2 text-sm"
                              aria-label={t("Seleccionar categoria / tipo")}
                              value={productForm.category_id}
                              onChange={(e) =>
                                setProductForm((p) => ({ ...p, category_id: e.target.value }))
                              }
                            >
                              <option value="">{t("Seleccionar categoria / tipo")}</option>
                              {categories
                                .filter((category) => category.active)
                                .map((category) => (
                                  <option key={category.id} value={category.id}>
                                    {category.name}
                                  </option>
                                ))}
                            </select>
                            <select
                              required
                              className="min-w-0 rounded-lg border bg-card px-3 py-2 text-sm"
                              aria-label={t("Seleccionar marca")}
                              value={productForm.brand_id}
                              onChange={(e) =>
                                setProductForm((p) => ({ ...p, brand_id: e.target.value }))
                              }
                            >
                              <option value="">{t("Seleccionar marca")}</option>
                              {brands
                                .filter((b) => b.active)
                                .map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.name}
                                  </option>
                                ))}
                            </select>
                            <input
                              className="min-w-0 rounded-lg border px-3 py-2 text-sm"
                              placeholder={t("Unidade (ex.: UN)")}
                              value={productForm.unit}
                              onChange={(e) =>
                                setProductForm((p) => ({ ...p, unit: e.target.value }))
                              }
                            />
                            <label className="min-w-0 space-y-1 text-sm font-semibold">
                              <span>Preço (MT)</span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                className="app-input font-normal"
                                aria-label="Preço em meticais"
                                placeholder="Preço (MT)"
                                value={productForm.price}
                                onChange={(e) =>
                                  setProductForm((p) => ({ ...p, price: e.target.value }))
                                }
                              />
                            </label>
                            <input
                              className="min-w-0 rounded-lg border px-3 py-2.5 text-sm sm:col-span-2 xl:col-span-3"
                              placeholder={t("Descrição adicional")}
                              value={productForm.description}
                              onChange={(e) =>
                                setProductForm((p) => ({ ...p, description: e.target.value }))
                              }
                            />
                            <div className="flex min-w-0 items-center gap-3 rounded-lg border border-dashed px-3 py-2 sm:col-span-2 xl:col-span-3">
                              <div className="min-w-0 flex-1">
                                <label className="mb-1 block text-xs font-semibold text-app-muted">
                                  {t("Fotografia do produto (opcional)")}
                                </label>
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp,image/gif"
                                  className="block w-full min-w-0 text-xs file:mr-2 file:rounded-md file:border-0 file:bg-app-accent/10 file:px-2.5 file:py-1.5 file:text-xs file:font-semibold file:text-success"
                                  onChange={(e) => setProductImageFile(e.target.files?.[0] ?? null)}
                                />
                                <p className="mt-1 truncate text-[11px] text-app-muted">
                                  {productImageFile
                                    ? productImageFile.name
                                    : productForm.image_url
                                      ? "A fotografia actual será mantida se não escolher outra."
                                      : "Seleccione uma imagem (máximo 20 MB)."}
                                </p>
                              </div>
                              {(productImagePreview || productForm.image_url) && (
                                <img
                                  src={productImagePreview || productForm.image_url}
                                  alt="Pré-visualização do produto"
                                  className="h-14 w-14 shrink-0 rounded-md border bg-card object-contain p-1"
                                />
                              )}
                              {editingProduct && productForm.image_url && !productImageFile && (
                                <button
                                  type="button"
                                  onClick={() => void removeProductImage()}
                                  className="shrink-0 rounded-md border border-destructive/20 px-2 py-1.5 text-xs text-destructive"
                                >
                                  Eliminar
                                </button>
                              )}
                              {productImageFile && (
                                <button
                                  type="button"
                                  onClick={() => setProductImageFile(null)}
                                  className="shrink-0 rounded-md border px-2 py-1.5 text-xs"
                                >
                                  Limpar
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="mt-3 flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setShowProductForm(false);
                                cancelProductEdit();
                              }}
                              className="rounded-lg border px-3 py-2 text-sm"
                            >
                              {t("Cancelar")}
                            </button>
                            <button className="rounded-lg bg-app-accent px-4 py-2 text-sm font-semibold text-primary-foreground">
                              {editingProduct ? "Guardar alterações" : "Criar produto"}
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                    <div className="space-y-4">
                      <div className="app-card space-y-3 p-3 sm:p-4">
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-app-muted" />
                          <input
                            type="search"
                            aria-label="Pesquisar produtos"
                            placeholder={t("Pesquisar produto (nome, código ou referência)")}
                            value={catalogNameFilter}
                            onChange={(e) => setCatalogNameFilter(e.target.value)}
                            className="app-input rounded-xl bg-app-shell/60 py-2.5 pl-10 pr-10"
                          />
                          {catalogNameFilter && (
                            <button
                              type="button"
                              aria-label="Limpar pesquisa"
                              onClick={() => setCatalogNameFilter("")}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-app-muted transition hover:bg-muted hover:text-app-text"
                            >
                              <X className="size-4" />
                            </button>
                          )}
                        </div>
                        <HorizontalBrandStrip
                          brands={brands.filter(
                            (brand) =>
                              adminBrandFilter === brand.id ||
                              products.some((product) => product.brand_id === brand.id),
                          )}
                          selectedBrandId={adminBrandFilter}
                          onSelect={setAdminBrandFilter}
                          allLabel={t("Todos")}
                          ariaLabel="Filtrar produtos por marca"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-app-muted">
                          <strong className="font-semibold tabular-nums text-app-text">
                            {filteredAdminProducts.length}
                          </strong>{" "}
                          {t("produtos")}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="text-xs font-medium text-app-muted sm:text-sm">
                            {t("Categoria:")}
                          </label>
                          <select
                            aria-label="Filtrar produtos por categoria"
                            className="app-select"
                            value={adminCategoryFilter}
                            onChange={(e) => setAdminCategoryFilter(e.target.value)}
                          >
                            <option value="all">{t("Todas as categorias")}</option>
                            {categories
                              .filter(
                                (category) =>
                                  adminCategoryFilter === category.id ||
                                  products.some((product) => product.category_id === category.id),
                              )
                              .map((category) => (
                                <option key={category.id} value={category.id}>
                                  {category.name}
                                </option>
                              ))}
                          </select>
                          <label className="text-xs font-medium text-app-muted sm:text-sm">
                            {t("Ordenar por:")}
                          </label>
                          <select
                            aria-label={t("Ordenar por:")}
                            className="app-select"
                            value={adminProductSort}
                            onChange={(e) =>
                              setAdminProductSort(e.target.value === "code" ? "code" : "name")
                            }
                          >
                            <option value="name">{t("Nome")}</option>
                            <option value="code">{t("Código")}</option>
                          </select>
                          <div className="flex rounded-lg border border-app-border bg-card p-1">
                            <button
                              type="button"
                              aria-label={t("Vista em grelha")}
                              title={t("Grelha")}
                              onClick={() => setAdminProductView("grid")}
                              className={`rounded-md p-1.5 transition ${adminProductView === "grid" ? "bg-app-accent/15 text-success" : "text-app-muted hover:text-app-text"}`}
                            >
                              <LayoutGrid className="size-4" />
                            </button>
                            <button
                              type="button"
                              aria-label={t("Vista em lista")}
                              title={t("Lista")}
                              onClick={() => setAdminProductView("list")}
                              className={`rounded-md p-1.5 transition ${adminProductView === "list" ? "bg-app-accent/15 text-success" : "text-app-muted hover:text-app-text"}`}
                            >
                              <List className="size-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                      {adminProductView === "list" ? (
                        <div className="app-card overflow-hidden">
                          <div className="hidden grid-cols-[minmax(0,2fr)_minmax(90px,0.75fr)_minmax(110px,0.9fr)_minmax(105px,0.75fr)_auto] gap-3 border-b border-app-border bg-muted/40 px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-app-muted xl:grid">
                            <span>Produto</span>
                            <span>Marca</span>
                            <span>Categoria</span>
                            <span>Preço</span>
                            <span className="text-right">Acções</span>
                          </div>
                          <div className="divide-y divide-app-border">
                            {filteredAdminProducts.map((product) => (
                              <article
                                key={product.id}
                                className="grid grid-cols-1 items-center gap-3 px-3.5 py-3.5 transition-colors hover:bg-muted/30 sm:px-4 md:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,2fr)_minmax(90px,0.75fr)_minmax(110px,0.9fr)_minmax(105px,0.75fr)_auto] xl:gap-3"
                              >
                                <div className="flex min-w-0 items-center gap-3">
                                  <div className="product-photo grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-app-border/60 p-1.5">
                                    {product.image_url ? (
                                      <img
                                        loading="lazy"
                                        width={96}
                                        height={96}
                                        src={product.image_url}
                                        alt={product.name}
                                        className="h-full w-full object-contain"
                                      />
                                    ) : (
                                      <Package className="size-6 text-app-border" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <p
                                      className="truncate text-sm font-semibold text-app-text"
                                      title={product.name}
                                    >
                                      {product.name}
                                    </p>
                                    <p className="truncate text-xs text-app-muted">
                                      Código: {product.code}
                                    </p>
                                    <p
                                      className={`mt-0.5 text-[11px] font-medium ${product.active ? "text-success" : "text-app-muted"}`}
                                    >
                                      {product.active ? "Activo" : "Desactivado"}
                                    </p>
                                  </div>
                                </div>
                                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg bg-app-shell/55 p-2.5 md:col-span-2 md:grid-cols-3 xl:contents xl:bg-transparent xl:p-0">
                                  <div className="min-w-0 xl:block">
                                    <span className="text-[10px] font-semibold uppercase text-app-muted xl:hidden">
                                      Marca:{" "}
                                    </span>
                                    <span className="truncate text-xs text-app-text">
                                      {brands.find((brand) => brand.id === product.brand_id)
                                        ?.name ?? "—"}
                                    </span>
                                  </div>
                                  <div className="min-w-0 overflow-hidden xl:block">
                                    <span className="text-[10px] font-semibold uppercase text-app-muted xl:hidden">
                                      Categoria:{" "}
                                    </span>
                                    <span
                                      className="block min-w-0 truncate text-xs text-app-text"
                                      title={
                                        categories.find(
                                          (category) => category.id === product.category_id,
                                        )?.name ?? "—"
                                      }
                                    >
                                      {categories.find(
                                        (category) => category.id === product.category_id,
                                      )?.name ?? "—"}
                                    </span>
                                  </div>
                                    <div className="col-span-2 min-w-0 whitespace-nowrap md:col-span-1">
                                      <span className="text-[10px] font-semibold uppercase text-app-muted xl:hidden">
                                        Preço:{" "}
                                      </span>
                                      <span className="text-sm font-bold tabular-nums text-app-text">
                                        {formatCurrencyMT(product.price ?? 0)}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="flex min-w-0 items-center justify-end gap-3 border-t border-app-border pt-2.5 md:col-start-2 md:row-start-1 md:border-0 md:pt-0 xl:col-start-auto xl:row-start-auto">
                                    <label className="inline-flex items-center gap-2 text-xs text-app-muted">
                                      <Switch
                                        checked={product.active}
                                        aria-label={`${product.active ? "Desactivar" : "Activar"} ${product.name}`}
                                        onCheckedChange={() => void toggleProduct(product)}
                                      />
                                      <span className="hidden sm:inline">
                                        {product.active ? "Activo" : "Inactivo"}
                                      </span>
                                    </label>
                                    <DropdownMenu>
                                      <DropdownMenuTrigger asChild>
                                        <button
                                          type="button"
                                          aria-label={`Acções para ${product.name}`}
                                          className="app-icon-button"
                                        >
                                          <MoreHorizontal className="size-4" />
                                        </button>
                                      </DropdownMenuTrigger>
                                      <DropdownMenuContent align="end" className="w-44">
                                        <DropdownMenuItem onClick={() => startProductEdit(product)}>
                                          <Pencil className="mr-2 size-3.5 text-app-blue" />
                                          Editar
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          onClick={() => void deleteProduct(product)}
                                          className="text-destructive focus:text-destructive"
                                        >
                                          <Trash2 className="mr-2 size-3.5" />
                                          Eliminar
                                        </DropdownMenuItem>
                                      </DropdownMenuContent>
                                    </DropdownMenu>
                                  </div>
                                </article>
                              ))}
                              {!filteredAdminProducts.length && (
                                <div className="px-4 py-10 text-center text-sm text-app-muted">
                                  Nenhum produto encontrado.
                                </div>
                              )}
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                              {filteredAdminProducts.map((product) => (
                                <article
                                  key={product.id}
                                  className="app-card flex flex-col overflow-hidden transition hover:border-app-accent/55 hover:shadow-md"
                                >
                                  <div className="relative flex h-40 items-center justify-center overflow-hidden bg-slate-50 p-3 dark:bg-slate-800/60">
                                    {product.image_url ? (
                                      <img
                                        loading="lazy"
                                        width={400}
                                        height={400}
                                        src={product.image_url}
                                        alt={product.name}
                                        className="h-full w-full object-contain"
                                      />
                                    ) : (
                                      <Package className="size-10 text-slate-300" />
                                    )}
                                    <div className="absolute left-2.5 top-2.5">
                                      <StatusBadge
                                        label={product.active ? "Activo" : "Inactivo"}
                                        tone={product.active ? "emerald" : "slate"}
                                      />
                                    </div>
                                  </div>
                                  <div className="flex flex-1 flex-col gap-1 border-t border-app-border p-3.5">
                                    <p className="truncate text-[11px] font-semibold text-app-muted tabular-nums">
                                      {product.code}
                                    </p>
                                    <h3
                                      title={product.name}
                                      className="line-clamp-2 min-h-[2.25rem] text-sm font-semibold leading-[1.125rem] text-app-text"
                                    >
                                      {product.name}
                                    </h3>
                                    <p className="truncate text-xs text-app-muted">
                                      {brands.find((brand) => brand.id === product.brand_id)
                                        ?.name ?? "Sem marca"}{" "}
                                      ·{" "}
                                      {categories.find(
                                        (category) => category.id === product.category_id,
                                      )?.name ?? "Sem categoria"}
                                    </p>
                                    <p className="mt-1.5 text-sm font-bold tabular-nums text-app-text">
                                      {formatCurrencyMT(product.price ?? 0)}
                                    </p>
                                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-app-border pt-2.5">
                                      <label className="inline-flex items-center gap-2 text-xs text-app-muted">
                                        <Switch
                                          checked={product.active}
                                          aria-label={`${product.active ? "Desactivar" : "Activar"} ${product.name}`}
                                          onCheckedChange={() => void toggleProduct(product)}
                                        />
                                        <span>{product.active ? "Activo" : "Inactivo"}</span>
                                      </label>
                                      <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                          <button
                                            type="button"
                                            aria-label={`Acções para ${product.name}`}
                                            className="app-icon-button !size-8"
                                          >
                                            <MoreHorizontal className="size-4" />
                                          </button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="w-44">
                                          <DropdownMenuItem onClick={() => startProductEdit(product)}>
                                            <Pencil className="mr-2 size-3.5 text-app-blue" />
                                            Editar
                                          </DropdownMenuItem>
                                          <DropdownMenuSeparator />
                                          <DropdownMenuItem
                                            onClick={() => void deleteProduct(product)}
                                            className="text-destructive focus:text-destructive"
                                          >
                                            <Trash2 className="mr-2 size-3.5" />
                                            Eliminar
                                          </DropdownMenuItem>
                                        </DropdownMenuContent>
                                      </DropdownMenu>
                                    </div>
                                  </div>
                                </article>
                              ))}
                          </div>
                          {!filteredAdminProducts.length && (
                            <Empty text="Nenhum produto encontrado." />
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}

                {page === "categories" && isAdmin && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-2xl font-bold">Categorias</h2>
                        <p className="text-sm text-app-muted">
                          Todas as categorias disponíveis no catálogo.
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          setEditingCategory(null);
                          setNewCategory("");
                          setShowCategoryForm(true);
                        }}
                        className="rounded-lg bg-app-accent px-3 py-2 text-sm font-semibold text-primary-foreground"
                      >
                        + Criar categoria
                      </button>
                    </div>
                    <div className="app-card divide-y divide-app-border overflow-hidden">
                      {categories.map((category) => (
                        <div
                          key={category.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-muted/30"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-app-text">{category.name}</p>
                            <p className="text-xs text-app-muted tabular-nums">
                              {
                                products.filter((product) => product.category_id === category.id)
                                  .length
                              }{" "}
                              produtos associados · {category.active ? "Ativa" : "Inativa"}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              onClick={() => {
                                setEditingCategory(category);
                                setNewCategory(category.name);
                                setShowCategoryForm(true);
                              }}
                              className="app-secondary-button min-h-8 gap-1 px-2.5 text-xs"
                            >
                              <Pencil className="size-3.5 text-app-blue" />
                              <span>Editar</span>
                            </button>
                            <button
                              onClick={() => void deleteCategory(category)}
                              className="app-secondary-button min-h-8 gap-1 px-2.5 text-xs text-destructive"
                            >
                              <Trash2 className="size-3.5 text-destructive" />
                              <span>Eliminar</span>
                            </button>
                            <button
                              onClick={() => void toggleCategory(category)}
                              className="app-secondary-button min-h-8 gap-1 px-2.5 text-xs"
                            >
                              <span>{category.active ? "Desactivar" : "Activar"}</span>
                            </button>
                          </div>
                        </div>
                      ))}
                      {!categories.length && <Empty text="Ainda não existem categorias." />}
                    </div>
                    {showCategoryForm && (
                      <div
                        className="fixed inset-0 z-[90] grid place-items-center bg-foreground/50 p-4"
                        onMouseDown={(e) => {
                          if (e.target === e.currentTarget) {
                            setShowCategoryForm(false);
                            setEditingCategory(null);
                          }
                        }}
                      >
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void addCategory();
                            setShowCategoryForm(false);
                          }}
                          className="w-full max-w-lg rounded-2xl bg-card p-6 shadow-2xl"
                        >
                          <div className="flex items-center justify-between">
                            <h3 className="text-lg font-bold">
                              {editingCategory ? "Editar categoria" : "Criar categoria"}
                            </h3>
                            <button
                              type="button"
                              aria-label="Fechar"
                              onClick={() => {
                                setShowCategoryForm(false);
                                setEditingCategory(null);
                              }}
                              className="grid size-8 place-items-center rounded-lg text-app-muted transition hover:bg-muted"
                            >
                              <X className="size-4" />
                            </button>
                          </div>
                          <label className="mt-5 block text-sm font-medium">
                            Nome da categoria
                          </label>
                          <input
                            autoFocus
                            required
                            className="mt-1.5 w-full rounded-lg border px-3 py-2.5"
                            placeholder="Nome da categoria"
                            value={newCategory}
                            onChange={(e) => setNewCategory(e.target.value)}
                          />
                          <div className="mt-5 flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setShowCategoryForm(false);
                                setEditingCategory(null);
                              }}
                              className="rounded-lg border px-3 py-2 text-sm"
                            >
                              Cancelar
                            </button>
                            <button className="rounded-lg bg-app-accent px-3 py-2 text-sm font-semibold text-primary-foreground">
                              {editingCategory ? "Guardar alterações" : "Criar categoria"}
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                )}

                {page === "brands" && isAdmin && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-2xl font-bold">Marcas</h2>
                        <p className="text-sm text-app-muted">Gerencie as marcas do catálogo</p>
                      </div>
                      <button
                        onClick={() => {
                          setEditingBrand(null);
                          setNewBrand("");
                          setShowBrandForm(true);
                        }}
                        className="rounded-lg bg-app-accent px-3 py-2 text-sm font-semibold text-primary-foreground"
                      >
                        + Criar marca
                      </button>
                    </div>
                    <div className="app-card overflow-hidden">
                      <div className="hidden grid-cols-[minmax(0,2fr)_minmax(90px,0.75fr)_minmax(110px,0.8fr)_auto] gap-3 border-b border-app-border bg-muted/40 px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-app-muted xl:grid">
                        <span>Marca</span><span>Produtos</span><span>Estado</span><span className="text-right">Acções</span>
                      </div>
                      <div className="divide-y divide-app-border">
                        {brands.map((brand) => (
                          <article key={brand.id} className="grid grid-cols-1 items-center gap-3 px-3.5 py-3.5 transition-colors hover:bg-muted/30 sm:px-4 md:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,2fr)_minmax(90px,0.75fr)_minmax(110px,0.8fr)_auto] xl:gap-3">
                            <button
                              onClick={() => {
                                setAdminBrandFilter(brand.id);
                                setCatalogNameFilter("");
                                navigatePage("products");
                              }}
                              className="flex min-w-0 items-center gap-3 text-left"
                              title={`Ver produtos da marca ${brand.name}`}
                            >
                              <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-app-shell text-sm font-extrabold uppercase text-app-blue">{brand.name.slice(0,2)}</span>
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold text-app-text">{brand.name}</span>
                                <span className="block text-xs text-app-muted">Abrir produtos desta marca</span>
                              </span>
                            </button>
                            <div className="flex flex-wrap items-center gap-4 md:col-span-2 xl:contents">
                              <div><span className="text-[10px] font-semibold uppercase text-app-muted xl:hidden">Produtos: </span><span className="text-xs font-medium tabular-nums text-app-text">{products.filter((product) => product.brand_id === brand.id).length}</span></div>
                              <div><span className="text-[10px] font-semibold uppercase text-app-muted xl:hidden">Estado: </span><span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${brand.active ? "bg-app-accent/15 text-success" : "bg-muted text-app-muted"}`}>{brand.active ? "Activa" : "Desactivada"}</span></div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 border-t border-app-border pt-2.5 md:col-start-2 md:row-start-1 md:justify-end md:border-0 md:pt-0 xl:col-start-auto xl:row-start-auto">
                              <button
                                aria-label={`Editar ${brand.name}`}
                                onClick={() => { setEditingBrand(brand); setNewBrand(brand.name); setShowBrandForm(true); }}
                                className="app-secondary-button min-h-8 gap-1 px-2.5 text-xs"
                              ><Pencil className="size-3.5 text-app-blue"/><span>Editar</span></button>
                              <button
                                aria-label={`Eliminar ${brand.name}`}
                                onClick={() => void deleteBrand(brand)}
                                className="app-secondary-button min-h-8 gap-1 px-2.5 text-xs text-destructive"
                              ><Trash2 className="size-3.5 text-destructive"/><span>Eliminar</span></button>
                              <button
                                aria-label={`${brand.active ? "Desactivar" : "Activar"} ${brand.name}`}
                                onClick={() => void toggleBrand(brand)}
                                className="app-secondary-button min-h-8 gap-1 px-2.5 text-xs"
                              ><span>{brand.active ? "Desactivar" : "Activar"}</span></button>
                            </div>
                          </article>
                        ))}
                        {!brands.length && <div className="px-4 py-8 text-center text-sm text-app-muted">Ainda não existem marcas.</div>}
                      </div>
                    </div>
                    {showBrandForm && (
                      <div
                        className="fixed inset-0 z-[90] grid place-items-center bg-foreground/50 p-4"
                        onMouseDown={(e) => {
                          if (e.target === e.currentTarget) {
                            setShowBrandForm(false);
                            setEditingBrand(null);
                          }
                        }}
                      >
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void addBrand();
                            setShowBrandForm(false);
                          }}
                          className="w-full max-w-lg rounded-2xl bg-card p-6 shadow-2xl"
                        >
                          <div className="flex items-center justify-between">
                            <h3 className="text-lg font-bold">
                              {editingBrand ? "Editar marca" : "Criar marca"}
                            </h3>
                            <button
                              type="button"
                              aria-label="Fechar"
                              onClick={() => {
                                setShowBrandForm(false);
                                setEditingBrand(null);
                              }}
                              className="grid size-8 place-items-center rounded-lg text-app-muted transition hover:bg-muted"
                            >
                              <X className="size-4" />
                            </button>
                          </div>
                          <label className="mt-5 block text-sm font-medium">Nome da marca</label>
                          <input
                            autoFocus
                            required
                            className="mt-1.5 w-full rounded-lg border px-3 py-2.5"
                            placeholder="Nome da marca"
                            value={newBrand}
                            onChange={(e) => setNewBrand(e.target.value)}
                          />
                          <div className="mt-5 flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setShowBrandForm(false);
                                setEditingBrand(null);
                              }}
                              className="rounded-lg border px-3 py-2 text-sm"
                            >
                              Cancelar
                            </button>
                            <button className="rounded-lg bg-app-accent px-3 py-2 text-sm font-semibold text-primary-foreground">
                              {editingBrand ? "Guardar alterações" : "Criar marca"}
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                )}

                {page === "client" && selectedVisit && (() => {
                  const visitCompany = companies.find(
                    (company) => company.id === selectedVisit.company_id,
                  );
                  const visitOrders = orders.filter(
                    (order) => order.route_visit_id === selectedVisit.id && order.status !== "draft",
                  );
                  const companyVisitHistory = routeVisits.filter(
                    (visit) => visit.company_id === selectedVisit.company_id,
                  );
                  const savedNote = visitNote.trim() || selectedVisit.notes?.trim() || "";
                  const isCompleted = selectedVisit.status === "completed";
                  return (
                    <div className="mx-auto max-w-4xl space-y-5">
                      <div className="flex flex-wrap items-center gap-2">
                        {!isAdmin && (
                          <button
                            type="button"
                            onClick={() => navigatePage("home")}
                            className="app-secondary-button min-h-9 px-3 text-xs"
                          >
                            <ArrowLeft className="size-3.5" />
                            Voltar ao menu principal
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => navigatePage("routes")}
                          className="app-secondary-button min-h-9 px-3 text-xs"
                        >
                          <ArrowLeft className="size-3.5" />
                          Voltar às rotas
                        </button>
                      </div>
                      <section className="app-card p-5 sm:p-6">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="flex min-w-0 items-start gap-3.5">
                            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-app-accent/12 text-success">
                              <Store className="size-6" />
                            </span>
                            <div className="min-w-0">
                              <h2 className="text-xl font-bold tracking-tight text-app-text sm:text-2xl">
                                {visitCompany?.name ?? "Cliente"}
                              </h2>
                              <p className="mt-1 text-sm text-app-muted">
                                {visitCompany?.address ?? "Endereço não indicado"} ·{" "}
                                {visitCompany?.reference ?? "Sem referência"}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-app-muted tabular-nums">
                                <span
                                  className={`font-semibold ${isCompleted ? "text-success" : "text-warning-foreground"}`}
                                >
                                  {routeStatus(selectedVisit.status)}
                                </span>
                                {visitOrders.length > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-semibold text-app-text">
                                      {visitOrders.length}{" "}
                                      {visitOrders.length === 1
                                        ? "encomenda registada"
                                        : "encomendas registadas"}
                                    </span>
                                  </>
                                )}
                                {selectedVisit.completed_at && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                      Concluída às{" "}
                                      {new Date(selectedVisit.completed_at).toLocaleTimeString(
                                        "pt-MZ",
                                        {
                                          hour: "2-digit",
                                          minute: "2-digit",
                                        },
                                      )}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </section>
                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void updateRouteVisit(selectedVisit, "completed")}
                          className={`app-card-interactive group flex min-h-40 flex-col items-center justify-center gap-3 p-5 text-center disabled:opacity-60 ${
                            isCompleted ? "border-app-accent/60 bg-app-accent/5" : ""
                          }`}
                        >
                          <span
                            className={`grid size-13 place-items-center rounded-2xl transition-transform duration-200 group-hover:scale-105 ${
                              isCompleted
                                ? "bg-app-accent text-app-active-foreground"
                                : "bg-app-accent/15 text-success"
                            }`}
                          >
                            <Check className="size-6" strokeWidth={2.5} />
                          </span>
                          <div>
                            <span className="block text-base font-bold text-app-text">
                              Marcar como Visto
                            </span>
                            <span className="mt-1 block text-xs text-app-muted tabular-nums">
                              {selectedVisit.completed_at
                                ? `Finalizada às ${new Date(
                                    selectedVisit.completed_at,
                                  ).toLocaleTimeString("pt-MZ", {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}`
                                : "Finalizar visita ou paragem"}
                            </span>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowNotes((value) => !value)}
                          className={`app-card-interactive group flex min-h-40 flex-col items-center justify-center gap-3 p-5 text-center ${
                            showNotes ? "border-app-blue/60 bg-app-blue/5" : ""
                          }`}
                        >
                          <span className="grid size-13 place-items-center rounded-2xl bg-app-blue/10 text-app-blue transition-transform duration-200 group-hover:scale-105">
                            <Pencil className="size-6" />
                          </span>
                          <div>
                            <span className="block text-base font-bold text-app-text">
                              Anotações
                            </span>
                            <span className="mt-1 block text-xs text-app-muted">
                              {savedNote ? "Editar nota guardada" : "Adicionar nota"}
                            </span>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCart([]);
                            setCartOpen(false);
                            setPendingOrderCompanyName("");
                            setOrderClientSearch("");
                            setCompanyId(selectedVisit.company_id);
                            setActiveVisitId(selectedVisit.id);
                            setBrandMenu(null);
                            setCatalogExpanded(false);
                            setPage("orders");
                          }}
                          className="app-card-interactive group flex min-h-40 flex-col items-center justify-center gap-3 p-5 text-center"
                        >
                          <span className="grid size-13 place-items-center rounded-2xl bg-app-orange/15 text-warning-foreground transition-transform duration-200 group-hover:scale-105">
                            <ShoppingCart className="size-6" />
                          </span>
                          <div>
                            <span className="block text-base font-bold text-app-text">
                              Encomendas
                            </span>
                            <span className="mt-1 block text-xs text-app-muted">
                              {visitOrders.length > 0 ? "Fazer nova encomenda" : "Iniciar pedido"}
                            </span>
                          </div>
                        </button>
                      </div>
                      {showNotes && (
                        <section className="app-card p-5">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-base font-bold text-app-text">
                              Anotação da visita
                            </h3>
                            <button
                              type="button"
                              onClick={() => setShowNotes(false)}
                              className="text-xs font-medium text-app-muted hover:text-app-text"
                            >
                              Fechar
                            </button>
                          </div>
                          <textarea
                            id="visit-notes"
                            rows={4}
                            className="app-input mt-3"
                            placeholder="Registe observações sobre a visita ou encomenda (ex.: cliente ausente, detalhes de entrega)..."
                            value={visitNote}
                            onChange={(e) => setVisitNote(e.target.value)}
                          />
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void saveVisitNotes()}
                              className="app-button"
                            >
                              Guardar anotações
                            </button>
                          </div>
                        </section>
                      )}
                      {!showNotes && savedNote && (
                        <section className="app-card p-4 sm:p-5">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold text-app-text">Anotação registada</h3>
                            <button
                              type="button"
                              onClick={() => setShowNotes(true)}
                              className="text-xs font-semibold text-app-blue hover:underline"
                            >
                              Editar
                            </button>
                          </div>
                          <p className="mt-2 whitespace-pre-wrap text-sm text-app-muted">
                            {savedNote}
                          </p>
                        </section>
                      )}
                      <section className="app-card p-5">
                        <h3 className="flex items-center gap-2 text-sm font-bold text-app-text">
                          <Clock3 className="size-4 text-app-muted" />
                          Últimas visitas
                        </h3>
                        <div className="mt-3 divide-y divide-app-border">
                          {companyVisitHistory.map((visit) => (
                            <div
                              key={visit.id}
                              className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs first:pt-1 last:pb-0"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-app-muted tabular-nums">
                                  <span>
                                    {visit.completed_at || visit.started_at
                                      ? new Date(
                                          visit.completed_at ?? visit.started_at ?? "",
                                        ).toLocaleString("pt-MZ", {
                                          day: "2-digit",
                                          month: "2-digit",
                                          year: "numeric",
                                          hour: "2-digit",
                                          minute: "2-digit",
                                        })
                                      : "Visita planeada"}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={`font-semibold ${
                                      visit.status === "completed"
                                        ? "text-success"
                                        : visit.status === "in_progress"
                                          ? "text-warning-foreground"
                                          : "text-app-text"
                                    }`}
                                  >
                                    {routeStatus(visit.status)}
                                  </span>
                                </div>
                                {visit.notes?.trim() && (
                                  <p className="text-xs text-app-text">{visit.notes.trim()}</p>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => navigatePage("history")}
                                className="shrink-0 font-semibold text-app-blue hover:underline"
                              >
                                Ver histórico →
                              </button>
                            </div>
                          ))}
                          {!companyVisitHistory.length && (
                            <p className="py-2 text-xs text-app-muted">
                              Ainda não existem visitas registadas para este cliente.
                            </p>
                          )}
                        </div>
                      </section>
                    </div>
                  );
                })()}

                {page === "zones" &&
                  isAdmin &&
                  (() => {
                    const areaZones = activeZoneArea
                      ? zones.filter((zone) => zone.area === activeZoneArea)
                      : [];
                    const activeSubzone = activeSubzoneId
                      ? areaZones.find((zone) => zone.id === activeSubzoneId) ?? null
                      : null;
                    const subzoneCompanies = activeSubzone
                      ? companies.filter((company) => company.zone_id === activeSubzone.id)
                      : [];
                    const normalizedClientQuery = subzoneClientSearch
                      .trim()
                      .toLocaleLowerCase("pt-MZ");
                    const filteredSubzoneCompanies = normalizedClientQuery
                      ? subzoneCompanies.filter((company) =>
                          `${company.name} ${company.short_name ?? ""} ${company.address ?? ""} ${company.reference ?? ""}`
                            .toLocaleLowerCase("pt-MZ")
                            .includes(normalizedClientQuery),
                        )
                      : subzoneCompanies;

                    return (
                      <div className="space-y-5">
                        {!activeZoneArea ? (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <h2 className="text-2xl font-bold">Zonas</h2>
                                <p className="text-sm text-app-muted">
                                  Seleccione uma zona para abrir a lista de subzonas e clientes.
                                </p>
                              </div>
                              <button
                                onClick={() => {
                                  setEditingZone(null);
                                  setNewZoneArea("");
                                  setNewZoneName("");
                                  setCreatingMainZone(zones.length === 0);
                                  setShowZoneForm(true);
                                }}
                                className="app-button"
                              >
                                <Plus className="size-4" />
                                Criar zona
                              </button>
                            </div>
                            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                              {areaNames.map((area) => {
                                const zonesInArea = zones.filter((zone) => zone.area === area);
                                const clientsInArea = zonesInArea.reduce(
                                  (sum, zone) =>
                                    sum +
                                    companies.filter((company) => company.zone_id === zone.id)
                                      .length,
                                  0,
                                );
                                return (
                                  <button
                                    key={area}
                                    type="button"
                                    onClick={() => {
                                      setActiveZoneArea(area);
                                      setActiveSubzoneId(null);
                                      setSubzoneClientSearch("");
                                    }}
                                    className="app-card-interactive flex w-full items-center justify-between gap-3 p-4 text-left sm:p-5"
                                  >
                                    <div className="flex min-w-0 items-center gap-3.5">
                                      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-app-accent/12 text-success">
                                        <MapPin className="size-5" />
                                      </span>
                                      <div className="min-w-0">
                                        <h3 className="truncate text-base font-bold text-app-text">
                                          {area}
                                        </h3>
                                        <p className="mt-1 text-xs text-app-muted tabular-nums">
                                          {pluralizePt(zonesInArea.length, "subzona", "subzonas")} ·{" "}
                                          {pluralizePt(clientsInArea, "cliente", "clientes")}
                                        </p>
                                      </div>
                                    </div>
                                    <ChevronRight className="size-5 shrink-0 text-app-muted" />
                                  </button>
                                );
                              })}
                            </div>
                            {!areaNames.length && <Empty text="Ainda não existem zonas." />}
                          </>
                        ) : !activeSubzone ? (
                          <>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-app-muted">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveZoneArea(null);
                                  setActiveSubzoneId(null);
                                  setSubzoneClientSearch("");
                                }}
                                className="inline-flex items-center gap-1.5 font-semibold text-app-text transition hover:text-app-accent"
                              >
                                <ArrowLeft className="size-4" />
                                Voltar às zonas
                              </button>
                              <span aria-hidden="true">/</span>
                              <span className="font-semibold text-app-text">{activeZoneArea}</span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <h2 className="text-2xl font-bold text-app-text">
                                  {activeZoneArea}
                                </h2>
                                <p className="text-sm text-app-muted tabular-nums">
                                  {pluralizePt(areaZones.length, "subzona", "subzonas")} ·{" "}
                                  {pluralizePt(
                                    areaZones.reduce(
                                      (sum, zone) =>
                                        sum +
                                        companies.filter((company) => company.zone_id === zone.id)
                                          .length,
                                      0,
                                    ),
                                    "cliente",
                                    "clientes",
                                  )}
                                </p>
                              </div>
                              <button
                                onClick={() => {
                                  setEditingZone(null);
                                  setNewZoneArea(activeZoneArea);
                                  setNewZoneName("");
                                  setCreatingMainZone(false);
                                  setShowZoneForm(true);
                                }}
                                className="app-button"
                              >
                                <Plus className="size-4" />
                                Criar subzona
                              </button>
                            </div>
                            <div className="app-card divide-y divide-app-border overflow-hidden">
                              {areaZones.map((zone) => {
                                const zoneCompanies = companies.filter(
                                  (company) => company.zone_id === zone.id,
                                );
                                return (
                                  <article
                                    key={zone.id}
                                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-muted/30"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveSubzoneId(zone.id);
                                        setSubzoneClientSearch("");
                                      }}
                                      className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                                    >
                                      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-app-shell text-app-blue">
                                        <MapPin className="size-4" />
                                      </span>
                                      <span className="min-w-0">
                                        <span className="block truncate text-sm font-semibold text-app-text">
                                          {zone.name}
                                        </span>
                                          <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-app-muted tabular-nums">
                                            <span>
                                              {pluralizePt(zoneCompanies.length, "cliente", "clientes")}
                                            </span>
                                            <span>·</span>
                                            <StatusBadge
                                              label={zone.active ? "Activa" : "Inactiva"}
                                              tone={zone.active ? "emerald" : "slate"}
                                            />
                                          </span>
                                        </span>
                                      </button>
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setActiveSubzoneId(zone.id);
                                            setSubzoneClientSearch("");
                                          }}
                                          className="app-secondary-button min-h-8 gap-1.5 px-3 py-1 text-xs text-success"
                                        >
                                          <Eye className="size-3.5" />
                                          <span>Ver clientes</span>
                                        </button>
                                        <DropdownMenu>
                                          <DropdownMenuTrigger asChild>
                                            <button
                                              type="button"
                                              aria-label={`Acções para ${zone.name}`}
                                              className="app-icon-button !size-8"
                                            >
                                              <MoreHorizontal className="size-4" />
                                            </button>
                                          </DropdownMenuTrigger>
                                          <DropdownMenuContent align="end" className="w-44">
                                            <DropdownMenuItem
                                              onClick={() => {
                                                setEditingZone(zone);
                                                setNewZoneArea(zone.area);
                                                setNewZoneName(zone.name);
                                                setCreatingMainZone(false);
                                                setShowZoneForm(true);
                                              }}
                                            >
                                              <Pencil className="mr-2 size-3.5 text-app-blue" />
                                              Editar
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onClick={() => void toggleZone(zone)}>
                                              {zone.active ? "Desactivar" : "Activar"}
                                            </DropdownMenuItem>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuItem
                                              onClick={() => void deleteZone(zone)}
                                              className="text-destructive focus:text-destructive"
                                            >
                                              <Trash2 className="mr-2 size-3.5" />
                                              Eliminar
                                            </DropdownMenuItem>
                                          </DropdownMenuContent>
                                        </DropdownMenu>
                                      </div>
                                    </article>
                                );
                              })}
                            </div>
                            {!areaZones.length && (
                              <Empty text="Ainda não existem subzonas nesta zona." />
                            )}
                          </>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-app-muted">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveSubzoneId(null);
                                  setSubzoneClientSearch("");
                                }}
                                className="inline-flex items-center gap-1.5 font-semibold text-app-text transition hover:text-app-accent"
                              >
                                <ArrowLeft className="size-4" />
                                Voltar a {activeZoneArea}
                              </button>
                              <span aria-hidden="true">/</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveZoneArea(null);
                                  setActiveSubzoneId(null);
                                  setSubzoneClientSearch("");
                                }}
                                className="transition hover:text-app-text"
                              >
                                Zonas
                              </button>
                              <span aria-hidden="true">/</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveSubzoneId(null);
                                  setSubzoneClientSearch("");
                                }}
                                className="transition hover:text-app-text"
                              >
                                {activeZoneArea}
                              </button>
                              <span aria-hidden="true">/</span>
                              <span className="font-semibold text-app-text">
                                {activeSubzone.name}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <div className="flex flex-wrap items-center gap-2.5">
                                  <h2 className="text-2xl font-bold text-app-text">
                                    {activeSubzone.name}
                                  </h2>
                                  <span
                                    className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${activeSubzone.active ? "bg-app-accent/15 text-success" : "bg-muted text-app-muted"}`}
                                  >
                                    {activeSubzone.active ? "Activa" : "Inactiva"}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-sm text-app-muted tabular-nums">
                                  {activeZoneArea} · {subzoneCompanies.length} clientes nesta subzona
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingZone(activeSubzone);
                                    setNewZoneArea(activeSubzone.area);
                                    setNewZoneName(activeSubzone.name);
                                    setCreatingMainZone(false);
                                    setShowZoneForm(true);
                                  }}
                                  className="app-secondary-button min-h-9 gap-1.5 px-3 text-xs text-app-blue"
                                >
                                  <Pencil className="size-3.5" />
                                  <span>Editar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void toggleZone(activeSubzone)}
                                  className="app-secondary-button min-h-9 px-3 text-xs"
                                >
                                  {activeSubzone.active ? "Desactivar" : "Activar"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void deleteZone(activeSubzone)}
                                  className="app-secondary-button min-h-9 gap-1.5 px-3 text-xs text-destructive"
                                >
                                  <Trash2 className="size-3.5" />
                                  <span>Eliminar</span>
                                </button>
                              </div>
                            </div>
                            {subzoneCompanies.length > 0 && (
                              <div className="app-card p-3 sm:p-4">
                                <div className="relative">
                                  <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-app-muted" />
                                  <input
                                    type="search"
                                    aria-label="Pesquisar clientes nesta subzona"
                                    placeholder="Pesquisar cliente nesta subzona…"
                                    value={subzoneClientSearch}
                                    onChange={(e) => setSubzoneClientSearch(e.target.value)}
                                    className="app-input rounded-xl bg-app-shell/60 py-2.5 pl-10 pr-10"
                                  />
                                  {subzoneClientSearch && (
                                    <button
                                      type="button"
                                      aria-label="Limpar pesquisa"
                                      onClick={() => setSubzoneClientSearch("")}
                                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-app-muted transition hover:bg-muted hover:text-app-text"
                                    >
                                      <X className="size-4" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                            {filteredSubzoneCompanies.length > 0 ? (
                              <div className="app-card divide-y divide-app-border overflow-hidden">
                                {filteredSubzoneCompanies.map((company) => (
                                  <article
                                    key={company.id}
                                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-muted/30"
                                  >
                                    <div className="flex min-w-0 items-start gap-3">
                                      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-app-shell text-app-muted">
                                        <Store className="size-4" />
                                      </span>
                                      <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold text-app-text">
                                          {company.short_name || company.name}
                                        </p>
                                        {company.short_name &&
                                          company.short_name !== company.name && (
                                            <p className="truncate text-xs text-app-muted">
                                              {company.name}
                                            </p>
                                          )}
                                        <p className="mt-0.5 truncate text-xs text-app-muted">
                                          {[
                                            company.address || "Endereço não indicado",
                                            company.reference ? `Ref.: ${company.reference}` : null,
                                          ]
                                            .filter(Boolean)
                                            .join(" · ")}
                                        </p>
                                      </div>
                                    </div>
                                    <StatusBadge
                                      label={company.active ? "Activo" : "Inactivo"}
                                      tone={company.active ? "emerald" : "slate"}
                                      className="shrink-0"
                                    />
                                  </article>
                                ))}
                              </div>
                            ) : (
                              <Empty
                                text={
                                  subzoneCompanies.length
                                    ? "Nenhum cliente encontrado nesta subzona."
                                    : "Ainda não existem clientes nesta subzona."
                                }
                              />
                            )}
                          </>
                        )}
                        {showZoneForm && (
                      <div
                        className="fixed inset-0 z-[90] grid place-items-center bg-foreground/50 p-4"
                        onMouseDown={(e) => {
                          if (e.target === e.currentTarget) {
                            setShowZoneForm(false);
                            setEditingZone(null);
                          }
                        }}
                      >
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const saved = await createZone();
                            if (saved) setShowZoneForm(false);
                          }}
                          className="w-full max-w-lg rounded-2xl bg-card p-6 shadow-2xl"
                        >
                          <div className="flex items-center justify-between">
                            <h3 className="text-lg font-bold">
                              {editingZone ? "Editar subzona" : "Criar subzona"}
                            </h3>
                            <button
                              type="button"
                              aria-label="Fechar"
                              onClick={() => {
                                setShowZoneForm(false);
                                setEditingZone(null);
                              }}
                              className="grid size-8 place-items-center rounded-lg text-app-muted transition hover:bg-muted"
                            >
                              <X className="size-4" />
                            </button>
                          </div>
                          <div className="mt-5 grid gap-3">
                            <label className="text-sm font-medium">
                              Zona principal
                              {!creatingMainZone ? (
                                <select
                                  required
                                  className="mt-1.5 w-full rounded-lg border bg-card px-3 py-2.5 font-normal"
                                  value={newZoneArea}
                                  onChange={(e) => {
                                    if (e.target.value === "__new_main_zone__") {
                                      setNewZoneArea("");
                                      setCreatingMainZone(true);
                                    } else {
                                      setNewZoneArea(e.target.value);
                                    }
                                  }}
                                >
                                  <option value="">Seleccione a zona principal</option>
                                  {[...new Set(zones.map((zone) => zone.area))].map((area) => (
                                    <option key={area} value={area}>{area}</option>
                                  ))}
                                  <option value="__new_main_zone__">+ Criar nova zona principal</option>
                                </select>
                              ) : (
                                <div className="mt-1.5 space-y-2">
                                  <input
                                    required
                                    autoFocus
                                    className="w-full rounded-lg border px-3 py-2.5 font-normal"
                                    placeholder="Nome da nova zona principal"
                                    value={newZoneArea}
                                    onChange={(e) => setNewZoneArea(e.target.value)}
                                  />
                                  {zones.length > 0 && (
                                    <button type="button" onClick={() => { setCreatingMainZone(false); setNewZoneArea(""); }} className="text-xs font-medium text-app-accent">
                                      Escolher uma zona existente
                                    </button>
                                  )}
                                </div>
                              )}
                              <p className="mt-1 text-xs text-app-muted">A subzona será criada dentro da zona principal seleccionada. Uma zona pode ter várias subzonas.</p>
                            </label>
                            <label className="text-sm font-medium">
                              Subzona
                              <input
                                required
                                className="mt-1.5 w-full rounded-lg border px-3 py-2.5 font-normal"
                                placeholder="Ex.: Zona A"
                                value={newZoneName}
                                onChange={(e) => setNewZoneName(e.target.value)}
                              />
                            </label>
                          </div>
                          <div className="mt-5 flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setShowZoneForm(false);
                                setEditingZone(null);
                              }}
                              className="rounded-lg border px-3 py-2 text-sm"
                            >
                              Cancelar
                            </button>
                            <button
                              type="submit"
                              disabled={busy}
                              className="rounded-lg bg-app-accent px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
                            >
                              {editingZone ? "Guardar alterações" : "Criar subzona"}
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                      </div>
                    );
                  })()}

                {page === "companies" && isAdmin && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-2xl font-bold text-app-text">Clientes</h2>
                        <p className="text-sm text-app-muted tabular-nums">
                          Gerencie os seus clientes · {companies.length}{" "}
                          {companies.length === 1 ? "cliente" : "clientes"}
                        </p>
                      </div>
                      <button
                        onClick={() => setShowCompanyForm((value) => !value)}
                        className="app-button min-h-9 px-3.5 py-2 text-xs sm:text-sm"
                      >
                        <Plus className="size-4" /> Criar Cliente
                      </button>
                    </div>
                    {showCompanyForm && (
                      <div
                        className="fixed inset-0 z-[90] grid place-items-center overflow-y-auto bg-foreground/50 p-4"
                        onMouseDown={(e) => {
                          if (e.target === e.currentTarget) setShowCompanyForm(false);
                        }}
                      >
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void addCompany();
                            setShowCompanyForm(false);
                          }}
                          className="max-h-[90vh] w-full max-w-4xl overflow-y-auto grid gap-3 rounded-xl border border-app-border bg-card p-4 shadow-2xl sm:grid-cols-2 lg:grid-cols-3"
                        >
                          <input
                            required
                            className="rounded-lg border border-app-border px-3 py-2.5 text-sm"
                            placeholder="Nome completo"
                            value={newCompany}
                            onChange={(e) => setNewCompany(e.target.value)}
                          />
                          <input
                            className="rounded-lg border border-app-border px-3 py-2.5 text-sm"
                            placeholder="Nome curto"
                            value={newCompanyShortName}
                            onChange={(e) => setNewCompanyShortName(e.target.value)}
                          />
                          <input
                            className="rounded-lg border border-app-border px-3 py-2.5 text-sm"
                            placeholder="Endereço"
                            value={newCompanyAddress}
                            onChange={(e) => setNewCompanyAddress(e.target.value)}
                          />
                          <input
                            className="rounded-lg border border-app-border px-3 py-2.5 text-sm"
                            placeholder="Referência"
                            value={newCompanyReference}
                            onChange={(e) => setNewCompanyReference(e.target.value)}
                          />
                          <select
                            className="rounded-lg border border-app-border bg-card px-3 py-2.5 text-sm"
                            value={newCompanyZone}
                            onChange={(e) => setNewCompanyZone(e.target.value)}
                          >
                            <option value="">Sem zona atribuída</option>
                            {zones.map((zone) => (
                              <option key={zone.id} value={zone.id}>
                                {zone.area} · {zone.name}
                              </option>
                            ))}
                          </select>
                          <div className="flex gap-2">
                            <button
                              type="submit"
                              className="rounded-lg bg-app-accent px-4 py-2.5 text-sm font-semibold text-primary-foreground"
                            >
                              Guardar Cliente
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowCompanyForm(false)}
                              className="rounded-lg border px-4 py-2.5 text-sm"
                            >
                              Cancelar
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                    {editingCompany && (
                      <div
                        className="fixed inset-0 z-[90] grid place-items-center overflow-y-auto bg-foreground/50 p-4"
                        onMouseDown={(e) => {
                          if (e.target === e.currentTarget) setEditingCompany(null);
                        }}
                      >
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void saveCompanyEdit();
                          }}
                          className="max-h-[90vh] w-full max-w-4xl overflow-y-auto grid gap-3 rounded-xl border border-app-blue/20 bg-card p-4 shadow-2xl sm:grid-cols-2 lg:grid-cols-3"
                        >
                          <input
                            required
                            className="rounded-lg border border-app-border px-3 py-2.5 text-sm"
                            placeholder="Nome completo"
                            value={editedCompanyName}
                            onChange={(e) => setEditedCompanyName(e.target.value)}
                          />
                          <input
                            className="rounded-lg border border-app-border px-3 py-2.5 text-sm"
                            placeholder="Nome curto"
                            value={editedCompanyShortName}
                            onChange={(e) => setEditedCompanyShortName(e.target.value)}
                          />
                          <input
                            className="rounded-lg border border-app-border px-3 py-2.5 text-sm"
                            placeholder="Endereço"
                            value={editedCompanyAddress}
                            onChange={(e) => setEditedCompanyAddress(e.target.value)}
                          />
                          <input
                            className="rounded-lg border border-app-border px-3 py-2.5 text-sm"
                            placeholder="Referência"
                            value={editedCompanyReference}
                            onChange={(e) => setEditedCompanyReference(e.target.value)}
                          />
                          <select
                            className="app-select w-full py-2.5"
                            value={editedCompanyZone}
                            onChange={(e) => setEditedCompanyZone(e.target.value)}
                          >
                            <option value="">Sem zona atribuída</option>
                            {zones.map((zone) => (
                              <option key={zone.id} value={zone.id}>
                                {zone.area} · {zone.name}
                              </option>
                            ))}
                          </select>
                          <div className="flex gap-2">
                            <button
                              type="submit"
                              className="rounded-lg bg-app-accent px-4 py-2.5 text-sm font-semibold text-primary-foreground"
                            >
                              Guardar alterações
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCompany(null)}
                              className="rounded-lg border px-4 py-2.5 text-sm"
                            >
                              Cancelar
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                    <div className="app-card overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
                          <thead className="app-table-head">
                            <tr>
                              <th className="px-4 py-3">Nome Completo</th>
                              <th className="px-4 py-3">Nome Curto</th>
                              <th className="px-4 py-3">Endereço</th>
                              <th className="px-4 py-3">Referência</th>
                              <th className="px-4 py-3">Estado</th>
                              <th className="px-4 py-3 text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-app-border">
                            {companies.map((company) => (
                              <tr key={company.id} className="app-table-row">
                                <td className="px-4 py-3">
                                  <button
                                    type="button"
                                    onClick={() => setHistoryCompany(company)}
                                    className="app-table-link"
                                  >
                                    {company.name}
                                  </button>
                                </td>
                                <td className="px-4 py-3 text-app-text">
                                  {company.short_name || "—"}
                                </td>
                                <td className="px-4 py-3 text-app-muted">
                                  {company.address || "—"}
                                </td>
                                <td className="px-4 py-3 text-app-muted tabular-nums">
                                  {company.reference || "—"}
                                </td>
                                <td className="px-4 py-3">
                                  <StatusBadge
                                    label={company.active ? "Activo" : "Inactivo"}
                                    tone={company.active ? "emerald" : "slate"}
                                  />
                                </td>
                                <td className="px-4 py-2.5">
                                  <div className="flex items-center justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setHistoryCompany(company)}
                                      title={`Histórico comercial de ${company.name}`}
                                      aria-label={`Histórico de ${company.name}`}
                                      className="app-icon-button"
                                    >
                                      <History className="size-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void toggleCompany(company)}
                                      className="app-secondary-button min-h-8 px-3 py-1 text-xs"
                                    >
                                      {company.active ? "Desativar" : "Ativar"}
                                    </button>
                                    <button
                                      aria-label={`Editar ${company.name}`}
                                      title="Editar"
                                      onClick={() => {
                                        setEditingCompany(company);
                                        setEditedCompanyName(company.name);
                                        setEditedCompanyShortName(company.short_name ?? "");
                                        setEditedCompanyAddress(company.address ?? "");
                                        setEditedCompanyReference(company.reference ?? "");
                                        setEditedCompanyZone(company.zone_id ?? "");
                                      }}
                                      className="app-icon-button text-app-blue hover:bg-app-blue/5"
                                    >
                                      <Pencil className="size-4" />
                                    </button>
                                    <button
                                      aria-label={`Eliminar ${company.name}`}
                                      title="Eliminar"
                                      disabled={busy}
                                      onClick={() => void deleteCompany(company)}
                                      className="app-icon-button text-destructive hover:bg-destructive/5 disabled:opacity-50"
                                    >
                                      <Trash2 className="size-4" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                            {!companies.length && (
                              <tr>
                                <td
                                  colSpan={6}
                                  className="px-4 py-10 text-center text-sm text-app-muted"
                                >
                                  Ainda não existem clientes registados.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {page === "users" && isAdmin && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-2xl font-bold tracking-tight text-app-text">
                          {t("Utilizadores e Permissões")}
                        </h2>
                        <p className="mt-0.5 text-sm text-app-muted">
                          Contas e perfis operacionais validados na interface e no servidor.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowRoleGuide((value) => !value)}
                          className="app-secondary-button min-h-10 gap-1.5 px-3.5 text-sm"
                        >
                          <ShieldCheck className="size-4" />
                          {showRoleGuide ? "Ocultar guia de perfis" : "Responsabilidades por perfil"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUser(null);
                            setNewUsername("");
                            setNewPassword("");
                            setNewUserAdmin(false);
                            setNewUserOperationalRole("vendedor");
                            setShowUserForm(true);
                          }}
                          className="app-button min-h-10 gap-1.5 px-4 text-sm"
                        >
                          <Plus className="size-4" />
                          Criar utilizador
                        </button>
                      </div>
                    </div>
                    {showRoleGuide && (
                      <div className="grid gap-3 md:grid-cols-3">
                        {ROLE_RESPONSIBILITIES.map((roleDef) => (
                          <div
                            key={roleDef.role}
                            className="app-card flex flex-col gap-2 p-4"
                          >
                            <div className="flex items-center gap-2">
                              <ShieldCheck className="size-4 shrink-0 text-success" />
                              <h3 className="text-xs font-bold text-app-text">{roleDef.title}</h3>
                            </div>
                            <ul className="space-y-1 text-xs leading-relaxed text-app-muted">
                              {roleDef.items.map((item) => (
                                <li key={item}>· {item}</li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="app-card overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[660px] border-collapse text-left text-[13px]">
                          <thead className="app-table-head">
                            <tr>
                              <th className="px-4 py-3">Utilizador</th>
                              <th className="px-4 py-3">Perfil</th>
                              <th className="px-4 py-3">Estado</th>
                              <th className="px-4 py-3">Alterar perfil</th>
                              <th className="px-4 py-3 text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-app-border">
                            {users.map((u) => (
                              <tr key={u.id} className="app-table-row">
                                <td className="px-4 py-3 font-semibold text-app-text">
                                  {u.username}
                                </td>
                                <td className="px-4 py-3 text-app-muted">
                                  {u.isAdmin
                                    ? "Administrador"
                                    : operationalRoleLabel(
                                        getEffectiveOperationalRole(u.id, false, roleMap),
                                      )}
                                </td>
                                <td className="px-4 py-3">
                                  <StatusBadge
                                    label={t(u.active ? "Activo" : "Desactivado")}
                                    tone={u.active ? "emerald" : "slate"}
                                  />
                                </td>
                                <td className="px-4 py-3">
                                  {!u.isAdmin ? (
                                    <select
                                      aria-label={`Perfil operacional de ${u.username}`}
                                      className="app-select min-h-8 py-1 text-xs"
                                      disabled={busy}
                                      value={getEffectiveOperationalRole(u.id, false, roleMap)}
                                      onChange={(e) =>
                                        void handleChangeUserOperationalRole(
                                          u,
                                          e.target.value as OperationalRole,
                                        )
                                      }
                                    >
                                      <option value="vendedor">Vendedor</option>
                                      <option value="armazem_responsavel">Armazenista</option>
                                    </select>
                                  ) : (
                                    <span className="text-xs text-app-muted">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center justify-end gap-2">
                                    <button
                                      onClick={() => {
                                        setEditingUser(u);
                                        setNewUserOperationalRole(
                                          getEffectiveOperationalRole(u.id, u.isAdmin, roleMap),
                                        );
                                        setShowUserForm(true);
                                      }}
                                      className="app-secondary-button min-h-8 gap-1.5 px-3 py-1 text-xs"
                                    >
                                      <Pencil className="size-3.5 text-app-blue" />
                                      <span>{t("Editar")}</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={u.id === userId}
                                      onClick={() =>
                                        setConfirmation({
                                          message: "Tem a certeza de que pretende eliminar o utilizador " + u.username + "? Esta acção não pode ser desfeita.",
                                          action: async () => {
                                            setBusy(true);
                                            try {
                                              const { error } = await supabase.functions.invoke("manage-users", { body: { action: "delete", userId: u.id } });
                                              if (error) throw error;
                                              toast.success("Utilizador eliminado.");
                                              await loadData();
                                            } catch (error) {
                                              toast.error(error instanceof Error ? error.message : "Não foi possível eliminar o utilizador.");
                                            } finally {
                                              setBusy(false);
                                            }
                                          },
                                        })
                                      }
                                      className="app-secondary-button min-h-8 gap-1.5 px-3 py-1 text-xs text-destructive hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-40"
                                      title={u.id === userId ? "Não pode eliminar a sua própria conta" : "Eliminar utilizador"}
                                    >
                                      <Trash2 className="size-3.5 text-destructive" />
                                      <span>{t("Eliminar")}</span>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    {showUserForm && (
                      <div
                        className="fixed inset-0 z-[90] grid place-items-center bg-foreground/50 p-4"
                        onMouseDown={(e) => {
                          if (e.target === e.currentTarget) {
                            setShowUserForm(false);
                            setEditingUser(null);
                          }
                        }}
                      >
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            await saveUser(e);
                            setShowUserForm(false);
                          }}
                          className="w-full max-w-lg rounded-2xl bg-card p-6 shadow-2xl"
                        >
                          <div className="flex items-center justify-between">
                            <h3 className="text-lg font-bold">
                              {editingUser ? "Editar utilizador" : "Criar utilizador"}
                            </h3>
                            <button
                              type="button"
                              aria-label="Fechar"
                              onClick={() => {
                                setShowUserForm(false);
                                setEditingUser(null);
                              }}
                              className="grid size-8 place-items-center rounded-lg text-app-muted transition hover:bg-muted"
                            >
                              <X className="size-4" />
                            </button>
                          </div>
                          <div className="mt-5 grid gap-3">
                            <input
                              required
                              minLength={3}
                              maxLength={40}
                              className="w-full rounded-lg border px-3 py-2.5"
                              placeholder={t("Nome de utilizador")}
                              value={editingUser?.username ?? newUsername}
                              onChange={(e) =>
                                editingUser
                                  ? setEditingUser({ ...editingUser, username: e.target.value })
                                  : setNewUsername(e.target.value)
                              }
                            />
                            {!editingUser && (
                              <input
                                required
                                minLength={8}
                                type="password"
                                className="w-full rounded-lg border px-3 py-2.5"
                                placeholder={t("Palavra-passe inicial")}
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                              />
                            )}
                            <label className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={editingUser?.isAdmin ?? newUserAdmin}
                                onChange={(e) =>
                                  editingUser
                                    ? setEditingUser({ ...editingUser, isAdmin: e.target.checked })
                                    : setNewUserAdmin(e.target.checked)
                                }
                              />
                              {t("Acesso administrativo")}
                            </label>
                            {!(editingUser?.isAdmin ?? newUserAdmin) && (
                              <label className="grid gap-1 text-sm">
                                <span className="text-xs font-semibold text-app-muted">
                                  Perfil operacional / setor
                                </span>
                                <select
                                  aria-label="Perfil operacional da conta"
                                  className="w-full rounded-lg border px-3 py-2.5 text-sm"
                                  value={
                                    newUserOperationalRole === "admin"
                                      ? "vendedor"
                                      : newUserOperationalRole
                                  }
                                  onChange={(e) =>
                                    setNewUserOperationalRole(e.target.value as OperationalRole)
                                  }
                                >
                                  <option value="vendedor">Vendedor</option>
                                  <option value="armazem_responsavel">Armazenista</option>
                                </select>
                              </label>
                            )}
                            {editingUser && (
                              <label className="flex items-center gap-2 text-sm">
                                <input
                                  type="checkbox"
                                  checked={editingUser.active}
                                  onChange={(e) =>
                                    setEditingUser({ ...editingUser, active: e.target.checked })
                                  }
                                />
                                {t("Conta activa")}
                              </label>
                            )}
                          </div>
                          <div className="mt-5 flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setShowUserForm(false);
                                setEditingUser(null);
                              }}
                              className="rounded-lg border px-3 py-2 text-sm"
                            >
                              {t("Cancelar")}
                            </button>
                            <button
                              disabled={busy}
                              className="rounded-lg bg-app-accent px-3 py-2 text-sm font-semibold text-primary-foreground"
                            >
                              {t(editingUser ? "Guardar alterações" : "Criar utilizador")}
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                )}

                {page === "history" && (() => {
                  const activeReportOrder = activeReportOrderId
                    ? (visibleOrders.find((order) => order.id === activeReportOrderId) ?? null)
                    : null;
                  const closedNoOrderVisits = routeVisits
                    .filter((visit) => {
                      const stopStatus = toRouteStopStatus(visit.status, visit.notes);
                      const hasNonDraftOrder = orders.some(
                        (order) => order.route_visit_id === visit.id && order.status !== "draft",
                      );
                      if (hasNonDraftOrder) return false;
                      if (
                        stopStatus !== "ignorada" &&
                        stopStatus !== "reagendada" &&
                        stopStatus !== "concluida"
                      ) {
                        return false;
                      }
                      const route = routes.find((r) => r.id === visit.route_id);
                      if (!isAdmin && route && route.assigned_user_id !== userId) return false;
                      return true;
                    })
                    .sort((a, b) =>
                      (b.completed_at ?? b.updated_at ?? b.created_at).localeCompare(
                        a.completed_at ?? a.updated_at ?? a.created_at,
                      ),
                    );
                  const visitChronologicalIds = new Map<string, string>();
                  [...closedNoOrderVisits]
                    .sort((a, b) =>
                      (a.completed_at ?? a.updated_at ?? a.created_at).localeCompare(
                        b.completed_at ?? b.updated_at ?? b.created_at,
                      ),
                    )
                    .forEach((visit, index) => {
                      visitChronologicalIds.set(visit.id, `#V${101 + index}`);
                    });
                  const getVisitDisplayId = (visit: RouteVisit) =>
                    visitChronologicalIds.get(visit.id) ?? `#V${visit.id.slice(0, 3).toUpperCase()}`;
                  const activeReportVisit = activeReportVisitId
                    ? (closedNoOrderVisits.find((visit) => visit.id === activeReportVisitId) ?? null)
                    : null;
                  const reportStatusText = (status: string) =>
                    t(
                      status === "completed"
                        ? "Concluída"
                        : status === "submitted"
                          ? "Em andamento"
                          : status === "cancelled"
                            ? "Cancelada"
                            : status,
                    );
                  const reportStatusClass = (status: string) =>
                    status === "completed"
                      ? "text-success"
                      : status === "submitted"
                        ? "text-warning-foreground"
                        : status === "cancelled"
                          ? "text-destructive"
                          : "text-app-muted";
                  const chronologicalIds = new Map<string, string>();
                  [...visibleOrders]
                    .sort((a, b) => a.created_at.localeCompare(b.created_at))
                    .forEach((order, index) => {
                      chronologicalIds.set(order.id, `#${1001 + index}`);
                    });
                  const getOrderDisplayId = (order: Order) =>
                    chronologicalIds.get(order.id) ?? `#${order.id.slice(0, 4).toUpperCase()}`;
                  const formatMzn = (value: number) => formatCurrencyMT(value);

                  if (activeReportVisit) {
                    const reportCompany = companies.find(
                      (company) => company.id === activeReportVisit.company_id,
                    );
                    const reportZone = reportCompany?.zone_id
                      ? zones.find((zone) => zone.id === reportCompany.zone_id)
                      : undefined;
                    const linkedRoute = routes.find((r) => r.id === activeReportVisit.route_id);
                    const owner = linkedRoute
                      ? users.find((entry) => entry.id === linkedRoute.assigned_user_id)
                      : undefined;
                    const parsedVisit = parseVisitNoteOutcome(activeReportVisit.notes);
                    const outcomeLabel = parsedVisit.outcome
                      ? visitOutcomeLabel(parsedVisit.outcome)
                      : "Sem encomenda";
                    const companyMeta = [
                      reportCompany?.short_name && reportCompany.short_name !== reportCompany.name
                        ? reportCompany.short_name
                        : null,
                      reportZone ? `${reportZone.area} · ${reportZone.name}` : null,
                      reportCompany?.address || null,
                    ].filter(Boolean);
                    const closedAt =
                      activeReportVisit.completed_at ??
                      activeReportVisit.updated_at ??
                      activeReportVisit.created_at;

                    return (
                      <div className="space-y-5">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveReportVisitId(null);
                              setRescheduleModalOpen(false);
                            }}
                            className="app-secondary-button min-h-9 px-3 text-xs"
                          >
                            <ArrowLeft className="size-3.5" />
                            Voltar aos relatórios
                          </button>
                          {!isAdmin && (
                            <button
                              type="button"
                              onClick={() => navigatePage("home")}
                              className="app-secondary-button min-h-9 px-3 text-xs"
                            >
                              <ArrowLeft className="size-3.5" />
                              Voltar ao menu principal
                            </button>
                          )}
                        </div>

                        <article
                          data-testid={`visit-report-${activeReportVisit.id}`}
                          className="app-card overflow-hidden"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-app-border px-5 py-5 sm:px-6">
                            <div className="min-w-0">
                              <h2 className="text-xl font-bold tracking-tight text-app-text sm:text-2xl">
                                {reportCompany?.name ?? "Cliente"}
                              </h2>
                              {companyMeta.length > 0 && (
                                <p className="mt-1 text-sm text-app-muted">
                                  {companyMeta.join(" · ")}
                                </p>
                              )}
                              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-app-muted tabular-nums">
                                <span className="font-semibold text-app-text">
                                  {getVisitDisplayId(activeReportVisit)}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{new Date(closedAt).toLocaleString("pt-MZ")}</span>
                                {owner && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{owner.username}</span>
                                  </>
                                )}
                                {linkedRoute && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                      {linkedRoute.notes?.trim() ||
                                        `Rota de ${linkedRoute.route_date}`}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                                  parsedVisit.outcome === "reagendar"
                                    ? "bg-amber-50 text-amber-800"
                                    : "bg-muted text-app-muted"
                                }`}
                              >
                                {outcomeLabel}
                              </span>
                              {isAdmin && parsedVisit.outcome === "reagendar" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const tomorrow = new Date(Date.now() + 86400000)
                                      .toISOString()
                                      .slice(0, 10);
                                    const defaultOwner =
                                      linkedRoute?.assigned_user_id ??
                                      users.find(
                                        (u) =>
                                          u.active &&
                                          !u.isAdmin &&
                                          getEffectiveOperationalRole(u.id, u.isAdmin, roleMap) ===
                                            "vendedor",
                                      )?.id ??
                                      "";
                                    setRescheduleDate(tomorrow);
                                    setRescheduleAssignedUser(defaultOwner);
                                    setRescheduleModalOpen(true);
                                  }}
                                  className="app-button min-h-9 gap-1.5 px-3.5 text-xs sm:text-sm"
                                >
                                  <CalendarPlus className="size-4" />
                                  Reagendar
                                </button>
                              )}
                            </div>
                          </div>

                          {rescheduleModalOpen && isAdmin && parsedVisit.outcome === "reagendar" && (
                            <div className="border-b border-app-border bg-emerald-50/40 px-5 py-4 sm:px-6">
                              <div className="flex flex-wrap items-end gap-3">
                                <label className="min-w-[170px] flex-1 text-xs font-semibold text-app-text sm:flex-none">
                                  Nova data da rota
                                  <input
                                    type="date"
                                    className="app-input mt-1.5 block py-2"
                                    value={rescheduleDate}
                                    onChange={(e) => setRescheduleDate(e.target.value)}
                                  />
                                </label>
                                <label className="min-w-[190px] flex-1 text-xs font-semibold text-app-text sm:flex-none">
                                  Vendedor responsável
                                  <select
                                    className="app-select mt-1.5 block w-full py-2.5"
                                    value={rescheduleAssignedUser}
                                    onChange={(e) => setRescheduleAssignedUser(e.target.value)}
                                  >
                                    <option value="">{t("Seleccionar responsável")}</option>
                                    {users
                                      .filter(
                                        (u) =>
                                          u.active &&
                                          !u.isAdmin &&
                                          getEffectiveOperationalRole(u.id, u.isAdmin, roleMap) ===
                                            "vendedor",
                                      )
                                      .map((u) => (
                                        <option key={u.id} value={u.id}>
                                          {u.username}
                                        </option>
                                      ))}
                                  </select>
                                </label>
                                <button
                                  type="button"
                                  disabled={busy || !rescheduleDate || !rescheduleAssignedUser}
                                  onClick={() => void handleRescheduleVisit(activeReportVisit)}
                                  className="app-button min-h-[42px] px-4 text-xs sm:text-sm disabled:opacity-50"
                                >
                                  {busy ? "A guardar…" : "Guardar reagendamento"}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setRescheduleModalOpen(false)}
                                  className="app-secondary-button min-h-[42px] px-3.5 text-xs sm:text-sm"
                                >
                                  {t("Cancelar")}
                                </button>
                              </div>
                              <p className="mt-2 text-xs text-app-muted">
                                O cliente será adicionado à rota dessa data (criando-a se ainda não existir) para poder juntar mais clientes e ajustar a ordem.
                              </p>
                            </div>
                          )}

                          <div className="grid gap-4 border-b border-app-border bg-app-shell/40 px-5 py-4 sm:grid-cols-2 sm:px-6">
                            <div>
                              <p className="text-xs font-semibold text-app-muted">Check-in</p>
                              <p className="mt-1 text-sm font-medium text-app-text tabular-nums">
                                {activeReportVisit.started_at
                                  ? new Date(activeReportVisit.started_at).toLocaleString("pt-MZ")
                                  : "—"}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs font-semibold text-app-muted">Encerramento</p>
                              <p className="mt-1 text-sm font-medium text-app-text tabular-nums">
                                {new Date(closedAt).toLocaleString("pt-MZ")}
                              </p>
                            </div>
                          </div>

                          <div className="space-y-2 px-5 py-5 sm:px-6">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-app-muted">
                              Descrição da visita
                            </h3>
                            <p className="rounded-lg border border-app-border bg-app-shell/50 px-4 py-3 text-sm text-app-text whitespace-pre-wrap">
                              {parsedVisit.note || "Sem observações adicionais registadas."}
                            </p>
                            <p className="pt-2 text-xs text-app-muted">
                              Registo encerrado — apenas leitura, sem opção de edição.
                            </p>
                          </div>
                        </article>
                      </div>
                    );
                  }

                  if (activeReportOrder) {
                    const reportCompany = companies.find(
                      (company) => company.id === activeReportOrder.company_id,
                    );
                    const reportZone = reportCompany?.zone_id
                      ? zones.find((zone) => zone.id === reportCompany.zone_id)
                      : undefined;
                    const linkedVisit = activeReportOrder.route_visit_id
                      ? routeVisits.find((visit) => visit.id === activeReportOrder.route_visit_id)
                      : undefined;
                    const parsedOrderMeta = parseOrderMetaNote(activeReportOrder.notes);
                    const currentOrderStage = resolveOrderStage(
                      activeReportOrder.status,
                      activeReportOrder.notes,
                    );
                    const orderNotes =
                      linkedVisit?.notes?.trim() || parsedOrderMeta.visibleNote || "";
                    const items = orderItems.filter(
                      (item) => item.order_id === activeReportOrder.id,
                    );
                    const exportRows = buildOrderExportRows({ items, products }).slice(1);
                    const orderTotal = exportRows.reduce(
                      (sum, row) => sum + Number(row[5] ?? 0),
                      0,
                    );
                    const owner = users.find((entry) => entry.id === activeReportOrder.created_by);
                    const companyMeta = [
                      reportCompany?.short_name && reportCompany.short_name !== reportCompany.name
                        ? reportCompany.short_name
                        : null,
                      reportZone ? `${reportZone.area} · ${reportZone.name}` : null,
                      reportCompany?.address || null,
                    ].filter(Boolean);

                    return (
                      <div className="space-y-5">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveReportOrderId(null)}
                            className="app-secondary-button min-h-9 px-3 text-xs"
                          >
                            <ArrowLeft className="size-3.5" />
                            Voltar aos relatórios
                          </button>
                          {!isAdmin && (
                            <button
                              type="button"
                              onClick={() => navigatePage("home")}
                              className="app-secondary-button min-h-9 px-3 text-xs"
                            >
                              <ArrowLeft className="size-3.5" />
                              Voltar ao menu principal
                            </button>
                          )}
                        </div>

                        <article
                          data-testid={`order-${activeReportOrder.id}`}
                          className="app-card overflow-hidden"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-app-border px-5 py-5 sm:px-6">
                            <div className="min-w-0">
                              <h2 className="text-xl font-bold tracking-tight text-app-text sm:text-2xl">
                                {reportCompany?.name ?? "Cliente"}
                              </h2>
                              {companyMeta.length > 0 && (
                                <p className="mt-1 text-sm text-app-muted">
                                  {companyMeta.join(" · ")}
                                </p>
                              )}
                              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-app-muted tabular-nums">
                                <span className="font-semibold text-app-text">
                                  {getOrderDisplayId(activeReportOrder)}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {new Date(activeReportOrder.created_at).toLocaleString("pt-MZ")}
                                </span>
                                {owner && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{owner.username}</span>
                                  </>
                                )}
                                <span aria-hidden="true">·</span>
                                <span>
                                  {items.length} {items.length === 1 ? "produto" : "produtos"}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`font-semibold ${reportStatusClass(activeReportOrder.status)}`}
                                >
                                  {reportStatusText(activeReportOrder.status)}
                                </span>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {canRoleIssueInvoice(currentOperationalRole, currentOrderStage) && (
                                <button
                                  type="button"
                                  onClick={() => setInvoiceModalOpen(true)}
                                  className="app-secondary-button min-h-9 gap-1.5 px-3.5 text-xs sm:text-sm"
                                >
                                  <FileText className="size-3.5" />
                                  Emitir Fatura
                                </button>
                              )}
                              {canViewFinancials && (
                                <button
                                  type="button"
                                  onClick={() => void exportOrder(activeReportOrder)}
                                  className="app-secondary-button min-h-9 px-3.5 text-xs sm:text-sm"
                                >
                                  {t("Exportar Excel")}
                                </button>
                              )}
                            </div>
                          </div>

                          {orderNotes && (
                            <div className="border-b border-app-border bg-app-shell/40 px-5 py-4 sm:px-6">
                              <h3 className="text-xs font-semibold text-app-muted">Anotações</h3>
                              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-app-text">
                                {orderNotes}
                              </p>
                            </div>
                          )}

                          {(() => {
                            const showPreInvoiceStock = getStageDef(currentOrderStage).step < 4;
                            const totalCols =
                              (canViewFinancials ? 6 : 4) + (showPreInvoiceStock ? 1 : 0);
                            return (
                              <div className="overflow-x-auto">
                                <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
                                  <thead className="app-table-head">
                                    <tr>
                                      <th className="border-b border-app-border px-5 py-3 sm:px-6">
                                        Artigo
                                      </th>
                                      <th className="border-b border-app-border px-4 py-3">
                                        Descrição
                                      </th>
                                      <th className="border-b border-app-border px-4 py-3 text-right">
                                        Qtd.
                                      </th>
                                      <th className="border-b border-app-border px-4 py-3">Un.</th>
                                      {showPreInvoiceStock && (
                                        <th className="border-b border-app-border px-4 py-3">
                                          Stock
                                        </th>
                                      )}
                                      {canViewFinancials && (
                                        <>
                                          <th className="border-b border-app-border px-4 py-3 text-right">
                                            Pr. Unitario
                                          </th>
                                          <th className="border-b border-app-border px-5 py-3 text-right sm:px-6">
                                            Valor
                                          </th>
                                        </>
                                      )}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-app-border">
                                    {exportRows.map((row, index) => {
                                      const item = items[index];
                                      const rec = item?.product_id
                                        ? stockMap[item.product_id]
                                        : undefined;
                                      const stockInfo = getStockVisibility(rec, canViewExactStock);
                                      const stockCheck = item
                                        ? checkProductStockForQuantity({
                                            record: rec,
                                            requestedQuantity: item.quantity,
                                            canViewExactQuantity: canViewExactStock,
                                          })
                                        : null;
                                      return (
                                        <tr key={item?.id ?? `${row[0]}-${index}`}>
                                          <td className="px-5 py-3 font-medium text-app-text tabular-nums sm:px-6">
                                            {row[0]}
                                          </td>
                                          <td className="px-4 py-3 text-app-text">{row[1]}</td>
                                          <td className="px-4 py-3 text-right font-semibold text-app-text tabular-nums">
                                            {Number(row[2]).toFixed(2).replace(".", ",")}
                                          </td>
                                          <td className="px-4 py-3 text-app-muted">{row[3]}</td>
                                          {showPreInvoiceStock && (
                                            <td className="px-4 py-3 text-xs">
                                              {stockCheck && !stockCheck.allowed ? (
                                                <span className="inline-flex rounded-full bg-destructive/10 px-2 py-0.5 font-semibold text-destructive">
                                                  {canViewExactStock
                                                    ? `Insuficiente (${stockCheck.availableQuantity ?? 0})`
                                                    : "Insuficiente"}
                                                </span>
                                              ) : (
                                                <span
                                                  className={`inline-flex rounded-full px-2 py-0.5 font-semibold ${
                                                    stockInfo.tone === "low"
                                                      ? "bg-amber-50 text-amber-800"
                                                      : stockInfo.tone === "ok"
                                                        ? "bg-app-accent/15 text-success"
                                                        : "bg-muted text-app-muted"
                                                  }`}
                                                >
                                                  {stockInfo.label}
                                                </span>
                                              )}
                                            </td>
                                          )}
                                          {canViewFinancials && (
                                            <>
                                              <td className="px-4 py-3 text-right text-app-text tabular-nums">
                                                {Number(row[4]).toFixed(2).replace(".", ",")}
                                              </td>
                                              <td className="px-5 py-3 text-right font-semibold text-app-text tabular-nums sm:px-6">
                                                {Number(row[5]).toFixed(2).replace(".", ",")}
                                              </td>
                                            </>
                                          )}
                                        </tr>
                                      );
                                    })}
                                    {!exportRows.length && (
                                      <tr>
                                        <td
                                          colSpan={totalCols}
                                          className="px-5 py-10 text-center text-sm text-app-muted"
                                        >
                                          Este relatório ainda não contém artigos.
                                        </td>
                                      </tr>
                                    )}
                                  </tbody>
                                  {canViewFinancials && exportRows.length > 0 && orderTotal > 0 && (
                                    <tfoot className="bg-app-shell/40">
                                      <tr>
                                        <td
                                          colSpan={totalCols - 1}
                                          className="border-t border-app-border px-4 py-3 text-right text-sm font-semibold text-app-text"
                                        >
                                          Total
                                        </td>
                                        <td className="border-t border-app-border px-5 py-3 text-right text-sm font-bold text-app-text tabular-nums sm:px-6">
                                          {formatMzn(orderTotal)}
                                        </td>
                                      </tr>
                                    </tfoot>
                                  )}
                                </table>
                              </div>
                            );
                          })()}

                          <OrderWorkflowTimeline
                            orderId={activeReportOrder.id}
                            orderCreatedAt={activeReportOrder.created_at}
                            currentStage={currentOrderStage}
                            meta={parsedOrderMeta.meta}
                            currentRole={currentOperationalRole}
                            suggestedInvoiceNumber={formatInvoiceNumber(
                              getGlobalOrderSequence(activeReportOrder),
                              activeReportOrder.created_at,
                            )}
                            allOrdersForDuplicateCheck={orders}
                            staffOptions={users.map((u) => ({
                              id: u.id,
                              username: u.username,
                              role: getEffectiveOperationalRole(u.id, u.isAdmin, roleMap),
                            }))}
                            busy={busy}
                            onAdvanceStage={(nextStage, note, options) =>
                              handleAdvanceOrderStage(activeReportOrder, nextStage, note, options)
                            }
                            onRejectOrder={(reason) => handleRejectOrder(activeReportOrder, reason)}
                            onSendToWarehouse={(wId, wName, note) =>
                              handleSendOrderToWarehouse(activeReportOrder, wId, wName, note)
                            }
                            onConfirmDelivery={(payload) =>
                              handleConfirmOrderDelivery(activeReportOrder, payload)
                            }
                            onRecordException={(type, reason) =>
                              handleRecordOrderException(activeReportOrder, type, reason)
                            }
                            onUpdateExpectedDelivery={(date) =>
                              handleUpdateExpectedDelivery(activeReportOrder, date)
                            }
                            onOpenInvoice={() => setInvoiceModalOpen(true)}
                          />
                        </article>

                        <InvoiceDocumentModal
                          open={invoiceModalOpen}
                          onClose={() => setInvoiceModalOpen(false)}
                          invoiceNumber={
                            parsedOrderMeta.meta.invoiceNumber ??
                            formatInvoiceNumber(
                              getGlobalOrderSequence(activeReportOrder),
                              activeReportOrder.created_at,
                            )
                          }
                          issueDate={activeReportOrder.created_at}
                          clientName={reportCompany?.name ?? "Cliente"}
                          clientAddress={reportCompany?.address}
                          clientReference={reportCompany?.reference}
                          zoneLabel={
                            reportZone ? `${reportZone.area} · ${reportZone.name}` : null
                          }
                          sellerName={owner?.username}
                          notes={orderNotes || null}
                          items={exportRows.map((row) => ({
                            code: String(row[0] ?? ""),
                            description: String(row[1] ?? ""),
                            quantity: Number(row[2] ?? 0),
                            unit: String(row[3] ?? ""),
                            unitPrice: Number(row[4] ?? 0),
                          }))}
                          onRecordPrint={(docType) =>
                            appendLog(
                              "fatura",
                              `${docType} impressa / exportada PDF`,
                              parsedOrderMeta.meta.invoiceNumber ??
                                getGlobalOrderDisplayId(activeReportOrder),
                              reportCompany?.name ?? "Cliente",
                            )
                          }
                        />
                      </div>
                    );
                  }

                  const getOrderTotal = (orderId: string) => {
                    const items = orderItems.filter((item) => item.order_id === orderId);
                    return items.reduce((sum, item) => {
                      const product = item.product_id
                        ? products.find((entry) => entry.id === item.product_id)
                        : undefined;
                      const unitPrice = Number(product?.price ?? 0);
                      return sum + unitPrice * item.quantity;
                    }, 0);
                  };
                  const reportIdQuery = reportIdSearch.trim().toLowerCase();
                  const filteredReportOrders =
                    historyStatus === "no_order" || historyStatus === "reagendar"
                      ? []
                      : reportIdQuery
                        ? reportOrders.filter((order) => {
                            const displayId = getOrderDisplayId(order).toLowerCase();
                            return (
                              displayId.includes(reportIdQuery) ||
                              displayId.replace("#", "").includes(reportIdQuery) ||
                              order.id.toLowerCase().includes(reportIdQuery)
                            );
                          })
                        : reportOrders;
                  const filteredReportVisits =
                    historyStatus === "all" ||
                    historyStatus === "no_order" ||
                    historyStatus === "reagendar"
                      ? closedNoOrderVisits.filter((visit) => {
                          const parsedForFilter = parseVisitNoteOutcome(visit.notes);
                          if (
                            historyStatus === "reagendar" &&
                            parsedForFilter.outcome !== "reagendar"
                          ) {
                            return false;
                          }
                          const visitDay = (
                            visit.completed_at ??
                            visit.updated_at ??
                            visit.created_at
                          ).slice(0, 10);
                          if (historyDate && visitDay !== historyDate) return false;
                          if (historyFilter !== "all" && visit.company_id !== historyFilter) {
                            return false;
                          }
                          if (reportIdQuery) {
                            const displayId = getVisitDisplayId(visit).toLowerCase();
                            const parsed = parseVisitNoteOutcome(visit.notes);
                            const outcomeText = parsed.outcome
                              ? visitOutcomeLabel(parsed.outcome).toLowerCase()
                              : "sem encomenda";
                            return (
                              displayId.includes(reportIdQuery) ||
                              displayId.replace("#", "").includes(reportIdQuery) ||
                              visit.id.toLowerCase().includes(reportIdQuery) ||
                              outcomeText.includes(reportIdQuery) ||
                              parsed.note.toLowerCase().includes(reportIdQuery)
                            );
                          }
                          return true;
                        })
                      : [];
                  type ReportTableEntry =
                    | { kind: "order"; id: string; sortKey: string; order: Order }
                    | { kind: "visit"; id: string; sortKey: string; visit: RouteVisit };
                  const unifiedReportEntries: ReportTableEntry[] = [
                    ...filteredReportOrders.map<ReportTableEntry>((order) => ({
                      kind: "order",
                      id: `order-${order.id}`,
                      sortKey: order.created_at,
                      order,
                    })),
                    ...filteredReportVisits.map<ReportTableEntry>((visit) => ({
                      kind: "visit",
                      id: `visit-${visit.id}`,
                      sortKey: visit.completed_at ?? visit.updated_at ?? visit.created_at,
                      visit,
                    })),
                  ].sort((a, b) => b.sortKey.localeCompare(a.sortKey));
                  const reportPageSize = 10;
                  const totalReportPages = Math.max(
                    1,
                    Math.ceil(unifiedReportEntries.length / reportPageSize),
                  );
                  const currentReportPage = Math.min(reportPage, totalReportPages);
                  const reportStartIndex = (currentReportPage - 1) * reportPageSize;
                  const pagedReportEntries = unifiedReportEntries.slice(
                    reportStartIndex,
                    reportStartIndex + reportPageSize,
                  );
                  const exportFilteredOrders = () => {
                    if (!filteredReportOrders.length) return;
                    const allItems = filteredReportOrders.flatMap((order) =>
                      orderItems.filter((item) => item.order_id === order.id),
                    );
                    const rows = buildOrderExportRows({ items: allItems, products });
                    const blob = buildXlsx(rows);
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = `Relatorio-Encomendas-${historyDate || "historico"}.xlsx`;
                    link.click();
                    URL.revokeObjectURL(url);
                  };

                  return (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          {!isAdmin && (
                            <button
                              type="button"
                              onClick={() => navigatePage("home")}
                              className="app-secondary-button mb-2 min-h-8 px-3 py-1 text-xs"
                            >
                              <ArrowLeft className="size-3.5" />
                              Voltar ao menu principal
                            </button>
                          )}
                          <h2 className="text-2xl font-bold tracking-tight text-app-text">
                            {t("Relatórios de Encomendas")}
                          </h2>
                          <p className="mt-0.5 text-sm text-app-muted">
                            {t(
                              isAdmin
                                ? "Consulte todas as encomendas do sistema."
                                : "Exporte as encomendas em Excel, lance no sistema de emissão de guias (Primavera) e marque como concluídas.",
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!filteredReportOrders.length}
                          onClick={exportFilteredOrders}
                          className="app-secondary-button min-h-10 gap-2 px-4 text-sm"
                        >
                          <Download className="size-4" />
                          <span>Exportar</span>
                        </button>
                      </div>

                      <div className="app-card flex flex-wrap items-end gap-3 p-4">
                        <label className="min-w-[155px] flex-1 text-xs font-semibold text-app-text sm:flex-none">
                          {t("Data das encomendas")}
                          <input
                            type="date"
                            className="app-input mt-1.5 block py-2"
                            value={historyDate}
                            onChange={(e) => {
                              setReportPage(1);
                              void navigate({
                                search: (previous) => ({
                                  ...previous,
                                  orderDate: e.target.value,
                                }),
                              });
                            }}
                          />
                        </label>
                        <label className="min-w-[155px] flex-1 text-xs font-semibold text-app-text sm:flex-none">
                          {t("Estado das encomendas")}
                          <select
                            aria-label={t("Estado das encomendas")}
                            className="app-select mt-1.5 block w-full py-2.5"
                            value={historyStatus}
                            onChange={(e) => {
                              setReportPage(1);
                              void navigate({
                                search: (previous) => ({
                                  ...previous,
                                  orderStatus: e.target.value,
                                }),
                              });
                            }}
                          >
                            <option value="all">{t("Todos os estados")}</option>
                            <option value="submitted">{t("Em andamento")}</option>
                            <option value="completed">{t("Concluídas")}</option>
                            <option value="cancelled">{t("Canceladas")}</option>
                            <option value="no_order">Visitas sem encomenda</option>
                            <option value="reagendar">Reagendar visita</option>
                          </select>
                        </label>
                        <label className="min-w-[160px] flex-1 text-xs font-semibold text-app-text sm:flex-none">
                          Cliente
                          <select
                            className="app-select mt-1.5 block w-full py-2.5"
                            value={historyFilter}
                            aria-label={t("Filtrar por cliente")}
                            onChange={(e) => {
                              setReportPage(1);
                              void navigate({
                                search: (previous) => ({
                                  ...previous,
                                  orderCompany: e.target.value,
                                }),
                              });
                            }}
                          >
                            <option value="all">{t("Todos os clientes")}</option>
                            {companies.map((company) => (
                              <option key={company.id} value={company.id}>
                                {company.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="min-w-[130px] flex-1 text-xs font-semibold text-app-text sm:flex-none sm:w-36">
                          Pesquisa por ID
                          <input
                            type="search"
                            placeholder="#1001"
                            className="app-input mt-1.5 block py-2"
                            value={reportIdSearch}
                            onChange={(e) => {
                              setReportIdSearch(e.target.value);
                              setReportPage(1);
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          className="app-button min-h-[42px] px-4 text-sm"
                          onClick={() => {
                            setReportPage(1);
                            void navigate({
                              search: (previous) => ({ ...previous, orderDate: orderDay() }),
                            });
                          }}
                        >
                          {t("Hoje")}
                        </button>
                        <button
                          type="button"
                          className="app-secondary-button min-h-[42px] px-4 text-sm"
                          onClick={() => {
                            setReportPage(1);
                            void navigate({
                              search: (previous) => ({ ...previous, orderDate: "" }),
                            });
                          }}
                        >
                          Mostrar anteriores
                        </button>
                        <button
                          type="button"
                          className="min-h-[42px] px-2.5 text-sm font-medium text-app-muted transition hover:text-app-text"
                          onClick={() => {
                            setReportIdSearch("");
                            setReportPage(1);
                            void navigate({
                              search: (previous) => ({
                                ...previous,
                                orderDate: orderDay(),
                                orderStatus: "all",
                                orderCompany: "all",
                              }),
                            });
                          }}
                        >
                          Limpar
                        </button>
                      </div>

                      <div className="app-card overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
                            <thead className="app-table-head">
                              <tr>
                                <th className="px-4 py-3">ID</th>
                                <th className="px-4 py-3">Cliente</th>
                                <th className="px-4 py-3">Estado</th>
                                {canViewFinancials && (
                                  <th className="px-4 py-3 text-right">Total</th>
                                )}
                                <th className="px-4 py-3 text-right">Ações</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-app-border">
                              {pagedReportEntries.map((entry) => {
                                if (entry.kind === "order") {
                                  const order = entry.order;
                                  const companyName =
                                    companies.find((c) => c.id === order.company_id)?.name ??
                                    "Cliente";
                                  const displayId = getOrderDisplayId(order);
                                  const total = getOrderTotal(order.id);
                                  const stage = resolveOrderStage(order.status, order.notes);
                                  const stageDef = getStageDef(stage);
                                  const { meta } = parseOrderMetaNote(order.notes);
                                  const orderDateLabel = new Date(
                                    order.created_at,
                                  ).toLocaleDateString("pt-MZ", {
                                    day: "2-digit",
                                    month: "2-digit",
                                    year: "numeric",
                                  });
                                  return (
                                    <tr
                                      key={entry.id}
                                      data-testid={`order-${order.id}`}
                                      className="app-table-row"
                                    >
                                      <td className="px-4 py-3.5">
                                        <p className="font-semibold text-app-text tabular-nums">
                                          {displayId}
                                        </p>
                                        {meta.invoiceNumber && (
                                          <p className="text-xs text-app-muted tabular-nums">
                                            {meta.invoiceNumber}
                                          </p>
                                        )}
                                      </td>
                                      <td className="px-4 py-3.5">
                                        <button
                                          type="button"
                                          onClick={() => setActiveReportOrderId(order.id)}
                                          className="app-table-link"
                                        >
                                          {companyName}
                                        </button>
                                        <p className="text-xs text-app-muted tabular-nums">
                                          {orderDateLabel}
                                        </p>
                                      </td>
                                      <td className="px-4 py-3.5">
                                        <StatusBadge
                                          label={`${String(stageDef.step).padStart(2, "0")}. ${stageDef.label}`}
                                          tone={
                                            order.status === "completed"
                                              ? "emerald"
                                              : order.status === "cancelled"
                                                ? "rose"
                                                : stage === "saiu_entrega"
                                                  ? "sky"
                                                  : stage === "faturado" && !meta.sentToWarehouseAt
                                                    ? "amber"
                                                    : stageDef.step >= 5
                                                      ? "sky"
                                                      : "amber"
                                          }
                                        />
                                        <p className="mt-1 text-xs text-app-muted">
                                          {stage === "faturado" && !meta.sentToWarehouseAt
                                            ? "Aguarda envio ao armazém"
                                            : reportStatusText(order.status)}
                                        </p>
                                      </td>
                                      {canViewFinancials && (
                                        <td className="px-4 py-3.5 text-right font-semibold text-app-text tabular-nums">
                                          {formatMzn(total)}
                                        </td>
                                      )}
                                      <td className="px-4 py-3.5 text-right">
                                        <button
                                          type="button"
                                          aria-label={`Ver relatório ${displayId} de ${companyName}`}
                                          title="Ver relatório"
                                          onClick={() => setActiveReportOrderId(order.id)}
                                          className="app-icon-button"
                                        >
                                          <Eye className="size-4" />
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                }

                                const visit = entry.visit;
                                const companyName =
                                  companies.find((c) => c.id === visit.company_id)?.name ??
                                  "Cliente";
                                const displayId = getVisitDisplayId(visit);
                                const parsed = parseVisitNoteOutcome(visit.notes);
                                const outcomeLabel = parsed.outcome
                                  ? visitOutcomeLabel(parsed.outcome)
                                  : "Sem encomenda";
                                return (
                                  <tr
                                    key={entry.id}
                                    data-testid={`visit-report-row-${visit.id}`}
                                    className="app-table-row"
                                  >
                                    <td className="px-4 py-3.5 font-medium text-app-text tabular-nums">
                                      {displayId}
                                    </td>
                                    <td className="px-4 py-3.5">
                                      <button
                                        type="button"
                                        onClick={() => setActiveReportVisitId(visit.id)}
                                        className="app-table-link"
                                      >
                                        {companyName}
                                      </button>
                                      {parsed.note ? (
                                        <p className="mt-0.5 max-w-md truncate text-xs text-app-muted">
                                          {parsed.note}
                                        </p>
                                      ) : null}
                                    </td>
                                    <td className="px-4 py-3.5">
                                      <StatusBadge
                                        label={outcomeLabel}
                                        tone={parsed.outcome === "reagendar" ? "amber" : "slate"}
                                      />
                                    </td>
                                    {canViewFinancials && (
                                      <td className="px-4 py-3.5 text-right font-medium text-app-muted tabular-nums">
                                        —
                                      </td>
                                    )}
                                    <td className="px-4 py-3.5 text-right">
                                      <button
                                        type="button"
                                        aria-label={`Ver registo da visita ${displayId} de ${companyName}`}
                                        title="Ver registo (apenas leitura)"
                                        onClick={() => setActiveReportVisitId(visit.id)}
                                        className="app-icon-button"
                                      >
                                        <Eye className="size-4" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                              {!pagedReportEntries.length && (
                                <tr>
                                  <td
                                    colSpan={canViewFinancials ? 5 : 4}
                                    className="px-5 py-14 text-center"
                                  >
                                    <span className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-slate-100 text-slate-400 dark:bg-white/5">
                                      <Inbox className="size-6" />
                                    </span>
                                    <p className="text-sm font-semibold text-app-text">
                                      {t("Ainda não existem encomendas neste histórico.")}
                                    </p>
                                    <p className="mt-1 text-xs text-app-muted">
                                      Altere a data selecionada ou limpe os filtros para consultar todos os registos.
                                    </p>
                                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReportPage(1);
                                          void navigate({
                                            search: (previous) => ({
                                              ...previous,
                                              orderDate: "",
                                            }),
                                          });
                                        }}
                                        className="app-button min-h-9 px-4 text-xs"
                                      >
                                        Ver todas as datas
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReportIdSearch("");
                                          setReportPage(1);
                                          void navigate({
                                            search: (previous) => ({
                                              ...previous,
                                              orderDate: orderDay(),
                                              orderStatus: "all",
                                              orderCompany: "all",
                                            }),
                                          });
                                        }}
                                        className="app-secondary-button min-h-9 px-4 text-xs"
                                      >
                                        Limpar filtros
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-app-border px-5 py-3 text-xs text-app-muted tabular-nums">
                          <span>
                            {unifiedReportEntries.length > 0
                              ? `A mostrar ${reportStartIndex + 1}–${Math.min(
                                  reportStartIndex + reportPageSize,
                                  unifiedReportEntries.length,
                                )} de ${pluralizePt(unifiedReportEntries.length, "registo", "registos")}`
                              : "A mostrar 0 registos"}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-app-muted">
                              Página {currentReportPage} de {Math.max(1, totalReportPages)}
                            </span>
                            <button
                              type="button"
                              aria-label="Página anterior"
                              disabled={currentReportPage <= 1}
                              onClick={() =>
                                setReportPage((value) => Math.max(1, value - 1))
                              }
                              className="grid size-8 place-items-center rounded-lg text-app-muted transition hover:bg-muted hover:text-app-text disabled:opacity-40 disabled:hover:bg-transparent"
                            >
                              <ChevronLeft className="size-4" />
                            </button>
                            <button
                              type="button"
                              aria-label="Próxima página"
                              disabled={currentReportPage >= totalReportPages}
                              onClick={() =>
                                setReportPage((value) => Math.min(totalReportPages, value + 1))
                              }
                              className="grid size-8 place-items-center rounded-lg text-app-muted transition hover:bg-muted hover:text-app-text disabled:opacity-40 disabled:hover:bg-transparent"
                            >
                              <ChevronRight className="size-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {page === "calendar" && (
                  <OperationsCalendar
                    isAdmin={isAdmin}
                    showBackHome={!isAdmin}
                    currentUserId={userId}
                    currentRole={currentOperationalRole}
                    canViewFinancials={canViewFinancials}
                    orders={orders}
                    visits={routeVisits}
                    routes={routes}
                    companies={companies}
                    users={users.map((u) => ({
                      id: u.id,
                      username: u.username,
                      isAdmin: u.isAdmin,
                      role: getEffectiveOperationalRole(u.id, u.isAdmin, roleMap),
                    }))}
                    getOrderDisplayId={getGlobalOrderDisplayId}
                    getOrderTotal={getOrderTotalById}
                    onOpenOrder={(orderId) => {
                      setActiveReportVisitId(null);
                      setActiveReportOrderId(orderId);
                      setPage("history");
                    }}
                    onOpenVisit={(visitId) => {
                      setActiveReportOrderId(null);
                      setActiveReportVisitId(visitId);
                      setPage("history");
                    }}
                    onBackHome={() => navigatePage("home")}
                  />
                )}

                {page === "operations" && (isAdmin || isOperationsRole(currentOperationalRole)) && (
                  <WarehouseStockLogsPanel
                    currentUserId={userId}
                    currentRole={currentOperationalRole}
                    isAdmin={isAdmin}
                    showBackHome={!isAdmin}
                    orders={orders}
                    companies={companies}
                    products={products}
                    stockMap={stockMap}
                    stockStorageMode={stockStorageMode}
                    auditLogs={auditLogs}
                    busy={busy}
                    getOrderDisplayId={getGlobalOrderDisplayId}
                    onAdvanceOrderStage={(order, nextStage, note) =>
                      handleAdvanceOrderStage(order, nextStage, note)
                    }
                    onSendToWarehouse={(order) => handleSendOrderToWarehouse(order)}
                    onOpenOrder={(orderId) => {
                      void refreshOrders();
                      setActiveReportVisitId(null);
                      setActiveReportOrderId(orderId);
                      setPage("history");
                    }}
                    onSaveStock={handleSaveStock}
                    onRefresh={() => void refreshOrders()}
                    onBackHome={() => navigatePage("home")}
                  />
                )}
              </section>
            </div>
          </div>
        </div>
      </div>
      {confirmation && (
        <div
          className="fixed inset-0 z-[120] grid place-items-center overflow-y-auto bg-foreground/50 px-4 py-6 backdrop-blur-[1px]"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmation(null);
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirmation-title"
            className="w-full max-w-md max-h-[calc(100dvh-3rem)] overflow-y-auto rounded-2xl border border-app-border bg-card p-6 shadow-2xl"
          >
            <h2 id="confirmation-title" className="text-center text-lg font-bold text-app-text">
              {confirmation.title ?? t("Confirmar acção")}
            </h2>
            <p className="mt-3 text-center text-sm leading-6 text-app-muted">
              {confirmation.message}
            </p>
            <div className="mt-6 flex flex-col-reverse justify-center gap-2 sm:flex-row sm:gap-3">
              <button
                type="button"
                onClick={() => setConfirmation(null)}
                className="rounded-xl border border-app-border bg-card px-5 py-2.5 text-sm font-semibold text-app-text transition hover:bg-muted/40"
              >
                {confirmation.cancelLabel ?? t("Cancelar")}
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirmation.action;
                  setConfirmation(null);
                  void action();
                }}
                className={
                  confirmation.tone === "warning"
                    ? "rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-700"
                    : confirmation.tone === "primary"
                      ? "rounded-xl bg-app-accent px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
                      : "rounded-xl bg-destructive px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:bg-destructive/90"
                }
              >
                {confirmation.confirmLabel ?? t("Confirmar")}
              </button>
            </div>
          </section>
        </div>
      )}
      {companyDeleteTarget && (
        <div
          className="fixed inset-0 z-[100] grid place-items-center bg-foreground/50 px-4 py-6"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) setCompanyDeleteTarget(null);
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="company-delete-title"
            className="w-full max-w-md rounded-2xl bg-card p-6 shadow-2xl"
          >
            <h2 id="company-delete-title" className="text-center text-lg font-bold text-app-text">
              Eliminar cliente com registos associados
            </h2>
            <p className="mt-3 text-center text-sm leading-6 text-app-muted">
              O cliente <span className="font-semibold text-app-text">{companyDeleteTarget.company.name}</span>{" "}
              está associado a{" "}
              {[
                companyDeleteTarget.orderCount > 0
                  ? `${companyDeleteTarget.orderCount} ${companyDeleteTarget.orderCount === 1 ? "encomenda" : "encomendas"}`
                  : null,
                companyDeleteTarget.visitCount > 0
                  ? `${companyDeleteTarget.visitCount} ${companyDeleteTarget.visitCount === 1 ? "paragem de rota" : "paragens de rota"}`
                  : null,
              ]
                .filter(Boolean)
                .join(" e ") || "registos existentes"}
              . Pode desactivá-lo para preservar o histórico ou eliminá-lo definitivamente em conjunto com esses registos.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
              <button
                type="button"
                disabled={busy}
                onClick={() => setCompanyDeleteTarget(null)}
                className="app-secondary-button"
              >
                {t("Cancelar")}
              </button>
              {companyDeleteTarget.company.active && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const target = companyDeleteTarget.company;
                    setCompanyDeleteTarget(null);
                    await toggleCompany(target);
                  }}
                  className="app-button"
                >
                  Desactivar
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmCascadeDeleteCompany(companyDeleteTarget.company)}
                className="inline-flex items-center justify-center rounded-xl bg-destructive px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:bg-destructive/90 disabled:opacity-50"
              >
                {busy ? "A eliminar…" : "Eliminar tudo"}
              </button>
            </div>
          </section>
        </div>
      )}
      <VisitExecutionDrawer
        open={visitDrawerOpen && Boolean(selectedVisit)}
        visit={
          selectedVisit
            ? (() => {
                const company = companies.find((c) => c.id === selectedVisit.company_id);
                const zone = company?.zone_id
                  ? zones.find((z) => z.id === company.zone_id)
                  : null;
                const sameRouteStops = routeVisits
                  .filter((v) => v.route_id === selectedVisit.route_id)
                  .sort((a, b) => a.position - b.position);
                const stopIndex = sameRouteStops.findIndex((v) => v.id === selectedVisit.id);
                const linkedOrdersCount = orders.filter(
                  (o) => o.route_visit_id === selectedVisit.id && o.status !== "draft",
                ).length;
                return {
                  visitId: selectedVisit.id,
                  routeId: selectedVisit.route_id,
                  stopNumber: stopIndex >= 0 ? stopIndex + 1 : selectedVisit.position + 1,
                  clientId: selectedVisit.company_id,
                  clientName: company?.name ?? "Cliente",
                  clientAddress: company?.address ?? null,
                  clientReference: company?.reference ?? null,
                  zoneLabel: zone ? `${zone.area} · ${zone.name}` : null,
                  stopStatus: toRouteStopStatus(selectedVisit.status, selectedVisit.notes),
                  rawNotes: selectedVisit.notes,
                  checkinAt: selectedVisit.started_at,
                  checkoutAt: selectedVisit.completed_at,
                  linkedOrdersCount,
                } satisfies ActiveVisitDrawerData;
              })()
            : null
        }
        busy={busy}
        onClose={() => setVisitDrawerOpen(false)}
        onSaveNote={async (_visitId, note, outcome) => {
          await saveVisitNotes(note, outcome);
        }}
        onCreateOrder={handleDrawerCreateOrder}
        onCompleteWithoutOrder={handleDrawerCompleteWithoutOrder}
      />

      <CompanyHistoryModal
        open={Boolean(historyCompany)}
        company={historyCompany}
        zones={zones}
        orders={orders}
        visits={routeVisits}
        routes={routes}
        users={users.map((u) => ({ id: u.id, username: u.username }))}
        getOrderDisplayId={getGlobalOrderDisplayId}
        getOrderTotal={getOrderTotalById}
        canViewFinancials={canViewFinancials}
        onClose={() => setHistoryCompany(null)}
      />
    </main>
  );
}

const ICONS: Record<string, typeof Package> = {
  dashboard: LayoutDashboard,
  orders: ClipboardList,
  routes: RouteIcon,
  catalog: Package,
  companies: Building2,
  users: Users,
  history: BarChart3,
};
function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border bg-card p-5">
      <p className="text-sm text-app-muted">{label}</p>
      <p className="mt-2 text-3xl font-bold">{value}</p>
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed bg-card p-10 text-center text-sm text-app-muted">
      {text}
    </div>
  );
}
function routeStatus(status: RouteVisit["status"]) {
  return (
    (
      {
        planned: "Planeada",
        in_progress: "Em curso",
        completed: "Concluída",
        not_visited: "Não realizada",
      } as Record<string, string>
    )[status] ?? status
  );
}
