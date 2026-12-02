import "dotenv/config";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as db from "../server/db";
import { ENV } from "../server/_core/env";
import {
  downloadObjectToFile,
  uploadFile,
} from "../server/storage";

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_CLIPS_PER_VIDEO = 8;
const AUDIO_CHUNK_SECONDS = 480;
const MAX_RETRIES = 3;
const POLL_INTERVAL_MS = 2000;
const HEARTBEAT_INTERVAL_MS = 20_000;
const STALE_JOB_TIMEOUT_MS = 3 * 60_000;

type Segment = { start: number; end: number; text: string };
type SuggestedClip = {
  title: string;
  description: string;
  startSeconds: number;
  endSeconds: number;
  viralityScore: number;
};
type WorkerJob = NonNullable<Awaited<ReturnType<typeof db.claimNextProcessingJob>>>;

const EXPORT_DIMENSIONS: Record<string, [number, number]> = {
  vertical: [1080, 1920],
  portrait: [1080, 1350],
  landscape: [1920, 1080],
  shorts: [1080, 1920],
  instagram: [1080, 1920],
  whatsapp: [1080, 1920],
  facebook: [1200, 628],
};

function assertWorkerEnvironment(): void {
  const required = [
    ["DATABASE_URL", ENV.databaseUrl],
    ["R2_ENDPOINT", ENV.r2Endpoint],
    ["R2_BUCKET", ENV.r2Bucket],
    ["R2_ACCESS_KEY_ID", ENV.r2AccessKeyId],
    ["R2_SECRET_ACCESS_KEY", ENV.r2SecretAccessKey],
    ["CLOUDFLARE_AI_WORKER_URL", ENV.aiWorkerUrl],
    ["CLOUDFLARE_AI_SERVICE_TOKEN", ENV.aiWorkerToken],
  ] as const;
  const missing = required.filter(([, value]) => !value.trim()).map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(`Missing worker environment variables: ${missing.join(", ")}`);
  }
}

function runCommand(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", chunk => {
      stdout = (stdout + String(chunk)).slice(-32_000);
    });
    child.stderr.on("data", chunk => {
      stderr = (stderr + String(chunk)).slice(-8_000);
    });
    child.once("error", reject);
    child.once("close", code => {
      if (code === 0) {
        resolve(stdout.trim());
      } else {
        reject(new Error(`${command} exited with ${code}: ${stderr.trim()}`));
      }
    });
  });
}

async function getVideoDurationSeconds(path: string): Promise<number> {
  const output = await runCommand("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    path,
  ]);
  const duration = Number(output);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("Could not read a valid source video duration");
  }
  return duration;
}

function endpoint(path: string): string {
  const baseUrl = ENV.aiWorkerUrl.endsWith("/")
    ? ENV.aiWorkerUrl
    : `${ENV.aiWorkerUrl}/`;
  return new URL(path, baseUrl).toString();
}

async function postAiRequest(path: string, body: BodyInit, contentType: string, extraHeaders: Record<string, string> = {}) {
  const response = await fetch(endpoint(path), {
    method: "POST",
    headers: {
      authorization: `Bearer ${ENV.aiWorkerToken}`,
      "content-type": contentType,
      ...extraHeaders,
    },
    body,
    signal: AbortSignal.timeout(180_000),
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 1000);
    throw new Error(`Cloudflare AI service failed (${response.status}): ${detail}`);
  }
  return response.json() as Promise<unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function parseSegments(value: unknown): Segment[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => {
    if (!isRecord(item)) return [];
    const start = Number(item.start);
    const end = Number(item.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];
    if (typeof item.text !== "string" || !item.text.trim()) return [];
    return [{ start, end, text: item.text.trim() }];
  });
}

async function transcribeAudio(
  audioPath: string,
  language: string,
  offsetSeconds: number
): Promise<{ text: string; segments: Segment[] }> {
  const audio = await readFile(audioPath);
  const result = await postAiRequest(
    "transcribe",
    Uint8Array.from(audio).buffer,
    "audio/mpeg",
    { "x-audio-language": language }
  );
  if (!isRecord(result) || typeof result.text !== "string" || !result.text.trim()) {
    throw new Error("Cloudflare AI service returned an invalid transcript");
  }
  const segments = parseSegments(result.segments).map(segment => ({
    ...segment,
    start: segment.start + offsetSeconds,
    end: segment.end + offsetSeconds,
  }));
  if (segments.length === 0) {
    throw new Error("Transcription returned no timestamped segments");
  }
  return { text: result.text.trim(), segments };
}

