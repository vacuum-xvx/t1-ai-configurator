package com.example.backend;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(properties = {
	"app.security.bootstrap-admin.username=context-test-admin",
	"app.security.bootstrap-admin.password=ContextTestFixture123!"
})
class BackendApplicationTests {

	@Test
	void contextLoads() {
	}

}
