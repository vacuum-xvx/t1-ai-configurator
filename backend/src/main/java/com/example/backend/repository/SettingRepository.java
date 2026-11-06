package com.example.backend.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.example.backend.entity.Setting;

public interface SettingRepository extends JpaRepository<Setting, String>{
    
}
