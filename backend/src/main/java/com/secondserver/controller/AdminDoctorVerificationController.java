package com.secondserver.controller;

import com.secondserver.dto.DoctorVerificationResponse;
import com.secondserver.dto.AdminBusinessOptionResponse;
import com.secondserver.dto.ConnectHospitalRequest;
import com.secondserver.dto.DoctorAccountRequest;
import com.secondserver.dto.DoctorAccountResponse;
import com.secondserver.entity.User;
import com.secondserver.repository.UserRepository;
import com.secondserver.service.AdminAccountService;
import com.secondserver.service.ClientDevice;
import com.secondserver.service.DoctorPortalService;
import com.secondserver.service.AdminDoctorAccountService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/admin/doctor-verifications")
@RequiredArgsConstructor
public class AdminDoctorVerificationController {
    private final DoctorPortalService doctorPortalService;
    private final AdminDoctorAccountService doctorAccountService;
    private final AdminAccountService accountService;
    private final UserRepository userRepository;

    @GetMapping("/accounts")
    public List<DoctorAccountResponse> getDoctorAccounts() {
        return doctorAccountService.listDoctorAccounts();
    }

    @GetMapping("/hospitals")
    public List<AdminBusinessOptionResponse> getAvailableHospitals() {
        return doctorAccountService.listAvailableHospitals();
    }

    @PostMapping("/hospitals")
    public AdminBusinessOptionResponse connectHospital(@Valid @RequestBody ConnectHospitalRequest request) {
        return doctorAccountService.connectHospital(request);
    }

    @PostMapping("/accounts")
    @ResponseStatus(HttpStatus.CREATED)
    public DoctorAccountResponse createDoctorAccount(@Valid @RequestBody DoctorAccountRequest request, Authentication admin,
                                                     @RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String agent) {
        DoctorAccountResponse created = doctorAccountService.createDoctorAccount(request);
        log(admin, agent, "DOCTOR_CREATED", "Created the doctor account of " + request.getFullName());
        return created;
    }

    @DeleteMapping("/accounts/{doctorId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeDoctorAccount(@PathVariable Long doctorId, Authentication admin,
                                    @RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String agent) {
        String name = nameOf(doctorId);
        doctorAccountService.removeDoctorAccount(doctorId);
        log(admin, agent, "DOCTOR_REMOVED", "Removed access for the doctor " + name);
    }

    @DeleteMapping("/accounts/{doctorId}/permanent")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteDoctorAccount(@PathVariable Long doctorId, Authentication admin,
                                    @RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String agent) {
        String name = nameOf(doctorId);
        doctorAccountService.deleteDoctorAccount(doctorId);
        log(admin, agent, "DOCTOR_DELETED", "Permanently deleted the doctor account of " + name);
    }

    @GetMapping
    public List<DoctorVerificationResponse> getPending() {
        return doctorPortalService.getPendingDoctorVerifications();
    }

    @PostMapping("/{invitationId}/approve")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void approve(@PathVariable Long invitationId, Authentication admin,
                        @RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String agent) {
        doctorPortalService.approveDoctor(invitationId);
        log(admin, agent, "DOCTOR_APPROVED", "Approved doctor profile " + invitationId);
    }

    @PostMapping("/{invitationId}/reject")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reject(@PathVariable Long invitationId, Authentication admin,
                       @RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String agent) {
        doctorPortalService.rejectDoctor(invitationId);
        log(admin, agent, "DOCTOR_REJECTED", "Rejected doctor profile " + invitationId);
    }

    private String nameOf(Long doctorId) {
        return userRepository.findById(doctorId).map(User::getFullName).orElse("number " + doctorId);
    }

    private void log(Authentication admin, String agent, String type, String description) {
        accountService.recordAdminAction(admin.getName(), type, description, ClientDevice.from(agent));
    }
}
