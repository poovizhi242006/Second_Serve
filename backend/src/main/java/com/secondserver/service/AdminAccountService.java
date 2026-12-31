package com.secondserver.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.secondserver.dto.AdminAccountDtos.*;
import com.secondserver.entity.*;
import com.secondserver.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;

/** The signed-in administrator's own account: profile, password, sessions, preferences and activity history. */
@Service
@RequiredArgsConstructor
public class AdminAccountService {
    private static final String JPEG_PREFIX = "data:image/jpeg;base64,";
    private static final int MAX_FAILED_PASSWORD_CHECKS = 5;
    private static final int MAX_FAILED_SIGN_INS_RECORDED_PER_HOUR = 20;
    private static final int EVENTS_PER_PAGE = 20;
    private static final Set<String> THEMES = Set.of("LIGHT", "DARK", "SYSTEM");
    private static final Set<String> DATE_FORMATS = Set.of("LONG", "DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD");
    private static final Set<String> START_PAGES = Set.of("dashboard", "businesses", "doctors", "users", "subscriptions", "reports");
    private static final Set<Integer> TREND_MONTHS = Set.of(0, 6, 12);
    /** Security notifications are always on, so they are not a choice here. */
    private static final Set<String> NOTIFICATION_TYPES =
            Set.of("providers", "customers", "bookings", "cancellations", "recoveries", "alerts");

    private final UserRepository userRepository;
    private final AdminAccountRepository accountRepository;
    private final AdminSessionRepository sessionRepository;
    private final AdminEventRepository eventRepository;
    private final PasswordEncoder passwordEncoder;
    private final ObjectMapper objectMapper;

    /* ---------- Sign-in ---------- */

    @Transactional
    public String openSession(User admin, ClientDevice client, Duration lifetime) {
        boolean newDevice = sessionRepository.existsByUserId(admin.getId()) &&
                !sessionRepository.existsByUserIdAndDeviceAndBrowser(admin.getId(), client.device(), client.browser());
        Instant now = Instant.now();
        AdminSession session = sessionRepository.save(AdminSession.builder()
                .id(UUID.randomUUID().toString())
                .userId(admin.getId())
                .device(client.device())
                .browser(client.browser())
                .createdAt(now)
                .lastSeenAt(now)
                .expiresAt(now.plus(lifetime))
                .build());
        record(admin.getId(), AdminEvent.Category.SIGN_IN, "SIGNED_IN", "Signed in to the admin account", true, client);
        if (newDevice) {
            record(admin.getId(), AdminEvent.Category.SECURITY, "NEW_DEVICE",
                    "First sign-in from " + client.browser() + " on " + client.device(), true, client);
        }
        return session.getId();
    }

    public void recordFailedSignIn(User admin, ClientDevice client) {
        // Anyone can try to sign in, so a flood of attempts must not fill the history.
        long recent = eventRepository.countByUserIdAndTypeAndCreatedAtAfter(
                admin.getId(), "SIGN_IN_FAILED", Instant.now().minus(Duration.ofHours(1)));
        if (recent < MAX_FAILED_SIGN_INS_RECORDED_PER_HOUR) {
            record(admin.getId(), AdminEvent.Category.SIGN_IN, "SIGN_IN_FAILED", "Sign-in failed: wrong password", false, client);
        }
    }

    /** Used for every admin request: an ended or expired session is refused at once. */
    public boolean isSessionOpen(String sessionId) {
        if (sessionId == null) return false;
        Instant now = Instant.now();
        AdminSession session = sessionRepository.findById(sessionId).filter(item -> item.isOpen(now)).orElse(null);
        if (session == null) return false;
        if (session.getLastSeenAt().isBefore(now.minusSeconds(60))) {
            session.setLastSeenAt(now);
            sessionRepository.save(session);
        }
        return true;
    }

    /* ---------- Account ---------- */

