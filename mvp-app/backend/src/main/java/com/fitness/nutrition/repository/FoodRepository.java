package com.fitness.nutrition.repository;

import com.fitness.nutrition.entity.Food;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface FoodRepository extends JpaRepository<Food, UUID> {

	List<Food> findByActiveTrueOrderByNameVi();

	List<Food> findAllByOrderByNameVi();

	boolean existsByNameVi(String nameVi);

	Optional<Food> findByNameVi(String nameVi);
}
