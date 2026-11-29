CREATE TABLE `payment_intents` (
	`ref` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`target_id` text NOT NULL,
	`user_id` text,
	`amount_clp` integer NOT NULL,
	`description` text NOT NULL,
	`return_url` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` text NOT NULL,
	`completed_at` text
);
