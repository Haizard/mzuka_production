import { describe, expect, it } from "vitest";
import { resolveDatabaseUrl } from "../lib/db";

describe("resolveDatabaseUrl", () => {
  it("prefers DATABASE_URL when it is available", () => {
    const resolved = resolveDatabaseUrl({
      DATABASE_URL: "postgresql://primary.example/db",
      POSTGRES_URL: "postgresql://fallback.example/db",
    });

    expect(resolved).toBe("postgresql://primary.example/db");
  });

  it("falls back to POSTGRES_URL when DATABASE_URL is missing", () => {
    const resolved = resolveDatabaseUrl({
      POSTGRES_URL: "postgresql://fallback.example/db",
    });

    expect(resolved).toBe("postgresql://fallback.example/db");
  });

  it("uses DATABASE_URL when it is present and valid", () => {
    const resolved = resolveDatabaseUrl({
      DATABASE_URL: "postgresql://primary.example/db",
      DIRECT_URL: "postgresql://direct.example/db",
      SESSION_POOLER_URL: "postgresql://session.example/db",
    });

    expect(resolved).toBe("postgresql://primary.example/db");
  });

  it("uses DIRECT_URL when DATABASE_URL is missing", () => {
    const resolved = resolveDatabaseUrl({
      DIRECT_URL: "postgresql://direct.example/db",
      SESSION_POOLER_URL: "postgresql://session.example/db",
    });

    expect(resolved).toBe("postgresql://direct.example/db");
  });

  it("prefers a pooler URL over an unreachable Supabase direct host", () => {
    const resolved = resolveDatabaseUrl({
      DATABASE_URL: "postgresql://postgres:pw@db.abcdefghijklmnop.supabase.co:5432/postgres",
      SESSION_POOLER_URL: "postgresql://postgres.abcdefghijklmnop:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres",
    });

    expect(resolved).toBe(
      "postgresql://postgres.abcdefghijklmnop:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres",
    );
  });

  it("keeps DATABASE_URL when it is not a Supabase direct host", () => {
    const resolved = resolveDatabaseUrl({
      DATABASE_URL: "postgresql://postgres:pw@db.internal.example:5432/postgres",
      SESSION_POOLER_URL: "postgresql://session.example/db",
    });

    expect(resolved).toBe("postgresql://postgres:pw@db.internal.example:5432/postgres");
  });

  it("uses SESSION_POOLER_URL when no higher-priority URL is present", () => {
    const resolved = resolveDatabaseUrl({
      SESSION_POOLER_URL: "postgresql://session.example/db",
    });

    expect(resolved).toBe("postgresql://session.example/db");
  });
});
