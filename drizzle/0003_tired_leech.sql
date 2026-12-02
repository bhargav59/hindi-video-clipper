ALTER TABLE `exports` MODIFY COLUMN `fileSize` bigint;--> statement-breakpoint
ALTER TABLE `subtitles` MODIFY COLUMN `content` longtext NOT NULL;--> statement-breakpoint
ALTER TABLE `transcriptions` MODIFY COLUMN `fullText` longtext NOT NULL;--> statement-breakpoint
ALTER TABLE `transcriptions` MODIFY COLUMN `segments` longtext;--> statement-breakpoint
ALTER TABLE `videos` MODIFY COLUMN `fileSize` bigint;--> statement-breakpoint
CREATE INDEX `clips_video_created_idx` ON `clips` (`videoId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `clips_user_created_idx` ON `clips` (`userId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `exports_clip_created_idx` ON `exports` (`clipId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `processing_jobs_status_created_idx` ON `processingJobs` (`status`,`createdAt`);--> statement-breakpoint
CREATE INDEX `processing_jobs_status_updated_idx` ON `processingJobs` (`status`,`updatedAt`);--> statement-breakpoint
CREATE INDEX `videos_user_created_idx` ON `videos` (`userId`,`createdAt`);