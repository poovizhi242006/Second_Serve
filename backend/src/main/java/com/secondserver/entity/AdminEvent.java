package com.secondserver.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;

/** One line of the administrator's activity history. Rows are only added, never edited. */
@Entity
@Table(name = "admin_events", indexes = @Index(name = "idx_admin_events_user_time", columnList = "userId, createdAt"))
@Getter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AdminEvent {
    public enum Category { SIGN_IN, SECURITY, PROFILE, SETTINGS, ADMIN }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Category category;

    @Column(nullable = false, length = 40)
    private String type;

    @Column(nullable = false, length = 300)
    private String description;

    @Column(nullable = false)
    private boolean success;

    private String device;
    private String browser;

    @Column(nullable = false)
    private Instant createdAt;
}
