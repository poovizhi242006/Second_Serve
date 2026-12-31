package com.secondserver.repository;

import com.secondserver.entity.AdminEvent;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;

public interface AdminEventRepository extends JpaRepository<AdminEvent, Long> {
    long countByUserIdAndTypeAndCreatedAtAfter(Long userId, String type, Instant after);

    @Query("""
            select event from AdminEvent event
            where event.userId = :userId and event.category in :categories
              and event.createdAt >= :from and event.createdAt < :to
              and locate(:text, lower(event.description)) > 0
            order by event.createdAt desc, event.id desc""")
    Slice<AdminEvent> search(@Param("userId") Long userId,
                             @Param("categories") Collection<AdminEvent.Category> categories,
                             @Param("from") Instant from, @Param("to") Instant to,
                             @Param("text") String text, Pageable page);
}
