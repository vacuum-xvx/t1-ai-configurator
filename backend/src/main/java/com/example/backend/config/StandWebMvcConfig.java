package com.example.backend.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import lombok.RequiredArgsConstructor;

@Configuration
@RequiredArgsConstructor
public class StandWebMvcConfig implements WebMvcConfigurer {

    private final StandAgentAuthInterceptor standAgentAuthInterceptor;
    private final StandWorkerAuthInterceptor standWorkerAuthInterceptor;

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(standAgentAuthInterceptor)
                .addPathPatterns(
                        "/stand/jobs/next",
                        "/stand/jobs/*/result",
                        "/stand/jobs/*/fail",
                        "/stands/agent/heartbeat"
                );
        registry.addInterceptor(standWorkerAuthInterceptor)
                .addPathPatterns("/worker/**");
    }
}
