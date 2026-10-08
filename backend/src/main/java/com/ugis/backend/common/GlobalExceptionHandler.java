package com.ugis.backend.common;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import com.ugis.backend.storage.StorageException;

import lombok.extern.slf4j.Slf4j;

/**
 * Turns exceptions into a consistent JSON shape so the frontend can render a
 * useful message instead of a stack trace.
 */
@RestControllerAdvice
@Slf4j
public class GlobalExceptionHandler {

	@ExceptionHandler(NotFoundException.class)
	public ResponseEntity<Map<String, Object>> handleNotFound(NotFoundException ex) {
		return build(HttpStatus.NOT_FOUND, ex.getMessage(), null);
	}

	@ExceptionHandler(ConflictException.class)
	public ResponseEntity<Map<String, Object>> handleConflict(ConflictException ex) {
		return build(HttpStatus.CONFLICT, ex.getMessage(), null);
	}

	@ExceptionHandler(ForbiddenException.class)
	public ResponseEntity<Map<String, Object>> handleForbidden(ForbiddenException ex) {
		return build(HttpStatus.FORBIDDEN, ex.getMessage(), null);
	}

	@ExceptionHandler(BadRequestException.class)
	public ResponseEntity<Map<String, Object>> handleBadRequest(BadRequestException ex) {
		return build(HttpStatus.BAD_REQUEST, ex.getMessage(), null);
	}

	/** Field-level validation failures — surfaced per field for inline UI errors. */
	@ExceptionHandler(MethodArgumentNotValidException.class)
	public ResponseEntity<Map<String, Object>> handleValidation(MethodArgumentNotValidException ex) {
		Map<String, String> fieldErrors = new TreeMap<>();
		ex.getBindingResult().getFieldErrors().forEach(error ->
				fieldErrors.putIfAbsent(error.getField(), error.getDefaultMessage()));
		return build(HttpStatus.BAD_REQUEST, "Some fields need attention", fieldErrors);
	}

	/** Malformed JSON, or an unparseable enum value. */
	@ExceptionHandler(HttpMessageNotReadableException.class)
	public ResponseEntity<Map<String, Object>> handleUnreadable(HttpMessageNotReadableException ex) {
		log.debug("Unreadable request body", ex);
		return build(HttpStatus.BAD_REQUEST, "Request body could not be read", null);
	}

	/** Rejected uploads — wrong type, undecodable, or empty. */
	@ExceptionHandler(StorageException.class)
	public ResponseEntity<Map<String, Object>> handleStorage(StorageException ex) {
		log.warn("Upload rejected: {}", ex.getMessage());
		return build(HttpStatus.BAD_REQUEST, ex.getMessage(), null);
	}

	/**
	 * A multipart request that left out a required part ({@code report} or
	 * {@code file} on report create), or one that could not be parsed as
	 * multipart at all. Both are the caller's mistake — 400, not 500.
	 */
	@ExceptionHandler({ MissingServletRequestPartException.class, MultipartException.class })
	public ResponseEntity<Map<String, Object>> handleMultipart(Exception ex) {
		if (ex instanceof MissingServletRequestPartException missing) {
			Map<String, String> fieldErrors = new TreeMap<>();
			fieldErrors.put(missing.getRequestPartName(), "This part is required");
			return build(HttpStatus.BAD_REQUEST, "Some parts of the request are missing", fieldErrors);
		}
		log.debug("Unparseable multipart request", ex);
		return build(HttpStatus.BAD_REQUEST, "The upload could not be read", null);
	}

	/** Phone photos are large; say so plainly instead of returning a 500. */
	@ExceptionHandler(MaxUploadSizeExceededException.class)
	public ResponseEntity<Map<String, Object>> handleTooLarge(MaxUploadSizeExceededException ex) {
		return build(HttpStatus.PAYLOAD_TOO_LARGE, "That image is too large", null);
	}

	/**
	 * A request that matched no handler or no static resource.
	 *
	 * Without this the catch-all below would turn Spring's own 404 into a 500 —
	 * a missing photo would look like a server fault.
	 */
	@ExceptionHandler(NoResourceFoundException.class)
	public ResponseEntity<Map<String, Object>> handleNoResource(NoResourceFoundException ex) {
		return build(HttpStatus.NOT_FOUND, "Not found", null);
	}

	/**
	 * A required query parameter was left out, or one could not be parsed —
	 * {@code ?lat=} missing, {@code ?radiusMeters=abc}.
	 *
	 * Both are the caller's mistake, so both are 400. Without this the catch-all
	 * below would report a malformed request as a server fault, which sends
	 * anyone debugging it looking in the wrong place. The offending parameter is
	 * named in {@code fieldErrors} so the message is actionable.
	 */
	@ExceptionHandler({
			MissingServletRequestParameterException.class,
			MethodArgumentTypeMismatchException.class
	})
	public ResponseEntity<Map<String, Object>> handleBadParameter(Exception ex) {
		Map<String, String> fieldErrors = new TreeMap<>();
		if (ex instanceof MissingServletRequestParameterException missing) {
			fieldErrors.put(missing.getParameterName(), "This parameter is required");
		} else if (ex instanceof MethodArgumentTypeMismatchException mismatch) {
			fieldErrors.put(mismatch.getName(), "This value could not be read");
		}
		return build(HttpStatus.BAD_REQUEST, "Some parameters need attention", fieldErrors);
	}

	@ExceptionHandler(Exception.class)
	public ResponseEntity<Map<String, Object>> handleUnexpected(Exception ex) {
		// Log the detail, return a generic message — internals never leak to clients.
		log.error("Unhandled exception", ex);
		return build(HttpStatus.INTERNAL_SERVER_ERROR, "Something went wrong on our side", null);
	}

	private ResponseEntity<Map<String, Object>> build(HttpStatus status, String message,
			Map<String, String> fieldErrors) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("timestamp", Instant.now().toString());
		body.put("status", status.value());
		body.put("error", status.getReasonPhrase());
		body.put("message", message);
		if (fieldErrors != null && !fieldErrors.isEmpty()) {
			body.put("fieldErrors", fieldErrors);
		}
		return ResponseEntity.status(status).body(body);
	}
}