function parseSuggestedClips(value: unknown): SuggestedClip[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => {
    if (!isRecord(item)) return [];
    const startSeconds = Number(item.startSeconds);
    const endSeconds = Number(item.endSeconds);
    const viralityScore = Number(item.viralityScore);
    if (
      typeof item.title !== "string" ||
      typeof item.description !== "string" ||
      !Number.isFinite(startSeconds) ||
      !Number.isFinite(endSeconds) ||
      !Number.isFinite(viralityScore)
    ) {
      return [];
    }
    return [{
      title: item.title.trim().slice(0, 255),
      description: item.description.trim().slice(0, 2000),
      startSeconds,
      endSeconds,
      viralityScore: Math.min(100, Math.max(0, viralityScore)),
    }];
  });
}

async function detectClipSuggestions(segments: Segment[]): Promise<SuggestedClip[]> {
  const windowSizeSeconds = 300;
  const overlapSeconds = 30;
  const lastEnd = segments.at(-1)?.end ?? 0;
  const suggestions: SuggestedClip[] = [];

  for (let windowStart = 0; windowStart < lastEnd; windowStart += windowSizeSeconds) {
    const windowEnd = Math.min(lastEnd, windowStart + windowSizeSeconds + overlapSeconds);
    const windowSegments = segments.filter(
      segment => segment.end > windowStart && segment.start < windowEnd
    );
    if (windowSegments.length === 0) continue;

    const result = await postAiRequest(
      "detect-clips",
      JSON.stringify({ segments: windowSegments }),
      "application/json"
    );
    if (isRecord(result)) {
      suggestions.push(...parseSuggestedClips(result.clips));
    }
  }

  const unique = new Map<string, SuggestedClip>();
  for (const clip of suggestions) {
    const start = Math.floor(clip.startSeconds);
    const key = `${start}:${Math.floor(clip.endSeconds)}`;
    const existing = unique.get(key);
    if (!existing || clip.viralityScore > existing.viralityScore) {
      unique.set(key, clip);
    }
  }
  return [...unique.values()]
    .sort((left, right) => right.viralityScore - left.viralityScore)
    .slice(0, MAX_CLIPS_PER_VIDEO);
}

