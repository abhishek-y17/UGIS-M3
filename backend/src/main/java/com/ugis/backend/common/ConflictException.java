package com.ugis.backend.common;

/** Thrown when a request is well-formed but the current state won't allow it; mapped to HTTP 409. */
public class ConflictException extends RuntimeException {

	public ConflictException(String message) {
		super(message);
	}
}
