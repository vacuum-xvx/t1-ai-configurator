package com.example.backend.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import lombok.RequiredArgsConstructor;

@Configuration
@RequiredArgsConstructor
public class StandWebMvcConfig implements WebMvcConfigurer {

    private final StandWorkerAuthInterceptor standWorkerAuthInterceptor;

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(standWorkerAuthInterceptor)
                .addPathPatterns("/worker/**");
    }
}
