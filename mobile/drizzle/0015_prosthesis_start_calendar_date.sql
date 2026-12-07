UPDATE `prostheses` SET `started_at` = date(`started_at`, 'localtime') WHERE `started_at` GLOB '????-??-??T*' AND date(`started_at`, 'localtime') IS NOT NULL;
