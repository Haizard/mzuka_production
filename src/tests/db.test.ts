import { describe, expect, it } from "vitest";
import { findProjectRef, resolveDatabaseUrl } from "../lib/db";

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

  it("adds the project ref to a bare postgres user on the Supabase pooler", () => {
    const resolved = resolveDatabaseUrl({
      DATABASE_URL: "postgresql://postgres:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres",
      SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
    });

    expect(resolved).toBe(
      "postgresql://postgres.abcdefghijklmnopqrst:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres",
    );
  });

  it("takes the project ref from another Supabase URL", () => {
    const resolved = resolveDatabaseUrl({
      DATABASE_URL: "postgresql://postgres:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres",
      NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
      DIRECT_URL: "postgresql://postgres:pw@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
      NEXT_PUBLIC_SUPABASE_FALLBACK: "ignored",
    });

    expect(resolved).toBe(
      "postgresql://postgres.abcdefghijklmnopqrst:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres",
    );
  });

  it("does not change a pooler URL that already has a qualified user", () => {
    const resolved = resolveDatabaseUrl({
      DATABASE_URL: "postgresql://postgres.abcdefghijklmnopqrst:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres",
      SUPABASE_PROJECT_REF: "zzzzzzzzzzzzzzzzzzzz",
    });

    expect(resolved).toBe(
      "postgresql://postgres.abcdefghijklmnopqrst:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres",
    );
  });

  it("removes quotes that were copied from a .env file", () => {
    const resolved = resolveDatabaseUrl({
      DATABASE_URL: '"postgresql://postgres:pw@pool.example:5432/postgres"',
    });

    expect(resolved).toBe("postgresql://postgres:pw@pool.example:5432/postgres");
  });

  it("removes surrounding spaces and single quotes", () => {
    const resolved = resolveDatabaseUrl({
      DATABASE_URL: "  'postgresql://postgres:pw@pool.example:5432/postgres'\n",
    });

    expect(resolved).toBe("postgresql://postgres:pw@pool.example:5432/postgres");
  });

  it("throws when no variable holds a PostgreSQL URL", () => {
    expect(() => resolveDatabaseUrl({ DATABASE_URL: "not-a-url" })).toThrow(
      /No valid PostgreSQL connection string/,
    );
  });

  it("reads the project ref from a pooler user name", () => {
    expect(
      findProjectRef({
        X: "postgresql://postgres.abcdefghijklmnopqrst:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres",
      }),
    ).toBe("abcdefghijklmnopqrst");
  });
});
