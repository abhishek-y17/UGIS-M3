package com.ugis.backend.config;

import java.nio.file.Path;
import java.nio.file.Paths;

import org.springframework.context.annotation.Configuration;
import org.springframework.lang.NonNull;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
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
	private final AdminProperties admin;

	public WebConfig(StorageProperties storage, AdminProperties admin) {
		this.storage = storage;
		this.admin = admin;
	}

	/** Every admin endpoint sits behind the shared-key gate — see {@link AdminKeyInterceptor}. */
	@Override
	public void addInterceptors(@NonNull InterceptorRegistry registry) {
		registry.addInterceptor(new AdminKeyInterceptor(admin)).addPathPatterns("/api/admin/**");
	}

	/**
	 * The app itself no longer needs CORS — the frontend proxies /api and
	 * /uploads through its own origin. These patterns exist so the API stays
	 * callable directly from a browser during development, including from a
	 * phone on the same network.
	 *
	 * Patterns, not origins, because a LAN address isn't known ahead of time.
	 * Must be narrowed before deploy.
	 */
	@Override
	public void addCorsMappings(@NonNull CorsRegistry registry) {
		String[] devOrigins = {
				"http://localhost:[*]",
				"http://127.0.0.1:[*]",
				"http://192.168.*.*:[*]",
				"http://10.*.*.*:[*]",
				"http://172.16.*.*:[*]",
				"http://172.20.*.*:[*]",
		};
		registry.addMapping("/api/**")
				.allowedOriginPatterns(devOrigins)
				.allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE");
		registry.addMapping("/uploads/**")
				.allowedOriginPatterns(devOrigins)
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
