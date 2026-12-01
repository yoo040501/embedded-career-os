CREATE TABLE `jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`source_url` text,
	`research` text NOT NULL,
	`overrides` text NOT NULL,
	`status` text NOT NULL,
	`selected` integer NOT NULL,
	`excluded` integer NOT NULL,
	`note` text NOT NULL,
	`revision` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_source_url_unique` ON `jobs` (`source_url`);--> statement-breakpoint
CREATE TABLE `sync_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`completed_at` text NOT NULL,
	`count` integer NOT NULL,
	`summary` text NOT NULL
);
