-- Base de conhecimento: arquivo PDF guardado junto do artigo (o texto extraído fica em `body`).
ALTER TABLE `kb_articles` ADD `file_key` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `kb_articles` ADD `file_name` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `kb_articles` ADD `file_size` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `kb_articles` ADD `page_count` integer DEFAULT 0 NOT NULL;
