package com.fitness.nutrition.controller;

import com.fitness.nutrition.dto.FoodRequest;
import com.fitness.nutrition.dto.FoodResponse;
import com.fitness.nutrition.service.FoodService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Màn admin "Món ăn" (design-thuc-don-v1 §5.3). Xoá là xoá mềm: thực đơn cũ của người tập vẫn trỏ tới món. */
@RestController
@RequestMapping("/api/v1/admin/foods")
@PreAuthorize("hasRole('ADMIN')")
public class FoodAdminController {

	private final FoodService foodService;

	public FoodAdminController(FoodService foodService) {
		this.foodService = foodService;
	}

	@GetMapping
	public List<FoodResponse> list() {
		return foodService.listAll();
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	public FoodResponse create(@Valid @RequestBody FoodRequest request) {
		return foodService.create(request);
	}

	@PutMapping("/{id}")
	public FoodResponse update(@PathVariable UUID id, @Valid @RequestBody FoodRequest request) {
		return foodService.update(id, request);
	}

	@DeleteMapping("/{id}")
	public FoodResponse deactivate(@PathVariable UUID id) {
		return foodService.deactivate(id);
	}
}
