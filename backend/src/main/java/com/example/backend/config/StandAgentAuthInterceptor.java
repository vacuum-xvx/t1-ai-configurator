package com.example.backend.config;

import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import com.example.backend.service.StandAgentAuthService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;

@Component
@RequiredArgsConstructor
public class StandAgentAuthInterceptor implements HandlerInterceptor {

    private final StandAgentAuthService authService;

    @Override
    public boolean preHandle(
            HttpServletRequest request,
            HttpServletResponse response,
            Object handler) {

        String method = request.getMethod();
        String path = request.getServletPath();
        if (path == null || path.isEmpty()) {
            path = request.getRequestURI();
        }

        boolean agentEndpoint =
                ("GET".equals(method) && "/stand/jobs/next".equals(path))
                || ("POST".equals(method)
                    && (path.matches("/stand/jobs/\\d+/(result|fail)")
                        || "/stands/agent/heartbeat".equals(path)));

        if (agentEndpoint) {
            authService.authenticate(
                    request.getHeader("Authorization")
            );
        }

        return true;
    }
}
