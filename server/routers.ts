import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router, protectedProcedure } from "./_core/trpc";
import { z } from "zod";
import * as db from "./db";
import { TRPCError } from "@trpc/server";
import { randomUUID } from "node:crypto";
import {
  copyObject,
  createDownloadUrl,
  createUploadUrl,
  deleteObject,
  getObjectMetadata,
} from "./storage";

const MAX_VIDEO_SIZE = 2 * 1024 * 1024 * 1024;
const VIDEO_CONTENT_TYPES = ["video/mp4", "video/webm", "video/quicktime"] as const;

export const appRouter = router({
  system: systemRouter,
  
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  // Video management procedures
  video: router({
    // Create a new video record (for upload initialization)
    create: protectedProcedure
      .input(z.object({
        title: z.string().trim().min(1).max(255),
        description: z.string().max(10_000).optional(),
        sourceType: z.literal("upload"),
        language: z.enum(["hi", "en", "mix"]).default("hi"),
      }))
      .mutation(async ({ ctx, input }) => {
        const videoId = await db.createVideo({
          userId: ctx.user.id,
          title: input.title,
          description: input.description,
          sourceType: input.sourceType,
          language: input.language,
          status: "uploading",
          transcriptionStatus: "pending",
        });
        return { success: true, videoId };
      }),

    requestUpload: protectedProcedure
      .input(z.object({
        videoId: z.number().int().positive(),
        contentType: z.enum(VIDEO_CONTENT_TYPES),
        fileSize: z.number().int().positive().max(MAX_VIDEO_SIZE),
      }))
      .mutation(async ({ ctx, input }) => {
        const video = await db.getVideoById(input.videoId);
        if (!video) throw new TRPCError({ code: "NOT_FOUND" });
        if (video.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        if (video.status !== "uploading") {
          throw new TRPCError({ code: "CONFLICT", message: "Video is no longer accepting uploads" });
        }

        const fileKey = `users/${ctx.user.id}/videos/${video.id}/uploads/${randomUUID()}`;
        await db.updateVideoStatus(video.id, "uploading", undefined, {
          fileKey,
          fileSize: input.fileSize,
          mimeType: input.contentType,
        });
        const uploadUrl = await createUploadUrl(fileKey, input.contentType);
        return { uploadUrl, fileKey };
      }),

    completeUpload: protectedProcedure
      .input(z.object({ videoId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const video = await db.getVideoById(input.videoId);
        if (!video) throw new TRPCError({ code: "NOT_FOUND" });
        if (video.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        if (video.status !== "uploading") {
          throw new TRPCError({ code: "CONFLICT", message: "Video upload has already been completed" });
        }
        if (!video.fileKey || !video.fileSize || !video.mimeType) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Upload was not initialized" });
        }

        const metadata = await getObjectMetadata(video.fileKey);
        if (metadata.contentLength !== video.fileSize || metadata.contentLength > MAX_VIDEO_SIZE) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Uploaded file size does not match the initialized upload" });
        }
        if (metadata.contentType !== video.mimeType) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Uploaded file type does not match the initialized upload" });
        }

        const finalKey = `users/${ctx.user.id}/videos/${video.id}/source-${randomUUID()}`;
        await copyObject(video.fileKey, finalKey);
        let queued: boolean;
        try {
          queued = await db.completeVideoUpload(video.id, ctx.user.id, {
            fileKey: finalKey,
            fileSize: metadata.contentLength,
            mimeType: metadata.contentType,
          });
        } catch (error) {
          await deleteObject(finalKey).catch(cleanupError => {
            console.error("[Storage] Failed to remove unqueued video object:", cleanupError);
          });
          throw error;
        }
        if (!queued) {
          await deleteObject(finalKey);
          throw new TRPCError({ code: "CONFLICT", message: "Video upload has already been completed" });
        }
        await deleteObject(video.fileKey).catch(error => {
          console.error("[Storage] Failed to remove staged upload:", error);
        });
        return { success: true };
      }),

    failUpload: protectedProcedure
      .input(z.object({ videoId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const video = await db.getVideoById(input.videoId);
        if (!video) throw new TRPCError({ code: "NOT_FOUND" });
        if (video.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        if (video.status === "uploading") {
          if (video.fileKey) {
            await deleteObject(video.fileKey).catch(error => {
              console.error("[Storage] Failed to remove failed upload:", error);
            });
          }
          await db.updateVideoStatus(video.id, "failed", "Upload did not complete");
        }
        return { success: true };
      }),

    // Get user's videos
    list: protectedProcedure
      .query(async ({ ctx }) => {
        return await db.getUserVideos(ctx.user.id);
      }),

    // Get single video details
    get: protectedProcedure
      .input(z.object({ videoId: z.number() }))
      .query(async ({ ctx, input }) => {
        const video = await db.getVideoById(input.videoId);
        if (!video) throw new TRPCError({ code: "NOT_FOUND" });
        if (video.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        return video;
      }),
  }),

  // Clip management procedures
  clip: router({
    // Get clips for a video
    listByVideo: protectedProcedure
      .input(z.object({ videoId: z.number() }))
      .query(async ({ ctx, input }) => {
        const video = await db.getVideoById(input.videoId);
        if (!video) throw new TRPCError({ code: "NOT_FOUND" });
        if (video.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        return await db.getClipsByVideoId(input.videoId);
      }),

    // Get user's all clips
    list: protectedProcedure
      .query(async ({ ctx }) => {
        return await db.getUserClips(ctx.user.id);
      }),

    // Get single clip details
    get: protectedProcedure
      .input(z.object({ clipId: z.number() }))
      .query(async ({ ctx, input }) => {
        const clip = await db.getClipById(input.clipId);
        if (!clip) throw new TRPCError({ code: "NOT_FOUND" });
        if (clip.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        
        const video = await db.getVideoById(clip.videoId);
        if (!video?.fileKey) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Source video is unavailable" });
        }
        const subtitles = await db.getSubtitlesByClipId(input.clipId);
        return {
          ...clip,
          video: {
            duration: video.duration,
            url: await createDownloadUrl(video.fileKey),
          },
          subtitles,
        };
      }),

    // Create a clip
    create: protectedProcedure
      .input(z.object({
        videoId: z.number(),
        title: z.string().trim().min(1).max(255),
        description: z.string().max(2_000).optional(),
        startTime: z.number().int().nonnegative(),
        endTime: z.number().int().positive(),
        contentType: z.enum(["highlight", "trending", "topic", "custom"]).default("custom"),
        language: z.enum(["hi", "en", "mix"]).default("hi"),
        autoGenerated: z.boolean().default(false),
      }).refine(input => input.endTime > input.startTime, {
        message: "End time must be after start time",
        path: ["endTime"],
      }))
      .mutation(async ({ ctx, input }) => {
        const video = await db.getVideoById(input.videoId);
        if (!video) throw new TRPCError({ code: "NOT_FOUND" });
        if (video.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        if (video.status !== "ready" || !video.duration) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Video is not ready for clipping" });
        }
        if (
          input.endTime - input.startTime > 180_000 ||
          input.endTime > video.duration * 1000
        ) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Clip timestamps must be within the source video" });
        }

        const clipId = await db.createClip({
          videoId: input.videoId,
          userId: ctx.user.id,
          title: input.title,
          description: input.description,
          startTime: input.startTime,
          endTime: input.endTime,
          duration: input.endTime - input.startTime,
          contentType: input.contentType,
          language: input.language,
          autoGenerated: input.autoGenerated,
        });
        return { success: true, clipId };
      }),

    update: protectedProcedure
      .input(z.object({
        clipId: z.number().int().positive(),
        title: z.string().trim().min(1).max(255),
        description: z.string().optional(),
        startTime: z.number().int().nonnegative(),
        endTime: z.number().int().positive(),
      }).refine(input => input.endTime > input.startTime, {
        message: "End time must be after start time",
        path: ["endTime"],
      }))
      .mutation(async ({ ctx, input }) => {
        const clip = await db.getClipById(input.clipId);
        if (!clip) throw new TRPCError({ code: "NOT_FOUND" });
        if (clip.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        const video = await db.getVideoById(clip.videoId);
        if (
          !video?.duration ||
          input.endTime > video.duration * 1000 ||
          input.endTime - input.startTime > 180_000
        ) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Clip must be within the source video and no longer than 180 seconds" });
        }
        await db.updateClip(input.clipId, {
          title: input.title,
          description: input.description,
          startTime: input.startTime,
          endTime: input.endTime,
          duration: input.endTime - input.startTime,
        });
        return { success: true };
      }),
  }),

  // Subtitle management procedures
  subtitle: router({
    // Get subtitles for a clip
    listByClip: protectedProcedure
      .input(z.object({ clipId: z.number() }))
      .query(async ({ ctx, input }) => {
        const clip = await db.getClipById(input.clipId);
        if (!clip) throw new TRPCError({ code: "NOT_FOUND" });
        if (clip.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        return await db.getSubtitlesByClipId(input.clipId);
      }),

    // Create subtitles for a clip
    create: protectedProcedure
      .input(z.object({
        clipId: z.number(),
        language: z.enum(["hi", "en", "mix"]),
        format: z.enum(["srt", "vtt", "ass"]).default("srt"),
        content: z.string().max(1_000_000),
        style: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const clip = await db.getClipById(input.clipId);
        if (!clip) throw new TRPCError({ code: "NOT_FOUND" });
        if (clip.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });

        const subtitleId = await db.createSubtitle({
          clipId: input.clipId,
          language: input.language,
          format: input.format,
          content: input.content,
          style: input.style,
        });
        return { success: true, subtitleId };
      }),

    updateStyle: protectedProcedure
      .input(z.object({
        subtitleId: z.number().int().positive(),
        style: z.enum(["default", "bold", "outline", "shadow"]),
      }))
      .mutation(async ({ ctx, input }) => {
        const subtitle = await db.getSubtitleById(input.subtitleId);
        if (!subtitle) throw new TRPCError({ code: "NOT_FOUND" });
        const clip = await db.getClipById(subtitle.clipId);
        if (!clip) throw new TRPCError({ code: "NOT_FOUND" });
        if (clip.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        await db.updateSubtitleStyle(input.subtitleId, input.style);
        return { success: true };
      }),
  }),

  // Export management procedures
  export: router({
    // Get exports for a clip
    listByClip: protectedProcedure
      .input(z.object({ clipId: z.number() }))
      .query(async ({ ctx, input }) => {
        const clip = await db.getClipById(input.clipId);
        if (!clip) throw new TRPCError({ code: "NOT_FOUND" });
        if (clip.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        const clipExports = await db.getExportsByClipId(input.clipId);
        return Promise.all(
          clipExports.map(async exportRecord => ({
            ...exportRecord,
            fileUrl:
              exportRecord.status === "completed" && exportRecord.fileKey
                ? await createDownloadUrl(exportRecord.fileKey)
                : null,
          }))
        );
      }),

    // Create an export job
    create: protectedProcedure
      .input(z.object({
        clipId: z.number(),
        format: z.enum(["vertical", "portrait", "landscape", "shorts", "instagram", "whatsapp", "facebook"]),
        resolution: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const clip = await db.getClipById(input.clipId);
        if (!clip) throw new TRPCError({ code: "NOT_FOUND" });
        if (clip.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        const video = await db.getVideoById(clip.videoId);
        if (video?.status !== "ready") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Source video is not ready to export" });
        }

        const exportId = await db.createExportJob({
          clipId: input.clipId,
          userId: ctx.user.id,
          format: input.format,
          resolution: input.resolution,
          status: "queued",
        });
        return { success: true, exportId };
      }),
  }),

  // User preferences
  preferences: router({
    get: protectedProcedure
      .query(async ({ ctx }) => {
        return await db.getUserPreferences(ctx.user.id);
      }),

    update: protectedProcedure
      .input(z.object({
        preferredLanguage: z.string().optional(),
        defaultExportFormat: z.string().optional(),
        defaultSubtitleLanguage: z.string().optional(),
        autoGenerateClips: z.boolean().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.createOrUpdateUserPreferences(ctx.user.id, input);
        return { success: true };
      }),
  }),

  // Transcription procedures
  transcription: router({
    get: protectedProcedure
      .input(z.object({ videoId: z.number() }))
      .query(async ({ ctx, input }) => {
        const video = await db.getVideoById(input.videoId);
        if (!video) throw new TRPCError({ code: "NOT_FOUND" });
        if (video.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        return await db.getTranscriptionByVideoId(input.videoId);
      }),
  }),
});

export type AppRouter = typeof appRouter;
