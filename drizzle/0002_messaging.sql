CREATE TABLE `notification_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`telegram_chat_id` text,
	`telegram_username` text,
	`telegram_linked_at` integer,
	`telegram_enabled` integer DEFAULT true NOT NULL,
	`whatsapp_enabled` integer DEFAULT true NOT NULL,
	`locale` text DEFAULT 'ar' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_settings_telegram_chat_id_unique` ON `notification_settings` (`telegram_chat_id`);--> statement-breakpoint
CREATE TABLE `reminder_log` (
	`id` text PRIMARY KEY NOT NULL,
	`membership_id` text NOT NULL,
	`month` integer NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`membership_id`) REFERENCES `membership`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reminder_log_uq` ON `reminder_log` (`membership_id`,`month`,`kind`);--> statement-breakpoint
CREATE TABLE `telegram_link_token` (
	`token` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
