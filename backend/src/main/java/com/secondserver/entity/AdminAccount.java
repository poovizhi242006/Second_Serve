package com.secondserver.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;

/** Settings that belong only to an administrator. The name, email and password stay in {@link User}. */
@Entity
@Table(name = "admin_accounts")
@Getter
@Setter
@NoArgsConstructor
public class AdminAccount {
    @Id
    private Long userId;

    /** Hash of the last password applied from the server settings, so a restart never undoes a changed password. */
    private String configuredPasswordHash;

    @Lob
    @Column(length = 1_000_000)
    private byte[] photo;

    @Column(length = 4000)
    private String preferences;

    private Instant updatedAt;
    private Instant passwordChangedAt;

    public AdminAccount(Long userId) {
        this.userId = userId;
    }
}
