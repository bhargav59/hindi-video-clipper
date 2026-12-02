import { Buffer } from "node:buffer";

type AiBinding = {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
};

type Env = {
  AI: AiBinding;
  SERVICE_TOKEN: string;
  TRANSCRIBE_MODEL?: string;
  CLIP_MODEL?: string;
};

type TranscriptSegment = {
  start: number;
  end: number;
  text: string;
};

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

function isAuthorized(request: Request, token: string): boolean {
  const expected = `Bearer ${token}`;
  const actual = request.headers.get("authorization") ?? "";
  if (!token || actual.length !== expected.length) return false;
  let mismatch = 0;
  for (let index = 0; index < expected.length; index += 1) {
    mismatch |= expected.charCodeAt(index) ^ actual.charCodeAt(index);
  }
  return mismatch === 0;
}

function getString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function getRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;
}

async function transcribe(request: Request, env: Env): Promise<Response> {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > 8 * 1024 * 1024) {
    return jsonResponse({ error: "Audio chunk exceeds the 8 MiB limit" }, 413);
  }

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > 8 * 1024 * 1024) {
    return jsonResponse({ error: "Audio chunk is empty or too large" }, 413);
  }

  const language = request.headers.get("x-audio-language") ?? undefined;
  const result = getRecord(
    await env.AI.run(env.TRANSCRIBE_MODEL ?? "@cf/openai/whisper-large-v3-turbo", {
      audio: Buffer.from(bytes).toString("base64"),
      task: "transcribe",
      ...(language && language !== "mix" ? { language } : {}),
      vad_filter: true,
    })
  );
  const transcriptionInfo = getRecord(result?.transcription_info);
  const text = getString(result?.text) ?? getString(transcriptionInfo?.text);
  if (!text) {
    return jsonResponse({ error: "Transcription service returned no text" }, 502);
  }

  const segments = Array.isArray(result?.segments)
    ? result.segments.flatMap((item): TranscriptSegment[] => {
        const segment = getRecord(item);
        const start = Number(segment?.start);
        const end = Number(segment?.end);
        const segmentText = getString(segment?.text);
        return Number.isFinite(start) && Number.isFinite(end) && segmentText
          ? [{ start, end, text: segmentText }]
          : [];
      })
    : [];
  return jsonResponse({ text, segments });
}

async function detectClips(request: Request, env: Env): Promise<Response> {
  const input = getRecord(await request.json());
  const segments = input?.segments;
  if (!Array.isArray(segments) || segments.length === 0 || segments.length > 2000) {
    return jsonResponse({ error: "Expected 1 to 2000 transcript segments" }, 400);
  }

  const transcript = segments
    .map(item => {
      const segment = getRecord(item);
      if (!segment) return "";
      return `[${Number(segment.start).toFixed(2)}-${Number(segment.end).toFixed(2)}] ${String(segment.text ?? "")}`;
    })
    .join("\n");
  if (transcript.length > 48_000) {
    return jsonResponse({ error: "Transcript exceeds the clip-detection limit" }, 413);
  }

  const result = getRecord(
    await env.AI.run(env.CLIP_MODEL ?? "@cf/meta/llama-3.1-8b-instruct", {
      messages: [
        {
          role: "system",
          content:
            "Find up to 8 self-contained, engaging short-video moments. Return only valid JSON with a clips array. Each clip must have title, description, startSeconds, endSeconds, and viralityScore (0-100). Use the supplied timestamps; do not invent times. Prefer 20-60 second clips and preserve the original language.",
        },
        { role: "user", content: transcript },
      ],
      temperature: 0.2,
      max_tokens: 2048,
    })
  );
  const responseText = getString(result?.response);
  if (!responseText) {
    return jsonResponse({ error: "Clip detection returned no response" }, 502);
  }

  const jsonText = responseText.match(/\{[\s\S]*\}/)?.[0];
  if (!jsonText) {
    return jsonResponse({ error: "Clip detection returned invalid JSON" }, 502);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return jsonResponse({ error: "Clip detection returned invalid JSON" }, 502);
  }

  const clips = getRecord(parsed)?.clips;
  if (!Array.isArray(clips)) {
    return jsonResponse({ error: "Clip detection response has no clips array" }, 502);
  }
  return jsonResponse({ clips });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!isAuthorized(request, env.SERVICE_TOKEN)) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }
    if (request.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    try {
      const path = new URL(request.url).pathname;
      if (path === "/transcribe") return await transcribe(request, env);
      if (path === "/detect-clips") return await detectClips(request, env);
      return jsonResponse({ error: "Not found" }, 404);
    } catch (error) {
      console.error("[AI Worker] Request failed:", error);
      return jsonResponse({ error: "AI processing failed" }, 502);
    }
  },
};

