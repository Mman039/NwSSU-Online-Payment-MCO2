ALTER TABLE booklet_configuration
    DROP CONSTRAINT IF EXISTS booklet_configuration_booklet_count_check;

UPDATE booklet_configuration
SET booklet_count = cardinality(subject_ids) * 2
WHERE booklet_count = cardinality(subject_ids);

ALTER TABLE booklet_configuration
    ADD CONSTRAINT booklet_configuration_booklet_count_check
    CHECK (booklet_count BETWEEN 1 AND 2000);
