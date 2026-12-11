-- Trava contra chamado duplicado aberto pela IA (MCP): resumo do pedido com índice único.
-- Migração aditiva: uma coluna anulável e um índice. Chamados existentes, da tela e do Jira ficam com a coluna vazia
-- (vários NULL são permitidos num índice único). A coluna pode ficar sem uso sem prejuízo.
ALTER TABLE `tickets` ADD `request_key` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `tickets_request_key_unique` ON `tickets` (`request_key`);
