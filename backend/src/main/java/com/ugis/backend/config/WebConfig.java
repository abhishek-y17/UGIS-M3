package com.ugis.backend.config;

import java.nio.file.Path;
import java.nio.file.Paths;

import org.springframework.context.annotation.Configuration;
import org.springframework.lang.NonNull;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import com.ugis.backend.storage.StorageProperties;

/**
 * Allows the Next.js dev server on :3000 to call the API on :8080, and serves
 * locally stored report photos back over HTTP.
 * Tighten the allowed origins before anything is deployed.
 */
@Configuration
public class WebConfig implements WebMvcConfigurer {

	private final StorageProperties storage;

	public WebConfig(StorageProperties storage) {
		this.storage = storage;
	}

	@Override
	public void addCorsMappings(@NonNull CorsRegistry registry) {
		registry.addMapping("/api/**")
				.allowedOrigins("http://localhost:3000")
				.allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE");
		// Photos are loaded by <img>, which is not subject to CORS, but the
		// frontend also prefetches them; allow the dev origin either way.
		registry.addMapping("/uploads/**")
				.allowedOrigins("http://localhost:3000")
				.allowedMethods("GET");
	}

	@Override
	public void addResourceHandlers(@NonNull ResourceHandlerRegistry registry) {
		Path root = Paths.get(storage.directory()).toAbsolutePath().normalize();
		registry.addResourceHandler("/uploads/**")
				.addResourceLocations(root.toUri().toString())
				.setCachePeriod(3600);
	}
}
