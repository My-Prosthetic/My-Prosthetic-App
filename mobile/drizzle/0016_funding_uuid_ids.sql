DROP TABLE `deposits`;--> statement-breakpoint
DROP TABLE `goals`;--> statement-breakpoint
CREATE TABLE `goals` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`amount` integer NOT NULL,
	`created_at` text,
	`note` text
);
--> statement-breakpoint
CREATE TABLE `deposits` (
	`id` text PRIMARY KEY NOT NULL,
	`goal_id` text NOT NULL,
	`source` text NOT NULL,
	`amount` integer NOT NULL,
	`assigned_at` text NOT NULL,
	`note` text,
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `deposits_goal_id_idx` ON `deposits` (`goal_id`);
