-- Thực đơn và nhận ảnh món ăn (doc/design-thuc-don-v1.md §5, §7). Số calo và 3 chất là của MỘT khẩu phần, do admin
-- nhập kèm nguồn; app nhân với khẩu phần, AI không tạo ra số nào (bất biến 1).

CREATE TABLE foods (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name_vi       text NOT NULL UNIQUE,
    portion_label text NOT NULL,
    kcal          numeric(6, 1) NOT NULL CHECK (kcal >= 0),
    protein_g     numeric(5, 1) NOT NULL CHECK (protein_g >= 0),
    carb_g        numeric(5, 1) NOT NULL CHECK (carb_g >= 0),
    fat_g         numeric(5, 1) NOT NULL CHECK (fat_g >= 0),
    source        text NOT NULL,
    -- Xoá mềm: món đã nằm trong thực đơn người tập vẫn còn để khoá ngoại trỏ tới.
    active        boolean NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Tên và 4 số chụp lại lúc thêm: admin sửa hay xoá món sau này không làm đổi số các ngày đã qua (§7.1).
CREATE TABLE meal_entries (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    eat_date   date NOT NULL,
    meal       text NOT NULL CHECK (meal IN ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK')),
    food_id    uuid NOT NULL REFERENCES foods(id),
    servings   numeric(3, 1) NOT NULL CHECK (servings BETWEEN 0.5 AND 10 AND servings * 2 = trunc(servings * 2)),
    eaten      boolean NOT NULL DEFAULT false,
    food_name  text NOT NULL,
    portion_label text NOT NULL,
    kcal       numeric(6, 1) NOT NULL,
    protein_g  numeric(5, 1) NOT NULL,
    carb_g     numeric(5, 1) NOT NULL,
    fat_g      numeric(5, 1) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON meal_entries (user_id, eat_date);

-- Nút "cái này sai" cạnh mức nên ăn (§6): mức không lưu bảng nên không có id để trỏ, chụp lại đầu vào và 4 số lúc bấm.
ALTER TABLE cue_feedback ADD COLUMN nutrition_target_snapshot jsonb;
ALTER TABLE cue_feedback DROP CONSTRAINT cue_feedback_check;
ALTER TABLE cue_feedback
    ADD CONSTRAINT cue_feedback_check
        CHECK (num_nonnulls(review_result_id, load_decision_id, assistant_message_id, nutrition_target_snapshot) = 1
            OR (num_nonnulls(review_result_id, load_decision_id, assistant_message_id, nutrition_target_snapshot) = 0
                AND answer_snapshot IS NOT NULL));
