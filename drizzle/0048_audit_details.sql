-- Auditoria estruturada: o que mudou, o resultado, de onde veio e um identificador do pedido.
ALTER TABLE `audit_logs` ADD `before_value` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `audit_logs` ADD `after_value` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `audit_logs` ADD `result` text DEFAULT 'ok' NOT NULL;
--> statement-breakpoint
ALTER TABLE `audit_logs` ADD `origin` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `audit_logs` ADD `request_id` text DEFAULT '' NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `audit_logs_created_idx` ON `audit_logs` (`created_at`);
