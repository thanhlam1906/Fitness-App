package com.fitness.nutrition.repository;

import com.fitness.nutrition.entity.MealEntry;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MealEntryRepository extends JpaRepository<MealEntry, UUID> {

	List<MealEntry> findByUserIdAndEatDateOrderByCreatedAt(UUID userId, LocalDate eatDate);

	long countByUserIdAndEatDate(UUID userId, LocalDate eatDate);
}
