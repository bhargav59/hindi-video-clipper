import { afterEach, describe, expect, it, vi } from "vitest";
import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { HttpError } from "../../shared/_core/errors";

const options = {
  req: { headers: { cookie: "" } },
  res: {},
} as CreateExpressContextOptions;

vi.mock("./sdk", () => ({
  sdk: { authenticateRequest: vi.fn() },
}));

import { createContext } from "./context";
import { sdk } from "./sdk";

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(sdk.authenticateRequest).mockReset();
});

describe("createContext", () => {
  it("treats an invalid session as unauthenticated", async () => {
    vi.spyOn(sdk, "authenticateRequest").mockRejectedValue(new HttpError(403, "Invalid session"));

    await expect(createContext(options)).resolves.toMatchObject({ user: null });
  });

  it("propagates authentication infrastructure failures", async () => {
    const error = new Error("Database unavailable");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(sdk, "authenticateRequest").mockRejectedValue(error);

    await expect(createContext(options)).rejects.toBe(error);
  });
});
