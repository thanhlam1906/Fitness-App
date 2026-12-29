package com.fitness.profile.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fitness.profile.dto.BodyFatResponse;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

/** Công thức Hải quân Mỹ, design-dinh-duong-v1 §7.1b. Số mong đợi tính tay từ công thức. */
class BodyFatTest {

	private static BigDecimal n(Integer v) {
		return v == null ? null : BigDecimal.valueOf(v);
	}

	private static BodyFatResponse estimate(Integer cao, Integer eo, Integer co, Integer mong, String gender) {
		return BodyFat.estimate(n(cao), n(eo), n(co), n(mong), gender);
	}

	@Test
	void nam_172_82_38_ra15() {
		assertThat(estimate(172, 82, 38, null, "M")).isEqualTo(new BodyFatResponse(15, "OK"));
		assertThat(BodyFat.percent(n(172), n(82), n(38), null, "M").getAsDouble()).isCloseTo(15.05, within(0.01));
	}

	@Test
	void nu_160_70_32_95_ra26() {
		assertThat(estimate(160, 70, 32, 95, "F")).isEqualTo(new BodyFatResponse(26, "OK"));
	}

	@Test
	void nu_thieuMong_missing() {
		assertThat(estimate(160, 70, 32, null, "F")).isEqualTo(new BodyFatResponse(null, "MISSING"));
	}

	@Test
	void thieuEo_missing() {
		assertThat(estimate(172, null, 38, null, "M")).isEqualTo(new BodyFatResponse(null, "MISSING"));
	}

	@Test
	void gioiTinhKhacHayTrong_needGender() {
		assertThat(estimate(172, 82, 38, null, "OTHER")).isEqualTo(new BodyFatResponse(null, "NEED_GENDER"));
		assertThat(estimate(172, 82, 38, null, null)).isEqualTo(new BodyFatResponse(null, "NEED_GENDER"));
	}

	@Test
	void eoNhoHonCo_outOfRange() {
		assertThat(estimate(172, 37, 38, null, "M")).isEqualTo(new BodyFatResponse(null, "OUT_OF_RANGE"));
		assertThat(BodyFat.percent(n(172), n(37), n(38), null, "M")).isEmpty();
	}

	@Test
	void ketQuaAm_outOfRange() {
		assertThat(estimate(172, 45, 38, null, "M")).isEqualTo(new BodyFatResponse(null, "OUT_OF_RANGE"));
	}
}
