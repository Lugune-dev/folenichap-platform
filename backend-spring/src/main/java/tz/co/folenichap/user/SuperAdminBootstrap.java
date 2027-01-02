package tz.co.folenichap.user;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.env.Environment;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tz.co.folenichap.config.AppProperties;

import java.time.Instant;

/** Creates the platform owner account on first start (credentials from env vars). */
@Slf4j
@Component
@RequiredArgsConstructor
public class SuperAdminBootstrap implements ApplicationRunner {

    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final AppProperties props;
    private final Environment env;
    private final RefreshTokenRepository refreshTokens;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        var b = props.bootstrap();
        if (b == null || b.superAdminEmail() == null || b.superAdminEmail().isBlank()) {
            return;
        }
        boolean exists = users.existsByRole(Role.SUPER_ADMIN) || users.existsByEmailIgnoreCase(b.superAdminEmail());
        if (exists && !b.superAdminResetPassword()) {
            log.info("SUPER_ADMIN already exists; SUPER_ADMIN_PASSWORD is only used on first start "
                    + "(set SUPER_ADMIN_RESET_PASSWORD=true to apply a changed password)");
            return;
        }
        // The most powerful account gets the same password policy as everyone else, and never a documented example.
        String pw = b.superAdminPassword();
        if (!isAcceptable(pw)) {
            log.warn("SUPER_ADMIN_PASSWORD is missing, an example value, or not strong (10+ characters with upper-case, "
                    + "lower-case and a number); super admin {}", exists ? "password NOT changed" : "not created");
            return;
        }
        if (exists) {
            resetPassword(b.superAdminEmail().trim().toLowerCase(), pw);
            return;
        }
        AppUser admin = new AppUser();
        admin.setEmail(b.superAdminEmail().trim().toLowerCase());
        admin.setFullName(b.superAdminName());
        admin.setRole(Role.SUPER_ADMIN);
        admin.setPasswordHash(encoder.encode(b.superAdminPassword()));
        admin.setPreferredLanguage("en");
        users.save(admin);
        log.info("Created SUPER_ADMIN account {}", admin.getEmail());
    }

    /**
     * Opt-in recovery (SUPER_ADMIN_RESET_PASSWORD=true): the env password replaces the stored one.
     * The account with SUPER_ADMIN_EMAIL is used if it is a super admin; otherwise the first super admin,
     * whose email is then changed to SUPER_ADMIN_EMAIL (if no other user has it).
     */
    private void resetPassword(String email, String pw) {
        AppUser admin = users.findByEmailIgnoreCase(email).filter(u -> u.getRole() == Role.SUPER_ADMIN)
                .or(() -> users.findFirstByRoleOrderByCreatedAtAsc(Role.SUPER_ADMIN))
                .orElse(null);
        if (admin == null) {
            log.warn("SUPER_ADMIN_EMAIL {} belongs to a non-super-admin user; nothing reset", email);
            return;
        }
        if (!admin.getEmail().equalsIgnoreCase(email)) {
            if (users.existsByEmailIgnoreCase(email)) {
                log.warn("Cannot move super admin to {}: another user has that email; nothing reset", email);
                return;
            }
            log.info("Changing SUPER_ADMIN email {} -> {}", admin.getEmail(), email);
            admin.setEmail(email);
        }
        admin.setPasswordHash(encoder.encode(pw));
        admin.setActive(true);
        users.save(admin);
        refreshTokens.revokeAllForUser(admin.getId(), Instant.now());
        log.warn("SUPER_ADMIN password for {} was reset from SUPER_ADMIN_PASSWORD. "
                + "Set SUPER_ADMIN_RESET_PASSWORD=false now.", admin.getEmail());
    }

    private boolean isAcceptable(String pw) {
        return tz.co.folenichap.security.StrongPassword.Validator.isStrong(pw)
                && !"ChangeThisStrongPassword!".equals(pw)
                && !("ChangeMe#2026".equals(pw) && !isLocal());
    }

    /** The local profile's built-in default password is only acceptable on a developer machine. */
    private boolean isLocal() {
        return java.util.Arrays.asList(env.getActiveProfiles()).contains("local");
    }
}
