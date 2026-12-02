CREATE TABLE `pod_box_reads` (
	`slot` integer PRIMARY KEY NOT NULL,
	`camera` text NOT NULL,
	`x` real NOT NULL,
	`y` real NOT NULL,
	`w` real NOT NULL,
	`h` real NOT NULL,
	`reads` integer NOT NULL,
	`ts` text NOT NULL
);
