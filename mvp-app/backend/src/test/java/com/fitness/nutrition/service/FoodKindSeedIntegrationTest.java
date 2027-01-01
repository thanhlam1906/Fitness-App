package com.fitness.nutrition.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.support.PostgresIntegrationTest;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/** V31 xếp loại 59 món seed của V26: trợ lý dựa vào loại để không tự chọn đồ ngọt, bữa chính có món chính. */
class FoodKindSeedIntegrationTest extends PostgresIntegrationTest {

	@Autowired
	private JdbcTemplate jdbc;

	@ParameterizedTest
	@CsvSource({ "Phở bò,MAIN", "Cơm trắng,MAIN", "Khoai lang luộc,MAIN", "Bánh bao nhân thịt heo,MAIN",
			"Trứng gà luộc,SIDE", "Canh rau xanh nấu thịt,SIDE", "Gỏi cuốn,SIDE", "Chuối,FRUIT", "Sầu riêng,FRUIT",
			"Sữa đậu nành,DRINK", "Nước cam ép,DRINK", "Cà phê đá không đường,DRINK", "Pepsi,SWEET",
			"Trà sữa trân châu,SWEET", "Bánh flan,SWEET", "Cà phê sữa đá,SWEET", "Bông cải xanh luộc,VEG", "Cải bẹ xanh luộc,VEG", "Bắp cải luộc,VEG" })
	void monSeed_coLoai(String name, String kind) {
		assertThat(jdbc.queryForObject("SELECT kind FROM foods WHERE name_vi = ?", String.class, name)).isEqualTo(kind);
	}

	/** Món thử của các bài khác có nguồn nguon.test; còn lại là món seed, không món nào sót ở loại mặc định. */
	@Test
	void monSeed_demTheoLoai() {
		Map<String, Integer> count = new HashMap<>();
		jdbc.query("SELECT kind, count(*) FROM foods WHERE source NOT LIKE 'https://nguon.test%' GROUP BY kind",
				rs -> {
					count.put(rs.getString(1), rs.getInt(2));
				});

		assertThat(count).containsExactlyInAnyOrderEntriesOf(
				Map.of("MAIN", 21, "SIDE", 14, "FRUIT", 10, "DRINK", 7, "SWEET", 7, "VEG", 3));
	}
}
