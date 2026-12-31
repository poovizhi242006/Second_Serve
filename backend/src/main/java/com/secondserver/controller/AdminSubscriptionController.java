package com.secondserver.controller;

import com.secondserver.dto.BusinessSubscriptionRequest;
import com.secondserver.dto.SubscriptionResponse;
import com.secondserver.repository.UserRepository;
import com.secondserver.service.AdminAccountService;
import com.secondserver.service.ClientDevice;
import com.secondserver.service.DoctorPortalService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Locale;

@RestController
@RequestMapping("/api/admin/subscriptions")
@RequiredArgsConstructor
public class AdminSubscriptionController {
    private final DoctorPortalService doctorPortalService;
    private final UserRepository userRepository;
    private final AdminAccountService accountService;

    @PutMapping
    public SubscriptionResponse updateSubscription(@Valid @RequestBody BusinessSubscriptionRequest request, Authentication admin,
                                                   @RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String agent) {
        String before = planOf(request.getBusinessEmail());
        SubscriptionResponse result = doctorPortalService.updateSubscription(request);
        // The website repeats the saved plans when the page opens; only a real change belongs in the history.
        if (!before.equals(planOf(request.getBusinessEmail()))) {
            accountService.recordAdminAction(admin.getName(), "PLAN_CHANGED",
                    ("ACTIVE".equals(result.getStatus()) ? "Set the " + result.getPlan() + " plan for " : "Revoked the plan of ")
                            + result.getBusinessEmail(), ClientDevice.from(agent));
        }
        return result;
    }

    private String planOf(String email) {
        return userRepository.findByEmail(email.trim().toLowerCase(Locale.ROOT))
                .map(user -> user.getSubscriptionPlan() + "/" + user.getSubscriptionStatus()).orElse("");
    }
}
