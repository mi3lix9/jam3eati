ALTER TABLE `circle` ADD `slots_per_month` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `circle` ADD `invite_code` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `circle` ADD `registration_open` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `circle` ADD `max_slots_per_person` integer;--> statement-breakpoint
UPDATE `circle` SET `slots_per_month` = max(1, (SELECT count(*) FROM `share` WHERE `share`.`circle_id` = `circle`.`id`) / `duration_months`);--> statement-breakpoint
UPDATE `circle` SET `invite_code` = lower(hex(randomblob(4)));--> statement-breakpoint
UPDATE `circle` SET `registration_open` = false;--> statement-breakpoint
CREATE UNIQUE INDEX `circle_invite_code_unique` ON `circle` (`invite_code`);--> statement-breakpoint
ALTER TABLE `membership` ADD `status` text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `membership` ADD `reviewed_at` integer;--> statement-breakpoint
ALTER TABLE `membership` ADD `reviewed_by` text REFERENCES user(id);--> statement-breakpoint
ALTER TABLE `membership` ADD `review_note` text;--> statement-breakpoint
UPDATE `membership` SET `status` = 'approved';
