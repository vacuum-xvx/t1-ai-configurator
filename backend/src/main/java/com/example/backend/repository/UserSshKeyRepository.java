package com.example.backend.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.example.backend.entity.UserSshKey;

public interface UserSshKeyRepository extends JpaRepository<UserSshKey, Long> {

    List<UserSshKey> findByUserIdOrderByCreatedAtDesc(Long userId);

    Optional<UserSshKey> findByIdAndUserId(Long id, Long userId);

    boolean existsByUserIdAndNameIgnoreCase(Long userId, String name);
}
