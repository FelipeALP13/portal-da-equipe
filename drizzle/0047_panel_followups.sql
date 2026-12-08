-- Encaminhamentos da reunião diária, ligados a uma demanda ou a um chamado, com o histórico das mudanças.
CREATE TABLE `panel_followups` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer REFERENCES `tasks`(`id`) ON DELETE cascade,
	`ticket_id` integer REFERENCES `tickets`(`id`) ON DELETE cascade,
	`text` text NOT NULL,
	`responsible_id` integer REFERENCES `members`(`id`) ON DELETE set null,
	`due_date` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_by_id` integer REFERENCES `members`(`id`) ON DELETE set null,
	`created_by_name` text DEFAULT 'Equipe' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `panel_followups_status_idx` ON `panel_followups` (`status`, `updated_at`);
--> statement-breakpoint
CREATE TABLE `panel_followup_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`followup_id` integer NOT NULL REFERENCES `panel_followups`(`id`) ON DELETE cascade,
	`actor_id` integer REFERENCES `members`(`id`) ON DELETE set null,
	`actor_name` text DEFAULT 'Equipe' NOT NULL,
	`body` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `panel_followup_events_followup_idx` ON `panel_followup_events` (`followup_id`);
