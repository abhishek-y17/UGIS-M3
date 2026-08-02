package com.ugis.backend.complaint;

/**
 * How a complaint's ward was resolved.
 *
 * <p>A null {@code ward_id} on its own is ambiguous — it could mean the lookup
 * has not run yet, or that it ran and the point lies outside every ward. Those
 * call for different handling (retry versus don't), so the outcome is recorded
 * rather than inferred.
 */
public enum WardMatch {

	/** Not looked up — e.g. filed before the boundaries were loaded. */
	PENDING,

	/** Inside a ward; {@code ward_id} is set. */
	MATCHED,

	/** Looked up and outside every ward. Not an error: the GBA area has edges. */
	OUTSIDE
}
