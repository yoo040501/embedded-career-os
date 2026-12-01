CREATE TABLE `experience_sync_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`completed_at` text NOT NULL,
	`count` integer NOT NULL,
	`summary` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `experiences` (
	`id` text PRIMARY KEY NOT NULL,
	`repo_id` text NOT NULL,
	`research` text NOT NULL,
	`overrides` text NOT NULL,
	`disposition` text NOT NULL,
	`note` text NOT NULL,
	`revision` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `experiences_repo_id_unique` ON `experiences` (`repo_id`);