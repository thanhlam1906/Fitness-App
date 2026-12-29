package com.fitness.nutrition.repository;

import com.fitness.nutrition.entity.NutritionSettings;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NutritionSettingsRepository extends JpaRepository<NutritionSettings, UUID> {
}
