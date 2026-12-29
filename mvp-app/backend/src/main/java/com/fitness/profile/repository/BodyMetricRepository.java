package com.fitness.profile.repository;

import com.fitness.profile.entity.BodyMetric;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BodyMetricRepository extends JpaRepository<BodyMetric, UUID> {

	Optional<BodyMetric> findByUserIdAndMeasuredOn(UUID userId, LocalDate measuredOn);

	List<BodyMetric> findByUserIdOrderByMeasuredOnDesc(UUID userId);

	/** Mức nên ăn (nutrition): lần đo mới nhất có ghi cân nặng, và có ghi chiều cao. */
	Optional<BodyMetric> findFirstByUserIdAndWeightKgNotNullOrderByMeasuredOnDesc(UUID userId);

	Optional<BodyMetric> findFirstByUserIdAndHeightCmNotNullOrderByMeasuredOnDesc(UUID userId);

	Optional<BodyMetric> findFirstByUserIdAndWaistCmNotNullOrderByMeasuredOnDesc(UUID userId);

	Optional<BodyMetric> findFirstByUserIdAndNeckCmNotNullOrderByMeasuredOnDesc(UUID userId);

	Optional<BodyMetric> findFirstByUserIdAndHipCmNotNullOrderByMeasuredOnDesc(UUID userId);
}
