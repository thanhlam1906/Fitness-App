-- Cài đặt dinh dưỡng của người dùng (design-dinh-duong-v1 §7.5), feature nutrition sở hữu. Bảng riêng thay vì cột ở
-- profiles: chỉ nutrition ghi bảng này, profile không phải biết.
-- Mức ăn tự đặt: cả ba null là theo gợi ý; ràng buộc giữ ba số đi cùng nhau (tinh bột là phần calo còn lại).
CREATE TABLE nutrition_settings (
    user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    target_kcal int,
    target_protein_g int,
    target_fat_g int,
    meals text[] NOT NULL DEFAULT '{BREAKFAST,LUNCH,DINNER,SNACK}',
    avoid text[] NOT NULL DEFAULT '{}',
    allergies text[] NOT NULL DEFAULT '{}',
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (num_nonnulls(target_kcal, target_protein_g, target_fat_g) IN (0, 3))
);
