package com.fitness.nutrition.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import java.time.Duration;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class NutritionSettingsServiceTest {

	@Test
	void danhSachRatDai_baoLoiNgay() {
		// Bỏ trùng so từng mục với các mục đã gom: không dừng sớm thì 100 nghìn mục là 5 tỷ phép so, giữ một luồng hàng phút.
		List<String> many = IntStream.range(0, 100_000).mapToObj(i -> "mon" + i).toList();
		assertTimeoutPreemptively(Duration.ofSeconds(2), () -> assertThatThrownBy(() -> NutritionSettingsService.clean(many))
				.isInstanceOf(ResponseStatusException.class)
				.hasMessageContaining("Tối đa 20 mục"));
	}

	@Test
	void trungNhieuLan_vanGiuMotMuc() {
		List<String> same = IntStream.range(0, 50).mapToObj(i -> i % 2 == 0 ? "Thịt heo" : " thịt heo ").toList();
		assertThat(NutritionSettingsService.clean(same)).containsExactly("Thịt heo");
	}
}
