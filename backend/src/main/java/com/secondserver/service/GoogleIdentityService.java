package com.secondserver.service;

import com.google.auth.oauth2.AccessToken;
import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.FirebaseToken;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.Date;
import java.util.Map;

/**
 * Proves who owns a Google sign-in. Checking a token needs only the Firebase project id and
 * Google's public certificates, so this app is kept apart from the credentialed default one.
 */
@Service
public class GoogleIdentityService {
    private static final String APP_NAME = "google-sign-in";

    @Value("${firebase.sign-in-project-id}")
    private String projectId;

    public String verifiedEmail(String idToken) {
        FirebaseToken token = verify(idToken);
        Object firebaseClaim = token.getClaims().get("firebase");
        boolean viaGoogle = firebaseClaim instanceof Map<?, ?> claim &&
                "google.com".equals(claim.get("sign_in_provider"));
        if (!viaGoogle || !token.isEmailVerified() || token.getEmail() == null) {
            throw rejected();
        }
        return token.getEmail().trim().toLowerCase();
    }

    /** True when the token's owner has confirmed this email address, whichever way they signed in. */
    public boolean provesEmail(String idToken, String email) {
        FirebaseToken token = verify(idToken);
        return token.isEmailVerified() && email.equalsIgnoreCase(token.getEmail());
    }

    private FirebaseToken verify(String idToken) {
        try {
            return FirebaseAuth.getInstance(app()).verifyIdToken(idToken);
        } catch (FirebaseAuthException | IllegalArgumentException exception) {
            throw rejected();
        }
    }

    private ResponseStatusException rejected() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                "Google sign-in could not be verified. Please try again.");
    }

    private synchronized FirebaseApp app() {
        return FirebaseApp.getApps().stream()
                .filter(app -> APP_NAME.equals(app.getName()))
                .findFirst()
                .orElseGet(() -> FirebaseApp.initializeApp(FirebaseOptions.builder()
                        .setProjectId(projectId)
                        .setCredentials(GoogleCredentials.create(
                                new AccessToken("token-verification-only", new Date(Long.MAX_VALUE))))
                        .build(), APP_NAME));
    }
}
