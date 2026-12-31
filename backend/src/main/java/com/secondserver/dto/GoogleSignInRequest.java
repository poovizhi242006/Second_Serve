package com.secondserver.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class GoogleSignInRequest {
    @NotBlank(message = "Google sign-in token is required")
    private String idToken;
}
