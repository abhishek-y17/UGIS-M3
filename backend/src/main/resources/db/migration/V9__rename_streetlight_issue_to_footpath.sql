-- Streetlight reports are out of scope for this prototype; footpath issues are
-- more actionable for citizen cleanup and civic routing.
ALTER TYPE issue_type RENAME VALUE 'STREETLIGHT' TO 'FOOTPATH';
