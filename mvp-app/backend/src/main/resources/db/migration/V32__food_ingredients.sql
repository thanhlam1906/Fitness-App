-- Nguyên liệu của món, cách nhau bằng dấu phẩy. Kiểm 12-31: ghi Không ăn thịt heo mà thẻ thực đơn vẫn có Bánh mì thịt,
-- Bánh cuốn, Cơm tấm, vì app chỉ so Không ăn, Dị ứng với tên món. Giờ so cả tên lẫn từng nguyên liệu (FoodTerms).
-- Ghi nguyên liệu chính hay gây dị ứng theo cách nấu phổ biến; mắm tôm, mắm ruốc ghi kèm "tôm" vì làm từ tôm. Nước mắm
-- không ghi: món Việt nào cũng có, ghi "cá" thì người không ăn cá mất gần hết danh sách. Món có giò, huyết, chả heo
-- ghi thêm "thịt heo": người nói "không ăn thịt heo" cũng tránh các món đó. Trứng ghi "trứng gà": mục Dị ứng "Trứng gà"
-- đòi đủ cả hai từ, mục "Trứng" vẫn khớp. Admin sửa ở trang Món ăn.
ALTER TABLE foods ADD COLUMN ingredients varchar(300) NOT NULL DEFAULT '';

UPDATE foods SET ingredients = v.ingredients FROM (VALUES
	('Bánh bao nhân thịt heo', 'bột mì, thịt heo, trứng gà'),
	('Bánh cuốn', 'bột gạo, thịt heo, mộc nhĩ'),
	('Bánh mì thịt', 'bột mì, thịt heo, pate gan heo, trứng gà, xì dầu (đậu nành)'),
	('Bánh xèo', 'bột gạo, tôm, hải sản, thịt heo, nước cốt dừa'),
	('Bún bò Huế', 'bún, thịt bò, thịt heo, giò heo, huyết heo, chả cua, cua, hải sản, mắm ruốc (tôm)'),
	('Bún bò Nam Bộ', 'bún, thịt bò, đậu phộng'),
	('Bún chả', 'bún, thịt heo'),
	('Bún gạo nấu chín', 'gạo'),
	('Bún riêu', 'bún, cua, hải sản, trứng gà, đậu hũ, đậu nành, thịt heo, huyết heo, mắm tôm'),
	('Cơm chiên gà', 'gạo, thịt gà, trứng gà'),
	('Cơm chiên thịt heo', 'gạo, thịt heo, trứng gà'),
	('Cơm gà', 'gạo, thịt gà'),
	('Cơm tấm', 'gạo, thịt heo, trứng gà'),
	('Cơm thịt heo rau sốt xì dầu', 'gạo, thịt heo, xì dầu (đậu nành)'),
	('Cơm trắng', 'gạo'),
	('Miến nấu chín', 'miến dong'),
	('Mì phở ăn liền Vifon', 'bột gạo, gia vị thịt bò'),
	('Phở bò', 'bánh phở, thịt bò'),
	('Phở gà', 'bánh phở, thịt gà'),
	('Xôi trắng', 'gạo nếp'),
	('Canh rau xanh nấu thịt', 'rau, thịt heo'),
	('Canh thịt heo rau củ', 'thịt heo, rau củ'),
	('Chả giò bò', 'bánh tráng, thịt bò, trứng gà'),
	('Chả giò gà', 'bánh tráng, thịt gà, trứng gà'),
	('Chả giò heo', 'bánh tráng, thịt heo, trứng gà'),
	('Chả giò tôm', 'bánh tráng, tôm, hải sản, thịt heo, trứng gà'),
	('Đậu hũ chiên', 'đậu nành'),
	('Đậu hũ non', 'đậu nành'),
	('Gỏi cuốn', 'bánh tráng, bún, tôm, hải sản, thịt heo, đậu phộng, tương đen (đậu nành)'),
	('Sữa chua nguyên kem không đường', 'sữa bò'),
	('Thịt bò nướng (nạc mông)', 'thịt bò'),
	('Trứng gà luộc', 'trứng gà'),
	('Trứng ốp la', 'trứng gà'),
	('Ức gà hầm bỏ da', 'thịt gà'),
	('Sinh tố dứa', 'dứa, sữa bò'),
	('Sữa đậu nành', 'đậu nành'),
	('Sữa tươi nguyên kem', 'sữa bò'),
	('Bánh flan', 'trứng gà, sữa bò'),
	('Cà phê sữa đá', 'cà phê, sữa bò'),
	('Trà sữa trân châu', 'trà, sữa bò, bột năng')
) AS v(name_vi, ingredients) WHERE foods.name_vi = v.name_vi;
