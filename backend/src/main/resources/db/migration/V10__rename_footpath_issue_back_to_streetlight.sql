-- Revert the footpath taxonomy experiment and restore streetlight reports.
ALTER TYPE issue_type RENAME VALUE 'FOOTPATH' TO 'STREETLIGHT';
