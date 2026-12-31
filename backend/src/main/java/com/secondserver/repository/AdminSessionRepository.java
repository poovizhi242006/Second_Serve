package com.secondserver.repository;

import com.secondserver.entity.AdminSession;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;

public interface AdminSessionRepository extends JpaRepository<AdminSession, String> {
    List<AdminSession> findByUserIdAndEndedAtIsNullAndExpiresAtAfterOrderByLastSeenAtDesc(Long userId, Instant now);
    boolean existsByUserId(Long userId);
    boolean existsByUserIdAndDeviceAndBrowser(Long userId, String device, String browser);
}
