-- Loại món cho trợ lý lên thực đơn. Kiểm 12-31: thẻ tuần có bữa tối 3 lon Pepsi, bữa trưa 3 ly trà sữa, bữa sáng chỉ
-- chuối với dưa hấu, vì app không biết món nào là món chính, đồ uống hay đồ ngọt nên cứ nhân khẩu phần cho đủ calo.
-- MAIN: món chính, có tinh bột, làm nền một bữa (phở, cơm, bún, bánh mì; cả cơm trắng, bún gạo, khoai lang để bữa
-- "cơm trắng + ức gà" vẫn đủ). SIDE: món kèm (trứng, thịt, đậu hũ, canh, chả giò). FRUIT: trái cây. DRINK: đồ uống.
-- SWEET: đồ ngọt (nước ngọt, trà sữa, cà phê đường, nước mía, bánh flan), trợ lý chỉ thêm khi người dùng gọi tên.
ALTER TABLE foods ADD COLUMN kind varchar(10) NOT NULL DEFAULT 'MAIN';
ALTER TABLE foods ADD CONSTRAINT foods_kind_check CHECK (kind IN ('MAIN', 'SIDE', 'FRUIT', 'DRINK', 'SWEET'));

UPDATE foods SET kind = 'SIDE' WHERE name_vi IN ('Canh rau xanh nấu thịt', 'Canh thịt heo rau củ', 'Chả giò gà',
	'Chả giò heo', 'Chả giò tôm', 'Chả giò bò', 'Gỏi cuốn', 'Đậu hũ chiên', 'Đậu hũ non', 'Trứng gà luộc', 'Trứng ốp la',
	'Thịt bò nướng (nạc mông)', 'Ức gà hầm bỏ da', 'Sữa chua nguyên kem không đường');
UPDATE foods SET kind = 'FRUIT' WHERE name_vi IN ('Bơ', 'Dưa hấu', 'Đu đủ', 'Ổi', 'Sầu riêng', 'Cam', 'Chuối', 'Táo',
	'Xoài', 'Dứa (thơm)');
UPDATE foods SET kind = 'DRINK' WHERE name_vi IN ('Nước cam ép', 'Nước dừa', 'Sinh tố dứa', 'Sinh tố trái cây (không sữa)',
	'Sữa đậu nành', 'Sữa tươi nguyên kem', 'Cà phê đá không đường');
UPDATE foods SET kind = 'SWEET' WHERE name_vi IN ('Pepsi', 'Coca-Cola', 'Trà sữa trân châu', 'Cà phê đá có đường',
	'Cà phê sữa đá', 'Nước mía đóng hộp Vitasoy', 'Bánh flan');

-- Admin thêm, sửa món luôn gửi loại (FoodRequest bắt buộc). Mặc định MAIN giữ cho chỗ ghi thẳng vào bảng: món không
-- loại thì trợ lý xử như trước khi có loại.
