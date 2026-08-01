package com.ugis.backend.storage;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param directory     where uploaded images are written on disk
 * @param publicBaseUrl URL prefix the frontend uses to load them back
 * @param maxDimension  longest edge, in pixels, after downscaling
 * @param quality       JPEG quality, 0..1
 */
@ConfigurationProperties(prefix = "app.storage")
public record StorageProperties(
		String directory,
		String publicBaseUrl,
		int maxDimension,
		double quality) {

	public StorageProperties {
		if (directory == null || directory.isBlank()) {
			directory = "./uploads";
		}
		if (publicBaseUrl == null || publicBaseUrl.isBlank()) {
			publicBaseUrl = "/uploads";
		}
		if (maxDimension <= 0) {
			maxDimension = 1600;
		}
		if (quality <= 0 || quality > 1) {
			quality = 0.8;
		}
	}
}
