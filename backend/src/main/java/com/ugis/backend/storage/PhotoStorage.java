package com.ugis.backend.storage;

import org.springframework.web.multipart.MultipartFile;

/**
 * Where report photos live.
 *
 * <p>Phase 1.3 ships {@link LocalDiskPhotoStorage} so the full report-with-photo
 * flow works without cloud credentials. Cloudflare R2 (roadmap 1.3.1) becomes a
 * second implementation of this interface — nothing above this line changes.
 */
public interface PhotoStorage {

	/**
	 * Stores the given image and returns a publicly reachable URL for it.
	 *
	 * @throws StorageException if the file is unreadable or cannot be written
	 */
	String store(MultipartFile file);
}
