import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { getSessionCookieOptions } from "./cookies";

describe("getSessionCookieOptions", () => {
  it("uses a lax cookie for local HTTP requests", () => {
    const request = { protocol: "http", headers: {} } as Request;

    expect(getSessionCookieOptions(request)).toMatchObject({
      sameSite: "lax",
      secure: false,
    });
  });

  it("uses a secure cross-site cookie for HTTPS requests", () => {
    const request = { protocol: "https", headers: {} } as Request;

    expect(getSessionCookieOptions(request)).toMatchObject({
      sameSite: "none",
      secure: true,
    });
  });
});
