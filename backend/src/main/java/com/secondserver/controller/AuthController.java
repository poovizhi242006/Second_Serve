package com.secondserver.controller;

import com.secondserver.dto.AuthResponse;
import com.secondserver.dto.DoctorActivationRequest;
import com.secondserver.dto.GoogleSignInRequest;
import com.secondserver.dto.LoginRequest;
import com.secondserver.dto.RegisterRequest;
import com.secondserver.service.AuthService;
import com.secondserver.service.ClientDevice;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {
    private final AuthService authService;

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse register(@Valid @RequestBody RegisterRequest request) {
        return authService.register(request);
    }

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest request,
                              @RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String agent) {
        return authService.login(request, ClientDevice.from(agent));
    }

    @PostMapping("/google")
    public AuthResponse loginWithGoogle(@Valid @RequestBody GoogleSignInRequest request,
                                        @RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String agent) {
        return authService.loginWithGoogle(request.getIdToken(), ClientDevice.from(agent));
    }

    @PostMapping("/doctor/activate")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse activateDoctor(@Valid @RequestBody DoctorActivationRequest request) {
        return authService.activateDoctor(request);
    }
}
