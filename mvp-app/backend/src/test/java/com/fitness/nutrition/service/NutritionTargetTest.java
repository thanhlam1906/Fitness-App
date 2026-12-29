package com.fitness.nutrition.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.nutrition.dto.NutritionTargetResponse;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

/** Mức nên ăn (design-thuc-don-v1 §6). Số mong đợi tính tay theo đúng hằng số trong spec. */
class NutritionTargetTest {

	private static NutritionTarget.Inputs in(String kg, String cm, Integer birthYear, String gender, Integer sessions,
			String goal) {
		return new NutritionTarget.Inputs(kg == null ? null : new BigDecimal(kg), cm == null ? null : new BigDecimal(cm),
				birthYear == null ? null : birthYear.shortValue(), gender, sessions == null ? null : sessions.shortValue(),
				goal, null);
	}

	private static NutritionTargetResponse compute(NutritionTarget.Inputs inputs) {
		return NutritionTarget.compute(inputs, 2026).orElseThrow();
	}

	@Test
	void nam70kg175cm30tuoi4buoiTangCo() {
		// 10×70 + 6,25×175 − 5×30 + 5 = 1648,75; ×1,55 = 2555,56; ×1,10 = 2811,1 → 2810
		NutritionTargetResponse t = compute(in("70", "175", 1996, "M", 4, "MUSCLE"));
		assertThat(t.kcal()).isEqualTo(2810);
		assertThat(t.proteinG()).isEqualTo(126);
		assertThat(t.fatG()).isEqualTo(78);
		assertThat(t.carbG()).isEqualTo(401);
		assertThat(t.basis().activityFactor()).isEqualByComparingTo("1.55");
		assertThat(t.basis().goalFactor()).isEqualByComparingTo("1.10");
		assertThat(t.basis().age()).isEqualTo(30);
		assertThat(t.basis().formula()).isEqualTo("MIFFLIN");
		assertThat(t.custom()).isFalse();
		assertThat(t.suggested()).isEqualTo(new NutritionTargetResponse.SuggestedResponse(2810, 126, 401, 78));
	}

	@Test
	void coMo15_dungKatch() {
		// Khối nạc 70 × 0,85 = 59,5; 370 + 21,6 × 59,5 = 1655,2; ×1,55 ×1,10 = 2822,1 → 2820
		NutritionTargetResponse t = NutritionTarget.compute(new NutritionTarget.Inputs(new BigDecimal("70"),
				new BigDecimal("175"), (short) 1996, "M", (short) 4, "MUSCLE", 15.0), 2026).orElseThrow();
		assertThat(t.kcal()).isEqualTo(2820);
		assertThat(t.proteinG()).isEqualTo(126);
		assertThat(t.fatG()).isEqualTo(78);
		assertThat(t.carbG()).isEqualTo(404);
		assertThat(t.basis().formula()).isEqualTo("KATCH");
		assertThat(t.basis().bodyFatPct()).isEqualTo(15);
	}

	@Test
	void carbOf_2200_150_60_ra265() {
		assertThat(NutritionTarget.carbOf(2200, 150, 60)).isEqualTo(265);
	}

	@Test
	void carbOf_tinhBotAm() {
		assertThat(NutritionTarget.carbOf(1500, 300, 100)).isNegative();
	}

	@Test
	void floor_namLa1500_conLaiLa1200() {
		assertThat(NutritionTarget.floor("M")).isEqualTo(1500);
		assertThat(NutritionTarget.floor("F")).isEqualTo(1200);
		assertThat(NutritionTarget.floor(null)).isEqualTo(1200);
	}

	@Test
	void nu45kg150cm50tuoi2buoiGiamMo_chamSan1200() {
		// 976,5 × 1,375 × 0,85 = 1141,3 → 1140, dưới sàn 1200
		NutritionTargetResponse t = compute(in("45", "150", 1976, "F", 2, "FAT_LOSS"));
		assertThat(t.kcal()).isEqualTo(1200);
		assertThat(t.proteinG()).isEqualTo(90);
		assertThat(t.fatG()).isEqualTo(33);
		assertThat(t.carbG()).isEqualTo(136);
	}

	@Test
	void khongNoiGioiTinh_dungTrungBinh() {
		// 600 + 1031,25 − 150 − 78 = 1403,25; ×1,55 = 2175,04 → 2180
		NutritionTargetResponse t = compute(in("60", "165", 1996, null, 3, "GENERAL"));
		assertThat(t.kcal()).isEqualTo(2180);
		assertThat(t.proteinG()).isEqualTo(72);
		assertThat(t.fatG()).isEqualTo(61);
		assertThat(t.carbG()).isEqualTo(336);
	}

	/** Review 12-01: app lưu giới tính là M / F / OTHER; OTHER cũng dùng trung bình như không nói. */
	@Test
	void gioiTinhKhac_dungTrungBinh() {
		assertThat(compute(in("60", "165", 1996, "OTHER", 3, "GENERAL")).kcal()).isEqualTo(2180);
	}

	@Test
	void nam_sanLa1500() {
		NutritionTargetResponse t = compute(in("45", "150", 1956, "M", 2, "FAT_LOSS"));
		assertThat(t.kcal()).isEqualTo(1500);
	}

	@Test
	void thieuCanNang_rong() {
		assertThat(NutritionTarget.compute(in(null, "175", 1996, "M", 4, "MUSCLE"), 2026)).isEmpty();
	}

	@Test
	void thieuChieuCao_rong() {
		assertThat(NutritionTarget.compute(in("70", null, 1996, "M", 4, "MUSCLE"), 2026)).isEmpty();
	}

	@Test
	void thieuNamSinh_rong() {
		assertThat(NutritionTarget.compute(in("70", "175", null, "M", 4, "MUSCLE"), 2026)).isEmpty();
	}

	@Test
	void soBuoi5_heSo1725() {
		assertThat(compute(in("70", "175", 1996, "M", 5, "GENERAL")).basis().activityFactor()).isEqualByComparingTo("1.725");
	}

	@Test
	void soBuoiNull_heSo1375() {
		assertThat(compute(in("70", "175", 1996, "M", null, "GENERAL")).basis().activityFactor())
				.isEqualByComparingTo("1.375");
	}
}
