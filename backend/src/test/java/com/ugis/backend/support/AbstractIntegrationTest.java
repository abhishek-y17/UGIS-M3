package com.ugis.backend.support;

import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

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
}
