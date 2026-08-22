package com.ugis.backend.security;

import java.util.List;

import org.springframework.core.convert.converter.Converter;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

import com.ugis.backend.user.AccountService;
import com.ugis.backend.user.User;

/**
 * Turns a verified Supabase JWT into a Spring Security {@code Authentication}
 * carrying the caller's local role (Phase 7 — see docs/AuthDesign.md).
 *
 * <p>Runs on every authenticated request, which serves two purposes at once:
 * it is what grants {@code ROLE_ADMIN} (there is nothing in the JWT itself
 * that says who's an admin — that lives only in this app's {@code users}
 * table), and calling {@link AccountService#findOrCreate} to get it is
 * exactly the "create the local account on first authenticated request" step
 * — no separate signup endpoint or filter is needed for that.
 */
@Component
public class SupabaseJwtAuthenticationConverter implements Converter<Jwt, AbstractAuthenticationToken> {

	private final AccountService accounts;

	public SupabaseJwtAuthenticationConverter(AccountService accounts) {
		this.accounts = accounts;
	}

	@Override
	public AbstractAuthenticationToken convert(@NonNull Jwt jwt) {
		User account = accounts.findOrCreate(jwt);
		List<GrantedAuthority> authorities = List.of(new SimpleGrantedAuthority("ROLE_" + account.getRole().name()));
		return new JwtAuthenticationToken(jwt, authorities, account.getId().toString());
	}
}
