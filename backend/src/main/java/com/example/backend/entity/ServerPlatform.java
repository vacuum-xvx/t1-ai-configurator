package com.example.backend.entity;

import jakarta.persistence.ManyToOne;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.FetchType;
import java.math.BigDecimal;
import java.time.LocalDate;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "server_platforms")
public class ServerPlatform {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 255)
    private String name;

    @Column(nullable = false, length = 255)
    private String manufacturer;

    @Column(name = "gpu_slots", nullable = false)
    private Integer gpuSlots;

    @Column(name = "gpu_form_factor", nullable = false, length = 20)
    private String gpuFormFactor;

    @Column(nullable = false)
    private Boolean nvlink;

    /** Высота в юнитах; null – не знаем, расчёт оценит по слотам и форм-фактору. */
    @Column(name = "height_u")
    private Integer heightU;

    /** Модель процессора, например «Intel Xeon Gold 6430». */
    @Column(name = "cpu_model", length = 255)
    private String cpuModel;

    @Column(name = "ram_gb")
    private Integer ramGb;

    /** Накопители как у заказчика, текстом: «2 × 3,84 ТБ NVMe». */
    @Column(length = 255)
    private String storage;

    /** Объём накопителей всего – для проверки, влезут ли веса. */
    @Column(name = "storage_tb", precision = 10, scale = 2)
    private BigDecimal storageTb;

    /** Сеть текстом: «2 × 100 GbE», «4 × 400G InfiniBand». */
    @Column(length = 255)
    private String network;

    /** Быстрая связь карт по названию: NVLink, MetaXLink, HCCS. */
    @Column(length = 100)
    private String interconnect;

    /** Карты, которые уже стоят в сервере заказчика; null – сервер без карт, подбирает расчёт. */
    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "gpu_id")
    private Gpu gpu;

    @Column(name = "gpu_count")
    private Integer gpuCount;

    /** Сколько таких серверов у заказчика. */
    @Column(name = "server_count")
    private Integer serverCount;

    /** Чья это конфигурация – если платформу завели по данным заказчика. */
    @Column(length = 255)
    private String customer;

    @Column(name = "cpu_count", nullable = false)
    private Integer cpuCount;

    @Column(name = "cpu_tdp_w", nullable = false)
    private Integer cpuTdpW;

    @Column(name = "other_power_w", nullable = false)
    private Integer otherPowerW;

    @Column(name = "price_without_gpu_rub",
            nullable = false, precision = 15, scale = 2)
    private BigDecimal priceWithoutGpuRub;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String source;

    @Column(name = "source_date", nullable = false)
    private LocalDate sourceDate;

    @Column(columnDefinition = "TEXT")
    private String comment;
}
