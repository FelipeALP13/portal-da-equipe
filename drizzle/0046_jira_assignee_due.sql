-- Chamados do Jira: responsável e prazo de lá. NULL = ainda não buscado; texto vazio = o Jira não tem.
ALTER TABLE `tickets` ADD `external_assignee` text;
--> statement-breakpoint
ALTER TABLE `tickets` ADD `external_due_date` text;
--> statement-breakpoint
-- A próxima busca relê os chamados abertos (e os mexidos nos últimos 7 dias) para preencher os campos novos.
UPDATE `jira_connections` SET `cursor_at` = NULL;
