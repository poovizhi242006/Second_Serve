package com.secondserver.config;

import com.secondserver.entity.*;
import com.secondserver.repository.*;
import com.secondserver.service.AdminAccountService;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.beans.factory.annotation.Value;

import java.time.LocalDateTime;

@Component
@RequiredArgsConstructor
public class DataSeeder implements CommandLineRunner {

    private final UserRepository userRepo;
    private final AppointmentSlotRepository slotRepo;
    private final WaitlistRepository waitlistRepo;
    private final PasswordEncoder passwordEncoder;
    private final AdminAccountRepository adminAccountRepo;
    private final AdminAccountService adminAccountService;

    @Value("${secondserve.admin.email:}")
    private String adminEmail;

    @Value("${secondserve.admin.password:}")
    private String adminPassword;

    @Value("${secondserve.seed-demo-data:false}")
    private boolean seedDemoData;

    @Override
    public void run(String... args) {
        seedConfiguredAdmin();
        if (!seedDemoData) return;
        if (userRepo.findAll().stream().anyMatch(user ->
                user.getRole() == Role.BUSINESS || user.getRole() == Role.CUSTOMER)) {
            return;
        }

        // 1. Seed Demo Accounts (Password for all: Demo@123)
        User business = userRepo.save(User.builder()
                .fullName("Ananya Sharma")
                .email("business@secondserve.io")
                .phone("+91 98201 44210")
                .passwordHash(passwordEncoder.encode("Demo@123"))
                .role(Role.BUSINESS)
                .businessName("Atelier Rose Hair & Aesthetics")
                .category("Luxury Salon & Spa")
                .city("Mumbai")
                .licenseNumber("MH-SAL-2026-8841")
                .verified(true)
                .build());

        User customer = userRepo.save(User.builder()
                .fullName("Rohan Verma")
                .email("customer@secondserve.io")
                .phone("+91 98112 77890")
                .passwordHash(passwordEncoder.encode("Demo@123"))
                .role(Role.CUSTOMER)
                .city("Mumbai")
                .verified(true)
                .build());

        // 2. Seed Today's Appointment Slots
        slotRepo.save(AppointmentSlot.builder()
                .businessId(business.getId())
                .serviceName("Signature Keratin & Gloss")
                .price(3200.0)
                .slotTime(LocalDateTime.now().plusHours(2))
                .status(SlotStatus.BOOKED)
                .bookedCustomerId(99L)
                .bookedCustomerName("Meera Nair")
                .build());

        slotRepo.save(AppointmentSlot.builder()
                .businessId(business.getId())
                .serviceName("HydraFacial Glow Therapy")
                .price(4500.0)
                .slotTime(LocalDateTime.now().plusHours(4))
                .status(SlotStatus.OFFER_DISPATCHED)
                .offeredCustomerId(customer.getId())
                .offerExpiresAt(LocalDateTime.now().plusMinutes(15))
                .build());

        // 3. Seed Active Waitlist Candidate
        waitlistRepo.save(WaitlistEntry.builder()
                .businessId(business.getId())
                .customerId(customer.getId())
                .customerName(customer.getFullName())
                .desiredService("Signature Keratin & Gloss")
                .priorityScore(96)
                .active(true)
                .joinedAt(LocalDateTime.now().minusMinutes(35))
                .build());
    }

    private void seedConfiguredAdmin() {
        if (adminEmail == null || adminEmail.isBlank() ||
                adminPassword == null || adminPassword.isBlank()) {
            return;
        }
        String normalizedEmail = adminEmail.trim().toLowerCase();
        User configuredAdmin = userRepo.findByEmail(normalizedEmail).orElse(null);
        if (configuredAdmin != null) {
            // An address owned by a hospital or doctor cannot become the admin; keep the current one.
            if (configuredAdmin.getRole() != Role.ADMIN) return;
            applyConfiguredPassword(configuredAdmin);
            if (!configuredAdmin.isActive()) {
                configuredAdmin.setActive(true);
                userRepo.save(configuredAdmin);
            }
            deactivateOtherAdmins(normalizedEmail);
            return;
        }
        User created = userRepo.save(User.builder()
                .fullName("SecondServe Platform Admin")
                .email(normalizedEmail)
                .passwordHash(passwordEncoder.encode(adminPassword))
                .role(Role.ADMIN)
                .verified(true)
                .active(true)
                .build());
        applyConfiguredPassword(created);
        deactivateOtherAdmins(normalizedEmail);
    }

    // There is one platform administrator: a replaced admin account must stop working.
    /**
     * The password in the server settings is applied once. A password changed in the admin portal survives restarts,
     * and entering a new value in the server settings still works as the way back in when the password is forgotten.
     */
    private void applyConfiguredPassword(User admin) {
        AdminAccount account = adminAccountRepo.findById(admin.getId()).orElseGet(() -> new AdminAccount(admin.getId()));
        if (account.getConfiguredPasswordHash() != null &&
                passwordEncoder.matches(adminPassword, account.getConfiguredPasswordHash())) return;
        if (admin.getPasswordHash() == null || !passwordEncoder.matches(adminPassword, admin.getPasswordHash())) {
            admin.setPasswordHash(passwordEncoder.encode(adminPassword));
            userRepo.save(admin);
            adminAccountService.endSessions(admin.getId(), null);
        }
        account.setConfiguredPasswordHash(passwordEncoder.encode(adminPassword));
        adminAccountRepo.save(account);
    }

    private void deactivateOtherAdmins(String currentAdminEmail) {
        userRepo.findByRoleOrderByFullNameAsc(Role.ADMIN).stream()
                .filter(admin -> admin.isActive() && !admin.getEmail().equalsIgnoreCase(currentAdminEmail))
                .forEach(admin -> {
                    admin.setActive(false);
                    userRepo.save(admin);
                });
    }
}