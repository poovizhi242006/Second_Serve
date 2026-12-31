package com.secondserver.dto;

import com.secondserver.entity.Role;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AuthResponse {
    private String token;
    private Long userId;
    private String name;
    private String email;
    private Role role;
    private String businessName;
    private Long businessId;
    private String department;
    private boolean forcePasswordChange;
    /** True when this server alone checks the admin password, so no other copy of it is needed. */
    private boolean serverManagedPassword;
}