import { describe, expect, it, beforeEach, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import * as db from "./db";

// Mock database functions
vi.mock("./db", () => ({
  createVideo: vi.fn(),
  completeVideoUpload: vi.fn(),
  getUserVideos: vi.fn(),
  getVideoById: vi.fn(),
  updateVideoStatus: vi.fn(),
  createClip: vi.fn(),
  updateClip: vi.fn(),
  getClipsByVideoId: vi.fn(),
  getClipById: vi.fn(),
  getUserClips: vi.fn(),
  createSubtitle: vi.fn(),
  getSubtitleById: vi.fn(),
  updateSubtitleStyle: vi.fn(),
  getSubtitlesByClipId: vi.fn(),
  createExport: vi.fn(),
  createExportJob: vi.fn(),
  getExportsByClipId: vi.fn(),
  updateExportStatus: vi.fn(),
  getUserPreferences: vi.fn(),
  createOrUpdateUserPreferences: vi.fn(),
  getTranscriptionByVideoId: vi.fn(),
  createTranscription: vi.fn(),
}));

const mockUser = {
  id: 1,
  openId: "test-user",
  email: "test@example.com",
  name: "Test User",
  loginMethod: "manus",
  role: "user" as const,
  createdAt: new Date(),
  updatedAt: new Date(),
  lastSignedIn: new Date(),
};

function createMockContext(user: typeof mockUser | null = mockUser): TrpcContext {
  return {
    user,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
}

describe("Video Router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should create a video with valid input", async () => {
    const ctx = createMockContext();
    const caller = appRouter.createCaller(ctx);

    vi.mocked(db.createVideo).mockResolvedValueOnce(1);

    const result = await caller.video.create({
      title: "Test Video",
      description: "Test Description",
      sourceType: "upload",
      language: "hi",
    });

    expect(result).toEqual({ success: true, videoId: 1 });
  });

  it("should list user videos", async () => {
    const ctx = createMockContext();
    const caller = appRouter.createCaller(ctx);

    const mockVideos = [
      {
        id: 1,
        userId: 1,
        title: "Video 1",
        description: null,
        duration: 300,
        language: "hi",
        sourceType: "upload",
        sourceUrl: null,
        fileKey: null,
        fileUrl: null,
        fileSize: null,
        mimeType: null,
        status: "ready",
        processingError: null,
        transcriptionStatus: "completed",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    vi.mocked(db.getUserVideos).mockResolvedValueOnce(mockVideos as any);

    const result = await caller.video.list();

    expect(result).toEqual(mockVideos);
    expect(db.getUserVideos).toHaveBeenCalledWith(1);
  });

  it("should get a single video by id", async () => {
    const ctx = createMockContext();
    const caller = appRouter.createCaller(ctx);

    const mockVideo = {
      id: 1,
      userId: 1,
      title: "Test Video",
      description: null,
      duration: 300,
      language: "hi",
      sourceType: "upload",
      sourceUrl: null,
      fileKey: null,
      fileUrl: null,
      fileSize: null,
      mimeType: null,
      status: "ready",
      processingError: null,
      transcriptionStatus: "completed",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    vi.mocked(db.getVideoById).mockResolvedValueOnce(mockVideo as any);

    const result = await caller.video.get({ videoId: 1 });

    expect(result).toEqual(mockVideo);
    expect(db.getVideoById).toHaveBeenCalledWith(1);
  });

  it("should prevent unauthorized access to other user's videos", async () => {
    const ctx = createMockContext();
    const caller = appRouter.createCaller(ctx);

    const otherUserVideo = {
      id: 1,
      userId: 999, // Different user
      title: "Other User's Video",
      description: null,
      duration: 300,
      language: "hi",
      sourceType: "upload",
      sourceUrl: null,
      fileKey: null,
      fileUrl: null,
      fileSize: null,
      mimeType: null,
      status: "ready",
      processingError: null,
      transcriptionStatus: "completed",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    vi.mocked(db.getVideoById).mockResolvedValueOnce(otherUserVideo as any);

    try {
      await caller.video.get({ videoId: 1 });
      expect.fail("Should have thrown FORBIDDEN error");
    } catch (error: any) {
      expect(error.code).toBe("FORBIDDEN");
    }
  });
});

describe("Clip Router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should create a clip", async () => {
    const ctx = createMockContext();
    const caller = appRouter.createCaller(ctx);

    const mockVideo = {
      id: 1,
      userId: 1,
      title: "Test Video",
      description: null,
      duration: 300,
      language: "hi",
      sourceType: "upload",
      sourceUrl: null,
      fileKey: null,
      fileUrl: null,
      fileSize: null,
      mimeType: null,
      status: "ready",
      processingError: null,
      transcriptionStatus: "completed",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    vi.mocked(db.getVideoById).mockResolvedValueOnce(mockVideo as any);
    vi.mocked(db.createClip).mockResolvedValueOnce(1);

    const result = await caller.clip.create({
      videoId: 1,
      title: "Test Clip",
      startTime: 0,
      endTime: 30000,
      contentType: "custom",
      language: "hi",
    });

    expect(result).toEqual({ success: true, clipId: 1 });
  });

  it("should list user clips", async () => {
    const ctx = createMockContext();
    const caller = appRouter.createCaller(ctx);

    const mockClips = [
      {
        id: 1,
        videoId: 1,
        userId: 1,
        title: "Clip 1",
        description: null,
        startTime: 0,
        endTime: 30000,
        duration: 30000,
        viralityScore: null,
        contentType: "custom",
        language: "hi",
        autoGenerated: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    vi.mocked(db.getUserClips).mockResolvedValueOnce(mockClips as any);

    const result = await caller.clip.list();

    expect(result).toEqual(mockClips);
    expect(db.getUserClips).toHaveBeenCalledWith(1);
  });
});

describe("Subtitle Router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should create subtitles for a clip", async () => {
    const ctx = createMockContext();
    const caller = appRouter.createCaller(ctx);

    const mockClip = {
      id: 1,
      videoId: 1,
      userId: 1,
      title: "Test Clip",
      description: null,
      startTime: 0,
      endTime: 30000,
      duration: 30000,
      viralityScore: null,
      contentType: "custom",
      language: "hi",
      autoGenerated: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    vi.mocked(db.getClipById).mockResolvedValueOnce(mockClip as any);
    vi.mocked(db.createSubtitle).mockResolvedValueOnce(1);
    vi.mocked(db.getSubtitlesByClipId).mockResolvedValueOnce([
      {
        id: 1,
        clipId: 1,
        language: "hi",
        format: "srt",
        content: "1\n00:00:00,000 --> 00:00:05,000\nTest subtitle",
        srtUrl: null,
        style: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ] as any);

    const result = await caller.subtitle.create({
      clipId: 1,
      language: "hi",
      format: "srt",
      content: "1\n00:00:00,000 --> 00:00:05,000\nTest subtitle",
    });

    expect(result.success).toBe(true);
    expect(result.subtitleId).toBe(1);
  });
});

describe("Export Router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should create an export job", async () => {
    const ctx = createMockContext();
    const caller = appRouter.createCaller(ctx);

    const mockClip = {
      id: 1,
      videoId: 1,
      userId: 1,
      title: "Test Clip",
      description: null,
      startTime: 0,
      endTime: 30000,
      duration: 30000,
      viralityScore: null,
      contentType: "custom",
      language: "hi",
      autoGenerated: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    vi.mocked(db.getClipById).mockResolvedValueOnce(mockClip as any);
    vi.mocked(db.getVideoById).mockResolvedValueOnce({
      id: 1,
      userId: 1,
      title: "Source",
      description: null,
      duration: 300,
      language: "hi",
      sourceType: "upload",
      sourceUrl: null,
      fileKey: "source.mp4",
      fileUrl: null,
      fileSize: 1,
      mimeType: "video/mp4",
      status: "ready",
      processingError: null,
      transcriptionStatus: "completed",
      createdAt: new Date(),
      updatedAt: new Date(),
    } as any);
    vi.mocked(db.createExportJob).mockResolvedValueOnce(1);

    const result = await caller.export.create({
      clipId: 1,
      format: "vertical",
      resolution: "1080x1920",
    });

    expect(result).toEqual({ success: true, exportId: 1 });
  });
});

describe("User Preferences Router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should get user preferences", async () => {
    const ctx = createMockContext();
    const caller = appRouter.createCaller(ctx);

    const mockPreferences = {
      id: 1,
      userId: 1,
      preferredLanguage: "hi",
      defaultExportFormat: "vertical",
      defaultSubtitleLanguage: "hi",
      autoGenerateClips: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    vi.mocked(db.getUserPreferences).mockResolvedValueOnce(mockPreferences as any);

    const result = await caller.preferences.get();

    expect(result).toEqual(mockPreferences);
    expect(db.getUserPreferences).toHaveBeenCalledWith(1);
  });

  it("should update user preferences", async () => {
    const ctx = createMockContext();
    const caller = appRouter.createCaller(ctx);

    vi.mocked(db.createOrUpdateUserPreferences).mockResolvedValueOnce(undefined);

    const result = await caller.preferences.update({
      preferredLanguage: "en",
      autoGenerateClips: false,
    });

    expect(result.success).toBe(true);
    expect(db.createOrUpdateUserPreferences).toHaveBeenCalledWith(1, {
      preferredLanguage: "en",
      autoGenerateClips: false,
    });
  });
});

describe("Authentication", () => {
  it("should allow unauthenticated users to call public procedures", async () => {
    const ctx = createMockContext(null);
    const caller = appRouter.createCaller(ctx);

    const user = await caller.auth.me();
    expect(user).toBeNull();
  });

  it("should logout user successfully", async () => {
    const ctx = createMockContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.auth.logout();

    expect(result.success).toBe(true);
    expect(ctx.res.clearCookie).toHaveBeenCalled();
  });
});
