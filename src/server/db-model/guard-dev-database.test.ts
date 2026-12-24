import { describe, expect, it } from "vitest";
// @ts-expect-error plain ES module without type declarations
import { assessDatabaseUrl, maskDatabaseUrl } from "../../../prisma/baseline/guard-dev-database.mjs";

const ok = (url: string, env: Record<string, string> = {}) => assessDatabaseUrl(url, env).ok as boolean;

describe("development-database guard (refuses anything that is not clearly a dev/test database)", () => {
  it("accepts local development databases", () => {
    expect(ok("postgresql://u:p@localhost:5432/steelflow")).toBe(true); // docker-compose default
    expect(ok("postgresql://u:p@127.0.0.1:5432/steelflow_dev?schema=public")).toBe(true);
    expect(ok("postgres://u:p@host.docker.internal/app_test")).toBe(true);
    expect(ok("postgresql://u:p@db:5432/steelflow_local")).toBe(true);
  });
  it("refuses remote hosts, production-looking names and unknown names", () => {
    expect(ok("postgresql://u:p@db.example.com:5432/steelflow_dev")).toBe(false);
    expect(ok("postgresql://u:p@10.0.0.5:5432/steelflow_dev")).toBe(false);
    expect(ok("postgresql://u:p@localhost:5432/steelflow_prod")).toBe(false);
    expect(ok("postgresql://u:p@localhost:5432/dev_prod")).toBe(false);
    expect(ok("postgresql://u:p@localhost:5432/customers")).toBe(false);
  });
  it("refuses in NODE_ENV=production, with no URL, with a bad URL or another protocol", () => {
    expect(ok("postgresql://u:p@localhost:5432/steelflow_dev", { NODE_ENV: "production" })).toBe(false);
    expect(assessDatabaseUrl(undefined, {}).reasons).toContain("DATABASE_URL is not set");
    expect(ok("not a url")).toBe(false);
    expect(ok("mysql://u:p@localhost:3306/steelflow_dev")).toBe(false);
  });
  it("explains every reason and never leaks the password", () => {
    const v = assessDatabaseUrl("postgresql://u:secret@db.example.com/live", {});
    expect(v.reasons.length).toBeGreaterThanOrEqual(2);
    expect(maskDatabaseUrl("postgresql://u:secret@localhost/x")).not.toContain("secret");
  });
});
