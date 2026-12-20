UPDATE `prostheses`
SET `started_at` = date(`started_at`, 'localtime'),
	`updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
	`is_dirty` = true
WHERE `started_at` GLOB '????-??-??T*' AND date(`started_at`, 'localtime') IS NOT NULL;
