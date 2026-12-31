package com.secondserver.dto;

import com.secondserver.entity.AdminEvent;
import com.secondserver.entity.AdminSession;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/** Requests and responses of the administrator account center. */
public final class AdminAccountDtos {
    private AdminAccountDtos() {
    }

    public record ProfileRequest(
            @NotBlank(message = "Enter your name.") @Size(max = 80, message = "Use a name with at most 80 characters.") String fullName,
            @Pattern(regexp = "^$|^[+0-9][0-9 -]{6,19}$", message = "Enter a valid phone number, or leave it empty.") String phone) {
    }

    public record PhotoRequest(@NotBlank(message = "Choose a picture.") @Size(max = 700_000, message = "Choose a smaller picture.") String image) {
    }

    public record PasswordRequest(
            @NotBlank(message = "Enter your current password.") @Size(max = 128, message = "Your current password is not correct.") String currentPassword,
            @NotBlank(message = "Enter a new password.") String newPassword) {
    }

    public record ActivityRequest(@NotNull(message = "Choose an action.") Action action, @Size(max = 120) String subject) {
    }

    /** Admin actions that are saved by the website itself, not by a server request. */
    public enum Action {
        BUSINESS_VERIFIED("Verified the provider"),
        BUSINESS_UNVERIFIED("Moved back to review the provider"),
        BUSINESS_REMOVED("Removed the provider"),
        CUSTOMER_SUSPENDED("Suspended the patient"),
        CUSTOMER_RESTORED("Restored the patient"),
        DISPUTE_RESOLVED("Resolved a dispute from"),
        SUPPORT_UPDATED("Updated a support request from"),
        PLATFORM_RESET("Reset the platform data");

        public final String text;

        Action(String text) {
            this.text = text;
        }
    }

    public record Preferences(String theme, String language, String timeZone, String dateFormat, String startPage,
                              Integer trendMonths, Map<String, Boolean> notifications, String notificationsSeenAt) {
    }

    public record AccountResponse(String fullName, String email, String phone, boolean active, String photo,
                                  Instant updatedAt, Instant passwordChangedAt, Preferences preferences,
                                  List<SessionResponse> sessions) {
    }

    public record SessionResponse(String id, String device, String browser, Instant createdAt, Instant lastSeenAt,
                                  boolean current) {
        public static SessionResponse from(AdminSession session, String currentId) {
            return new SessionResponse(session.getId(), session.getDevice(), session.getBrowser(),
                    session.getCreatedAt(), session.getLastSeenAt(), session.getId().equals(currentId));
        }
    }

    public record EventResponse(Long id, AdminEvent.Category category, String type, String description, boolean success,
                                String device, String browser, Instant createdAt) {
        public static EventResponse from(AdminEvent event) {
            return new EventResponse(event.getId(), event.getCategory(), event.getType(), event.getDescription(),
                    event.isSuccess(), event.getDevice(), event.getBrowser(), event.getCreatedAt());
        }
    }

    public record EventPage(List<EventResponse> events, boolean more) {
    }
}
