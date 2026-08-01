package com.ugis.backend.storage;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import lombok.extern.slf4j.Slf4j;
import net.coobird.thumbnailator.Thumbnails;

/**
 * Development photo store: writes compressed JPEGs under a local directory,
 * partitioned by date so the folder stays browsable as volume grows.
 */
@Component
@Slf4j
public class LocalDiskPhotoStorage implements PhotoStorage {

	private static final Set<String> ALLOWED_TYPES =
			Set.of("image/jpeg", "image/png", "image/webp", "image/heic", "image/heif");

	private static final DateTimeFormatter DATE_FOLDER =
			DateTimeFormatter.ofPattern("yyyy/MM/dd", Locale.ROOT);

	private final StorageProperties properties;
	private final Path root;

	public LocalDiskPhotoStorage(StorageProperties properties) {
		this.properties = properties;
		this.root = Paths.get(properties.directory()).toAbsolutePath().normalize();
		try {
			Files.createDirectories(root);
		} catch (IOException e) {
			throw new StorageException("Could not create upload directory " + root, e);
		}
		log.info("Photo uploads -> {}", root);
	}

	@Override
	public String store(MultipartFile file) {
		if (file == null || file.isEmpty()) {
			throw new StorageException("No file was uploaded");
		}
		String contentType = file.getContentType();
		if (contentType == null || !ALLOWED_TYPES.contains(contentType.toLowerCase(Locale.ROOT))) {
			throw new StorageException("Unsupported image type: " + contentType);
		}

		String datePath = LocalDate.now().format(DATE_FOLDER);
		String filename = UUID.randomUUID() + ".jpg";

		Path targetDir = root.resolve(datePath).normalize();
		if (!targetDir.startsWith(root)) {
			// Defensive: nothing user-supplied builds this path today, but keep the
			// invariant explicit so it survives future edits.
			throw new StorageException("Resolved path escapes the storage root");
		}

		try {
			Files.createDirectories(targetDir);
			byte[] compressed = compress(file);
			Files.write(targetDir.resolve(filename), compressed);
			log.debug("Stored {} ({} KB -> {} KB)", filename,
					file.getSize() / 1024, compressed.length / 1024);
		} catch (IOException e) {
			throw new StorageException("Could not store the uploaded image", e);
		}

		return "%s/%s/%s".formatted(trimTrailingSlash(properties.publicBaseUrl()), datePath, filename);
	}

	/**
	 * Downscales to a sane longest edge and re-encodes as JPEG. Phone cameras
	 * produce 4-8 MB files; this keeps them around 200-400 KB without visible
	 * loss at the sizes the app displays.
	 */
	private byte[] compress(MultipartFile file) throws IOException {
		try (InputStream in = file.getInputStream()) {
			ByteArrayOutputStream out = new ByteArrayOutputStream();
			Thumbnails.of(in)
					.size(properties.maxDimension(), properties.maxDimension())
					.keepAspectRatio(true)
					.outputFormat("jpg")
					.outputQuality(properties.quality())
					.toOutputStream(out);
			if (out.size() == 0) {
				throw new StorageException("Image could not be decoded");
			}
			return out.toByteArray();
		} catch (IllegalArgumentException e) {
			throw new StorageException("Image could not be decoded", e);
		}
	}

	private static String trimTrailingSlash(String value) {
		return value.endsWith("/") ? value.substring(0, value.length() - 1) : value;
	}
}