    @Transactional(readOnly = true)
    public AccountResponse getAccount(String email, String sessionId) {
        User admin = requireAdmin(email);
        AdminAccount account = accountOf(admin);
        List<SessionResponse> sessions = openSessions(admin.getId()).stream()
                .map(session -> SessionResponse.from(session, sessionId)).toList();
        String photo = account.getPhoto() == null ? null
                : JPEG_PREFIX + Base64.getEncoder().encodeToString(account.getPhoto());
        return new AccountResponse(admin.getFullName(), admin.getEmail(), admin.getPhone(), admin.isActive(), photo,
                account.getUpdatedAt(), account.getPasswordChangedAt(), readPreferences(account), sessions);
    }

    @Transactional
    public void updateProfile(String email, ProfileRequest request, ClientDevice client) {
        User admin = requireAdmin(email);
        String name = request.fullName().trim().replaceAll("\\s+", " ");
        String phone = request.phone() == null ? "" : request.phone().trim();
        List<String> changed = new ArrayList<>();
        if (!name.equals(admin.getFullName())) changed.add("name");
        if (!phone.equals(Objects.requireNonNullElse(admin.getPhone(), ""))) changed.add("phone number");
        if (changed.isEmpty()) return;
        admin.setFullName(name);
        admin.setPhone(phone.isEmpty() ? null : phone);
        userRepository.save(admin);
        touch(accountOf(admin));
        record(admin.getId(), AdminEvent.Category.PROFILE, "PROFILE_UPDATED", "Updated " + String.join(" and ", changed), true, client);
    }

    @Transactional
    public void updatePhoto(String email, String image, ClientDevice client) {
        User admin = requireAdmin(email);
        AdminAccount account = accountOf(admin);
        boolean replaced = account.getPhoto() != null;
        account.setPhoto(readPhoto(image));
        touch(account);
        record(admin.getId(), AdminEvent.Category.PROFILE, "PHOTO_UPDATED",
                replaced ? "Changed the profile picture" : "Added a profile picture", true, client);
    }

    @Transactional
    public void removePhoto(String email, ClientDevice client) {
        User admin = requireAdmin(email);
        AdminAccount account = accountOf(admin);
        if (account.getPhoto() == null) return;
        account.setPhoto(null);
        touch(account);
        record(admin.getId(), AdminEvent.Category.PROFILE, "PHOTO_REMOVED", "Removed the profile picture", true, client);
    }

    /* ---------- Password and sessions ---------- */

