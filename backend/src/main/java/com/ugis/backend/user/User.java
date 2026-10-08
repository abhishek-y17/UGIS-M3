package com.ugis.backend.user;

import java.time.Instant;
import java.util.UUID;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * A registered account (Phase 7 — see docs/AuthDesign.md). Identity is the
 * Supabase UID; there is no local password and no other way to authenticate
 * as this row. Every action that used to accept a typed phone number now
 * requires the account this row represents — see {@link AccountService}.
 */
@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor
public class User {

	@Id
	@GeneratedValue
	private UUID id;

	/** The {@code sub} claim of every JWT Supabase issues for this person. */
	@Column(name = "supabase_uid", nullable = false, unique = true)
	private UUID supabaseUid;

	@Column(nullable = false, length = 320, unique = true)
	private String email;

	@Column(nullable = false, length = 120)
	private String name;

	@Column(nullable = false, length = 24)
	private String username;

	@Column(name = "username_normalized", nullable = false, length = 24, unique = true)
	private String usernameNormalized;

	@Enumerated(EnumType.STRING)
	@JdbcTypeCode(SqlTypes.NAMED_ENUM)
	@Column(nullable = false, columnDefinition = "user_role")
	private UserRole role = UserRole.USER;

	@Column(name = "created_at", nullable = false, insertable = false, updatable = false)
	private Instant createdAt;

	public User(UUID supabaseUid, String email, String name, String username, String usernameNormalized) {
		this.supabaseUid = supabaseUid;
		this.email = email;
		this.name = name;
		this.username = username;
		this.usernameNormalized = usernameNormalized;
	}

	public User(UUID supabaseUid, String email, String name) {
		this(supabaseUid, email, name, fallbackUsername(email), fallbackUsername(email));
	}

	private static String fallbackUsername(String email) {
		String local = email == null ? "user" : email.split("@", 2)[0];
		String username = local.toLowerCase(java.util.Locale.ROOT)
				.replaceAll("[^a-z0-9_]", "_")
				.replaceAll("_+", "_")
				.replaceAll("^_+|_+$", "");
		if (username.length() < UsernamePolicy.MIN_LENGTH) {
			username = "user_" + username;
		}
		return username.length() > 24 ? username.substring(0, 24) : username;
	}
}
