package com.secondserver.service;

import com.secondserver.config.DemoMode;
import com.secondserver.dto.SlotRequest;
import com.secondserver.entity.AppointmentSlot;
import com.secondserver.entity.Role;
import com.secondserver.entity.SlotStatus;
import com.secondserver.entity.User;
import com.secondserver.repository.AppointmentSlotRepository;
import com.secondserver.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class SlotService {

    private final AppointmentSlotRepository slotRepository;
    private final UserRepository userRepository;
    private final DemoMode demoMode;
    private final HospitalAccessService hospitalAccessService;

    public AppointmentSlot createSlot(String businessEmail, SlotRequest request) {
        User business = hospitalAccessService.requireHospital(businessEmail);
        if (!demoMode.isEnabled() && !"ACTIVE".equalsIgnoreCase(business.getSubscriptionStatus())) {
            throw new IllegalArgumentException("An active hospital subscription is required.");
        }

        Long doctorUserId = request.getDoctorUserId();
        User authenticatedUser = userRepository.findByEmail(businessEmail)
                .orElseThrow(() -> new IllegalArgumentException("Hospital account not found."));
        if (authenticatedUser.getRole() == Role.DOCTOR) {
            if (doctorUserId != null && !authenticatedUser.getId().equals(doctorUserId)) {
                throw new IllegalArgumentException("Doctors can publish slots only for their own schedule.");
            }
            doctorUserId = authenticatedUser.getId();
        }
        if (doctorUserId != null) {
            User doctor = userRepository.findById(doctorUserId)
                    .orElseThrow(() -> new IllegalArgumentException("Doctor account not found"));
            if (doctor.getRole() != Role.DOCTOR ||
                    !business.getId().equals(doctor.getBusinessId()) ||
                    !doctor.isActive()) {
                throw new IllegalArgumentException("Choose an active doctor from this hospital team.");
            }
        }

        AppointmentSlot slot = AppointmentSlot.builder()
                .businessId(business.getId())
                .doctorUserId(doctorUserId)
                .serviceName(request.getServiceName())
                .price(request.getPrice())
                .slotTime(request.getSlotTime())
                .status(SlotStatus.AVAILABLE)
                .build();

        return slotRepository.save(slot);
    }

    public List<AppointmentSlot> getAvailableSlots() {
        return slotRepository.findAll().stream()
                .filter(slot -> slot.getStatus() == SlotStatus.AVAILABLE && isUpcoming(slot))
                .toList();
    }

    public List<AppointmentSlot> getSlotsByBusiness(Long businessId) {
        return slotRepository.findByBusinessIdOrderBySlotTimeAsc(businessId);
    }

    public List<AppointmentSlot> getSlotsByBusiness(Long businessId, String businessEmail) {
        User business = hospitalAccessService.requireHospital(businessEmail);
        if (!business.getId().equals(businessId)) {
            throw new IllegalArgumentException("Hospital slots were not found.");
        }
        User authenticatedUser = userRepository.findByEmail(businessEmail)
                .orElseThrow(() -> new IllegalArgumentException("Hospital account not found."));
        if (authenticatedUser.getRole() == Role.DOCTOR) {
            return slotRepository.findByBusinessIdOrderBySlotTimeAsc(businessId).stream()
                    .filter(slot -> slot.getDoctorUserId() == null ||
                            authenticatedUser.getId().equals(slot.getDoctorUserId()))
                    .toList();
        }
        return slotRepository.findByBusinessIdOrderBySlotTimeAsc(businessId);
    }

    private boolean isUpcoming(AppointmentSlot slot) {
        return slot.getSlotTime() != null && slot.getSlotTime().isAfter(LocalDateTime.now());
    }

    public AppointmentSlot claimSlot(Long slotId, String customerEmail) {
        AppointmentSlot slot = slotRepository.findById(slotId)
                .orElseThrow(() -> new IllegalArgumentException("Slot not found."));

        if (slot.getStatus() != SlotStatus.AVAILABLE || !isUpcoming(slot)) {
            throw new IllegalArgumentException("Slot is no longer available.");
        }

        User customer = userRepository.findByEmail(customerEmail)
                .orElseThrow(() -> new IllegalArgumentException("Customer account not found."));
        if (customer.getRole() != Role.CUSTOMER || !customer.isActive()) {
            throw new IllegalArgumentException("An active customer account is required.");
        }

        slot.setBookedCustomerId(customer.getId());
        slot.setBookedCustomerName(customer.getFullName());
        slot.setStatus(SlotStatus.BOOKED);
        return slotRepository.save(slot);
    }

    public AppointmentSlot cancelSlot(Long slotId, String businessEmail) {
        AppointmentSlot slot = slotRepository.findById(slotId)
                .orElseThrow(() -> new IllegalArgumentException("Slot not found."));
        User business = hospitalAccessService.requireHospital(businessEmail);
        if (!business.getId().equals(slot.getBusinessId())) {
            throw new IllegalArgumentException("Slot not found.");
        }
        User authenticatedUser = userRepository.findByEmail(businessEmail)
                .orElseThrow(() -> new IllegalArgumentException("Hospital account not found."));
        if (authenticatedUser.getRole() == Role.DOCTOR &&
                slot.getDoctorUserId() != null &&
                !authenticatedUser.getId().equals(slot.getDoctorUserId())) {
            throw new IllegalArgumentException("You cannot modify another doctor's slot.");
        }

        slot.setBookedCustomerId(null);
        slot.setBookedCustomerName(null);
        slot.setOfferedCustomerId(null);
        slot.setOfferExpiresAt(null);
        slot.setStatus(SlotStatus.AVAILABLE);
        return slotRepository.save(slot);
    }
}