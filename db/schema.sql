-- Panel Dex database (MySQL 8, or a MySQL-compatible service such as TiDB Cloud).
-- lib/db.js runs this file once each time the server starts. IF NOT EXISTS keeps existing data.
-- lib/db.js splits statements on the ";" at the end of a line, which is why no comment here contains one.
-- All times are stored in UTC.

-- One row per account. Passwords are never stored, only a salted PBKDF2 hash.
-- Google accounts have password_hash = 'google-sign-in', which never matches a password.
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username      VARCHAR(20)  NOT NULL,
  password_hash VARCHAR(200) NOT NULL,
  email         VARCHAR(320) NOT NULL DEFAULT '',
  google_sub    VARCHAR(255) NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY users_by_username (username),      -- the table's collation makes "Alice" and "alice" the same name
  UNIQUE KEY users_by_google_sub (google_sub)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;

-- One row per signed-in browser. The cookie holds a random token
-- and only its SHA-256 hash is stored here, so a copy of the database can't be used to sign in.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash  CHAR(64)     NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  remember_me TINYINT(1)   NOT NULL DEFAULT 0,        -- 1 = "Keep me signed in" was ticked
  created_at  DATETIME     NOT NULL,
  expires_at  DATETIME     NOT NULL,
  PRIMARY KEY (token_hash),
  KEY sessions_by_user (user_id),
  CONSTRAINT sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;

-- One row per manga or manhwa entry (a "post"). Only its owner can change or delete it.
CREATE TABLE IF NOT EXISTS posts (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NOT NULL,
  title      VARCHAR(200) NOT NULL,
  type       ENUM('Manga', 'Manhwa') NOT NULL,
  author     VARCHAR(200) NOT NULL DEFAULT '',
  genre      VARCHAR(200) NOT NULL DEFAULT '',
  cover_url  VARCHAR(2000) NOT NULL DEFAULT '',
  status     ENUM('Reading', 'Completed', 'Plan to read') NOT NULL,
  rating     TINYINT UNSIGNED NULL,                     -- 1 to 5. Empty only for 'Plan to read'
  review     TEXT NOT NULL,
  series_id  INT UNSIGNED NULL,                         -- AniList id of the series, set by "Log this"
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY posts_newest_first (created_at),
  KEY posts_by_series (series_id),
  CONSTRAINT posts_rating_1_to_5 CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT posts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;

-- One row per "like" on a review. A person can like a review once, and not their own.
-- The series page ranks reviews by how many likes they have.
CREATE TABLE IF NOT EXISTS likes (
  user_id    INT UNSIGNED NOT NULL,
  post_id    INT UNSIGNED NOT NULL,
  created_at DATETIME     NOT NULL,
  PRIMARY KEY (user_id, post_id),
  KEY likes_by_post (post_id),
  CONSTRAINT likes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT likes_post FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;
