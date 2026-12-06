SELECT id, group_id, payload
FROM exp002.records
WHERE group_id = $1 AND id > $2
ORDER BY id
LIMIT $3;
