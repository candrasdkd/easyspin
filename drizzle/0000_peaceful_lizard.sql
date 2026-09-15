CREATE TABLE `wheel_history` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`results` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_wheel_history_user_date` ON `wheel_history` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `wheel_state` (
	`user_id` text PRIMARY KEY NOT NULL,
	`items` text NOT NULL,
	`count` integer NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`pending` text
);
