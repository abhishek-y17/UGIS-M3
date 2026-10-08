package com.ugis.backend.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import com.ugis.backend.common.ConflictException;
import com.ugis.backend.support.AbstractIntegrationTest;
import com.ugis.backend.support.TestJwts;
import com.ugis.backend.user.dto.UsernameAvailabilityResponse;

class UsernameIntegrationTest extends AbstractIntegrationTest {

	@Autowired
	private AccountService accounts;

	@Autowired
	private UsernameController usernames;

	@Test
	void availabilityRejectsInvalidBlockedAndTakenNames() {
		assertThat(usernames.check("abc").status()).isEqualTo("INVALID");
		assertThat(usernames.check("bad name").status()).isEqualTo("INVALID");
		assertThat(usernames.check("fuck_user").status()).isEqualTo("BLOCKED");

		accounts.findOrCreate(TestJwts.of(
				UUID.randomUUID(), "taken@example.test", "Taken User", "taken_name"));

		UsernameAvailabilityResponse taken = usernames.check("@Taken_Name");
		assertThat(taken.available()).isFalse();
		assertThat(taken.status()).isEqualTo("TAKEN");
	}

	@Test
	void accountCreationStoresUsernameCaseInsensitively() {
		User created = accounts.findOrCreate(TestJwts.of(
				UUID.randomUUID(), "case@example.test", "Case User", "@Case_Name"));

		assertThat(created.getUsername()).isEqualTo("Case_Name");
		assertThat(created.getUsernameNormalized()).isEqualTo("case_name");

		assertThatThrownBy(() -> accounts.findOrCreate(TestJwts.of(
				UUID.randomUUID(), "duplicate@example.test", "Duplicate User", "case_name")))
				.isInstanceOf(ConflictException.class);
	}
}
