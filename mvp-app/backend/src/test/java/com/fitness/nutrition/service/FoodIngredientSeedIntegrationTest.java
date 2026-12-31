package com.fitness.nutrition.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.auth.entity.Role;
import com.fitness.nutrition.dto.MealPlanContextResponse.FoodLineResponse;
import com.fitness.nutrition.dto.NutritionPrefsRequest;
import com.fitness.nutrition.dto.NutritionTargetRequest;
import com.fitness.support.PostgresIntegrationTest;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * V32 ghi nguyên liệu cho 59 món seed. Kiểm 12-31: "không ăn thịt heo" mà thẻ vẫn có Bánh mì thịt, Bánh cuốn, Cơm tấm
 * vì tên món không ghi "heo"; dị ứng tôm cũng vậy với Gỏi cuốn, Bánh xèo.
 */
class FoodIngredientSeedIntegrationTest extends PostgresIntegrationTest {

	private static final LocalDate TODAY = LocalDate.of(2026, 12, 31);

	@Autowired
	private MealPlanService plans;
	@Autowired
	private NutritionSettingsService settings;

	private List<String> offered(List<String> avoid, List<String> allergies) {
		UUID id = newAuthedUser(Role.USER).userId();
		settings.setTarget(id, new NutritionTargetRequest(2400, 150, 67));
		settings.patch(id, new NutritionPrefsRequest(null, avoid, allergies));
		return plans.context(id, TODAY, TODAY, TODAY).foods().stream().map(FoodLineResponse::nameVi).toList();
	}

	@Test
	void khongAnThitHeo_boMonCoThitHeoDuTenKhongGhi() {
		assertThat(offered(List.of("Thịt heo"), List.of()))
				.doesNotContain("Bánh mì thịt", "Bánh cuốn", "Cơm tấm", "Bún chả", "Chả giò heo", "Gỏi cuốn", "Bánh xèo",
						"Canh rau xanh nấu thịt", "Bún riêu", "Bún bò Huế")
				.contains("Phở bò", "Cơm gà", "Phở gà", "Trứng gà luộc", "Ức gà hầm bỏ da");
	}

	/** Mắm tôm, mắm ruốc làm từ tôm: người dị ứng tôm cũng phải tránh. */
	@Test
	void diUngTom_boMonCoTom() {
		assertThat(offered(List.of(), List.of("Tôm")))
				.doesNotContain("Gỏi cuốn", "Bánh xèo", "Chả giò tôm", "Bún riêu", "Bún bò Huế")
				.contains("Phở bò", "Bún chả", "Cơm tấm");
	}

	/** Soát 12-31: mục "Trứng gà" không khớp nguyên liệu ghi "trứng", lọt Cơm tấm, Bánh flan, Trứng ốp la. */
	@Test
	void diUngTrungGa_boMonCoTrung() {
		assertThat(offered(List.of(), List.of("Trứng gà")))
				.doesNotContain("Cơm tấm", "Bánh flan", "Trứng ốp la", "Trứng gà luộc", "Chả giò heo", "Bánh mì thịt",
						"Cơm chiên gà")
				.contains("Phở bò", "Cơm gà");
	}

	@Test
	void diUngHaiSan_boBunBoHue() {
		assertThat(offered(List.of(), List.of("Hải sản"))).doesNotContain("Bún bò Huế", "Gỏi cuốn", "Bánh xèo", "Bún riêu")
				.contains("Phở bò");
	}

	/** Soát 12-31: người không ăn bò mất hết món sữa vì nguyên liệu ghi "sữa bò". Dị ứng sữa bò vẫn chặn món sữa. */
	@Test
	void khongAnBo_giuMonSua_diUngSuaBo_boMonSua() {
		assertThat(offered(List.of("Bò"), List.of()))
				.doesNotContain("Phở bò", "Bún bò Huế", "Thịt bò nướng (nạc mông)", "Mì phở ăn liền Vifon")
				.contains("Sữa chua nguyên kem không đường", "Sữa tươi nguyên kem", "Bánh flan", "Phở gà");
		assertThat(offered(List.of(), List.of("Sữa bò")))
				.doesNotContain("Sữa chua nguyên kem không đường", "Sữa tươi nguyên kem", "Trà sữa trân châu", "Bánh flan")
				.contains("Phở bò", "Sữa đậu nành");
	}

	/** Soát 12-31 vòng 2: ghi "trứng gà" thì mục Không ăn "Gà" bỏ mọi món có trứng. */
	@Test
	void khongAnGa_giuMonCoTrung() {
		assertThat(offered(List.of("Gà"), List.of()))
				.doesNotContain("Cơm gà", "Phở gà", "Ức gà hầm bỏ da", "Chả giò gà", "Cơm chiên gà")
				.contains("Cơm tấm", "Trứng gà luộc", "Trứng ốp la", "Bún riêu");
	}

	@Test
	void diUngDauPhong_hayLac_boBunBoNamBo() {
		assertThat(offered(List.of(), List.of("Lạc"))).doesNotContain("Bún bò Nam Bộ", "Gỏi cuốn").contains("Phở bò");
	}
}
