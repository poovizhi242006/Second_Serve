package com.secondserver.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import lombok.Data;

import java.time.LocalDateTime;

@Data
public class SlotRequest {
    @NotBlank(message = "Service name is required")
    private String serviceName;

    @NotNull(message = "Price is required")
    @PositiveOrZero(message = "Price cannot be negative")
    private Double price;

    @NotNull(message = "Slot time is required")
    private LocalDateTime slotTime;

    private Long doctorUserId;
}

