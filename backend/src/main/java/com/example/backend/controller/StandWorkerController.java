package com.example.backend.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.StandJobResultRequestDto;
import com.example.backend.dto.StandJobResultResponseDto;
import com.example.backend.dto.WorkerJobAssignmentDto;
import com.example.backend.dto.WorkerJobClaimRequestDto;
import com.example.backend.dto.WorkerJobFailRequestDto;
import com.example.backend.dto.WorkerJobProgressRequestDto;
import com.example.backend.dto.WorkerJobProgressResponseDto;
import com.example.backend.dto.WorkerTaskAssignmentDto;
import com.example.backend.dto.WorkerTaskResultRequestDto;
import com.example.backend.service.StandWorkerService;
import com.example.backend.service.WorkerPresenceService;

import io.swagger.v3.oas.annotations.Hidden;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@Hidden
@RestController
@RequestMapping("/worker")
@RequiredArgsConstructor
public class StandWorkerController {

    private final StandWorkerService workerService;
    private final WorkerPresenceService presenceService;

    @PostMapping("/jobs/claim")
    public ResponseEntity<WorkerJobAssignmentDto> claimJob(@Valid @RequestBody WorkerJobClaimRequestDto dto) {
        presenceService.seen(dto.getWorkerId(), dto.getHfToken());
        WorkerJobAssignmentDto assignment = workerService.claimNextJob(dto.getWorkerId(), dto.isClusterCapable());
        if (assignment == null) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.ok(assignment);
    }

    @PostMapping("/jobs/{id}/progress")
    public ResponseEntity<WorkerJobProgressResponseDto> progress(
            @PathVariable Long id,
            @Valid @RequestBody WorkerJobProgressRequestDto dto
    ) {
        return ResponseEntity.ok(workerService.reportProgress(id, dto));
    }

    @PostMapping("/jobs/{id}/result")
    public ResponseEntity<StandJobResultResponseDto> completeJob(
            @PathVariable Long id,
            @RequestParam(required = false) String workerId,
            @Valid @RequestBody StandJobResultRequestDto dto
    ) {
        return ResponseEntity.ok(workerService.completeJob(id, workerId, dto));
    }

    @PostMapping("/jobs/{id}/fail")
    public ResponseEntity<Void> failJob(
            @PathVariable Long id,
            @Valid @RequestBody WorkerJobFailRequestDto dto
    ) {
        workerService.failJob(id, dto);
        return ResponseEntity.ok().build();
    }

    @PostMapping("/tasks/claim")
    public ResponseEntity<WorkerTaskAssignmentDto> claimTask(@Valid @RequestBody WorkerJobClaimRequestDto dto) {
        presenceService.seen(dto.getWorkerId(), dto.getHfToken());
        WorkerTaskAssignmentDto task = workerService.claimNextTask(dto.getWorkerId());
        if (task == null) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.ok(task);
    }

    @PostMapping("/tasks/{id}/complete")
    public ResponseEntity<Void> completeTask(
            @PathVariable Long id,
            @Valid @RequestBody WorkerTaskResultRequestDto dto
    ) {
        workerService.completeTask(id, dto);
        return ResponseEntity.ok().build();
    }

    @PostMapping("/tasks/{id}/fail")
    public ResponseEntity<Void> failTask(
            @PathVariable Long id,
            @Valid @RequestBody WorkerTaskResultRequestDto dto
    ) {
        workerService.failTask(id, dto);
        return ResponseEntity.ok().build();
    }
}
