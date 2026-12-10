-- Catálogo de sistemas da equipe, com o acesso (senha criptografada) liberado por time.
CREATE TABLE `company_systems` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`url` text NOT NULL,
	`category` text DEFAULT '' NOT NULL,
	`kind` text DEFAULT 'use' NOT NULL,
	`owner_name` text DEFAULT '' NOT NULL,
	`owner_team_id` integer REFERENCES `teams`(`id`) ON DELETE set null,
	`icon_key` text,
	`active` integer DEFAULT 1 NOT NULL,
	`username` text DEFAULT '' NOT NULL,
	`password_enc` text,
	`created_by_name` text DEFAULT 'Equipe' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `company_system_teams` (
	`system_id` integer NOT NULL REFERENCES `company_systems`(`id`) ON DELETE cascade,
	`team_id` integer NOT NULL REFERENCES `teams`(`id`) ON DELETE cascade,
	PRIMARY KEY(`system_id`, `team_id`)
);
