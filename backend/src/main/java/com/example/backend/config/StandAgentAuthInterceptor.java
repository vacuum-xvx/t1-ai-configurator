package com.example.backend.config;

import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import com.example.backend.service.StandJobService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;

@Component
@RequiredArgsConstructor
public class StandAgentAuthInterceptor implements HandlerInterceptor {

    private final StandJobService jobService;

    @Override
    public boolean preHandle(
            HttpServletRequest request,
            HttpServletResponse response,
            Object handler) {

        String method = request.getMethod();
        String path = request.getServletPath();

        boolean agentEndpoint =
                ("GET".equals(method) && "/stand/jobs/next".equals(path))
                || ("POST".equals(method)
                    && path.matches("/stand/jobs/\\d+/(result|fail)"));

        if (agentEndpoint) {
            jobService.validateAgentToken(
                    request.getHeader("Authorization")
            );
        }

        return true;
    }
}
