import { describe, expect, it } from "vitest";
import { isMissingProductStockTableError } from "@/lib/rbac.server";

describe("isMissingProductStockTableError", () => {
  it("matches PostgREST schema cache error for public.product_stock", () => {
    expect(
      isMissingProductStockTableError({
        code: "PGRST205",
        message: "Could not find the table 'public.product_stock' in the schema cache",
      }),
    ).toBe(true);
  });

  it("matches PostgreSQL undefined_table error for product_stock", () => {
    expect(
      isMissingProductStockTableError({
        code: "42P01",
        message: 'relation "public.product_stock" does not exist',
      }),
    ).toBe(true);
  });

  it("does not match unrelated database errors or missing different tables", () => {
    expect(
      isMissingProductStockTableError({
        code: "PGRST205",
        message: "Could not find the table 'public.orders' in the schema cache",
      }),
    ).toBe(false);
    expect(
      isMissingProductStockTableError({
        code: "23505",
        message: "duplicate key value violates unique constraint",
      }),
    ).toBe(false);
    expect(isMissingProductStockTableError(null)).toBe(false);
  });
});
