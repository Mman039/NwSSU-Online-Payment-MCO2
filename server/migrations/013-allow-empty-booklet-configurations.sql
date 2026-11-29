ALTER TABLE booklet_configuration
    DROP CONSTRAINT IF EXISTS booklet_configuration_subject_ids_check;

ALTER TABLE booklet_configuration
    DROP CONSTRAINT IF EXISTS booklet_configuration_booklet_count_check;

ALTER TABLE booklet_configuration
    ADD CONSTRAINT booklet_configuration_booklet_count_check
    CHECK (
        booklet_count BETWEEN 0 AND 2000
        AND booklet_count = cardinality(subject_ids) * 2
    );
