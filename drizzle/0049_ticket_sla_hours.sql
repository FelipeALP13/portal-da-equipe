-- Cada chamado guarda os prazos com que nasceu. Os que já existem recebem os valores em uso até aqui.
ALTER TABLE `tickets` ADD `response_hours` integer;
--> statement-breakpoint
ALTER TABLE `tickets` ADD `resolution_hours` integer;
--> statement-breakpoint
UPDATE `tickets` SET
  `response_hours` = CASE `urgency` WHEN 'critical' THEN 2 WHEN 'high' THEN 8 WHEN 'low' THEN 72 ELSE 24 END,
  `resolution_hours` = CASE `urgency` WHEN 'critical' THEN 8 WHEN 'high' THEN 48 WHEN 'low' THEN 240 ELSE 120 END;
