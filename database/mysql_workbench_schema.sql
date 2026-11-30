-- Cozy Crust MySQL 8.0 / MySQL Workbench Forward-Engineer & ERD Schema
-- Open this file in MySQL Workbench 8.0 CE to create the database and inspect the full ERD,
-- or run `php artisan migrate --seed` after setting DB_PASSWORD in cozycrust_web/.env.

CREATE DATABASE IF NOT EXISTS `cozy_crust`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `cozy_crust`;

-- -----------------------------------------------------
-- Core Laravel Auth & Session Tables
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(255) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `email_verified_at` TIMESTAMP NULL DEFAULT NULL,
  `password` VARCHAR(255) NOT NULL,
  `remember_token` VARCHAR(100) NULL DEFAULT NULL,
  `created_at` TIMESTAMP NULL DEFAULT NULL,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `users_email_unique` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `password_reset_tokens` (
  `email` VARCHAR(255) NOT NULL,
  `token` VARCHAR(255) NOT NULL,
  `created_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sessions` (
  `id` VARCHAR(255) NOT NULL,
  `user_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `ip_address` VARCHAR(45) NULL DEFAULT NULL,
  `user_agent` TEXT NULL,
  `payload` LONGTEXT NOT NULL,
  `last_activity` INT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `sessions_user_id_index` (`user_id`),
  KEY `sessions_last_activity_index` (`last_activity`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------
-- Static Game Catalog & Narrative Tables
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `characters` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `role` VARCHAR(120) NOT NULL,
  `personality` VARCHAR(200) NOT NULL,
  `bio` TEXT NOT NULL,
  `favorite_recipe` VARCHAR(120) NOT NULL,
  `voice_pitch` VARCHAR(16) NOT NULL DEFAULT 'mid',
  `unlock_day` INT UNSIGNED NOT NULL DEFAULT 1,
  `keepsake_id` VARCHAR(64) NULL DEFAULT NULL,
  `keepsake_title` VARCHAR(120) NULL DEFAULT NULL,
  `keepsake_description` TEXT NULL,
  `keepsake_perk_label` VARCHAR(64) NULL DEFAULT NULL,
  `tip_bonus_pct` DECIMAL(5,4) NOT NULL DEFAULT 0.0000,
  `patience_bonus_pct` DECIMAL(5,4) NOT NULL DEFAULT 0.0000,
  `xp_bonus_pct` DECIMAL(5,4) NOT NULL DEFAULT 0.0000,
  `signature_id` VARCHAR(64) NULL DEFAULT NULL,
  `signature_name` VARCHAR(120) NULL DEFAULT NULL,
  `signature_order_line` TEXT NULL,
  `signature_clarify_line` TEXT NULL,
  `signature_perfect_line` TEXT NULL,
  `signature_spec_json` JSON NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chapters` (
  `chapter_number` INT UNSIGNED NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `summary` TEXT NOT NULL,
  `start_day` INT UNSIGNED NOT NULL,
  `end_day` INT UNSIGNED NOT NULL,
  `reward_coins` INT UNSIGNED NOT NULL DEFAULT 80,
  `reward_gems` INT UNSIGNED NOT NULL DEFAULT 5,
  `unlock_summary` TEXT NULL,
  PRIMARY KEY (`chapter_number`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `story_beats` (
  `id` VARCHAR(80) NOT NULL,
  `chapter_number` INT UNSIGNED NOT NULL,
  `trigger_day` INT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  `title` VARCHAR(160) NOT NULL,
  `headline` VARCHAR(200) NOT NULL,
  `news_body` TEXT NOT NULL,
  `lines_json` JSON NOT NULL,
  `featured_order_json` JSON NULL,
  PRIMARY KEY (`id`),
  KEY `story_beats_chapter_number_index` (`chapter_number`),
  KEY `story_beats_trigger_day_index` (`trigger_day`),
  CONSTRAINT `fk_story_beats_chapter`
    FOREIGN KEY (`chapter_number`) REFERENCES `chapters` (`chapter_number`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `order_templates` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `character_id` VARCHAR(64) NOT NULL,
  `min_day` INT UNSIGNED NOT NULL DEFAULT 1,
  `greeting` TEXT NOT NULL,
  `order_line` TEXT NOT NULL,
  `clarify_line` TEXT NOT NULL,
  `hint_reply` TEXT NOT NULL,
  `perfect_reaction` TEXT NOT NULL,
  `acceptable_reaction` TEXT NOT NULL,
  `failed_reaction` TEXT NOT NULL,
  `pizzas_json` JSON NOT NULL,
  PRIMARY KEY (`id`),
  KEY `order_templates_character_id_index` (`character_id`),
  CONSTRAINT `fk_order_templates_character`
    FOREIGN KEY (`character_id`) REFERENCES `characters` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ingredients` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `short_name` VARCHAR(60) NOT NULL,
  `description` TEXT NOT NULL,
  `cost_per_portion` INT UNSIGNED NOT NULL DEFAULT 4,
  `standard_portion` INT UNSIGNED NOT NULL DEFAULT 6,
  `unlock_level` INT UNSIGNED NOT NULL DEFAULT 1,
  `unlock_chapter` INT UNSIGNED NOT NULL DEFAULT 1,
  `asset_path` VARCHAR(200) NOT NULL,
  `buddy_coin_cost` INT UNSIGNED NOT NULL DEFAULT 288,
  `buddy_gem_cost` INT UNSIGNED NOT NULL DEFAULT 3,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `recipes` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` TEXT NOT NULL,
  `dough` VARCHAR(32) NOT NULL DEFAULT 'classic',
  `sauce` VARCHAR(32) NOT NULL DEFAULT 'tomato',
  `has_cheese` TINYINT(1) NOT NULL DEFAULT 1,
  `toppings_json` JSON NOT NULL,
  `default_slices` TINYINT UNSIGNED NOT NULL DEFAULT 6,
  `base_price` INT UNSIGNED NOT NULL DEFAULT 15,
  `unlock_level` INT UNSIGNED NOT NULL DEFAULT 1,
  `unlock_chapter` INT UNSIGNED NOT NULL DEFAULT 1,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `decor_items` (
  `id` VARCHAR(80) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` TEXT NOT NULL,
  `slot` VARCHAR(40) NOT NULL,
  `price_coins` INT UNSIGNED NOT NULL DEFAULT 0,
  `price_gems` INT UNSIGNED NOT NULL DEFAULT 0,
  `required_chapter` INT UNSIGNED NOT NULL DEFAULT 1,
  `preview_asset` VARCHAR(200) NOT NULL,
  `scene_asset` VARCHAR(200) NOT NULL,
  `frame_prefix` VARCHAR(200) NULL DEFAULT NULL,
  `frame_count` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `tip_bonus_pct` DECIMAL(5,4) NOT NULL DEFAULT 0.0000,
  `patience_bonus_pct` DECIMAL(5,4) NOT NULL DEFAULT 0.0000,
  `oven_speed_bonus_pct` DECIMAL(5,4) NOT NULL DEFAULT 0.0000,
  `xp_bonus_pct` DECIMAL(5,4) NOT NULL DEFAULT 0.0000,
  `extra_guests` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `buff_summary` VARCHAR(160) NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `decor_items_slot_index` (`slot`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `seasonal_packs` (
  `id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(120) NOT NULL,
  `season_tag` VARCHAR(64) NOT NULL,
  `description` TEXT NOT NULL,
  `decor_ids_json` JSON NOT NULL,
  `discount_pct` DECIMAL(5,4) NOT NULL DEFAULT 0.1800,
  `set_bonus_min_pieces` TINYINT UNSIGNED NOT NULL DEFAULT 4,
  `set_bonus_label` VARCHAR(120) NOT NULL,
  `set_tip_bonus_pct` DECIMAL(5,4) NOT NULL DEFAULT 0.0000,
  `set_patience_bonus_pct` DECIMAL(5,4) NOT NULL DEFAULT 0.0000,
  `set_oven_speed_bonus_pct` DECIMAL(5,4) NOT NULL DEFAULT 0.0000,
  `set_xp_bonus_pct` DECIMAL(5,4) NOT NULL DEFAULT 0.0000,
  `set_extra_guests` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `upgrades` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` TEXT NOT NULL,
  `icon_asset` VARCHAR(200) NOT NULL,
  `max_tier` TINYINT UNSIGNED NOT NULL DEFAULT 3,
  `tier_costs_json` JSON NOT NULL,
  `tier_benefits_json` JSON NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `staff_members` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `title` VARCHAR(120) NOT NULL,
  `bio` TEXT NOT NULL,
  `role` VARCHAR(40) NOT NULL,
  `unlock_day` INT UNSIGNED NOT NULL DEFAULT 1,
  `hire_coins` INT UNSIGNED NOT NULL DEFAULT 500,
  `hire_gems` INT UNSIGNED NOT NULL DEFAULT 0,
  `upgrade_costs_json` JSON NOT NULL,
  `level_perks_json` JSON NOT NULL,
  `asset_path` VARCHAR(200) NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `achievements` (
  `id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(120) NOT NULL,
  `description` TEXT NOT NULL,
  `stat_key` VARCHAR(64) NOT NULL,
  `is_secret` TINYINT(1) NOT NULL DEFAULT 0,
  `secret_hint` VARCHAR(200) NULL DEFAULT NULL,
  `stages_json` JSON NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------
-- Player Profiles, 3 Save Slots & Relational Persistence
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `player_profiles` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `device_token` VARCHAR(64) NOT NULL,
  `user_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `active_slot_number` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `transfer_code` VARCHAR(20) NULL DEFAULT NULL,
  `settings_json` JSON NOT NULL,
  `last_seen_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NULL DEFAULT NULL,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `player_profiles_device_token_unique` (`device_token`),
  UNIQUE KEY `player_profiles_transfer_code_unique` (`transfer_code`),
  KEY `player_profiles_user_id_foreign` (`user_id`),
  CONSTRAINT `fk_player_profiles_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `save_slots` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `player_profile_id` BIGINT UNSIGNED NOT NULL,
  `slot_number` TINYINT UNSIGNED NOT NULL,
  `is_empty` TINYINT(1) NOT NULL DEFAULT 1,
  `has_started` TINYINT(1) NOT NULL DEFAULT 0,
  `player_name` VARCHAR(40) NOT NULL DEFAULT '',
  `pizzeria_name` VARCHAR(60) NOT NULL DEFAULT '',
  `profile_setup_done` TINYINT(1) NOT NULL DEFAULT 0,
  `current_day` INT UNSIGNED NOT NULL DEFAULT 1,
  `story_day_offset` INT NOT NULL DEFAULT 0,
  `current_chapter` INT UNSIGNED NOT NULL DEFAULT 1,
  `coins` INT UNSIGNED NOT NULL DEFAULT 55,
  `gems` INT UNSIGNED NOT NULL DEFAULT 3,
  `chef_level` INT UNSIGNED NOT NULL DEFAULT 1,
  `chef_xp` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_pizzas_served` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_orders_served` INT UNSIGNED NOT NULL DEFAULT 0,
  `current_perfect_streak` INT UNSIGNED NOT NULL DEFAULT 0,
  `best_perfect_streak` INT UNSIGNED NOT NULL DEFAULT 0,
  `lifetime_coins_earned` INT UNSIGNED NOT NULL DEFAULT 0,
  `zero_waste_days_streak` INT UNSIGNED NOT NULL DEFAULT 0,
  `best_zero_waste_streak` INT UNSIGNED NOT NULL DEFAULT 0,
  `fever_pies_served` INT UNSIGNED NOT NULL DEFAULT 0,
  `fast_rush_orders` INT UNSIGNED NOT NULL DEFAULT 0,
  `state_json` JSON NOT NULL,
  `created_at` TIMESTAMP NULL DEFAULT NULL,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `save_slots_profile_slot_unique` (`player_profile_id`, `slot_number`),
  CONSTRAINT `fk_save_slots_profile`
    FOREIGN KEY (`player_profile_id`) REFERENCES `player_profiles` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `save_slot_character_affinities` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `save_slot_id` BIGINT UNSIGNED NOT NULL,
  `character_id` VARCHAR(64) NOT NULL,
  `points` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `keepsake_unlocked` TINYINT(1) NOT NULL DEFAULT 0,
  `signature_unlocked` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `slot_char_unique` (`save_slot_id`, `character_id`),
  CONSTRAINT `fk_slot_aff_slot`
    FOREIGN KEY (`save_slot_id`) REFERENCES `save_slots` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_slot_aff_char`
    FOREIGN KEY (`character_id`) REFERENCES `characters` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `save_slot_decor` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `save_slot_id` BIGINT UNSIGNED NOT NULL,
  `decor_id` VARCHAR(80) NOT NULL,
  `equipped_slot` VARCHAR(40) NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `slot_decor_unique` (`save_slot_id`, `decor_id`),
  CONSTRAINT `fk_slot_decor_slot`
    FOREIGN KEY (`save_slot_id`) REFERENCES `save_slots` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_slot_decor_item`
    FOREIGN KEY (`decor_id`) REFERENCES `decor_items` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `save_slot_upgrades` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `save_slot_id` BIGINT UNSIGNED NOT NULL,
  `upgrade_id` VARCHAR(64) NOT NULL,
  `tier` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `slot_upgrade_unique` (`save_slot_id`, `upgrade_id`),
  CONSTRAINT `fk_slot_upg_slot`
    FOREIGN KEY (`save_slot_id`) REFERENCES `save_slots` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_slot_upg_item`
    FOREIGN KEY (`upgrade_id`) REFERENCES `upgrades` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `save_slot_staff` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `save_slot_id` BIGINT UNSIGNED NOT NULL,
  `staff_id` VARCHAR(64) NOT NULL,
  `level` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `on_shift` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `slot_staff_unique` (`save_slot_id`, `staff_id`),
  CONSTRAINT `fk_slot_staff_slot`
    FOREIGN KEY (`save_slot_id`) REFERENCES `save_slots` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_slot_staff_member`
    FOREIGN KEY (`staff_id`) REFERENCES `staff_members` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `save_slot_achievements` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `save_slot_id` BIGINT UNSIGNED NOT NULL,
  `achievement_id` VARCHAR(64) NOT NULL,
  `claimed_stage` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `slot_ach_unique` (`save_slot_id`, `achievement_id`),
  CONSTRAINT `fk_slot_ach_slot`
    FOREIGN KEY (`save_slot_id`) REFERENCES `save_slots` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_slot_ach_item`
    FOREIGN KEY (`achievement_id`) REFERENCES `achievements` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `daily_ledgers` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `save_slot_id` BIGINT UNSIGNED NOT NULL,
  `day` INT UNSIGNED NOT NULL,
  `orders_served` INT UNSIGNED NOT NULL DEFAULT 0,
  `perfect_orders` INT UNSIGNED NOT NULL DEFAULT 0,
  `sales_coins` INT UNSIGNED NOT NULL DEFAULT 0,
  `tip_coins` INT UNSIGNED NOT NULL DEFAULT 0,
  `ingredient_cost` INT UNSIGNED NOT NULL DEFAULT 0,
  `rent_cost` INT UNSIGNED NOT NULL DEFAULT 0,
  `xp_gained` INT UNSIGNED NOT NULL DEFAULT 0,
  `tossed_pizzas` INT UNSIGNED NOT NULL DEFAULT 0,
  `reviews_json` JSON NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `slot_day_unique` (`save_slot_id`, `day`),
  CONSTRAINT `fk_daily_ledgers_slot`
    FOREIGN KEY (`save_slot_id`) REFERENCES `save_slots` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `event_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `save_slot_id` BIGINT UNSIGNED NOT NULL,
  `event_type` VARCHAR(64) NOT NULL,
  `detail` VARCHAR(255) NOT NULL DEFAULT '',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `event_logs_event_type_index` (`event_type`),
  CONSTRAINT `fk_event_logs_slot`
    FOREIGN KEY (`save_slot_id`) REFERENCES `save_slots` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