    // A refused attempt is still recorded, so it must not be rolled back with the error.
    @Transactional(noRollbackFor = ResponseStatusException.class)
    public void changePassword(String email, String sessionId, PasswordRequest request, ClientDevice client) {
        User admin = requireAdmin(email);
        long failures = eventRepository.countByUserIdAndTypeAndCreatedAtAfter(
                admin.getId(), "PASSWORD_CHECK_FAILED", Instant.now().minus(Duration.ofMinutes(15)));
        if (failures >= MAX_FAILED_PASSWORD_CHECKS) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many wrong attempts. Try again in 15 minutes.");
        }
        if (!passwordEncoder.matches(request.currentPassword(), admin.getPasswordHash())) {
            record(admin.getId(), AdminEvent.Category.SECURITY, "PASSWORD_CHECK_FAILED",
                    "Password change refused: wrong current password", false, client);
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Your current password is not correct.");
        }
        checkNewPassword(request.newPassword());
        if (passwordEncoder.matches(request.newPassword(), admin.getPasswordHash())) {
            throw new IllegalArgumentException("Choose a password you are not using now.");
        }
        admin.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        userRepository.save(admin);
        AdminAccount account = accountOf(admin);
        account.setPasswordChangedAt(Instant.now());
        touch(account);
        endSessions(admin.getId(), sessionId);
        record(admin.getId(), AdminEvent.Category.SECURITY, "PASSWORD_CHANGED",
                "Changed the password and signed out other devices", true, client);
    }

    @Transactional
    public void endSession(String email, String targetId, ClientDevice client) {
        User admin = requireAdmin(email);
        AdminSession session = sessionRepository.findById(targetId)
                .filter(item -> item.getUserId().equals(admin.getId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "This session is no longer active."));
        if (session.getEndedAt() != null) return;
        session.setEndedAt(Instant.now());
        sessionRepository.save(session);
        record(admin.getId(), AdminEvent.Category.SECURITY, "SESSION_ENDED",
                "Signed out " + session.getBrowser() + " on " + session.getDevice(), true, client);
    }

    @Transactional
    public void endOtherSessions(String email, String currentId, ClientDevice client) {
        User admin = requireAdmin(email);
        int ended = endSessions(admin.getId(), currentId);
        if (ended > 0) {
            record(admin.getId(), AdminEvent.Category.SECURITY, "SESSION_ENDED",
                    "Signed out " + ended + (ended == 1 ? " other device" : " other devices"), true, client);
        }
    }

    @Transactional
    public void signOut(String email, String currentId, ClientDevice client) {
        User admin = requireAdmin(email);
        sessionRepository.findById(currentId).filter(item -> item.getEndedAt() == null).ifPresent(session -> {
            session.setEndedAt(Instant.now());
            sessionRepository.save(session);
            record(admin.getId(), AdminEvent.Category.SIGN_IN, "SIGNED_OUT", "Signed out", true, client);
        });
    }

    /** Ends every open session except the given one; pass null to end them all. */
    public int endSessions(Long userId, String exceptId) {
        List<AdminSession> others = openSessions(userId).stream()
                .filter(session -> !session.getId().equals(exceptId)).toList();
        Instant now = Instant.now();
        others.forEach(session -> session.setEndedAt(now));
        sessionRepository.saveAll(others);
        return others.size();
    }

    /* ---------- Preferences ---------- */

    @Transactional
    public Preferences updatePreferences(String email, Preferences request, ClientDevice client) {
        User admin = requireAdmin(email);
        AdminAccount account = accountOf(admin);
        Preferences before = readPreferences(account);
        Preferences after = clean(request);
        try {
            account.setPreferences(objectMapper.writeValueAsString(after));
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Preferences could not be saved.", exception);
        }
        accountRepository.save(account);
        if (!before.notifications().equals(after.notifications())) {
            record(admin.getId(), AdminEvent.Category.SETTINGS, "NOTIFICATIONS_UPDATED", "Updated notification settings", true, client);
        }
        if (!display(before).equals(display(after))) {
            record(admin.getId(), AdminEvent.Category.SETTINGS, "PREFERENCES_UPDATED", "Updated display preferences", true, client);
        }
        return after;
    }

    private List<Object> display(Preferences value) {
        return List.of(value.theme(), value.language(), value.timeZone(), value.dateFormat(), value.startPage(), value.trendMonths());
    }

    private Preferences readPreferences(AdminAccount account) {
        if (account.getPreferences() == null) return clean(new Preferences(null, null, null, null, null, null, null, null));
        try {
            return clean(objectMapper.readValue(account.getPreferences(), Preferences.class));
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Saved preferences could not be read.", exception);
        }
    }

    /** Missing values become the defaults; values the website does not offer are refused. */
    private Preferences clean(Preferences value) {
        Map<String, Boolean> notifications = new TreeMap<>();
        NOTIFICATION_TYPES.forEach(type -> notifications.put(type,
                value.notifications() == null || !Boolean.FALSE.equals(value.notifications().get(type))));
        String timeZone = Objects.requireNonNullElse(value.timeZone(), "");
        if (!timeZone.isEmpty() && !ZoneId.getAvailableZoneIds().contains(timeZone)) {
            throw new IllegalArgumentException("Choose a time zone from the list.");
        }
        String seenAt = Objects.requireNonNullElse(value.notificationsSeenAt(), "");
        try {
            if (!seenAt.isEmpty()) Instant.parse(seenAt);
        } catch (DateTimeException exception) {
            throw new IllegalArgumentException("The notification time is not valid.");
        }
        return new Preferences(oneOf(value.theme(), "LIGHT", THEMES), oneOf(value.language(), "en", Set.of("en")), timeZone,
                oneOf(value.dateFormat(), "LONG", DATE_FORMATS), oneOf(value.startPage(), "dashboard", START_PAGES),
                oneOf(value.trendMonths(), 6, TREND_MONTHS), notifications, seenAt);
    }

    private <T> T oneOf(T value, T fallback, Set<T> allowed) {
        if (value == null) return fallback;
        if (!allowed.contains(value)) throw new IllegalArgumentException("Choose one of the listed preferences.");
        return value;
    }

    /* ---------- Activity history ---------- */

    @Transactional(readOnly = true)
    public EventPage findEvents(String email, List<AdminEvent.Category> categories, Instant from, Instant to, String text, int page) {
        User admin = requireAdmin(email);
        var found = eventRepository.search(admin.getId(),
                categories == null || categories.isEmpty() ? List.of(AdminEvent.Category.values()) : categories,
                from == null ? Instant.EPOCH.plus(Duration.ofDays(1)) : from,
                to == null ? Instant.now().plus(Duration.ofDays(1)) : to,
                text == null ? "" : text.trim().toLowerCase(Locale.ROOT),
                PageRequest.of(Math.max(0, page), EVENTS_PER_PAGE));
        return new EventPage(found.map(EventResponse::from).getContent(), found.hasNext());
    }

    public void recordAdminAction(String email, String type, String description, ClientDevice client) {
        record(requireAdmin(email).getId(), AdminEvent.Category.ADMIN, type, description, true, client);
    }

    private void record(Long userId, AdminEvent.Category category, String type, String description, boolean success, ClientDevice client) {
        eventRepository.save(AdminEvent.builder()
                .userId(userId)
                .category(category)
                .type(type)
                .description(description.length() > 300 ? description.substring(0, 300) : description)
                .success(success)
                .device(client.device())
                .browser(client.browser())
                .createdAt(Instant.now())
                .build());
    }

    /* ---------- Helpers ---------- */

    private User requireAdmin(String email) {
        return userRepository.findByEmail(email)
                .filter(user -> user.getRole() == Role.ADMIN && user.isActive())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "This administrator account is not active."));
    }

    private AdminAccount accountOf(User admin) {
        return accountRepository.findById(admin.getId()).orElseGet(() -> new AdminAccount(admin.getId()));
    }

    private void touch(AdminAccount account) {
        account.setUpdatedAt(Instant.now());
        accountRepository.save(account);
    }

    private List<AdminSession> openSessions(Long userId) {
        return sessionRepository.findByUserIdAndEndedAtIsNullAndExpiresAtAfterOrderByLastSeenAtDesc(userId, Instant.now());
    }

    private void checkNewPassword(String password) {
        if (password.length() < 8) throw new IllegalArgumentException("Use at least 8 characters.");
        // BCrypt reads only the first 72 bytes; a longer password would be weaker than it looks.
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) throw new IllegalArgumentException("Use at most 72 characters.");
        if (password.chars().noneMatch(Character::isUpperCase)) throw new IllegalArgumentException("Add an uppercase letter.");
        if (password.chars().noneMatch(Character::isLowerCase)) throw new IllegalArgumentException("Add a lowercase letter.");
        if (password.chars().noneMatch(Character::isDigit)) throw new IllegalArgumentException("Add a number.");
        if (password.chars().allMatch(Character::isLetterOrDigit)) throw new IllegalArgumentException("Add a special character, such as ! or @.");
    }

    /** The website sends a small square JPEG. Anything that is not really one is refused. */
    private byte[] readPhoto(String image) {
        if (!image.startsWith(JPEG_PREFIX)) throw new IllegalArgumentException("Choose a JPG, PNG or WebP picture.");
        try {
            byte[] bytes = Base64.getDecoder().decode(image.substring(JPEG_PREFIX.length()));
            boolean jpeg = bytes.length > 3 && (bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF;
            BufferedImage picture = jpeg ? ImageIO.read(new ByteArrayInputStream(bytes)) : null;
            if (picture == null || picture.getWidth() > 512 || picture.getHeight() > 512) {
                throw new IllegalArgumentException("This picture could not be read. Choose another one.");
            }
            return bytes;
        } catch (IOException exception) {
            throw new IllegalArgumentException("This picture could not be read. Choose another one.");
        }
    }
}
