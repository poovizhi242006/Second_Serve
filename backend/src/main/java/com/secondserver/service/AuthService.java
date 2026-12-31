package com.secondserver.service;

import com.secondserver.dto.AuthResponse;
import com.secondserver.dto.LoginRequest;
import com.secondserver.dto.RegisterRequest;
import com.secondserver.dto.DoctorActivationRequest;
import com.secondserver.config.DemoMode;
import com.secondserver.entity.Role;
import com.secondserver.entity.User;
import com.secondserver.entity.DoctorInvitation;
import com.secondserver.entity.InvitationStatus;
import com.secondserver.repository.DoctorInvitationRepository;
import com.secondserver.repository.UserRepository;
import com.secondserver.security.JwtUtil;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.Base64;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtil jwtUtil;
    private final DoctorInvitationRepository invitationRepository;
    private final DemoMode demoMode;
    private final GoogleIdentityService googleIdentityService;
    private final AdminAccountService adminAccountService;

    public AuthResponse register(RegisterRequest request) {
        if (request.getRole() == Role.ADMIN || request.getRole() == Role.DOCTOR) {
            throw new IllegalArgumentException("Administrator and doctor accounts must be provisioned through their secure access flows.");
        }
        String email = request.getEmail().trim().toLowerCase();
        User existing = userRepository.findByEmail(email).orElse(null);
        if (existing != null) {
            return claimConnectedHospital(existing, request);
        }

        User user = User.builder()
                .fullName(request.getFullName())
                .email(email)
                .passwordHash(passwordEncoder.encode(request.getPassword()))
                .role(request.getRole())
                .phone(request.getPhone())
                .businessName(request.getBusinessName())
                .category(request.getCategory())
                .city(request.getCity())
                .licenseNumber(request.getLicenseNumber())
                .verified(false)
                .active(true)
                .subscriptionStatus(request.getRole() == Role.BUSINESS ? "INACTIVE" : null)
                .subscriptionDoctorSeats(request.getRole() == Role.BUSINESS ? 0 : null)
                .build();

        User saved = userRepository.save(user);
        String token = jwtUtil.generateToken(saved.getEmail(), saved.getRole().name(), saved.getId());

        return toResponse(saved, token);
    }

    public AuthResponse login(LoginRequest request, ClientDevice client) {
        User user = userRepository.findByEmail(request.getEmail().trim().toLowerCase())
                .orElseThrow(() -> new BadCredentialsException("Invalid email or password."));

        if (!user.isActive() || user.getPasswordHash() == null ||
                !passwordEncoder.matches(request.getPassword(), user.getPasswordHash())) {
            if (user.getRole() == Role.ADMIN && user.isActive()) adminAccountService.recordFailedSignIn(user, client);
            throw new BadCredentialsException("Invalid email or password.");
        }

        return openSession(user, client);
    }

    /**
     * A hospital connected by the administrator has no password until its owner first signs in.
     * Only someone who has proved they own the email may set it.
     */
    private AuthResponse claimConnectedHospital(User hospital, RegisterRequest request) {
        boolean waiting = hospital.getRole() == Role.BUSINESS && hospital.isActive() && hospital.getPasswordHash() == null;
        if (!waiting || request.getRole() != Role.BUSINESS || request.getIdToken() == null || request.getIdToken().isBlank()) {
            throw new IllegalArgumentException("Email is already registered.");
        }
        if (!googleIdentityService.provesEmail(request.getIdToken(), hospital.getEmail())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Confirm your email address first.");
        }
        hospital.setPasswordHash(passwordEncoder.encode(request.getPassword()));
        return openSession(userRepository.save(hospital), null);
    }

    /** Google sign-in is only for patients. Every other account must use its own password. */
    public AuthResponse loginWithGoogle(String idToken, ClientDevice client) {
        String email = googleIdentityService.verifiedEmail(idToken);
        User user = userRepository.findByEmail(email).orElse(null);
        if (user != null && user.getRole() != Role.CUSTOMER) {
            throw new IllegalArgumentException("Google sign-in is only for patients. Use your email and password.");
        }
        if (user == null || !user.isActive()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "No active SecondServe account uses " + email + ".");
        }
        return openSession(user, client);
    }

    private AuthResponse openSession(User user, ClientDevice client) {
        if (user.getRole() == Role.DOCTOR) {
            User business = user.getBusinessId() == null
                    ? null
                    : userRepository.findById(user.getBusinessId()).orElse(null);
            if (business != null && (!business.isActive() ||
                    (!demoMode.isEnabled() && !"ACTIVE".equalsIgnoreCase(business.getSubscriptionStatus())))) {
                throw new IllegalArgumentException("Doctor access is currently unavailable. Contact your hospital administrator.");
            }
        }

        String sessionId = user.getRole() == Role.ADMIN
                ? adminAccountService.openSession(user, client, jwtUtil.lifetime())
                : null;
        String token = jwtUtil.generateToken(user.getEmail(), user.getRole().name(), user.getId(), sessionId);
        return toResponse(user, token);
    }

    @Transactional
    public AuthResponse activateDoctor(DoctorActivationRequest request) {
        String tokenHash = hashInvitationToken(request.getInvitationToken());
        DoctorInvitation invitation = invitationRepository
                .findClaimableInvitation(tokenHash, InvitationStatus.APPROVED, LocalDateTime.now())
                .orElseThrow(() -> new IllegalArgumentException("This doctor invitation is not approved or has expired."));

        User business = userRepository.findByIdForUpdate(invitation.getBusinessId())
                .orElseThrow(() -> new IllegalArgumentException("The inviting hospital could not be found."));
        if (!business.isActive() ||
                (!demoMode.isEnabled() && !"ACTIVE".equalsIgnoreCase(business.getSubscriptionStatus()))) {
            throw new IllegalArgumentException("The hospital subscription is not active.");
        }
        if (userRepository.existsByEmail(invitation.getEmail())) {
            throw new IllegalArgumentException("An account already exists for this invitation email.");
        }

        if (!demoMode.isEnabled()) {
            int seatLimit = business.getSubscriptionDoctorSeats() == null ? 0 : business.getSubscriptionDoctorSeats();
            long activeDoctors = userRepository.countByBusinessIdAndRoleAndActiveTrue(business.getId(), Role.DOCTOR);
            if (seatLimit == 0 || (seatLimit > 0 && activeDoctors >= seatLimit)) {
                throw new IllegalArgumentException("The hospital has no available doctor seats.");
            }
        }

        User doctor = userRepository.save(User.builder()
                .fullName(invitation.getFullName())
                .email(invitation.getEmail())
                .phone(invitation.getPhone())
                .passwordHash(passwordEncoder.encode(request.getPassword()))
                .role(Role.DOCTOR)
                .businessId(business.getId())
                .businessName(business.getBusinessName())
                .department(invitation.getDepartment())
                .licenseNumber(invitation.getLicenseNumber())
                .verified(true)
                .active(true)
                .build());

        invitation.setStatus(InvitationStatus.ACCEPTED);
        invitation.setClaimedUserId(doctor.getId());
        invitationRepository.save(invitation);

        String jwt = jwtUtil.generateToken(doctor.getEmail(), doctor.getRole().name(), doctor.getId());
        return toResponse(doctor, jwt);
    }

    private AuthResponse toResponse(User user, String token) {
        String businessName = user.getBusinessName();
        if (user.getRole() == Role.DOCTOR && user.getBusinessId() != null) {
            businessName = userRepository.findById(user.getBusinessId())
                    .map(User::getBusinessName)
                    .orElse(businessName);
        }
        return AuthResponse.builder()
                .token(token)
                .userId(user.getId())
                .name(user.getFullName())
                .email(user.getEmail())
                .role(user.getRole())
                .businessName(businessName)
                .businessId(user.getBusinessId())
                .department(user.getDepartment())
                .forcePasswordChange(user.isForcePasswordChange())
                .serverManagedPassword(user.getRole() == Role.ADMIN)
                .build();
    }

    private String hashInvitationToken(String invitationToken) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(invitationToken.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("Invitation token hashing is unavailable.", exception);
        }
    }
}