-- Giãn cơ ngày nghỉ (doc/design-gian-co-ngay-nghi-v1.md). Mỗi dòng: người dùng giãn xong một bài trong một ngày.
-- UNIQUE để bấm lại hay gửi hai lần vẫn một tích. Số V29 vì V27, V28 đã thuộc nhánh feat/dinh-duong.
CREATE TABLE stretch_logs (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    done_on     date NOT NULL,
    exercise_id uuid NOT NULL REFERENCES exercises (id) ON DELETE CASCADE,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, done_on, exercise_id)
);

-- Tên tiếng Việt cho 5 bài của khối giãn cơ. Chỉ điền bài còn trống tên: admin đã đặt tên thì giữ.
UPDATE exercises e
SET name_vi = v.name_vi
FROM (VALUES
    ('hamstring-stretch', 'Giãn đùi sau'),
    ('lying-side-quads-stretch', 'Giãn đùi trước nằm nghiêng'),
    ('seated-glute-stretch', 'Giãn mông ngồi'),
    ('chest-and-front-of-shoulder-stretch', 'Giãn ngực và vai trước'),
    ('kneeling-lat-stretch', 'Giãn lưng xô quỳ gối')
) AS v (slug, name_vi)
WHERE e.slug = v.slug
  AND (e.name_vi IS NULL OR btrim(e.name_vi) = '');

-- "Cách làm" của V20 tả động tác khác ảnh động ở 3 bài (ui-verifier bắt 12-31, người dùng chọn viết lại theo ảnh).
-- Chỉ thay khi chữ còn y bản V20: admin đã sửa bài nào thì giữ bài đó. Không ghi số giây: đồng hồ của app đếm.
UPDATE exercises
SET steps_vi = ARRAY[
    'Nằm ngửa trên sàn, hai chân duỗi thẳng.',
    'Co một gối về phía ngực, hai tay ôm phía sau đùi chân đó.',
    'Từ từ duỗi thẳng chân đó lên phía trần đến khi thấy căng ở mặt sau đùi.',
    'Chân kia nằm yên trên sàn, lưng và đầu áp sàn, thở đều.',
    'Hết giờ thì đổi chân.']
WHERE slug = 'hamstring-stretch'
  AND steps_vi = ARRAY['Đứng hai chân rộng bằng vai.', 'Bước chân phải lên trước và dồn trọng lượng vào chân phải.', 'Giữ lưng thẳng, từ từ gập hông về phía trước, hai tay với về phía bàn chân phải.', 'Giữ tư thế giãn trong 20-30 giây, rồi trở về vị trí ban đầu.', 'Lặp lại bên kia.'];

UPDATE exercises
SET steps_vi = ARRAY[
    'Đứng thẳng, hai chân rộng bằng hông.',
    'Hai tay cầm một cây gậy (không có thì dùng khăn dài), nắm rộng hơn vai, để trước hông.',
    'Giữ thẳng tay, từ từ đưa gậy lên qua đầu rồi ra sau đầu đến khi thấy căng ở ngực và phía trước vai.',
    'Giữ tư thế, không ưỡn lưng, thở đều.']
WHERE slug = 'chest-and-front-of-shoulder-stretch'
  AND steps_vi = ARRAY['Đứng thẳng, hai chân rộng bằng vai.', 'Duỗi thẳng hai tay ra phía trước ngang vai.', 'Bắt chéo hai tay trước thân, tay phải nằm trên tay trái.', 'Đan ngón tay và ép hai lòng bàn tay vào nhau.', 'Siết nhẹ hai bả vai lại với nhau và đẩy tay về phía trước, cảm nhận căng ở ngực và phía trước vai.', 'Giữ tư thế 20-30 giây, rồi thả ra.', 'Lặp lại đủ số lần mong muốn.'];

UPDATE exercises
SET steps_vi = ARRAY[
    'Quỳ bốn điểm: hai tay chống sàn dưới vai, hai gối dưới hông.',
    'Đưa một tay duỗi thẳng ra trước, áp lòng bàn tay xuống sàn.',
    'Từ từ đẩy hông lùi về phía gót chân, hạ ngực xuống đến khi thấy căng ở bên lưng phía tay duỗi.',
    'Giữ tư thế, thả lỏng cổ, thở đều.',
    'Hết giờ thì đổi tay.']
WHERE slug = 'kneeling-lat-stretch'
  AND steps_vi = ARRAY['Quỳ trên sàn, hai đầu gối rộng bằng hông, mũi chân hướng về phía sau.', 'Duỗi thẳng hai tay trên đầu và đan các ngón tay vào nhau.', 'Giữ lưng thẳng, từ từ nghiêng người sang phải, cảm thấy căng cơ xô bên trái.', 'Giữ tư thế giãn trong 20-30 giây, rồi trở về vị trí ban đầu.', 'Lặp lại động tác giãn bên trái, nghiêng sang trái và cảm thấy căng cơ xô bên phải.', 'Luân phiên hai bên đủ số lần mong muốn.'];
