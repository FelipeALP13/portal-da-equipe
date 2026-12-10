-- Base de conhecimento: fontes (texto, link, PDF), permissão por artigo e histórico de versões.
ALTER TABLE `kb_articles` ADD `description` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `kb_articles` ADD `category` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `kb_articles` ADD `source_type` text DEFAULT 'text' NOT NULL;
--> statement-breakpoint
ALTER TABLE `kb_articles` ADD `source_url` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `kb_articles` ADD `status` text DEFAULT 'ready' NOT NULL;
--> statement-breakpoint
ALTER TABLE `kb_articles` ADD `status_message` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `kb_articles` ADD `processed_at` text;
--> statement-breakpoint
ALTER TABLE `kb_articles` ADD `visibility` text DEFAULT 'all' NOT NULL;
--> statement-breakpoint
ALTER TABLE `kb_articles` ADD `version` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
CREATE TABLE `kb_article_teams` (
	`article_id` integer NOT NULL REFERENCES `kb_articles`(`id`) ON DELETE cascade,
	`team_id` integer NOT NULL REFERENCES `teams`(`id`) ON DELETE cascade,
	PRIMARY KEY(`article_id`, `team_id`)
);
--> statement-breakpoint
CREATE TABLE `kb_article_versions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`article_id` integer NOT NULL REFERENCES `kb_articles`(`id`) ON DELETE cascade,
	`version` integer NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`changed_by_name` text DEFAULT 'Equipe' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `kb_article_versions_article_idx` ON `kb_article_versions` (`article_id`, `version`);
