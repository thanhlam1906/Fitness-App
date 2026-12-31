package com.fitness.stretch.repository;

import com.fitness.stretch.entity.StretchLog;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface StretchLogRepository extends JpaRepository<StretchLog, UUID> {

	List<StretchLog> findByUserIdAndDoneOn(UUID userId, LocalDate doneOn);

	/** Hai lần gửi cùng lúc (mạng chập chờn) không vấp UNIQUE thành 500: lần sau bỏ qua. */
	@Modifying
	@Query(value = """
			INSERT INTO stretch_logs (user_id, done_on, exercise_id) VALUES (:userId, :doneOn, :exerciseId)
			ON CONFLICT (user_id, done_on, exercise_id) DO NOTHING
			""", nativeQuery = true)
	void markDone(UUID userId, LocalDate doneOn, UUID exerciseId);
}
