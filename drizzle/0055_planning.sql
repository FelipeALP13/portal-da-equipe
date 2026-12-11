-- Planejamento Anual (base): planos por ano, objetivos, iniciativas, checklist, ligações e histórico.
-- Migração aditiva: só tabelas novas. Nenhuma tabela existente é alterada e nenhuma linha é criada (nasce vazio).
CREATE TABLE `plans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`year` integer NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_by_id` integer REFERENCES `members`(`id`) ON DELETE set null,
	`created_by_name` text DEFAULT 'Equipe' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`published_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plans_year_unique` ON `plans` (`year`);
--> statement-breakpoint
CREATE TABLE `plan_objectives` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`plan_id` integer NOT NULL REFERENCES `plans`(`id`) ON DELETE cascade,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`team_id` integer REFERENCES `teams`(`id`) ON DELETE set null,
	`owner_id` integer REFERENCES `members`(`id`) ON DELETE set null,
	`due_date` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `plan_objectives_plan_idx` ON `plan_objectives` (`plan_id`,`sort_order`);
--> statement-breakpoint
CREATE TABLE `plan_initiatives` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`objective_id` integer NOT NULL REFERENCES `plan_objectives`(`id`) ON DELETE cascade,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`team_id` integer REFERENCES `teams`(`id`) ON DELETE set null,
	`owner_id` integer REFERENCES `members`(`id`) ON DELETE set null,
	`start_date` text,
	`due_date` text,
	`status` text DEFAULT 'not_started' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `plan_initiatives_objective_idx` ON `plan_initiatives` (`objective_id`,`sort_order`);
--> statement-breakpoint
CREATE INDEX `plan_initiatives_team_idx` ON `plan_initiatives` (`team_id`);
--> statement-breakpoint
CREATE TABLE `plan_checklist_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`initiative_id` integer NOT NULL REFERENCES `plan_initiatives`(`id`) ON DELETE cascade,
	`text` text NOT NULL,
	`done` integer DEFAULT false NOT NULL,
	`done_by_name` text,
	`done_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`task_id` integer REFERENCES `tasks`(`id`) ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `plan_checklist_initiative_idx` ON `plan_checklist_items` (`initiative_id`,`sort_order`);
--> statement-breakpoint
CREATE INDEX `plan_checklist_task_idx` ON `plan_checklist_items` (`task_id`);
--> statement-breakpoint
CREATE TABLE `plan_links` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`initiative_id` integer NOT NULL REFERENCES `plan_initiatives`(`id`) ON DELETE cascade,
	`kind` text NOT NULL,
	`ref_id` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_links_unique` ON `plan_links` (`initiative_id`,`kind`,`ref_id`);
--> statement-breakpoint
CREATE TABLE `plan_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`plan_id` integer NOT NULL REFERENCES `plans`(`id`) ON DELETE cascade,
	`team_id` integer,
	`entity_type` text NOT NULL,
	`entity_id` integer,
	`action` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`before_value` text,
	`after_value` text,
	`actor_id` integer REFERENCES `members`(`id`) ON DELETE set null,
	`actor_name` text DEFAULT 'Equipe' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `plan_events_plan_idx` ON `plan_events` (`plan_id`,`created_at`);
