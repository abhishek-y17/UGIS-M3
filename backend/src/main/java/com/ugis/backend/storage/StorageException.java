package com.ugis.backend.storage;

/** Thrown when a photo cannot be stored; mapped to HTTP 400 or 500 by caller. */
public class StorageException extends RuntimeException {

	public StorageException(String message) {
		super(message);
	}

	public StorageException(String message, Throwable cause) {
		super(message, cause);
	}
}
