import { TRPCError } from "@trpc/server";
import { describe, expect, it } from "vitest";

import { slugify } from "~/lib/slug";
import { AppError, appErrorToTRPCError } from "~/server/errors";

describe("slugify", () => {
  it("normalizes names into url-safe slugs", () => {
    expect(slugify("Demo Warung Barokah!")).toBe("demo-warung-barokah");
    expect(slugify("  Café & Co  ")).toBe("cafe-co");
    expect(slugify("!!!")).toBe("");
  });

  it("caps slug length", () => {
    expect(slugify("a".repeat(200))).toHaveLength(80);
  });
});

describe("AppError", () => {
  it("maps domain codes to tRPC errors", () => {
    const notFound = appErrorToTRPCError(
      new AppError("NOT_FOUND", "Data tidak ditemukan", { httpStatus: 404 }),
    );
    expect(notFound).toBeInstanceOf(TRPCError);
    expect(notFound.code).toBe("NOT_FOUND");
    expect(notFound.message).toBe("Data tidak ditemukan");
    expect(notFound.cause).toBeInstanceOf(AppError);

    const conflict = appErrorToTRPCError(
      new AppError("CONFLICT", "Sudah ada", { httpStatus: 409 }),
    );
    expect(conflict.code).toBe("CONFLICT");

    const domain = appErrorToTRPCError(
      new AppError("INSUFFICIENT_STOCK", "Stok tidak cukup", {
        httpStatus: 409,
        details: { requested: 5 },
      }),
    );
    expect(domain.code).toBe("BAD_REQUEST");
    expect((domain.cause as AppError).details).toEqual({ requested: 5 });
  });
});
