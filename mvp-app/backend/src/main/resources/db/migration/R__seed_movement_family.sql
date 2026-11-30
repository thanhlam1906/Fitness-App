-- Nhóm động tác của 4 bài seed có ngưỡng (doc/design-cham-form-chat-v1.md §5.3). File riêng, không sửa
-- R__seed_content.sql: đổi file đó là chạy lại cả file, ghi đè nội dung admin đã sửa. Chỉ điền ô còn trống để không đè
-- lựa chọn admin.
UPDATE exercises e SET movement_family = v.family
FROM (VALUES
  ('bodyweight-squat', 'SQUAT'),
  ('barbell-back-squat', 'SQUAT'),
  ('push-up', 'PUSHUP'),
  ('reverse-lunge', 'LUNGE')
) AS v(slug, family)
WHERE e.slug = v.slug AND e.movement_family IS NULL;
