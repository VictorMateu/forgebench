\getenv reader_password EXP002_READER_PASSWORD
CREATE ROLE exp002_client LOGIN PASSWORD :'reader_password';
GRANT exp002_reader TO exp002_client;
ALTER ROLE exp002_client SET statement_timeout = '3s';
