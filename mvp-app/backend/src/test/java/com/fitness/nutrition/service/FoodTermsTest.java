package com.fitness.nutrition.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.nutrition.entity.Food;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Bảng luật so tên ở design-dinh-duong-v1 §7.3: so theo từ trọn vẹn, không theo chuỗi con. */
class FoodTermsTest {

	@Test
	void thitHeo_chanMonGhiTenThitHeo() {
		assertThat(FoodTerms.blocks("Thịt heo", "Bánh bao nhân thịt heo")).isTrue();
		assertThat(FoodTerms.blocks("Thịt heo", "Cơm chiên thịt heo")).isTrue();
		assertThat(FoodTerms.blocks("Thịt heo", "Bún chả")).isFalse();
	}

	@Test
	void bo_khongChanBoHayBo() {
		assertThat(FoodTerms.blocks("Bò", "Phở bò")).isTrue();
		assertThat(FoodTerms.blocks("Bò", "Bún bò Huế")).isTrue();
		assertThat(FoodTerms.blocks("Bò", "Chả giò bò")).isTrue();
		assertThat(FoodTerms.blocks("Bò", "Bơ")).isFalse();
		assertThat(FoodTerms.blocks("Bò", "Ức gà hầm bỏ da")).isFalse();
	}

	@Test
	void ca_khongChanCamCanhCaPhe() {
		assertThat(FoodTerms.blocks("Cá", "Cam")).isFalse();
		assertThat(FoodTerms.blocks("Cá", "Canh chua")).isFalse();
		assertThat(FoodTerms.blocks("Cá", "Cà phê sữa đá")).isFalse();
	}

	@Test
	void goKhongDauHayHoa_vanChan() {
		assertThat(FoodTerms.blocks("thit heo", "Cơm chiên thịt heo")).isTrue();
		assertThat(FoodTerms.blocks("THỊT HEO", "Cơm chiên thịt heo")).isTrue();
	}

	@Test
	void blocksAny_motMucDinhLaChan() {
		assertThat(FoodTerms.blocksAny(List.of("Hải sản", "Bò"), "Phở bò")).isTrue();
		assertThat(FoodTerms.blocksAny(List.of(), "Phở bò")).isFalse();
	}

	private static Food food(String name, String ingredients) {
		Food f = new Food(name, "1 phần", BigDecimal.TEN, BigDecimal.ONE, BigDecimal.ONE, BigDecimal.ONE, "https://nguon.test");
		f.setIngredients(ingredients);
		return f;
	}

	/** Kiểm 12-31: ghi Không ăn thịt heo mà thẻ vẫn có Bánh mì thịt, Bánh cuốn, Cơm tấm vì tên không ghi "heo". */
	@Test
	void nguyenLieu_chanDuTenKhongGhi() {
		Food banhMi = food("Bánh mì thịt", "bột mì, thịt heo, pate gan heo");

		assertThat(FoodTerms.blocks("Thịt heo", banhMi)).isTrue();
		assertThat(FoodTerms.blocks("heo", banhMi)).isTrue();
		assertThat(FoodTerms.blocks("Tôm", banhMi)).isFalse();
		assertThat(FoodTerms.blocksAny(List.of("Tôm", "Bột mì"), banhMi)).isTrue();
		assertThat(FoodTerms.blocks("Thịt heo", food("Cơm chiên thịt heo", ""))).isTrue();
	}

	/** Từng nguyên liệu so riêng: ghép chung thì "gà, heo" thành cụm "gà heo". */
	@Test
	void nguyenLieu_soRiengTung() {
		assertThat(FoodTerms.blocks("gà heo", food("Món thử", "gà, heo"))).isFalse();
	}

	/** Miền Bắc nói "lợn", "lạc"; danh sách món ghi "heo", "đậu phộng". */
	@Test
	void lonLaHeo_lacLaDauPhong() {
		assertThat(FoodTerms.blocks("Thịt lợn", "Cơm chiên thịt heo")).isTrue();
		assertThat(FoodTerms.blocks("Thịt heo", "Thịt lợn kho")).isTrue();
		assertThat(FoodTerms.blocks("Lạc", food("Bún bò Nam Bộ", "thịt bò, đậu phộng"))).isTrue();
		assertThat(FoodTerms.blocks("Thịt lợn", "Phở bò")).isFalse();
	}

	/** Soát 12-31: gõ không dấu thì bỏ dấu tên trước, "lợn" thành "lon", không còn đổi sang "heo". */
	@Test
	void goKhongDau_heoKhopLon_vanKhopLonKhongDau() {
		assertThat(FoodTerms.blocks("heo", "Thịt lợn kho")).isTrue();
		assertThat(FoodTerms.blocks("thit lon", "Thịt lợn kho")).isTrue();
		assertThat(FoodTerms.blocks("dau phong", food("Xôi", "lạc"))).isTrue();
	}

	/**
	 * "Bò" là thịt bò, "Gà" là thịt gà: không chặn sữa bò, trứng gà. Dị ứng "Sữa bò" vẫn chặn món có sữa bò mà không chặn
	 * sữa đậu nành (soát 12-31).
	 */
	@Test
	void bo_ga_khongChanSuaBo_trungGa() {
		Food yogurt = food("Sữa chua", "sữa bò");
		assertThat(FoodTerms.blocks("Bò", yogurt)).isFalse();
		assertThat(FoodTerms.blocks("bo", yogurt)).isFalse();
		assertThat(FoodTerms.blocks("Sữa bò", yogurt)).isTrue();
		assertThat(FoodTerms.blocks("Sữa bò", food("Sữa đậu nành", "đậu nành"))).isFalse();
		assertThat(FoodTerms.blocks("Bò", food("Phở bò", "thịt bò"))).isTrue();
		Food comTam = food("Cơm tấm", "gạo, thịt heo, trứng gà");
		assertThat(FoodTerms.blocks("Gà", comTam)).isFalse();
		assertThat(FoodTerms.blocks("ga", comTam)).isFalse();
		assertThat(FoodTerms.blocks("Gà", "Trứng gà luộc")).isFalse();
		assertThat(FoodTerms.blocks("Trứng gà", comTam)).isTrue();
		assertThat(FoodTerms.blocks("Trứng", comTam)).isTrue();
		assertThat(FoodTerms.blocks("Gà", "Cơm gà")).isTrue();
	}
}
