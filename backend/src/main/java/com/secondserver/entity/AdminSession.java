package com.secondserver.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;

/** One admin sign-in. Its id is inside the token, so ending the session makes that token useless. */
@Entity
@Table(name = "admin_sessions", indexes = @Index(name = "idx_admin_sessions_user", columnList = "userId"))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AdminSession {
    @Id
    @Column(length = 36)
    private String id;

    @Column(nullable = false)
    private Long userId;

    private String device;
    private String browser;

    @Column(nullable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant lastSeenAt;

    @Column(nullable = false)
    private Instant expiresAt;

    private Instant endedAt;

    public boolean isOpen(Instant now) {
        return endedAt == null && expiresAt.isAfter(now);
    }
}
