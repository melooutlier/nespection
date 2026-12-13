export function orderDay(value: string | Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Maputo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function canStartOrder(companyId: string, companies: { id: string; active: boolean }[]) {
  return companies.some((company) => company.id === companyId && company.active);
}

export function filterOrders<T extends { created_at: string; company_id: string; status: string }>(
  orders: T[], filters: { company?: string; date?: string; status?: string },
) {
  return orders.filter((order) =>
    (!filters.company || filters.company === "all" || order.company_id === filters.company) &&
    (!filters.date || orderDay(order.created_at) === filters.date) &&
    (!filters.status || filters.status === "all" || order.status === filters.status),
  );
}