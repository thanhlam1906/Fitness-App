package com.fitness.nutrition.repository;

import com.fitness.nutrition.entity.MealEntry;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MealEntryRepository extends JpaRepository<MealEntry, UUID> {

	List<MealEntry> findByUserIdAndEatDateOrderByCreatedAt(UUID userId, LocalDate eatDate);

	long countByUserIdAndEatDate(UUID userId, LocalDate eatDate);

	/** Món đã tích trong khoảng ngày, kể cả hai đầu (index user_id, eat_date của V25). */
	List<MealEntry> findByUserIdAndEatenTrueAndEatDateBetween(UUID userId, LocalDate from, LocalDate to);
}
