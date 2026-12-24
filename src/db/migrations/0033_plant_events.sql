CREATE TABLE `plant_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`plantId` text NOT NULL,
	`slot` integer NOT NULL,
	`ts` text NOT NULL,
	`plant` text NOT NULL,
	`detail` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `plant_events_slot` ON `plant_events` (`slot`,`id`);--> statement-breakpoint
CREATE INDEX `plant_events_plant` ON `plant_events` (`plantId`,`id`);