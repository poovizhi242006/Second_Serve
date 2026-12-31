package com.secondserver.controller;

import com.secondserver.dto.AdminAccountDtos.*;
import com.secondserver.entity.AdminEvent;
import com.secondserver.service.AdminAccountService;
import com.secondserver.service.ClientDevice;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;

/** Only administrators reach this path (SecurityConfig), and only for their own account. */
@RestController
@RequestMapping("/api/admin/account")
@RequiredArgsConstructor
public class AdminAccountController {
    private static final String AGENT = HttpHeaders.USER_AGENT;
    private final AdminAccountService accountService;

    @GetMapping
    public AccountResponse account(Authentication admin) {
        return accountService.getAccount(admin.getName(), sessionOf(admin));
    }

    @PutMapping("/profile")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateProfile(Authentication admin, @Valid @RequestBody ProfileRequest request,
                              @RequestHeader(value = AGENT, required = false) String agent) {
        accountService.updateProfile(admin.getName(), request, ClientDevice.from(agent));
    }

    @PutMapping("/photo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updatePhoto(Authentication admin, @Valid @RequestBody PhotoRequest request,
                            @RequestHeader(value = AGENT, required = false) String agent) {
        accountService.updatePhoto(admin.getName(), request.image(), ClientDevice.from(agent));
    }

    @DeleteMapping("/photo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removePhoto(Authentication admin, @RequestHeader(value = AGENT, required = false) String agent) {
        accountService.removePhoto(admin.getName(), ClientDevice.from(agent));
    }

    @PutMapping("/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void changePassword(Authentication admin, @Valid @RequestBody PasswordRequest request,
                               @RequestHeader(value = AGENT, required = false) String agent) {
        accountService.changePassword(admin.getName(), sessionOf(admin), request, ClientDevice.from(agent));
    }

    @PutMapping("/preferences")
    public Preferences updatePreferences(Authentication admin, @RequestBody Preferences request,
                                         @RequestHeader(value = AGENT, required = false) String agent) {
        return accountService.updatePreferences(admin.getName(), request, ClientDevice.from(agent));
    }

    @DeleteMapping("/sessions/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void endSession(Authentication admin, @PathVariable String id,
                           @RequestHeader(value = AGENT, required = false) String agent) {
        accountService.endSession(admin.getName(), id, ClientDevice.from(agent));
    }

    @PostMapping("/sessions/end-others")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void endOtherSessions(Authentication admin, @RequestHeader(value = AGENT, required = false) String agent) {
        accountService.endOtherSessions(admin.getName(), sessionOf(admin), ClientDevice.from(agent));
    }

    @PostMapping("/sign-out")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void signOut(Authentication admin, @RequestHeader(value = AGENT, required = false) String agent) {
        accountService.signOut(admin.getName(), sessionOf(admin), ClientDevice.from(agent));
    }

    @GetMapping("/events")
    public EventPage events(Authentication admin,
                            @RequestParam(required = false) List<AdminEvent.Category> category,
                            @RequestParam(required = false) Instant from,
                            @RequestParam(required = false) Instant to,
                            @RequestParam(required = false) String text,
                            @RequestParam(defaultValue = "0") int page) {
        return accountService.findEvents(admin.getName(), category, from, to, text, page);
    }

    @PostMapping("/activity")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void recordActivity(Authentication admin, @Valid @RequestBody ActivityRequest request,
                               @RequestHeader(value = AGENT, required = false) String agent) {
        String subject = request.subject() == null ? "" : request.subject().trim();
        accountService.recordAdminAction(admin.getName(), request.action().name(),
                (request.action().text + " " + subject).trim(), ClientDevice.from(agent));
    }

    private String sessionOf(Authentication admin) {
        return String.valueOf(admin.getDetails());
    }
}
