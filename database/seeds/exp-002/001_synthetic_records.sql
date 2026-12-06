BEGIN;

INSERT INTO exp002.records (id, group_id, payload)
SELECT id, 1 + ((id - 1) % 100), repeat(md5(id::text), 2)
FROM generate_series(1, 100000) AS ids(id);

ANALYZE exp002.records;

COMMIT;
