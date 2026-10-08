ALTER TABLE cleanups
    ADD COLUMN proof_lat DOUBLE PRECISION,
    ADD COLUMN proof_lng DOUBLE PRECISION,
    ADD COLUMN proof_accuracy_m DOUBLE PRECISION,
    ADD COLUMN proof_distance_m DOUBLE PRECISION,
    ADD COLUMN proof_location_verified BOOLEAN;
