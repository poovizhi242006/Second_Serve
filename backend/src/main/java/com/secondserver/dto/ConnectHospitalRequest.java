package com.secondserver.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class ConnectHospitalRequest {
    @NotBlank
    @Email
    @Size(max = 160)
    private String email;

    @NotBlank
    @Size(max = 160)
    private String businessName;

    @Size(max = 120)
    private String fullName;

    @Size(max = 40)
    private String phone;

    @Size(max = 120)
    private String category;

    @Size(max = 120)
    private String city;

    @Size(max = 120)
    private String licenseNumber;
}
