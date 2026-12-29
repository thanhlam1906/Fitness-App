package com.fitness.nutrition.service;

import static org.assertj.core.api.Assertions.assertThat;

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
}
