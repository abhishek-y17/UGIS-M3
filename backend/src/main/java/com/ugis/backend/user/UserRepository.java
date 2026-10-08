package com.ugis.backend.user;

import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<User, UUID> {

	Optional<User> findBySupabaseUid(UUID supabaseUid);

	Optional<User> findByUsernameNormalized(String usernameNormalized);

	boolean existsByUsernameNormalized(String usernameNormalized);
}
