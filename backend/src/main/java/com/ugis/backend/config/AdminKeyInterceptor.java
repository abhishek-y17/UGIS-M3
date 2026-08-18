package com.ugis.backend.config;

import org.springframework.lang.NonNull;
import org.springframework.web.servlet.HandlerInterceptor;

import com.ugis.backend.common.ForbiddenException;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Gates {@code /api/admin/**} behind a shared key — see {@link AdminProperties}
 * for why this is a stopgap, not authentication. Thrown exceptions from
 * {@code preHandle} flow through Spring MVC's normal exception resolution, so
 * this reuses {@link ForbiddenException} and the same JSON error shape every
 * other rejection uses rather than inventing a second one.
 */
public class AdminKeyInterceptor implements HandlerInterceptor {

	private static final String HEADER = "X-Admin-Key";

	private final AdminProperties properties;

	public AdminKeyInterceptor(AdminProperties properties) {
		this.properties = properties;
	}

	@Override
	public boolean preHandle(@NonNull HttpServletRequest request, @NonNull HttpServletResponse response,
			@NonNull Object handler) {
		String configured = properties.key();
		String supplied = request.getHeader(HEADER);

		// A blank configured key fails closed: every admin request is rejected
		// rather than the gate silently becoming a no-op because someone forgot
		// to set app.admin.key.
		if (configured == null || configured.isBlank() || !configured.equals(supplied)) {
			throw new ForbiddenException("Missing or incorrect " + HEADER);
		}
		return true;
	}
}
