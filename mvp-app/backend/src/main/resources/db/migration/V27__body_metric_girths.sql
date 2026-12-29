-- Vòng eo, vòng cổ, vòng mông theo ngày đo (design-dinh-duong-v1 §7.1b). Không bắt buộc: chỉ dùng để code tính % mỡ
-- bằng công thức Hải quân Mỹ, thiếu số nào thì không tính.
ALTER TABLE body_metrics
    ADD COLUMN waist_cm numeric(5,1),
    ADD COLUMN neck_cm numeric(5,1),
    ADD COLUMN hip_cm numeric(5,1);
