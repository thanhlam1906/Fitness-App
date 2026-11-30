package com.fitness.assistant.repository;

import com.fitness.assistant.entity.AssistantThread;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AssistantThreadRepository extends JpaRepository<AssistantThread, UUID> {

	List<AssistantThread> findByUserIdOrderByUpdatedAtDesc(UUID userId, Pageable page);

	Optional<AssistantThread> findByIdAndUserId(UUID id, UUID userId);
}
