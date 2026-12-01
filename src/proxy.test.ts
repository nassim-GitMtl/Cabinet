import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

describe("public home proxy", () => {
  it("keeps the home page public while protecting the staff application", () => {
    const home = proxy(new NextRequest("https://cuspide.example/"));
    expect(home.status).toBe(200);
    expect(home.headers.get("x-middleware-next")).toBe("1");

    const dashboard = proxy(new NextRequest("https://cuspide.example/dashboard"));
    expect(dashboard.status).toBe(307);
    expect(dashboard.headers.get("location")).toBe("https://cuspide.example/login");
  });

  it("serves the home page screenshots to visitors", () => {
    const response = proxy(new NextRequest("https://cuspide.example/marketing/agenda-fr.jpg"));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("keeps one-time tablet handoffs public", () => {
    for (const pathname of ["/forms/tablet/form-token", "/health/tablet/health-token"]) {
      const response = proxy(new NextRequest(`https://cuspide.example${pathname}`));
      expect(response.status).toBe(200);
      expect(response.headers.get("x-middleware-next")).toBe("1");
    }
  });
});
