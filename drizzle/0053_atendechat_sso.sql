-- AtendeChat dentro do Portal (entrega 2): vínculos entre pessoas do Portal e usuários do AtendeChat,
-- códigos de login único (uso único, só o resumo fica guardado) e revogações pendentes de sessões.
-- Migração aditiva: nenhuma tabela existente é alterada.
CREATE TABLE `atendechat_links` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`member_id` integer NOT NULL REFERENCES `members`(`id`) ON DELETE cascade,
	`atendechat_user_id` integer NOT NULL,
	`atendechat_user_name` text DEFAULT '' NOT NULL,
	`linked_by_name` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `atendechat_links_member_unique` ON `atendechat_links` (`member_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `atendechat_links_user_unique` ON `atendechat_links` (`atendechat_user_id`);
--> statement-breakpoint
CREATE TABLE `atendechat_sso_codes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code_hash` text NOT NULL,
	`member_id` integer NOT NULL REFERENCES `members`(`id`) ON DELETE cascade,
	`session_id` integer NOT NULL,
	`atendechat_user_id` integer NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `atendechat_sso_codes_hash_unique` ON `atendechat_sso_codes` (`code_hash`);
--> statement-breakpoint
CREATE INDEX `atendechat_sso_codes_member_idx` ON `atendechat_sso_codes` (`member_id`);
--> statement-breakpoint
-- Sem chave estrangeira para `members`: o pedido sobrevive à exclusão da pessoa e à troca ou remoção do vínculo.
CREATE TABLE `atendechat_revocations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`atendechat_user_id` integer NOT NULL,
	`member_id` integer,
	`member_name` text DEFAULT '' NOT NULL,
	`reason` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`scope` text DEFAULT 'sso' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_attempt_at` text,
	`next_attempt_at` text NOT NULL,
	`last_error` text DEFAULT '' NOT NULL,
	`stalled_at` text,
	`requested_by_name` text DEFAULT 'Sistema' NOT NULL,
	`created_at` text NOT NULL,
	`completed_at` text,
	`completed_by` text
);
--> statement-breakpoint
-- No máximo uma revogação pendente por usuário do AtendeChat.
CREATE UNIQUE INDEX `atendechat_revocations_pending_user` ON `atendechat_revocations` (`atendechat_user_id`) WHERE `status` = 'pending';
--> statement-breakpoint
CREATE INDEX `atendechat_revocations_status_idx` ON `atendechat_revocations` (`status`, `next_attempt_at`);
