\echo @fixture
SELECT version();
SELECT count(*) FROM exp002.records;
SELECT count(DISTINCT group_id) FROM exp002.records;

BEGIN;
SET LOCAL ROLE exp002_client;

PREPARE lookup(integer) AS
{{lookup}}
PREPARE page(integer, integer, integer) AS
{{page}}

\echo @first-record
EXECUTE lookup(1);
\echo @last-record
EXECUTE lookup(100000);
\echo @absent-record
EXECUTE lookup(100001);
\echo @first-page
EXECUTE page(1, 0, 3);
\echo @exclusive-cursor
EXECUTE page(1, 101, 2);
\echo @last-page
EXECUTE page(100, 99999, 50);
\echo @empty-page
EXECUTE page(100, 100000, 50);
\echo @max-limit
EXECUTE page(1, 0, 50);

\echo @permissions
DO $verify$
BEGIN
    IF NOT pg_has_role(current_user, 'exp002_reader', 'USAGE')
       OR has_table_privilege('exp002.records', 'INSERT, UPDATE, DELETE, TRUNCATE') THEN
        RAISE EXCEPTION 'unexpected client privileges';
    END IF;
    BEGIN
        UPDATE exp002.records SET payload = repeat('x', 64) WHERE id = 1;
        RAISE EXCEPTION 'reader unexpectedly has update access';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;
    BEGIN
        CREATE TABLE exp002.reader_must_not_create (id integer);
        RAISE EXCEPTION 'reader unexpectedly has schema create access';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;
END;
$verify$;

\echo @unchanged-record
EXECUTE lookup(1);
ROLLBACK;
