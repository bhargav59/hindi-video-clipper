import { describe, expect, it, vi } from "vitest";
import worker from "./worker";

function createEnv(aiResult: unknown) {
  const run = vi.fn().mockResolvedValue(aiResult);
  return {
    env: {
      AI: { run },
      SERVICE_TOKEN: "test-service-token",
    },
    run,
  };
}

function authorizedHeaders(contentType: string): Headers {
  return new Headers({
    authorization: "Bearer test-service-token",
    "content-type": contentType,
  });
}

describe("Cloudflare AI worker", () => {
  it("rejects requests without the service token", async () => {
    const { env, run } = createEnv({ text: "ignored" });
    const response = await worker.fetch(
      new Request("https://worker.test/transcribe", {
        method: "POST",
        body: new Uint8Array([1, 2, 3]),
      }),
      env
    );

    expect(response.status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("returns timestamped transcription segments", async () => {
    const { env, run } = createEnv({
      text: "नमस्ते",
      segments: [{ start: 0.1, end: 1.2, text: "नमस्ते" }],
    });
    const response = await worker.fetch(
      new Request("https://worker.test/transcribe", {
        method: "POST",
        headers: authorizedHeaders("audio/mpeg"),
        body: new Uint8Array([1, 2, 3]),
      }),
      env
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      text: "नमस्ते",
      segments: [{ start: 0.1, end: 1.2, text: "नमस्ते" }],
    });
    expect(run).toHaveBeenCalledWith(
      "@cf/openai/whisper-large-v3-turbo",
      expect.objectContaining({ task: "transcribe" })
    );
  });

  it("returns generated clip suggestions as JSON", async () => {
    const { env } = createEnv({
      response: JSON.stringify({
        clips: [{
          title: "A useful moment",
          description: "An engaging point",
          startSeconds: 10,
          endSeconds: 40,
          viralityScore: 82,
        }],
      }),
    });
    const response = await worker.fetch(
      new Request("https://worker.test/detect-clips", {
        method: "POST",
        headers: authorizedHeaders("application/json"),
        body: JSON.stringify({
          segments: [{ start: 10, end: 40, text: "A transcript segment" }],
        }),
      }),
      env
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      clips: [{
        title: "A useful moment",
        description: "An engaging point",
        startSeconds: 10,
        endSeconds: 40,
        viralityScore: 82,
      }],
    });
  });
});
