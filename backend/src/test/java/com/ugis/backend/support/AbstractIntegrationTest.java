package com.ugis.backend.support;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;

import org.junit.jupiter.api.BeforeEach;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import com.ugis.backend.storage.PhotoStorage;

/**
 * Base for every backend test that touches the real database.
 *
 * <p>This is the fix for a real incident, not a style preference: backend
 * verification once ran directly against the dev database with no rollback,
 * and it deleted real reports. Class-level {@code @Transactional} wraps every
 * inherited {@code @Test} method in a transaction that Spring's test
 * framework rolls back the moment the method returns — nothing a subclass
 * writes is ever actually committed, so the whole suite can run against a
 * real, shared, non-disposable database and leave it exactly as it found it.
 *
 * <p>A test that specifically needs to observe behaviour <em>outside</em> a
 * transaction — for example, proving an operation rolls back on its own
 * rather than because the test framework rolled it back for it — should
 * override with {@code @Transactional(propagation = Propagation.NOT_SUPPORTED)}
 * on that one method (see
 * {@code PointsAwardIntegrationTest.aFailedAwardRollsBackTheReport}). That
 * escape hatch is on the test author from that point on: nothing here cleans
 * up after a method that opts out, so such a test must assert it left no
 * residue itself, the way that one does.
 *
 * <p>Not extended by {@code BackendApplicationTests} — a context-load smoke
 * test writes nothing, so there is nothing for a transaction to protect.
 */
@SpringBootTest
@Transactional
public abstract class AbstractIntegrationTest {

	/**
	 * Report create now stores a photo in the same transaction (see
	 * {@code V12__complaints_require_photo.sql}). No integration test exercises
	 * real disk storage, so it is mocked here once for the whole suite; a
	 * subclass that needs a specific return value can still stub over this.
	 */
	@MockitoBean
	protected PhotoStorage photoStorage;

	/** A tiny valid-looking image part for {@code ComplaintService.create}. */
	protected static MultipartFile testPhoto() {
		return new MockMultipartFile("file", "report.jpg", "image/jpeg", new byte[] { 1, 2, 3 });
	}

	@BeforeEach
	void stubPhotoStorage() {
		lenient().when(photoStorage.store(any())).thenReturn("/uploads/test/report.jpg");
	}
}
