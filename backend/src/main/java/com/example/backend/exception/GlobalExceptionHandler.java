package com.example.backend.exception;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import com.example.backend.dto.ApiErrorResponse;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiErrorResponse> handleTypeMismatch(
            MethodArgumentTypeMismatchException ex,
            HttpServletRequest request
    ) {
        if ("id".equals(ex.getName())) {
            return buildResponse(
                    HttpStatus.NOT_FOUND,
                    "Запрашиваемый ресурс не найден",
                    Map.of(),
                    request
            );
        }

        return buildResponse(
                HttpStatus.BAD_REQUEST,
                "Некорректный формат параметра запроса",
                Map.of(),
                request
        );
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiErrorResponse> handleValidation(
            MethodArgumentNotValidException ex,
            HttpServletRequest request
    ) {

        Map<String, String> fieldErrors = new LinkedHashMap<>();

        for (FieldError error : ex.getBindingResult().getFieldErrors()) {

            fieldErrors.putIfAbsent(
                    error.getField(),
                    getValidationMessage(error)
            );
        }

        return buildResponse(
                HttpStatus.BAD_REQUEST,
                "Ошибка проверки входных данных",
                fieldErrors,
                request
        );
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ApiErrorResponse> handleConstraintViolation(
            ConstraintViolationException ex,
            HttpServletRequest request
    ) {

        Map<String, String> fieldErrors = new LinkedHashMap<>();

        ex.getConstraintViolations().forEach(violation -> {

            String field = violation.getPropertyPath().toString();

            fieldErrors.put(field, violation.getMessage());
        });

        return buildResponse(
                HttpStatus.BAD_REQUEST,
                "Неверные значения параметров запроса",
                fieldErrors,
                request
        );
    }


        @ExceptionHandler(HttpMessageNotReadableException.class)
        public ResponseEntity<ApiErrorResponse> handleUnreadableMessage(HttpMessageNotReadableException ex, HttpServletRequest request) {
                Map<String, String> fieldErrors = new LinkedHashMap<>();

                Throwable current = ex;

                while (current != null) {
                        String causeMessage = current.getMessage();

                        if (causeMessage != null && causeMessage.startsWith("Поле '")) {

                        int start = causeMessage.indexOf("Поле '");
                        int end = causeMessage.indexOf("'", start + 6);

                        if (start >= 0 && end > start) {
                                String field = causeMessage.substring(start + 6, end);

                                String message = causeMessage.substring(end + 1).trim();

                                // Удаляем техническую информацию Jackson
                                int technicalInfoIndex = message.indexOf("\n at ");

                                if (technicalInfoIndex >= 0) {
                                message = message.substring(0, technicalInfoIndex).trim();
                                }

                                // Делаем первую букву заглавной
                                if (!message.isEmpty()) {
                                message = message.substring(0, 1).toUpperCase()
                                        + message.substring(1);
                                }

                                fieldErrors.put(field, message);
                                break;
                        }
                        }

                        current = current.getCause();
                }

                return buildResponse(
                        HttpStatus.BAD_REQUEST,
                        fieldErrors.isEmpty()
                                ? "Некорректный JSON или неверный формат данных"
                                : "Ошибка проверки входных данных",
                        fieldErrors,
                        request
                );
        }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ApiErrorResponse> handleResponseStatus(
            ResponseStatusException ex,
            HttpServletRequest request
    ) {

        HttpStatus status = HttpStatus.resolve(
                ex.getStatusCode().value()
        );

        if (status == null) {
            status = HttpStatus.INTERNAL_SERVER_ERROR;
        }

        String message = ex.getReason() != null
                ? ex.getReason()
                : status.getReasonPhrase();

        return buildResponse(
                status,
                message,
                Map.of(),
                request
        );
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiErrorResponse> handleDatabaseError(
            DataIntegrityViolationException ex,
            HttpServletRequest request
    ) {

        return buildResponse(
                HttpStatus.CONFLICT,
                "Операция нарушает ограничения базы данных. " +
                        "Проверьте связи между записями и уникальность данных.",
                Map.of(),
                request
        );
    }

        @ExceptionHandler(Exception.class)
        public ResponseEntity<ApiErrorResponse> handleOtherErrors(
                Exception ex,
                HttpServletRequest request
        ) {
        log.error(
                "Ошибка при обработке запроса {} {}",
                request.getMethod(),
                request.getRequestURI(),
                ex
        );

        return buildResponse(
                HttpStatus.INTERNAL_SERVER_ERROR,
                "Внутренняя ошибка сервера.",
                Map.of(),
                request
        );
        }

    private ResponseEntity<ApiErrorResponse> buildResponse(
            HttpStatus status,
            String message,
            Map<String, String> fieldErrors,
            HttpServletRequest request
    ) {

        ApiErrorResponse response = new ApiErrorResponse(
                Instant.now(),
                status.value(),
                status.getReasonPhrase(),
                message,
                fieldErrors,
                request.getRequestURI()
        );

        return ResponseEntity
                .status(status)
                .body(response);
    }

    private String getValidationMessage(FieldError error) {

        if (error.getDefaultMessage() != null) {
            return error.getDefaultMessage();
        }

        return "Некорректное значение";
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ApiErrorResponse> handleNotFound(NoResourceFoundException ex, HttpServletRequest request) {
        return buildResponse(
                HttpStatus.NOT_FOUND,
                "Запрашиваемый адрес не найден",
                Map.of(),
                request
        );
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ApiErrorResponse> handleMethodNotAllowed(HttpRequestMethodNotSupportedException ex, HttpServletRequest request) {
        return buildResponse(
                HttpStatus.METHOD_NOT_ALLOWED,
                "HTTP-метод не поддерживается для данного адреса",
                Map.of(),
                request
        );
    }

    @ExceptionHandler(IllegalArgumentException.class)
        public ResponseEntity<ApiErrorResponse> handleIllegalArgument(IllegalArgumentException ex, HttpServletRequest request) {

                return buildResponse(
                        HttpStatus.BAD_REQUEST,
                        ex.getMessage() != null
                                ? ex.getMessage()
                                : "Некорректные входные данные",
                        Map.of(),
                        request
                );
        }

        @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
        public ResponseEntity<ApiErrorResponse> handleUnsupportedMediaType(HttpMediaTypeNotSupportedException ex, HttpServletRequest request) {
                return buildResponse(
                        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                        "Неподдерживаемый формат данных. Ожидается application/json.",
                        Map.of(),
                        request
                );
        }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<ApiErrorResponse> handleIllegalState(
            IllegalStateException ex,
            HttpServletRequest request
    ) {
        log.error(
                "Ошибка обработки сохранённых данных. Метод: {}, URI: {}",
                request.getMethod(),
                request.getRequestURI(),
                ex
        );

        return buildResponse(
                HttpStatus.INTERNAL_SERVER_ERROR,
                "Не удалось обработать сохранённые данные расчёта. "
                        + "Подробности записаны в журнал сервера.",
                Map.of(),
                request
        );
    }
}