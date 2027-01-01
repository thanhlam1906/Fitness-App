-- Loại món VEG (rau) và ba món rau luộc để trợ lý ghép được bữa có rau (design-ghep-bua-v1): V26 chỉ có canh nấu thịt.
-- Mỗi số chép nguyên từ USDA FoodData Central, bộ SR Legacy, giá trị trên 100 g (ghi mã món ở cột source).
ALTER TABLE foods DROP CONSTRAINT foods_kind_check;
ALTER TABLE foods ADD CONSTRAINT foods_kind_check CHECK (kind IN ('MAIN', 'SIDE', 'FRUIT', 'DRINK', 'SWEET', 'VEG'));

INSERT INTO foods (name_vi, portion_label, kcal, protein_g, carb_g, fat_g, source, kind, ingredients) VALUES
    ('Bông cải xanh luộc', '100 g', 35, 2.38, 7.18, 0.41, 'https://fdc.nal.usda.gov/fdc-app.html#/food-details/169967/nutrients', 'VEG', 'bông cải xanh'),
    ('Cải bẹ xanh luộc', '100 g', 26, 2.56, 4.51, 0.47, 'https://fdc.nal.usda.gov/fdc-app.html#/food-details/169257/nutrients', 'VEG', 'cải bẹ xanh'),
    ('Bắp cải luộc', '100 g', 23, 1.27, 5.51, 0.06, 'https://fdc.nal.usda.gov/fdc-app.html#/food-details/169976/nutrients', 'VEG', 'bắp cải')
ON CONFLICT (name_vi) DO NOTHING;
