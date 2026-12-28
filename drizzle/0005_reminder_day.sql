DROP INDEX `reminder_log_uq`;--> statement-breakpoint
ALTER TABLE `reminder_log` ADD `day` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `reminder_log_uq` ON `reminder_log` (`membership_id`,`month`,`kind`,`day`);