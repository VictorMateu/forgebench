BEGIN;

CREATE ROLE exp002_reader NOLOGIN;
CREATE SCHEMA exp002;

CREATE TABLE exp002.records (
    id integer PRIMARY KEY CHECK (id > 0),
    group_id integer NOT NULL CHECK (group_id BETWEEN 1 AND 100),
    payload text NOT NULL CHECK (octet_length(payload) = 64)
);

CREATE INDEX records_group_id_id_idx ON exp002.records (group_id, id);

REVOKE ALL ON SCHEMA exp002 FROM PUBLIC;
REVOKE ALL ON exp002.records FROM PUBLIC;
GRANT USAGE ON SCHEMA exp002 TO exp002_reader;
GRANT SELECT ON exp002.records TO exp002_reader;

COMMIT;
