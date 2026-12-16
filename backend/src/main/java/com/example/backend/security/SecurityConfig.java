package com.example.backend.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.security.autoconfigure.actuate.web.servlet.EndpointRequest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.session.jdbc.config.annotation.web.http.EnableJdbcHttpSession;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.session.web.http.DefaultCookieSerializer;

@Configuration
@EnableJdbcHttpSession
public class SecurityConfig {

    @Value("${app.security.cookie-secure:true}")
    private boolean cookieSecure;

    @Bean
    public SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration configuration) throws Exception {
        return configuration.getAuthenticationManager();
    }

    @Bean
    public SessionAuthenticationStrategy sessionAuthenticationStrategy() {
        return new ChangeSessionIdAuthenticationStrategy();
    }

    @Bean
    public CookieSerializer cookieSerializer() {
        DefaultCookieSerializer serializer = new DefaultCookieSerializer();

        serializer.setCookieName("AI_SESSION");
        serializer.setCookiePath("/api");
        serializer.setUseHttpOnlyCookie(true);
        serializer.setUseSecureCookie(cookieSecure);
        serializer.setSameSite("Lax");

        return serializer;
    }

    @Bean
    public CookieCsrfTokenRepository csrfTokenRepository() {
        CookieCsrfTokenRepository repository = CookieCsrfTokenRepository.withHttpOnlyFalse();

        repository.setCookieName("XSRF-TOKEN");
        repository.setHeaderName("X-XSRF-TOKEN");

        repository.setCookieCustomizer(cookie -> cookie
                .path("/api")
                .secure(cookieSecure)
                .sameSite("Lax")
        );

        return repository;
    }

    @Bean
    @Order(1)
    public SecurityFilterChain actuatorSecurity(HttpSecurity http) throws Exception {
        http.securityMatcher(EndpointRequest.toAnyEndpoint()).authorizeHttpRequests(auth -> auth.anyRequest().permitAll()).csrf(AbstractHttpConfigurer::disable);
        return http.build();
    }

    @Bean
    @Order(2)
    public SecurityFilterChain applicationSecurity(HttpSecurity http, SecurityContextRepository securityContextRepository, CookieCsrfTokenRepository csrfTokenRepository) throws Exception {

        http
                .securityContext(context -> context.securityContextRepository(securityContextRepository))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED))
                .csrf(csrf -> csrf
                        .csrfTokenRepository(csrfTokenRepository)
                        .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler())
                        // Агент стенда и исполнитель тестов – не браузер: у них свой токен, CSRF не нужен
                        .ignoringRequestMatchers(
                                "/stand/jobs/next",
                                "/stand/jobs/*/result",
                                "/stand/jobs/*/fail",
                                "/stands/agent/heartbeat",
                                "/worker/**"
                        )
                )
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(
                                "/auth/login",
                                "/auth/csrf",
                                "/auth/demo",
                                "/docs",
                                "/swagger-ui/**",
                                "/v3/api-docs/**",
                                "/webjars/**",
                                "/error"
                        ).permitAll()
                        // Токен агента и исполнителя проверяют StandAgentAuthInterceptor и StandWorkerAuthInterceptor
                        .requestMatchers(
                                "/stand/jobs/next",
                                "/stand/jobs/*/result",
                                "/stand/jobs/*/fail",
                                "/stands/agent/heartbeat",
                                "/worker/**"
                        ).permitAll()
                        .requestMatchers(
                                HttpMethod.GET,
                                "/models", "/models/**",
                                "/gpus", "/gpus/**",
                                "/platforms", "/platforms/**",
                                "/configurations", "/configurations/**"
                        ).hasAnyRole("USER", "ADMIN", "DEMO")
                        .requestMatchers(
                                HttpMethod.GET,
                                "/tests", "/tests/**"
                        ).hasAnyRole("USER", "ADMIN", "DEMO")
                        .requestMatchers(
                                HttpMethod.POST,
                                "/calculations", "/calculations/**",
                                "/calculate"
                        ).hasAnyRole("USER", "ADMIN", "DEMO")
                        .requestMatchers(
                                HttpMethod.GET,
                                "/calculations", "/calculations/**"
                        ).hasAnyRole("USER", "ADMIN", "DEMO")
                        // Сравнение по ссылке, которой поделился автор: только чтение, без входа
                        .requestMatchers(HttpMethod.GET, "/public/comparisons/*", "/public/calculations/*", "/public/tests/*").permitAll()
                        // Поделиться результатом или бенчмарком – не правка справочника: можно и инженеру, и жюри
                        .requestMatchers("/calculations/*/share", "/tests/*/share").hasAnyRole("USER", "ADMIN", "DEMO")
                        .requestMatchers(
                                HttpMethod.GET, "/comparisons", "/comparisons/**"
                        ).hasAnyRole("USER", "ADMIN", "DEMO")
                        .requestMatchers(
                                HttpMethod.POST, "/comparisons", "/comparisons/**"
                        ).hasAnyRole("USER", "ADMIN", "DEMO")
                        .requestMatchers(
                                HttpMethod.DELETE, "/comparisons/*/share"
                        ).hasAnyRole("USER", "ADMIN", "DEMO")
                        .requestMatchers(
                                HttpMethod.POST,
                                "/stand/jobs", "/stand/jobs/cluster-preview"
                        ).hasAnyRole("USER", "ADMIN")
                        // Жюри видит всё на чтение: стенды, очередь тестов, исполнители
                        .requestMatchers(
                                HttpMethod.GET,
                                "/stand/jobs", "/stand/jobs/**", "/stand/workers"
                        ).hasAnyRole("USER", "ADMIN", "DEMO")
                        .requestMatchers(
                                HttpMethod.GET,
                                "/stands", "/stands/**"
                        ).hasAnyRole("USER", "ADMIN", "DEMO")
                        .requestMatchers(
                                "/stands/registries/*",
                                "/stands/images/*",
                                "/stands/*/cached-models",
                                "/stands/*/accepting",
                                "/stands/*/rotate-token",
                                "/stands/*/recovery/*",
                                "/stands/*/provision-ssh"
                        ).hasRole("ADMIN")
                        .requestMatchers(
                                HttpMethod.POST,
                                "/stands",
                                "/stands/*/inspect-ssh",
                                "/stands/*/trust-host-key",
                                "/stands/*/check-api",
                                "/stands/*/check-tunnel-api",
                                "/stands/*/check-image",
                                "/stands/images/check",
                                "/stands/images",
                                "/stands/registries"
                        ).hasAnyRole("USER", "ADMIN")
                        // Правка/удаление активного стенда ограничены для не-админа в StandService (разрешены только для draft)
                        .requestMatchers(
                                HttpMethod.PUT,
                                "/stands/*"
                        ).hasAnyRole("USER", "ADMIN")
                        .requestMatchers(
                                HttpMethod.DELETE,
                                "/stands/*"
                        ).hasAnyRole("USER", "ADMIN")
                        .requestMatchers("/stands", "/stands/**").hasRole("ADMIN")
                        .requestMatchers(
                                HttpMethod.GET,
                                "/settings", "/settings/**"
                        ).hasAnyRole("USER", "ADMIN", "DEMO")
                        .requestMatchers(
                                HttpMethod.POST,
                                "/settings/cost-items"
                        ).hasAnyRole("USER", "ADMIN")
                        .requestMatchers("/settings/**").hasRole("ADMIN")
                        // Список пользователей жюри видит с замаскированными логинами и почтами (UserController)
                        .requestMatchers(HttpMethod.GET, "/users").hasAnyRole("ADMIN", "DEMO")
                        .requestMatchers("/users", "/users/**")
                                .hasRole("ADMIN")

                        // Пользователь, не найдя модель или GPU в каталоге, находит их в открытом
                        // источнике прямо в форме, и позиция добавляется. Только создание:
                        // правка, удаление и импорт остаются у администратора
                        .requestMatchers(
                                HttpMethod.POST,
                                "/models", "/gpus"
                        ).hasAnyRole("USER", "ADMIN")
                        .requestMatchers(
                                "/models", "/models/**",
                                "/gpus", "/gpus/**",
                                "/platforms", "/platforms/**",
                                "/configurations", "/configurations/**",
                                "/tests", "/tests/**",
                                "/import", "/import/**"
                        ).hasRole("ADMIN")
                        .requestMatchers(
                                HttpMethod.DELETE,
                                "/stand/jobs/**"
                        ).hasRole("ADMIN")
                        // Профиль: избранное и сводка – всем вошедшим; ключи и токены – не демо-входу
                        .requestMatchers("/profile/ssh-keys", "/profile/ssh-keys/**", "/profile/hf-token")
                                .hasAnyRole("USER", "ADMIN")
                        .requestMatchers("/profile", "/profile/**").hasAnyRole("USER", "ADMIN", "DEMO")
                        .requestMatchers("/auth/me", "/auth/logout").authenticated()
                        // Остальное демо-входу закрыто: стенды, заявки, настройки, импорт и т. п.
                        .anyRequest().hasAnyRole("USER", "ADMIN")
                )
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(
                                new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)
                        )
                )
                .requestCache(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable);

        return http.build();
    }
}