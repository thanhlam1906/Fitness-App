package com.fitness.nutrition.controller;

import com.fitness.nutrition.dto.FoodResponse;
import com.fitness.nutrition.service.FoodService;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Người tập chọn món từ danh sách này; khoảng vài trăm món nên trả cả danh sách, client tự lọc theo tên. */
@RestController
@RequestMapping("/api/v1/foods")
public class FoodController {

	private final FoodService foodService;

	public FoodController(FoodService foodService) {
		this.foodService = foodService;
	}

	@GetMapping
	public List<FoodResponse> list() {
		return foodService.listActive();
	}
}
