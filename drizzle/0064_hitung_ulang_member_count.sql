-- member_count pernah ditimpa seed CSV dan formulir admin. Hitung ulang dengan
-- aturan yang sama seperti trg_membership_member_count (keanggotaan aktif).
UPDATE anmategra_lembaga l
SET member_count = s.n
FROM (
  SELECT le.id, COUNT(m.lembaga_id)::int AS n
  FROM anmategra_lembaga le
  LEFT JOIN anmategra_lembaga_membership m
    ON m.lembaga_id = le.id AND m.status = 'aktif'
  GROUP BY le.id
) s
WHERE s.id = l.id AND l.member_count IS DISTINCT FROM s.n;