function srtTimestamp(seconds: number): string {
  const milliseconds = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  const wholeSeconds = Math.floor((milliseconds % 60_000) / 1000);
  const remainder = milliseconds % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(wholeSeconds).padStart(2, "0")},${String(remainder).padStart(3, "0")}`;
}

function buildClipSubtitles(segments: Segment[], start: number, end: number): string {
  return segments
    .filter(segment => segment.end > start && segment.start < end)
    .map((segment, index) => {
      const localStart = Math.max(segment.start, start) - start;
      const localEnd = Math.min(segment.end, end) - start;
      const text = segment.text.replace(/[\r\n]+/g, " ").trim();
      return `${index + 1}\n${srtTimestamp(localStart)} --> ${srtTimestamp(localEnd)}\n${text}`;
    })
    .join("\n\n");
}

async function processVideoJob(job: WorkerJob): Promise<void> {
  if (!job.videoId) throw new Error("Transcription job has no video ID");
  const video = await db.getVideoById(job.videoId);
  if (!video?.fileKey) throw new Error("Video source file is unavailable");

  await db.updateVideoStatus(video.id, "processing");
  await db.updateTranscriptionStatus(video.id, "processing");
  await db.deleteAutoGeneratedClips(video.id);

  const workDir = await mkdtemp(join(tmpdir(), "hindi-clipper-"));
  try {
    const sourcePath = join(workDir, "source-video");
    await downloadObjectToFile(video.fileKey, sourcePath);
    if ((await stat(sourcePath)).size > MAX_UPLOAD_BYTES) {
      throw new Error("Stored video exceeds the 2 GiB processing limit");
    }
    const durationSeconds = await getVideoDurationSeconds(sourcePath);
    if (durationSeconds > 4 * 60 * 60) {
      throw new Error("Video is longer than the 4-hour processing limit");
    }
    await db.updateVideoStatus(video.id, "processing", undefined, {
      duration: Math.ceil(durationSeconds),
    });

    const audioPattern = join(workDir, "audio-%04d.mp3");
    await runCommand("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      sourcePath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-b:a",
      "32k",
      "-f",
      "segment",
      "-segment_time",
      String(AUDIO_CHUNK_SECONDS),
      "-reset_timestamps",
      "1",
      "-y",
      audioPattern,
    ]);

    const audioFiles = (await readdir(workDir))
      .filter(file => /^audio-\d{4}\.mp3$/.test(file))
      .sort();
    if (audioFiles.length === 0) {
      throw new Error("FFmpeg did not extract any audio chunks");
    }

    const transcriptParts: string[] = [];
    const segments: Segment[] = [];
    for (const [index, audioFile] of audioFiles.entries()) {
      const part = await transcribeAudio(
        join(workDir, audioFile),
        video.language,
        index * AUDIO_CHUNK_SECONDS
      );
      transcriptParts.push(part.text);
      segments.push(...part.segments);
      await db.updateProcessingJob(job.id, {
        status: "processing",
        progress: Math.min(65, Math.round(((index + 1) / audioFiles.length) * 65)),
      });
    }

    const fullText = transcriptParts.join("\n").trim();
    await db.createTranscription({
      videoId: video.id,
      language: video.language,
      fullText,
      segments: JSON.stringify(segments),
    });

    const suggestions = await detectClipSuggestions(segments);
    for (const suggestion of suggestions) {
      const startSeconds = Math.max(0, suggestion.startSeconds);
      const endSeconds = Math.min(durationSeconds, suggestion.endSeconds);
      const clipDuration = endSeconds - startSeconds;
      if (clipDuration < 8 || clipDuration > 180 || endSeconds > durationSeconds) continue;

      const startTime = Math.floor(startSeconds * 1000);
      const endTime = Math.floor(endSeconds * 1000);
      const clipId = await db.createClip({
        videoId: video.id,
        userId: video.userId,
        title: suggestion.title || "Suggested clip",
        description: suggestion.description || undefined,
        startTime,
        endTime,
        duration: endTime - startTime,
        viralityScore: suggestion.viralityScore.toFixed(2),
        contentType: "highlight",
        language: video.language,
        autoGenerated: true,
      });
      const subtitleContent = buildClipSubtitles(segments, startSeconds, endSeconds);
      if (subtitleContent) {
        await db.createSubtitle({
          clipId,
          language: video.language,
          format: "srt",
          content: subtitleContent,
          style: "default",
        });
      }
    }

    await db.updateTranscriptionStatus(video.id, "completed");
    await db.updateVideoStatus(video.id, "ready");
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

function escapeFilterPath(path: string): string {
  return path.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

async function processExportJob(job: WorkerJob): Promise<void> {
  if (!job.exportId) throw new Error("Export job has no export ID");
  const exportRecord = await db.getExportById(job.exportId);
  if (!exportRecord) throw new Error("Export record was not found");
  const clip = await db.getClipById(exportRecord.clipId);
  if (!clip) throw new Error("Clip was not found for export");
  const video = await db.getVideoById(clip.videoId);
  if (!video?.fileKey) throw new Error("Source video file is unavailable");

  await db.updateExportStatus(exportRecord.id, "processing");
  const workDir = await mkdtemp(join(tmpdir(), "hindi-clipper-export-"));
  try {
    const sourcePath = join(workDir, "source-video");
    const outputPath = join(workDir, "export.mp4");
    await downloadObjectToFile(video.fileKey, sourcePath);
    await db.updateProcessingJob(job.id, { status: "processing", progress: 20 });

    const [width, height] = EXPORT_DIMENSIONS[exportRecord.format] ?? EXPORT_DIMENSIONS.vertical;
    const filterParts = [
      `scale=${width}:${height}:force_original_aspect_ratio=increase`,
      `crop=${width}:${height}`,
      "setsar=1",
    ];
    const subtitles = await db.getSubtitlesByClipId(clip.id);
    const subtitle = subtitles.find(item => item.language === clip.language && item.format === "srt");
    if (subtitle) {
      const subtitlePath = join(workDir, "captions.srt");
      await writeFile(subtitlePath, subtitle.content, "utf8");
      filterParts.push(`subtitles='${escapeFilterPath(subtitlePath)}'`);
    }

    const startSeconds = clip.startTime / 1000;
    const durationSeconds = clip.duration / 1000;
    await runCommand("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-ss",
      startSeconds.toFixed(3),
      "-i",
      sourcePath,
      "-t",
      durationSeconds.toFixed(3),
      "-map",
      "0:v:0",
      "-map",
      "0:a?",
      "-vf",
      filterParts.join(","),
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      "-y",
      outputPath,
    ]);
    await db.updateProcessingJob(job.id, { status: "processing", progress: 85 });

    const fileKey = `users/${exportRecord.userId}/exports/${exportRecord.id}.mp4`;
    await uploadFile(fileKey, outputPath, "video/mp4");
    await db.updateExportStatus(exportRecord.id, "completed", {
      fileKey,
      fileSize: (await stat(outputPath)).size,
    });
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

async function processJob(job: WorkerJob): Promise<void> {
  const heartbeat = setInterval(() => {
    void db.updateProcessingJob(job.id, { status: "processing" }).catch(error => {
      console.error(`[Worker] Heartbeat failed for job ${job.id}:`, error);
    });
  }, HEARTBEAT_INTERVAL_MS);

  try {
    if (job.jobType === "export") {
      await processExportJob(job);
    } else if (job.jobType === "transcription") {
      await processVideoJob(job);
    } else {
      throw new Error(`Unsupported processing job type: ${job.jobType}`);
    }
    await db.updateProcessingJob(job.id, { status: "completed", progress: 100, error: null });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown processing failure";
    console.error(`[Worker] Job ${job.id} failed:`, error);
    if (job.attempts < MAX_RETRIES) {
      await db.updateProcessingJob(job.id, {
        status: "queued",
        error: message.slice(0, 2000),
      });
    } else {
      await db.updateProcessingJob(job.id, {
        status: "failed",
        error: message.slice(0, 2000),
      });
      if (job.videoId) {
        await db.updateVideoStatus(job.videoId, "failed", message.slice(0, 2000));
        await db.updateTranscriptionStatus(job.videoId, "failed");
      }
      if (job.exportId) {
        await db.updateExportStatus(job.exportId, "failed", undefined, message.slice(0, 2000));
      }
    }
  } finally {
    clearInterval(heartbeat);
  }
}

async function sleep(milliseconds: number): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function recoverStaleJobs(): Promise<void> {
  const cutoff = new Date(Date.now() - STALE_JOB_TIMEOUT_MS);
  const staleJobs = await db.getStaleProcessingJobs(cutoff);
  for (const job of staleJobs) {
    if (job.attempts < MAX_RETRIES) {
      const requeued = await db.requeueStaleProcessingJob(job.id, cutoff);
      if (requeued) console.warn(`[Worker] Requeued stale job ${job.id}`);
      continue;
    }

    const error = "Processing stopped unexpectedly after the retry limit";
    const failed = await db.failStaleProcessingJob(job.id, cutoff, error);
    if (!failed) continue;
    if (job.videoId) {
      await db.updateVideoStatus(job.videoId, "failed", error);
      await db.updateTranscriptionStatus(job.videoId, "failed");
    }
    if (job.exportId) {
      await db.updateExportStatus(job.exportId, "failed", undefined, error);
    }
    console.error(`[Worker] Marked stale job ${job.id} as failed`);
  }
}

async function runWorker(): Promise<void> {
  assertWorkerEnvironment();
  console.log("[Worker] Processing worker started");
  let stopping = false;
  process.once("SIGINT", () => {
    stopping = true;
  });
  process.once("SIGTERM", () => {
    stopping = true;
  });

  let lastRecoveryTime = 0;
  while (!stopping) {
    if (Date.now() - lastRecoveryTime > 60_000) {
      await recoverStaleJobs();
      lastRecoveryTime = Date.now();
    }
    const job = await db.claimNextProcessingJob();
    if (job) {
      console.log(`[Worker] Claimed job ${job.id} (${job.jobType})`);
      await processJob(job);
    } else {
      await sleep(POLL_INTERVAL_MS);
    }
  }
  console.log("[Worker] Processing worker stopped");
}

runWorker().catch(error => {
  console.error("[Worker] Startup or polling failed:", error);
  process.exitCode = 1;
});

