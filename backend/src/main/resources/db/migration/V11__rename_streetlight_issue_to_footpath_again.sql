-- Restore footpath as the active issue type after the rollback migration.
ALTER TYPE issue_type RENAME VALUE 'STREETLIGHT' TO 'FOOTPATH';
