"""
Baza danych SQLite – Nauka Angielskiego (multi-user).
Migracja bezpieczna – istniejące dane dostają user_id=1 (pierwszy użytkownik).
"""
import sqlite3, os, hashlib, random
from datetime import datetime, date, timedelta

DB_PATH = os.path.join(os.path.dirname(__file__), "data", "words.db")

def get_conn():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA busy_timeout=15000")
    except Exception:
        pass
    return conn

def _col_exists(conn, table, col):
    cols = [r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()]
    return col in cols

def init_db():
    with get_conn() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                xp INTEGER DEFAULT 0,
                level TEXT DEFAULT 'Beginner'
            );
            CREATE TABLE IF NOT EXISTS words (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                word TEXT NOT NULL,
                translation TEXT DEFAULT '',
                status TEXT NOT NULL DEFAULT 'NIE_ZNAM',
                source TEXT DEFAULT 'coca',
                user_id INTEGER DEFAULT 1,
                added_date TEXT DEFAULT CURRENT_TIMESTAMP,
                last_reviewed TEXT,
                review_count INTEGER DEFAULT 0,
                correct_count INTEGER DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS coca_words (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                word TEXT NOT NULL,
                translation TEXT NOT NULL,
                frequency_rank INTEGER NOT NULL
            );
            CREATE UNIQUE INDEX IF NOT EXISTS idx_coca_word ON coca_words(word);
            CREATE TABLE IF NOT EXISTS sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER DEFAULT 1,
                session_date TEXT DEFAULT CURRENT_TIMESTAMP,
                exercise_type TEXT,
                words_practiced INTEGER DEFAULT 0,
                correct INTEGER DEFAULT 0,
                duration_sec INTEGER DEFAULT 0,
                xp_earned INTEGER DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS streak (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER DEFAULT 1,
                last_activity TEXT,
                current_streak INTEGER DEFAULT 0,
                longest_streak INTEGER DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT
            );
            CREATE TABLE IF NOT EXISTS word_promotions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER DEFAULT 1,
                word_id INTEGER,
                word_text TEXT,
                from_status TEXT,
                to_status TEXT,
                promoted_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS skipped_coca_words (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER DEFAULT 1,
                word TEXT NOT NULL,
                skipped_at TEXT DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, word)
            );
            CREATE TABLE IF NOT EXISTS user_inventory (
                user_id INTEGER PRIMARY KEY,
                streak_freezes INTEGER DEFAULT 0,
                combo_shields INTEGER DEFAULT 0,
                pro_unlocked INTEGER DEFAULT 0,
                last_chest_date TEXT
            );
        """)
        # Migracja – dodaj user_id do starych tabel jeśli brak
        for table, col in [("words","user_id"), ("sessions","user_id"), ("streak","user_id")]:
            if not _col_exists(conn, table, col):
                conn.execute(f"ALTER TABLE {table} ADD COLUMN {col} INTEGER DEFAULT 1")
        # Migracja – dodaj xp_earned do sessions jeśli brak
        if not _col_exists(conn, "sessions", "xp_earned"):
            conn.execute("ALTER TABLE sessions ADD COLUMN xp_earned INTEGER DEFAULT 0")
        # KRYTYCZNA MIGRACJA: usuń stary indeks idx_word(word) który blokuje multi-user!
        # Ten indeks pozwalał na tylko 1 wystąpienie słowa w całej tabeli (bez user_id)
        conn.execute("DROP INDEX IF EXISTS idx_word")
        # Prawidłowy indeks: unikalność per (word, user_id)
        conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_word_user ON words(word, user_id)")

        # Migracja – dodaj learned_at do words jeśli brak
        if not _col_exists(conn, "words", "learned_at"):
            conn.execute("ALTER TABLE words ADD COLUMN learned_at TEXT DEFAULT NULL")
        # Migracja – dodaj frequency_rank do words jeśli brak, i uzupełnij z coca_words
        if not _col_exists(conn, "words", "frequency_rank"):
            conn.execute("ALTER TABLE words ADD COLUMN frequency_rank INTEGER DEFAULT 9999")
            conn.execute("""
                UPDATE words SET frequency_rank = (
                    SELECT c.frequency_rank FROM coca_words c WHERE c.word = words.word
                ) WHERE EXISTS (
                    SELECT 1 FROM coca_words c WHERE c.word = words.word
                )
            """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_words_rank ON words(user_id, frequency_rank)")

        # Migracja – dodaj statyczne zdanie przykładowe do words jeśli brak
        for col in ["example_sentence", "example_sentence_pl", "example_sentence_tip"]:
            if not _col_exists(conn, "words", col):
                conn.execute(f"ALTER TABLE words ADD COLUMN {col} TEXT DEFAULT NULL")

        # Migracja – licznik poprawnych odpowiedzi z rzędu do sugestii awansu słów
        if not _col_exists(conn, "words", "correct_streak"):
            conn.execute("ALTER TABLE words ADD COLUMN correct_streak INTEGER DEFAULT 0")

        # Migracja – usuń kolumnę password z users (SQLite nie obsługuje DROP COLUMN wprost)
        if _col_exists(conn, 'users', 'password'):
            conn.executescript("""
                CREATE TABLE IF NOT EXISTS users_new (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT NOT NULL UNIQUE,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    xp INTEGER DEFAULT 0,
                    level TEXT DEFAULT 'Beginner'
                );
                INSERT OR IGNORE INTO users_new (id, username, created_at, xp, level)
                    SELECT id, username, created_at, xp, level FROM users;
                DROP TABLE users;
                ALTER TABLE users_new RENAME TO users;
            """)
        # Streak dla user_id=1 jeśli brak
        conn.execute("INSERT OR IGNORE INTO streak (user_id,last_activity,current_streak,longest_streak) VALUES (1,NULL,0,0)")
        # Tabela Słowa Dnia
        conn.execute("""
            CREATE TABLE IF NOT EXISTS word_of_day (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                wod_date TEXT UNIQUE,
                word TEXT, translation TEXT, rank INTEGER,
                fun_fact TEXT
            )""")

# ─── Auth ─────────────────────────────────────────────────────────────────────
def create_user(username):
    """Tworzy nowe konto. Zwraca user_id lub None jeśli nazwa zajęta."""
    with get_conn() as conn:
        try:
            conn.execute("INSERT INTO users (username) VALUES (?)", (username,))
            uid = conn.execute("SELECT id FROM users WHERE username=?", (username,)).fetchone()["id"]
            conn.execute("INSERT OR IGNORE INTO streak (user_id,current_streak,longest_streak) VALUES (?,0,0)", (uid,))
            return uid
        except sqlite3.IntegrityError:
            return None

def ensure_adrian():
    """Upewnia się że konto Adrian (user_id=1) i inni użytkownicy mają aktualne dane z initial_progress.json."""
    import json
    json_path = os.path.join(os.path.dirname(__file__), "initial_progress.json")
    
    with get_conn() as conn:
        row = conn.execute("SELECT xp FROM users WHERE id=1").fetchone()
        current_xp = row["xp"] if row else -1
        
        # Jeśli brak użytkownika lub ma stary stan XP (<32579), zasiej dane z initial_progress.json
        if current_xp < 32579 and os.path.exists(json_path):
            try:
                with open(json_path, 'r', encoding='utf-8') as f:
                    profiles = json.load(f)
                
                for uid_str, data in profiles.items():
                    uid = int(uid_str)
                    u = data.get('user', {})
                    if u:
                        conn.execute("INSERT OR REPLACE INTO users (id, username, xp, level, created_at) VALUES (?, ?, ?, ?, ?)",
                                     (uid, u.get('username'), u.get('xp', 0), u.get('level', 'Beginner 🌱'), u.get('created_at')))
                    
                    streak = data.get('streak', {})
                    if streak:
                        conn.execute("INSERT OR REPLACE INTO streak (user_id, current_streak, longest_streak, last_activity) VALUES (?, ?, ?, ?)",
                                     (uid, streak.get('current_streak', 0), streak.get('longest_streak', 0), streak.get('last_activity')))
                    
                    words = data.get('words', [])
                    for w in words:
                        conn.execute("""INSERT OR REPLACE INTO words 
                                     (id, user_id, word, translation, status, source, added_date, last_reviewed, review_count, correct_count, learned_at, frequency_rank)
                                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                                  (w.get('id'), uid, w['word'], w.get('translation',''), w.get('status','NIE_ZNAM'), w.get('source', 'coca'),
                                   w.get('added_date'), w.get('last_reviewed'), w.get('review_count', 0), w.get('correct_count', 0),
                                   w.get('learned_at'), w.get('frequency_rank', 9999)))

                    achs = data.get('achievements', [])
                    for a in achs:
                        conn.execute("INSERT OR REPLACE INTO achievements (user_id, badge_id, earned_at) VALUES (?, ?, ?)",
                                     (uid, a.get('badge_id'), a.get('earned_at')))
                conn.commit()
                print("[Database] Pomyślnie załadowano postępy z initial_progress.json do SQLite DB!")
            except Exception as e:
                print(f"[Database] Błąd ładowania initial_progress.json: {e}")
        
        row_after = conn.execute("SELECT id FROM users WHERE id=1").fetchone()
        if not row_after:
            conn.execute("INSERT INTO users (id, username) VALUES (1, 'Adrian')")
            conn.execute("INSERT OR IGNORE INTO streak (user_id,current_streak,longest_streak) VALUES (1,0,0)")

def get_all_users():
    with get_conn() as conn:
        rows = conn.execute("SELECT id, username, xp, level FROM users ORDER BY id").fetchall()
        return [dict(r) for r in rows]

def get_user_by_id(uid):
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
        return dict(row) if row else None

def get_leaderboard():
    with get_conn() as conn:
        rows = conn.execute("""
            SELECT u.id, u.username, u.xp, u.level,
                   (SELECT COUNT(*) FROM words w WHERE w.user_id = u.id AND w.status = 'ZNAM') as znam_count
            FROM users u
            ORDER BY u.xp DESC
            LIMIT 20
        """).fetchall()
        return [dict(r) for r in rows]

def add_xp(user_id, amount):
    """Dodaj XP z mnożnikiem streak. Zwraca (nowe_xp, poziom, faktyczny_bonus, mnożnik)."""
    with get_conn() as conn:
        streak_row = conn.execute("SELECT current_streak FROM streak WHERE user_id=?", (user_id,)).fetchone()
        streak = streak_row["current_streak"] if streak_row else 0
        # Silniejszy mnożnik – mocna motywacja do utrzymania serii
        multiplier = 2.0 if streak >= 14 else 1.5 if streak >= 7 else 1.25 if streak >= 3 else 1.0
        if amount <= 0:
            row = conn.execute("SELECT xp, level FROM users WHERE id=?", (user_id,)).fetchone()
            return (row["xp"] if row else 0), (row["level"] if row else "Beginner 🌱"), 0, round(multiplier, 2)
        actual = max(1, round(amount * multiplier))
        conn.execute("UPDATE users SET xp = xp + ? WHERE id=?", (actual, user_id))
        row = conn.execute("SELECT xp FROM users WHERE id=?", (user_id,)).fetchone()
        xp = row["xp"] if row else 0
        # Progi poziomów dostosowane do nowej ekonomii XP
        lvl = "Beginner 🌱"
        if xp >= 50000: lvl = "Master 👑"
        elif xp >= 20000: lvl = "Expert 💡"
        elif xp >= 5000: lvl = "Advanced 🥇"
        elif xp >= 1000: lvl = "Learner 🥈"
        conn.execute("UPDATE users SET level=? WHERE id=?", (lvl, user_id))
        return xp, lvl, actual, round(multiplier, 2)

# ─── Import ───────────────────────────────────────────────────────────────────
def is_imported():
    with get_conn() as conn:
        row = conn.execute("SELECT value FROM settings WHERE key='imported'").fetchone()
        return row is not None and row["value"] == "1"

def mark_imported():
    with get_conn() as conn:
        conn.execute("INSERT OR REPLACE INTO settings (key,value) VALUES ('imported','1')")

def add_word(word, translation, status, source="coca", user_id=1, example_sentence=None, example_sentence_pl=None, example_sentence_tip=None):
    word = word.strip().lower()
    if not word: return
    conn = get_conn()
    try:
        # Pobierz prawdziwy rank COCA
        rank_row = conn.execute("SELECT frequency_rank FROM coca_words WHERE word=?", (word,)).fetchone()
        freq_rank = rank_row["frequency_rank"] if rank_row else 9999
        conn.execute("BEGIN")
        conn.execute(
            "INSERT OR IGNORE INTO words (word,translation,status,source,user_id,frequency_rank,example_sentence,example_sentence_pl,example_sentence_tip) VALUES (?,?,?,?,?,?,?,?,?)",
            (word, translation, status, source, user_id, freq_rank, example_sentence, example_sentence_pl, example_sentence_tip))
        conn.execute("COMMIT")
    except Exception as e:
        try: conn.execute("ROLLBACK")
        except: pass
        print(f"[add_word ERROR] {word}: {e}")
    finally:
        conn.close()

def save_word_sentence(word_id, sentence, sentence_pl, tip=None, user_id=1):
    """Zapisuje statyczne przykładowe zdanie dla słowa."""
    with get_conn() as conn:
        conn.execute(
            "UPDATE words SET example_sentence=?, example_sentence_pl=?, example_sentence_tip=? WHERE id=? AND user_id=?",
            (sentence, sentence_pl, tip, word_id, user_id)
        )

def load_coca_words(words_list):
    with get_conn() as conn:
        conn.executemany("INSERT OR IGNORE INTO coca_words (word,translation,frequency_rank) VALUES (?,?,?)", words_list)

def load_basic_words(words_list):
    """Ładuje/aktualizuje najważniejsze słowa z INSERT OR REPLACE — zawsze poprawne rangi."""
    with get_conn() as conn:
        conn.executemany("""
            INSERT INTO coca_words (word,translation,frequency_rank) VALUES (?,?,?)
            ON CONFLICT(word) DO UPDATE SET
                frequency_rank=excluded.frequency_rank,
                translation=excluded.translation
        """, words_list)

# ─── Words ────────────────────────────────────────────────────────────────────
PROMO_THRESHOLDS = {
    "NIE_ZNAM": ("TROCHE", 4),
    "TROCHE": ("ZNAM", 6),
}

def _build_promotion_candidate(word_id, word_text, translation, status, streak):
    rule = PROMO_THRESHOLDS.get(status)
    if not rule:
        return None
    target_status, threshold = rule
    if (streak or 0) < threshold:
        return None
    xp_reward = 15 if (status == "NIE_ZNAM" and target_status == "TROCHE") else 30
    return {
        "word_id": word_id,
        "word": word_text,
        "translation": translation or "",
        "from_status": status,
        "to_status": target_status,
        "correct_streak": streak,
        "threshold": threshold,
        "xp_reward": xp_reward,
    }

def update_status(word_id, new_status, user_id=1):
    """Zmień status słowa i przyznaj XP za awans. Zwraca info o XP i milestone."""
    with get_conn() as conn:
        row = conn.execute("SELECT status, word FROM words WHERE id=? AND user_id=?", (word_id, user_id)).fetchone()
        if not row: return {"xp":0, "milestone": None}
        old_status, word_text = row["status"], row["word"]
        if old_status == new_status: return {"xp":0, "milestone": None}
        # Loguj awans
        conn.execute(
            "INSERT INTO word_promotions (user_id,word_id,word_text,from_status,to_status) VALUES (?,?,?,?,?)",
            (user_id, word_id, word_text, old_status, new_status))
        # Ustaw learned_at gdy słowo przechodzi DO ZNAM oraz zresetuj serię awansu
        if new_status == "ZNAM":
            if old_status != "ZNAM":
                conn.execute(
                    "UPDATE words SET status=?,last_reviewed=CURRENT_TIMESTAMP,learned_at=CURRENT_TIMESTAMP,correct_streak=0 WHERE id=? AND user_id=?",
                    (new_status, word_id, user_id))
            else:
                conn.execute("UPDATE words SET status=?,last_reviewed=CURRENT_TIMESTAMP,correct_streak=0 WHERE id=? AND user_id=?",
                             (new_status, word_id, user_id))
        else:
            conn.execute(
                "UPDATE words SET status=?,last_reviewed=CURRENT_TIMESTAMP,learned_at=NULL,correct_streak=0 WHERE id=? AND user_id=?",
                (new_status, word_id, user_id))
    # XP za awans – rzadkie, więc wysoko punktowane
    xp_base = 0
    if   old_status == "NIE_ZNAM" and new_status == "TROCHE": xp_base = 15   # pierwsze rozpoznanie
    elif old_status == "TROCHE"   and new_status == "ZNAM":   xp_base = 30   # pełne opanowanie
    elif old_status == "NIE_ZNAM" and new_status == "ZNAM":   xp_base = 25   # bezpośrednio do ZNAM
    # Degradacje: brak XP (to cofnięcie postępu)
    if xp_base > 0:
        new_xp, lvl, actual, mult = add_xp(user_id, xp_base)
        # Zapisz sesję do tabeli sessions (bilans dzienny) i uaktualnij streak
        with get_conn() as conn:
            conn.execute(
                "INSERT INTO sessions (user_id,exercise_type,words_practiced,correct,duration_sec,xp_earned) VALUES (?,?,?,?,?,?)",
                (user_id, "word_promotion", 1, 1, 0, actual)
            )
        _update_streak(user_id)

        # Uaktualnij postęp misji dziennych (np. "Przenieś 3 słowa do Poznałem")
        quests_done = []
        if new_status == "ZNAM":
            quests_done = update_quest_progress(user_id, "promote_words", 1)

        # Milestone bonusy (jednorazowe) – rosnące z progiem
        learned_count = _get_learned_count(user_id)
        milestone = None
        for m, bonus in [
            (10, 100), (25, 200), (50, 350), (100, 500), (300, 1000), (600, 1500),
            (900, 2000), (1200, 2500), (1500, 3000), (1650, 3250), (1800, 3500),
            (1950, 3750), (2100, 4000), (2250, 4250), (2400, 4500), (2550, 4750),
            (2700, 5000), (2850, 5250), (3000, 6000), (3300, 7000)
        ]:
            if learned_count == m:
                m_xp, m_lvl, m_actual, m_mult = add_xp(user_id, bonus)
                with get_conn() as conn:
                    conn.execute(
                        "INSERT INTO sessions (user_id,exercise_type,words_practiced,correct,duration_sec,xp_earned) VALUES (?,?,?,?,?,?)",
                        (user_id, "milestone_bonus", 0, 0, 0, m_actual)
                    )
                new_xp = m_xp
                milestone = {"count": m, "bonus": m_actual}
                break
        return {"xp": actual, "multiplier": mult, "total_xp": new_xp, "level": lvl, "milestone": milestone, "quests_done": quests_done}
    return {"xp": 0, "milestone": None}

def delete_word(word_id, user_id=1):
    """Usuwa słowo ze wszystkich list i powiązanych tabel (promotions, srs_cards)."""
    with get_conn() as conn:
        conn.execute("BEGIN")
        conn.execute("DELETE FROM words WHERE id=? AND user_id=?", (word_id, user_id))
        conn.execute("DELETE FROM word_promotions WHERE word_id=? AND user_id=?", (word_id, user_id))
        conn.execute("DELETE FROM srs_cards WHERE word_id=? AND user_id=?", (word_id, user_id))
        conn.execute("COMMIT")

def _get_learned_count(user_id):
    with get_conn() as conn:
        row = conn.execute("SELECT COUNT(*) as c FROM words WHERE user_id=? AND learned_at IS NOT NULL", (user_id,)).fetchone()
        return row["c"] if row else 0

def get_classified_count(user_id=1):
    """Łączna liczba sklasyfikowanych słów przez użytkownika."""
    with get_conn() as conn:
        row = conn.execute("SELECT COUNT(*) as c FROM words WHERE user_id=? AND source='coca'", (user_id,)).fetchone()
        return row["c"] if row else 0

def get_words_by_status(status, user_id=1):
    with get_conn() as conn:
        rows = conn.execute("""
            SELECT w.id, w.word,
                   COALESCE(NULLIF(w.translation,''), c.translation, '') AS translation,
                   w.status, w.source, w.user_id,
                   w.added_date, w.last_reviewed, w.review_count, w.correct_count, w.learned_at,
                   w.example_sentence, w.example_sentence_pl, w.example_sentence_tip,
                   COALESCE(c.frequency_rank, w.frequency_rank, 9999) AS frequency_rank
            FROM words w
            LEFT JOIN coca_words c ON c.word = w.word
            WHERE w.status=? AND w.user_id=?
            ORDER BY COALESCE(c.frequency_rank, w.frequency_rank, 9999)
        """, (status, user_id)).fetchall()
        return [dict(r) for r in rows]

def get_learned_words(user_id=1):
    """Słowa faktycznie wyuczone: przeszły do ZNAM z innego statusu (learned_at IS NOT NULL)."""
    with get_conn() as conn:
        rows = conn.execute("""
            SELECT w.id, w.word,
                   COALESCE(NULLIF(w.translation,''), c.translation, '') AS translation,
                   w.status, w.source, w.user_id,
                   w.added_date, w.last_reviewed, w.review_count, w.correct_count, w.learned_at,
                   w.example_sentence, w.example_sentence_pl, w.example_sentence_tip,
                   COALESCE(c.frequency_rank, w.frequency_rank, 9999) AS frequency_rank
            FROM words w
            LEFT JOIN coca_words c ON c.word = w.word
            WHERE w.user_id=? AND w.learned_at IS NOT NULL
            ORDER BY w.learned_at DESC
        """, (user_id,)).fetchall()
        return [dict(r) for r in rows]

def get_promotion_stats(user_id=1):
    """Statystyki awansów słów."""
    with get_conn() as conn:
        # Sumaryczne awanse per typ przejścia
        totals = conn.execute("""
            SELECT from_status, to_status, COUNT(*) as cnt
            FROM word_promotions
            WHERE user_id=?
            GROUP BY from_status, to_status""", (user_id,)).fetchall()
        # Ostatnie 15 awansów
        recent = conn.execute("""
            SELECT word_text, from_status, to_status,
                   DATE(promoted_at) as day, promoted_at
            FROM word_promotions
            WHERE user_id=?
            ORDER BY promoted_at DESC
            LIMIT 15""", (user_id,)).fetchall()
        # Awanse per dzień (ostatnie 14 dni)
        daily = conn.execute("""
            SELECT DATE(promoted_at) as day, COUNT(*) as cnt
            FROM word_promotions
            WHERE user_id=?
              AND DATE(promoted_at) >= DATE('now','-14 days')
            GROUP BY DATE(promoted_at)
            ORDER BY day""", (user_id,)).fetchall()
        return {
            "totals": [dict(r) for r in totals],
            "recent": [dict(r) for r in recent],
            "daily": [dict(r) for r in daily]
        }

def get_all_words(user_id=1, status=None):
    _cols = """
        w.id, w.word,
        COALESCE(NULLIF(w.translation,''), c.translation, '') AS translation,
        w.status, w.source, w.user_id,
        w.added_date, w.last_reviewed, w.review_count, w.correct_count, w.learned_at,
        w.example_sentence, w.example_sentence_pl, w.example_sentence_tip,
        COALESCE(c.frequency_rank, w.frequency_rank, 9999) AS frequency_rank
    """
    with get_conn() as conn:
        if status:
            rows = conn.execute(f"""
                SELECT {_cols}
                FROM words w
                LEFT JOIN coca_words c ON c.word = w.word
                WHERE w.user_id=? AND w.status=?
                ORDER BY COALESCE(c.frequency_rank, w.frequency_rank, 9999)
            """, (user_id, status)).fetchall()
        else:
            rows = conn.execute(f"""
                SELECT {_cols}
                FROM words w
                LEFT JOIN coca_words c ON c.word = w.word
                WHERE w.user_id=?
                ORDER BY COALESCE(c.frequency_rank, w.frequency_rank, 9999)
            """, (user_id,)).fetchall()
        return [dict(r) for r in rows]

def backfill_word_ranks(user_id=None):
    """Uzupełnia frequency_rank dla słów które go nie mają (backfill z coca_words)."""
    with get_conn() as conn:
        if user_id:
            conn.execute("""
                UPDATE words SET frequency_rank = (
                    SELECT c.frequency_rank FROM coca_words c WHERE c.word = words.word
                ) WHERE user_id=? AND (frequency_rank IS NULL OR frequency_rank = 9999)
                  AND EXISTS (SELECT 1 FROM coca_words c WHERE c.word = words.word)
            """, (user_id,))
        else:
            conn.execute("""
                UPDATE words SET frequency_rank = (
                    SELECT c.frequency_rank FROM coca_words c WHERE c.word = words.word
                ) WHERE (frequency_rank IS NULL OR frequency_rank = 9999)
                  AND EXISTS (SELECT 1 FROM coca_words c WHERE c.word = words.word)
            """)
        return conn.execute("SELECT changes()").fetchone()[0]

def get_stats(user_id=1):
    from datetime import date
    today = date.today().isoformat()
    with get_conn() as conn:
        znam  = conn.execute("SELECT COUNT(*) as c FROM words WHERE status='ZNAM' AND user_id=?", (user_id,)).fetchone()["c"]
        troche= conn.execute("SELECT COUNT(*) as c FROM words WHERE status='TROCHE' AND user_id=?", (user_id,)).fetchone()["c"]
        nie   = conn.execute("SELECT COUNT(*) as c FROM words WHERE status='NIE_ZNAM' AND user_id=?", (user_id,)).fetchone()["c"]
        coca_t= conn.execute("SELECT COUNT(*) as c FROM coca_words").fetchone()["c"]
        coca_c= conn.execute("SELECT COUNT(*) as c FROM coca_words WHERE word IN (SELECT word FROM words WHERE user_id=?)", (user_id,)).fetchone()["c"]
        usr   = conn.execute("SELECT xp, level FROM users WHERE id=?", (user_id,)).fetchone()
        # Dzisiejsza aktywność (liczba sklasyfikowanych słów dzisiaj)
        try:
            today_cls = conn.execute(
                "SELECT COUNT(*) as c FROM user_history WHERE user_id=? AND date(timestamp)=?",
                (user_id, today)).fetchone()["c"]
        except Exception:
            today_cls = 0
        return {"znam":znam,"troche":troche,"nie_znam":nie,"total_classified":znam+troche+nie,
                "coca_total":coca_t,"coca_classified":coca_c,
                "xp": usr["xp"] if usr else 0, "level": usr["level"] if usr else "Beginner",
                "today_classified": today_cls}

def get_next_coca_batch(n=15, user_id=1):
    with get_conn() as conn:
        rows = conn.execute("""
            SELECT c.id,c.word,c.translation,c.frequency_rank FROM coca_words c
            WHERE c.word NOT IN (SELECT word FROM words WHERE user_id=?)
              AND c.word NOT IN (SELECT word FROM skipped_coca_words WHERE user_id=?)
            ORDER BY c.frequency_rank LIMIT ?""", (user_id, user_id, n)).fetchall()
        return [dict(r) for r in rows]

def skip_coca_word(word, user_id=1):
    """Pomiń słowo COCA — nie będzie się pojawiać w 'Nowe słowa'."""
    with get_conn() as conn:
        conn.execute("INSERT OR IGNORE INTO skipped_coca_words (user_id, word) VALUES (?,?)", (user_id, word))

def get_skipped_words(user_id=1):
    """Lista pominiętych słów COCA."""
    with get_conn() as conn:
        rows = conn.execute("SELECT word, skipped_at FROM skipped_coca_words WHERE user_id=? ORDER BY skipped_at DESC",
                            (user_id,)).fetchall()
        return [dict(r) for r in rows]

def unskip_coca_word(word, user_id=1):
    """Przywróć pominięte słowo do listy nowych."""
    with get_conn() as conn:
        conn.execute("DELETE FROM skipped_coca_words WHERE user_id=? AND word=?", (user_id, word))

def get_words_for_review(statuses=("NIE_ZNAM","TROCHE"), limit=20, user_id=1, update_reviewed=True):
    """
    Pobiera słowa do ćwiczeń.
    Gwarantuje zróżnicowanie (brak zapętlania tych samych słów w kolejnych sesjach):
    1. Pobiera całą pulę pasujących słów z NIE_ZNAM i TROCHE.
    2. Jeśli pula jest zbyt mała, dołącza dodatkowe słowa ZNAM dla urozmaicenia.
    3. Priorytetyzuje słowa najmniej niedawno ćwiczone (last_reviewed), zachowując silny komponent losowy.
    4. Opcjonalnie aktualizuje last_reviewed = CURRENT_TIMESTAMP dla wybranych słów.
    """
    _cols = """
        w.id, w.word,
        COALESCE(NULLIF(w.translation,''), c.translation, '') AS translation,
        w.status, w.source, w.user_id,
        w.added_date, w.last_reviewed, w.review_count, w.correct_count, w.learned_at,
        w.example_sentence, w.example_sentence_pl, w.example_sentence_tip,
        COALESCE(c.frequency_rank, w.frequency_rank, 9999) AS frequency_rank
    """
    ph = ",".join("?" * len(statuses))
    with get_conn() as conn:
        rows = conn.execute(
            f"""SELECT {_cols}
                FROM words w
                LEFT JOIN coca_words c ON c.word = w.word
                WHERE w.status IN ({ph}) AND COALESCE(NULLIF(w.translation,''), c.translation, '') != '' AND w.user_id=?
                ORDER BY RANDOM()""",
            (*statuses, user_id)).fetchall()
        pool = [dict(r) for r in rows]

        if len(pool) < limit + 10:
            needed = (limit + 10) - len(pool)
            extra = conn.execute(
                f"""SELECT {_cols}
                    FROM words w
                    LEFT JOIN coca_words c ON c.word = w.word
                    WHERE w.status = 'ZNAM' AND COALESCE(NULLIF(w.translation,''), c.translation, '') != '' AND w.user_id=?
                    ORDER BY RANDOM() LIMIT ?""",
                (user_id, needed)).fetchall()
            pool.extend([dict(r) for r in extra])

        if not pool:
            return []

        random.shuffle(pool)

        def score(w):
            lr = w.get("last_reviewed")
            rand_val = random.random() * 0.75
            if not lr:
                return rand_val
            try:
                dt = datetime.fromisoformat(str(lr).replace(" ", "T"))
                hours_old = (datetime.now() - dt).total_seconds() / 3600.0
                return (1.0 / (hours_old + 1.0)) + rand_val
            except Exception:
                return rand_val

        pool.sort(key=score)
        selected = pool[:limit]

        if update_reviewed and selected:
            word_ids = [w["id"] for w in selected if w.get("id")]
            if word_ids:
                ph_ids = ",".join("?" * len(word_ids))
                conn.execute(
                    f"UPDATE words SET last_reviewed = CURRENT_TIMESTAMP WHERE id IN ({ph_ids})",
                    word_ids
                )

        return selected

def search_words(query, user_id=1, status=None):
    q = f"%{query}%"
    with get_conn() as conn:
        if status:
            rows = conn.execute(
                "SELECT * FROM words WHERE (word LIKE ? OR translation LIKE ?) AND user_id=? AND status=? ORDER BY word LIMIT 50",
                (q, q, user_id, status)).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM words WHERE (word LIKE ? OR translation LIKE ?) AND user_id=? ORDER BY word LIMIT 50",
                (q, q, user_id)).fetchall()
        return [dict(r) for r in rows]

def _apply_word_review(conn, word_id, user_id, correct):
    row = conn.execute("SELECT * FROM words WHERE id=? AND user_id=?", (word_id, user_id)).fetchone()
    if not row:
        return {"ok": False, "promotion_candidate": None}
    rc = (row["review_count"] or 0) + 1
    cc = (row["correct_count"] or 0) + (1 if correct else 0)
    prev_streak = row["correct_streak"] if "correct_streak" in row.keys() and row["correct_streak"] else 0
    new_streak = (prev_streak + 1) if correct else 0
    conn.execute(
        "UPDATE words SET review_count=?,correct_count=?,correct_streak=?,last_reviewed=CURRENT_TIMESTAMP WHERE id=? AND user_id=?",
        (rc, cc, new_streak, word_id, user_id)
    )
    tr = row["translation"] or ""
    if not tr:
        coca = conn.execute("SELECT translation FROM coca_words WHERE word=?", (row["word"],)).fetchone()
        if coca:
            tr = coca["translation"] or ""
    candidate = _build_promotion_candidate(row["id"], row["word"], tr, row["status"], new_streak) if correct else None
    return {"ok": True, "correct_streak": new_streak, "promotion_candidate": candidate}

def update_review_result(word_id, correct, user_id=1):
    with get_conn() as conn:
        return _apply_word_review(conn, word_id, user_id, bool(correct))

def get_promotion_suggestions(user_id=1, limit=20):
    """Zwraca słowa kwalifikujące się do sugerowanego awansu (bez automatycznej zmiany statusu)."""
    t_nie = PROMO_THRESHOLDS["NIE_ZNAM"][1]
    t_tro = PROMO_THRESHOLDS["TROCHE"][1]
    with get_conn() as conn:
        rows = conn.execute("""
            SELECT w.id, w.word, COALESCE(NULLIF(w.translation,''), c.translation, '') as translation,
                   w.status, COALESCE(w.correct_streak, 0) as correct_streak
            FROM words w
            LEFT JOIN coca_words c ON c.word = w.word
            WHERE w.user_id=?
              AND ((w.status='NIE_ZNAM' AND COALESCE(w.correct_streak, 0) >= ?)
                OR (w.status='TROCHE' AND COALESCE(w.correct_streak, 0) >= ?))
            ORDER BY w.correct_streak DESC, w.last_reviewed DESC
            LIMIT ?
        """, (user_id, t_nie, t_tro, limit)).fetchall()
        out = []
        for r in rows:
            cand = _build_promotion_candidate(r["id"], r["word"], r["translation"], r["status"], r["correct_streak"])
            if cand:
                out.append(cand)
        return out

def snooze_promotion(word_id, user_id=1):
    """Resetuje licznik bezbłędnych odpowiedzi, zostawiając słowo na obecnej liście."""
    with get_conn() as conn:
        conn.execute("UPDATE words SET correct_streak=0 WHERE id=? AND user_id=?", (word_id, user_id))
    return {"ok": True}

# ─── Sessions & Streak ────────────────────────────────────────────────────────
def add_session(exercise_type, words_practiced, correct, duration_sec, xp_earned, user_id=1, skip_xp=False):
    with get_conn() as conn:
        conn.execute("INSERT INTO sessions (user_id,exercise_type,words_practiced,correct,duration_sec,xp_earned) VALUES (?,?,?,?,?,?)",
                     (user_id, exercise_type, words_practiced, correct, duration_sec, xp_earned))
    _update_streak(user_id)
    if skip_xp or xp_earned <= 0:
        u = get_user_by_id(user_id)
        return (u["xp"] if u else 0), (u["level"] if u else "Beginner 🌱"), (xp_earned if skip_xp else 0), 1.0
    return add_xp(user_id, xp_earned)

def _update_streak(user_id):
    today = date.today().isoformat()
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    two_days_ago = (date.today() - timedelta(days=2)).isoformat()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM streak WHERE user_id=?", (user_id,)).fetchone()
        if not row:
            conn.execute("INSERT INTO streak (user_id,last_activity,current_streak,longest_streak) VALUES (?,?,1,1)", (user_id,today))
            return
        last, cur, longest = row["last_activity"], row["current_streak"], row["longest_streak"]
        if last == today: return
        if last == yesterday:
            cur = cur + 1
        elif last == two_days_ago:
            # Jeśli gracz ma Zamrożenie Serii, ocal serię i zużyj 1 sztukę
            inv = conn.execute("SELECT streak_freezes FROM user_inventory WHERE user_id=?", (user_id,)).fetchone()
            if inv and (inv["streak_freezes"] or 0) > 0:
                conn.execute("UPDATE user_inventory SET streak_freezes = streak_freezes - 1 WHERE user_id=?", (user_id,))
                cur = cur + 1
            else:
                cur = 1
        else:
            cur = 1
        longest = max(longest, cur)
        conn.execute("UPDATE streak SET last_activity=?,current_streak=?,longest_streak=? WHERE user_id=?", (today,cur,longest,user_id))

def get_streak(user_id=1):
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM streak WHERE user_id=?", (user_id,)).fetchone()
        return dict(row) if row else {"current_streak":0,"longest_streak":0}

def get_word_by_id(word_id, user_id=1):
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM words WHERE id=? AND user_id=?", (word_id, user_id)).fetchone()
        return dict(row) if row else None

# ─── Extended Stats ───────────────────────────────────────────────────────────
def get_words_to_review(user_id=1, limit=20):
    """Słowa wymagające powtórki: review_count>=2 i accuracy<60%"""
    with get_conn() as conn:
        rows = conn.execute("""
            SELECT id, word, translation, status, review_count, correct_count,
                   ROUND(CAST(correct_count AS FLOAT)/review_count*100) as accuracy
            FROM words
            WHERE user_id=? AND review_count>=2 AND CAST(correct_count AS FLOAT)/review_count < 0.6
            ORDER BY CAST(correct_count AS FLOAT)/review_count ASC, review_count DESC
            LIMIT ?""", (user_id, limit)).fetchall()
        return [dict(r) for r in rows]

def get_hardest_words(user_id=1, limit=10):
    """Najtrudniejsze słowa (najniższy % poprawności, min 1 próba)"""
    with get_conn() as conn:
        rows = conn.execute("""
            SELECT id, word, translation, status, review_count, correct_count,
                   ROUND(CAST(correct_count AS FLOAT)/review_count*100) as accuracy
            FROM words
            WHERE user_id=? AND review_count>=1
            ORDER BY CAST(correct_count AS FLOAT)/review_count ASC, review_count DESC
            LIMIT ?""", (user_id, limit)).fetchall()
        return [dict(r) for r in rows]

def get_accuracy_history(user_id=1, days=14):
    """Historia dokładności z ostatnich N dni"""
    with get_conn() as conn:
        rows = conn.execute("""
            SELECT DATE(session_date) as day,
                   SUM(words_practiced) as total,
                   SUM(correct) as correct,
                   SUM(xp_earned) as xp,
                   COUNT(*) as sessions
            FROM sessions
            WHERE user_id=?
              AND DATE(session_date) >= DATE('now', '-' || ? || ' days')
            GROUP BY DATE(session_date)
            ORDER BY day""", (user_id, days)).fetchall()
        return [dict(r) for r in rows]

def get_exercise_accuracy(user_id=1):
    """Dokładność per typ ćwiczenia"""
    with get_conn() as conn:
        rows = conn.execute("""
            SELECT exercise_type,
                   COUNT(*) as sessions,
                   SUM(words_practiced) as total_words,
                   SUM(correct) as total_correct,
                   CASE
                     WHEN exercise_type IN ('debate_it', 'dialogue', 'sentence_translation')
                       OR SUM(correct) > SUM(words_practiced)
                       THEN MIN(100, ROUND(CAST(SUM(correct) AS FLOAT)/NULLIF(SUM(words_practiced),0)))
                     ELSE MIN(100, ROUND(CAST(SUM(correct) AS FLOAT)/NULLIF(SUM(words_practiced),0)*100))
                   END as accuracy
            FROM sessions
            WHERE user_id=? AND exercise_type NOT IN ('quest_reward', 'weekly_challenge_reward')
            GROUP BY exercise_type""", (user_id,)).fetchall()
        return [dict(r) for r in rows]

def get_vocabulary_chart(user_id=1):
    """Wykres znajomości słownika wg tierów COCA (TOP 100 / 500 / 1000 / 2000 / 3000)."""
    tiers = [
        ("top100",  1,    100),
        ("top500",  101,  500),
        ("top1000", 501,  1000),
        ("top2000", 1001, 2000),
        ("top3000", 2001, 3000),
    ]
    result = []
    with get_conn() as conn:
        for label, lo, hi in tiers:
            total = conn.execute(
                "SELECT COUNT(*) as c FROM coca_words WHERE frequency_rank BETWEEN ? AND ?",
                (lo, hi)
            ).fetchone()["c"]
            counts = conn.execute("""
                SELECT w.status, COUNT(*) as c
                FROM words w
                JOIN coca_words c ON c.word = w.word
                WHERE w.user_id=? AND c.frequency_rank BETWEEN ? AND ?
                GROUP BY w.status
            """, (user_id, lo, hi)).fetchall()
            by_status = {r["status"]: r["c"] for r in counts}
            result.append({
                "label": label,
                "range": f"#{lo}–#{hi}",
                "total": total,
                "znam":     by_status.get("ZNAM", 0),
                "troche":   by_status.get("TROCHE", 0),
                "nie_znam": by_status.get("NIE_ZNAM", 0),
            })
    return result

_FUN_FACTS = [
    "To jedno z najczesciej uzywanych slow w amerykanskim angielskim!",
    "Uslyszysz je w prawie kazdej angielskiej rozmowie.",
    "Znajomosc tego slowa znacznie ulatwia rozumienie filmow i seriali.",
    "To slowo pojawia sie srednio kilkaset razy na kazde 100 000 slow tekstu.",
    "Opanuj to slowo - uzywa go kazdy rodzimy mowca angielskiego!",
    "W top 1000 slow COCA - fundament anglojezycznej komunikacji.",
    "Bez tego slowa trudno wyrazic wiele codziennych mysli po angielsku.",
    "Znajomosc 1000 takich slow = rozumiesz 85% codziennych rozmow.",
]

def get_word_of_day():
    """Zwraca Slowo Dnia - cachowane per data. Bez Gemini API."""
    import hashlib
    from datetime import date
    today = date.today().isoformat()
    with get_conn() as conn:
        cached = conn.execute(
            "SELECT * FROM word_of_day WHERE wod_date=?", (today,)
        ).fetchone()
        if cached:
            return dict(cached)
        # Wylonij slowo na podstawie daty (deterministycznie)
        words = conn.execute(
            "SELECT word, translation, frequency_rank FROM coca_words "
            "WHERE frequency_rank BETWEEN 200 AND 1500 ORDER BY frequency_rank"
        ).fetchall()
        if not words:
            return None
        # Seed z daty - zawsze to samo slowo dla danego dnia
        seed = int(hashlib.md5(today.encode()).hexdigest(), 16)
        w = words[seed % len(words)]
        fact = _FUN_FACTS[seed % len(_FUN_FACTS)]
        conn.execute(
            "INSERT OR IGNORE INTO word_of_day (wod_date, word, translation, rank, fun_fact) VALUES (?,?,?,?,?)",
            (today, w["word"], w["translation"], w["frequency_rank"], fact)
        )
        return {
            "wod_date": today, "word": w["word"],
            "translation": w["translation"], "rank": w["frequency_rank"],
            "fun_fact": fact
        }


# ─── DAILY QUESTS ─────────────────────────────────────────────────────────────
import hashlib as _hashlib
from datetime import date as _date

_QUEST_POOL = [] # Legacy pool, quests generated inline below

def _get_daily_quests_def(today_str):
    """Zwraca 3 definicje misji na dany dzien (deterministycznie z daty)."""
    seed = int(_hashlib.md5(today_str.encode()).hexdigest(), 16)
    chosen = []
    
    # Quest 1: Classify (20, 50, or 100 words)
    classify_targets = [20, 50, 100]
    classify_xps = [50, 100, 180]
    c_idx = seed % len(classify_targets)
    chosen.append({
        "type": "classify",
        "desc": f"Sklasyfikuj {classify_targets[c_idx]} nowych slow",
        "target": classify_targets[c_idx],
        "xp": classify_xps[c_idx],
        "icon": "🔍"
    })
    
    # Quest 2: Session (exactly 2 exercises)
    chosen.append({
        "type": "session",
        "desc": "Ukoncz 2 cwiczenia",
        "target": 2,
        "xp": 70,
        "icon": "🏋️"
    })
    
    # Quests 3, 4, 5: Rotating quests from other activities
    pool = [
        {"type": "speed_round",     "desc": "Ukoncz Speed Round",       "target": 1, "xp": 60, "icon": "⚡"},
        {"type": "srs",             "desc": "Ukoncz powtorke SRS",      "target": 1, "xp": 60, "icon": "🧠"},
        {"type": "match_pairs",     "desc": "Ukoncz Dopasuj pary",      "target": 1, "xp": 50, "icon": "🔗"},
        {"type": "fill_blank",      "desc": "Ukoncz Test pisowni",      "target": 1, "xp": 60, "icon": "✍️"},
        {"type": "super_quiz",      "desc": "Ukoncz Super-Quiz",        "target": 1, "xp": 75, "icon": "🏆"},
        {"type": "quick_challenge", "desc": "Ukoncz Szybkie Wyzwanie",  "target": 1, "xp": 60, "icon": "⏱️"},
        {"type": "daily_fact",      "desc": "Ukoncz Ciekawostke Dnia",  "target": 1, "xp": 70, "icon": "🧪"},
        {"type": "rpg_adventure",   "desc": "Ukoncz Przygode RPG z AI", "target": 1, "xp": 85, "icon": "⚔️"},
        {"type": "dialogue",        "desc": "Ukoncz Symulator Dialogu", "target": 1, "xp": 85, "icon": "💬"},
        {"type": "sentence_builder","desc": "Ukoncz Budowanie zdan",    "target": 1, "xp": 60, "icon": "🔤"},
        {"type": "hands_free",      "desc": "Ukoncz Audionauke",        "target": 1, "xp": 50, "icon": "🎧"},
        {"type": "promote_words",   "desc": "Przenies 3 slowa do Poznalem", "target": 3, "xp": 100, "icon": "🎓"},
    ]
    
    chosen_indices = []
    temp_seed = seed
    while len(chosen_indices) < 3:
        idx = temp_seed % len(pool)
        if idx not in chosen_indices:
            chosen_indices.append(idx)
        temp_seed = temp_seed >> 4
        if temp_seed == 0:
            temp_seed = seed + len(chosen_indices)
            
    for idx in chosen_indices:
        q = pool[idx]
        chosen.append({
            "type": q["type"],
            "desc": q["desc"],
            "target": q["target"],
            "xp": q["xp"],
            "icon": q["icon"]
        })
    return chosen

def _ensure_quests_table(conn):
    conn.execute("""CREATE TABLE IF NOT EXISTS daily_quests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER, quest_date TEXT,
        quest_type TEXT, description TEXT, icon TEXT,
        target INTEGER, progress INTEGER DEFAULT 0,
        completed INTEGER DEFAULT 0, xp_reward INTEGER
    )""")
    # Migracja dla starszych wersji bazy
    if not _col_exists(conn, "daily_quests", "icon"):
        conn.execute("ALTER TABLE daily_quests ADD COLUMN icon TEXT DEFAULT '🎯'")
    if not _col_exists(conn, "daily_quests", "xp_reward"):
        conn.execute("ALTER TABLE daily_quests ADD COLUMN xp_reward INTEGER DEFAULT 50")


def get_daily_quests(user_id=1):
    """Zwraca misje na dzis. Tworzy jesli nie istnieja."""
    today = _date.today().isoformat()
    with get_conn() as conn:
        _ensure_quests_table(conn)
        rows = conn.execute(
            "SELECT * FROM daily_quests WHERE user_id=? AND quest_date=? ORDER BY id",
            (user_id, today)
        ).fetchall()
        if rows and len(rows) < 5:
            conn.execute("DELETE FROM daily_quests WHERE user_id=? AND quest_date=?", (user_id, today))
            rows = []
        if not rows:
            defs = _get_daily_quests_def(today)
            for d in defs:
                conn.execute(
                    "INSERT INTO daily_quests (user_id,quest_date,quest_type,description,icon,target,progress,completed,xp_reward) VALUES (?,?,?,?,?,?,0,0,?)",
                    (user_id, today, d["type"], d["desc"], d["icon"], d["target"], d["xp"])
                )
            rows = conn.execute(
                "SELECT * FROM daily_quests WHERE user_id=? AND quest_date=? ORDER BY id",
                (user_id, today)
            ).fetchall()
        
        # Sync speed_round points quests with today's actual session scores
        for r in rows:
            if r["quest_type"] == "speed_round" and r["target"] > 1:
                pts_row = conn.execute(
                    "SELECT SUM(correct) as pts FROM sessions WHERE user_id=? AND exercise_type='speed_round' AND DATE(session_date)=?",
                    (user_id, today)
                ).fetchone()
                total_pts = (pts_row["pts"] or 0) if pts_row else 0
                if total_pts > 0:
                    new_prog = min(total_pts, r["target"])
                    newly_done = 1 if new_prog >= r["target"] else 0
                    if new_prog != r["progress"] or (newly_done and not r["completed"]):
                        conn.execute(
                            "UPDATE daily_quests SET progress=?, completed=? WHERE id=?",
                            (new_prog, newly_done if newly_done else r["completed"], r["id"])
                        )
        
        rows = conn.execute(
            "SELECT * FROM daily_quests WHERE user_id=? AND quest_date=? ORDER BY id",
            (user_id, today)
        ).fetchall()
        return [dict(r) for r in rows]

def update_quest_progress(user_id, quest_type, amount=1):
    """Aktualizuje postep misji. Zwraca liste nowo ukonczonych misji [{desc, xp, icon}]."""
    today = _date.today().isoformat()
    completed_now = []
    rewards_to_process = []
    with get_conn() as conn:
        _ensure_quests_table(conn)
        rows = conn.execute(
            "SELECT * FROM daily_quests WHERE user_id=? AND quest_date=? AND quest_type=? AND completed=0",
            (user_id, today, quest_type)
        ).fetchall()
        for row in rows:
            new_progress = min(row["progress"] + amount, row["target"])
            newly_done = new_progress >= row["target"]
            conn.execute(
                "UPDATE daily_quests SET progress=?, completed=? WHERE id=?",
                (new_progress, 1 if newly_done else 0, row["id"])
            )
            if newly_done:
                completed_now.append({"desc": row["description"], "xp": row["xp_reward"], "icon": row["icon"]})
                rewards_to_process.append(row["xp_reward"])

    for xp_rew in rewards_to_process:
        q_xp, q_lvl, q_actual, q_mult = add_xp(user_id, xp_rew)
        with get_conn() as conn:
            conn.execute(
                "INSERT INTO sessions (user_id,exercise_type,words_practiced,correct,duration_sec,xp_earned) VALUES (?,?,?,?,?,?)",
                (user_id, "quest_reward", 0, 0, 0, q_actual)
            )

    return completed_now


# ─── WEEKLY CHALLENGES ────────────────────────────────────────────────────────

def _get_week_key():
    """Zwraca klucz bieżącego tygodnia wg ISO (np. '2026-W35')."""
    today = date.today()
    iso = today.isocalendar()
    return f"{iso[0]}-W{str(iso[1]).zfill(2)}"

def _days_until_monday():
    """Ile dni pozostało do końca tygodnia (do niedzieli włącznie)."""
    wd = date.today().weekday()  # 0=Mon, 6=Sun
    return 6 - wd

def _ensure_weekly_table(conn):
    conn.execute("""CREATE TABLE IF NOT EXISTS weekly_challenges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        week_key TEXT NOT NULL,
        quest_type TEXT NOT NULL,
        description TEXT,
        icon TEXT DEFAULT '🏅',
        target INTEGER NOT NULL,
        progress INTEGER DEFAULT 0,
        completed INTEGER DEFAULT 0,
        xp_reward INTEGER DEFAULT 0
    )""")

def get_weekly_challenges(user_id=1):
    """Zwraca wyzwania tygodniowe. Tworzy jeśli nie istnieją dla tego tygodnia."""
    week_key = _get_week_key()
    default_challenges = [
        {"quest_type": "classify_weekly", "description": "Sklasyfikuj 60 nowych słów w tym tygodniu",
         "icon": "🔍", "target": 60,  "xp_reward": 250},
        {"quest_type": "session_weekly",  "description": "Ukończ 10 dowolnych ćwiczeń w tym tygodniu",
         "icon": "🏋️", "target": 10,  "xp_reward": 300},
        {"quest_type": "xp_weekly",       "description": "Zdobądź 600 XP w tym tygodniu",
         "icon": "⭐", "target": 600, "xp_reward": 450},
    ]
    with get_conn() as conn:
        _ensure_weekly_table(conn)
        rows = conn.execute(
            "SELECT * FROM weekly_challenges WHERE user_id=? AND week_key=? ORDER BY id",
            (user_id, week_key)
        ).fetchall()
        if not rows:
            for c in default_challenges:
                conn.execute(
                    "INSERT INTO weekly_challenges (user_id,week_key,quest_type,description,icon,target,progress,completed,xp_reward) VALUES (?,?,?,?,?,?,0,0,?)",
                    (user_id, week_key, c["quest_type"], c["description"], c["icon"], c["target"], c["xp_reward"])
                )
            rows = conn.execute(
                "SELECT * FROM weekly_challenges WHERE user_id=? AND week_key=? ORDER BY id",
                (user_id, week_key)
            ).fetchall()
        return {
            "week_key": week_key,
            "days_left": _days_until_monday(),
            "challenges": [dict(r) for r in rows]
        }

def update_weekly_challenge_progress(user_id, quest_type, amount=1):
    """Aktualizuje postęp wyzwania tygodniowego. Zwraca listę nowo ukończonych."""
    week_key = _get_week_key()
    completed_now = []
    rewards_to_process = []
    with get_conn() as conn:
        _ensure_weekly_table(conn)
        rows = conn.execute(
            "SELECT * FROM weekly_challenges WHERE user_id=? AND week_key=? AND quest_type=? AND completed=0",
            (user_id, week_key, quest_type)
        ).fetchall()
        for row in rows:
            new_progress = min(row["progress"] + amount, row["target"])
            newly_done = new_progress >= row["target"]
            conn.execute(
                "UPDATE weekly_challenges SET progress=?, completed=? WHERE id=?",
                (new_progress, 1 if newly_done else 0, row["id"])
            )
            if newly_done:
                completed_now.append({"desc": row["description"], "xp": row["xp_reward"], "icon": row["icon"]})
                rewards_to_process.append(row["xp_reward"])

    for xp_rew in rewards_to_process:
        new_total_xp, new_lvl, actual_reward, mult = add_xp(user_id, xp_rew)
        with get_conn() as conn:
            conn.execute(
                "INSERT INTO sessions (user_id,exercise_type,words_practiced,correct,duration_sec,xp_earned) VALUES (?,?,?,?,?,?)",
                (user_id, "weekly_challenge_reward", 0, 0, 0, actual_reward)
            )

    return completed_now


# ─── ACHIEVEMENTS / BADGES ────────────────────────────────────────────────────
_ALL_BADGES = [
    ("first_step",       "🎉", "Pierwszy krok",       "Sklasyfikuj pierwsze słowo"),
    ("classified_50",    "📚", "Pięćdziesiątka",     "50 słów sklasyfikowanych"),
    ("classified_200",   "📖", "Bibliofil",          "200 słów sklasyfikowanych"),
    ("classified_500",   "🎓", "Słownikarz",         "500 słów sklasyfikowanych"),
    ("learned_10",       "⭐", "Pierwsze kroki",     "10 słów w kategorii Znam"),
    ("learned_100",      "🏅", "Setka",              "100 słów w kategorii Znam"),
    ("learned_300",      "🥉", "Komunikator",        "300 słów w kategorii Znam"),
    ("learned_600",      "🥈", "Operator",           "600 słów w kategorii Znam"),
    ("learned_900",      "🥇", "Lokalny Bywalec",    "900 słów w kategorii Znam"),
    ("learned_1200",     "🎖️", "Autonomiczny",      "1200 słów w kategorii Znam"),
    ("learned_1500",     "🌐", "Konsument Mediów",   "1500 słów w kategorii Znam"),
    ("learned_1650",     "🔍", "Analityk Kontekstu", "1650 słów w kategorii Znam"),
    ("learned_1800",     "📺", "Obywatel Świata",    "1800 słów w kategorii Znam"),
    ("learned_1950",     "🎯", "Strateg Językowy",   "1950 słów w kategorii Znam"),
    ("learned_2100",     "💼", "Biznesmen",          "2100 słów w kategorii Znam"),
    ("learned_2250",     "📑", "Ekspert Contentu",   "2250 słów w kategorii Znam"),
    ("learned_2400",     "✍️", "Krytyk Tekstu",     "2400 słów w kategorii Znam"),
    ("learned_2550",     "📚", "Pożeracz Książek",   "2550 słów w kategorii Znam"),
    ("learned_2700",     "🗣️", "Retor & Dyskutant",  "2700 słów w kategorii Znam"),
    ("learned_2850",     "✨", "Słowotwórca",        "2850 słów w kategorii Znam"),
    ("learned_3000",     "👑", "Elita COCA",         "3000 słów w kategorii Znam"),
    ("top100_complete",  "👑", "TOP 100",            "Znasz wszystkie słowa z TOP 100 COCA"),
    ("streak_3",         "🔥", "Seria 3 dni",        "3 dni nauki z rzędu"),
    ("streak_7",         "🔥🔥", "Tygodnik",         "7 dni nauki z rzędu"),
    ("streak_30",        "💎", "Miesiąc nauki",      "30 dni nauki z rzędu"),
    ("early_bird",       "🌅", "Ranny ptaszek",      "Nauka przed godz. 8:00"),
    ("night_owl",        "🌙", "Nocna sowa",         "Nauka po godz. 23:00"),
    ("perfect_session",  "🎯", "Perfekcja",          "100% poprawnych w sesji (min 5 słów)"),
    ("speed_ace",        "⚡", "Błyskawica",         "20+ poprawnych w Speed Round"),
]

def _ensure_achievements_table(conn):
    conn.execute("""CREATE TABLE IF NOT EXISTS achievements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER, badge_id TEXT,
        earned_at TEXT DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, badge_id)
    )""")

def check_and_award_badges(user_id=1, session_correct=None, session_words=None, session_type=None):
    """Sprawdza warunki odznak i przyznaje nowe. Zwraca liste nowo zdobytych."""
    from datetime import datetime
    hour = datetime.now().hour
    earned_new = []
    with get_conn() as conn:
        _ensure_achievements_table(conn)
        classified = conn.execute("SELECT COUNT(*) as c FROM words WHERE user_id=?", (user_id,)).fetchone()["c"]
        znam = conn.execute("SELECT COUNT(*) as c FROM words WHERE user_id=? AND status='ZNAM'", (user_id,)).fetchone()["c"]
        streak_row = conn.execute("SELECT current_streak FROM streak WHERE user_id=?", (user_id,)).fetchone()
        streak_val = streak_row["current_streak"] if streak_row else 0
        top100_total = conn.execute("SELECT COUNT(*) as c FROM coca_words WHERE frequency_rank<=100").fetchone()["c"]
        top100_known = conn.execute("""
            SELECT COUNT(*) as c FROM words w
            JOIN coca_words c ON c.word=w.word
            WHERE w.user_id=? AND w.status='ZNAM' AND c.frequency_rank<=100
        """, (user_id,)).fetchone()["c"]
        perfect = (session_correct is not None and session_words is not None
                   and session_words >= 5 and session_correct == session_words)
        speed_ace = (session_type == "speed_round" and session_correct is not None and session_correct >= 20)
        conditions = {
            "first_step":      classified >= 1,
            "classified_50":   classified >= 50,
            "classified_200":  classified >= 200,
            "classified_500":  classified >= 500,
            "learned_10":      znam >= 10,
            "learned_100":     znam >= 100,
            "learned_300":     znam >= 300,
            "learned_600":     znam >= 600,
            "learned_900":     znam >= 900,
            "learned_1200":    znam >= 1200,
            "learned_1500":    znam >= 1500,
            "learned_1650":    znam >= 1650,
            "learned_1800":    znam >= 1800,
            "learned_1950":    znam >= 1950,
            "learned_2100":    znam >= 2100,
            "learned_2250":    znam >= 2250,
            "learned_2400":    znam >= 2400,
            "learned_2550":    znam >= 2550,
            "learned_2700":    znam >= 2700,
            "learned_2850":    znam >= 2850,
            "learned_3000":    znam >= 3000,
            "top100_complete": top100_total > 0 and top100_known >= top100_total,
            "streak_3":        streak_val >= 3,
            "streak_7":        streak_val >= 7,
            "streak_30":       streak_val >= 30,
            "early_bird":      5 <= hour < 8,
            "night_owl":       hour >= 23 or hour < 2,
            "perfect_session": perfect,
            "speed_ace":       speed_ace,
        }
        already = {r["badge_id"] for r in conn.execute(
            "SELECT badge_id FROM achievements WHERE user_id=?", (user_id,)
        ).fetchall()}
        badge_map = {b[0]: b for b in _ALL_BADGES}
        for badge_id, met in conditions.items():
            if met and badge_id not in already:
                conn.execute("INSERT OR IGNORE INTO achievements (user_id, badge_id) VALUES (?,?)", (user_id, badge_id))
                b = badge_map[badge_id]
                earned_new.append({"badge_id": b[0], "icon": b[1], "name": b[2], "desc": b[3]})
    return earned_new

def get_achievements(user_id=1):
    """Zwraca pelna liste odznak z informacja czy zdobyta."""
    check_and_award_badges(user_id)
    with get_conn() as conn:
        _ensure_achievements_table(conn)
        earned_map = {r["badge_id"]: r["earned_at"] for r in conn.execute(
            "SELECT badge_id, earned_at FROM achievements WHERE user_id=?", (user_id,)
        ).fetchall()}
    result = []
    for badge_id, icon, name, desc in _ALL_BADGES:
        result.append({
            "badge_id": badge_id, "icon": icon, "name": name, "desc": desc,
            "earned": badge_id in earned_map,
            "earned_at": earned_map.get(badge_id)
        })
    return result


# ─── SRS (SPACED REPETITION – SM-2) ──────────────────────────────────────────
def _ensure_srs_table(conn):
    conn.execute("""CREATE TABLE IF NOT EXISTS srs_cards (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER, word_id INTEGER, word TEXT, translation TEXT,
        ef REAL DEFAULT 2.5,
        interval INTEGER DEFAULT 1,
        repetitions INTEGER DEFAULT 0,
        next_review TEXT DEFAULT (date('now')),
        last_review TEXT,
        UNIQUE(user_id, word_id)
    )""")

def _sm2(ef, interval, repetitions, quality):
    """SM-2 algorithm. quality: 0=brak,1=nie wiem,3=trudne,4=dobrze,5=latwo"""
    if quality >= 3:
        if repetitions == 0:
            new_interval = 1
        elif repetitions == 1:
            new_interval = 6
        else:
            new_interval = max(1, round(interval * ef))
        new_ef = max(1.3, ef + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
        new_reps = repetitions + 1
    else:
        # Zle / nie wiem – resetuj powtorzenia, ale skroc interwal (nie cale 0)
        new_reps = 0
        new_interval = 1
        new_ef = max(1.3, ef - 0.2)
    return new_ef, new_interval, new_reps

def seed_srs_for_user(user_id=1):
    """Dodaje do SRS slowa NIE_ZNAM i TROCHE (te ktorych sie uczymy). Usuwa ZNAM (juz znane)."""
    with get_conn() as conn:
        _ensure_srs_table(conn)
        # Dodaj TYLKO nowe slowa (nie nadpisuj juz istniejacych/ocenianych kart!)
        # Nowe karty dostaja next_review = today (nie resetujemy starych)
        conn.execute("""
            INSERT OR IGNORE INTO srs_cards (user_id, word_id, word, translation, next_review)
            SELECT w.user_id, w.id, w.word,
                   COALESCE(NULLIF(w.translation,''), c.translation, w.translation),
                   date('now')
            FROM words w
            LEFT JOIN coca_words c ON c.word = w.word
            WHERE w.user_id=? AND w.status IN ('NIE_ZNAM','TROCHE')
        """, (user_id,))
        # Usun ze SRS slowa ktore awansowaly na ZNAM
        conn.execute("""
            DELETE FROM srs_cards
            WHERE user_id=? AND word_id IN (
                SELECT id FROM words WHERE user_id=? AND status='ZNAM'
            )
        """, (user_id, user_id))

def get_srs_due(user_id=1, limit=20):
    """Zwraca słowa do powtórki (next_review <= dziś), z fallbackiem jeśli brak zaległości."""
    from datetime import date
    seed_srs_for_user(user_id)
    today = date.today().isoformat()
    with get_conn() as conn:
        _ensure_srs_table(conn)
        rows = conn.execute("""
            SELECT s.id as srs_id, s.word_id, s.word,
                   COALESCE(NULLIF(s.translation,''), c.translation, w.translation, s.word) as translation,
                   s.ef, s.interval, s.repetitions, s.next_review
            FROM srs_cards s
            LEFT JOIN coca_words c ON c.word = s.word
            LEFT JOIN words w ON w.id = s.word_id
            WHERE s.user_id=? AND s.next_review <= ?
            ORDER BY s.next_review ASC, RANDOM()
            LIMIT ?
        """, (user_id, today, limit)).fetchall()
        if not rows:
            rows = conn.execute("""
                SELECT s.id as srs_id, s.word_id, s.word,
                       COALESCE(NULLIF(s.translation,''), c.translation, w.translation, s.word) as translation,
                       s.ef, s.interval, s.repetitions, s.next_review
                FROM srs_cards s
                LEFT JOIN coca_words c ON c.word = s.word
                LEFT JOIN words w ON w.id = s.word_id
                WHERE s.user_id=?
                ORDER BY s.next_review ASC, RANDOM()
                LIMIT ?
            """, (user_id, limit)).fetchall()
        return [dict(r) for r in rows]

def get_srs_due_count(user_id=1):
    """Ile slow czeka na powtorke dzisiaj."""
    from datetime import date
    seed_srs_for_user(user_id)
    today = date.today().isoformat()
    with get_conn() as conn:
        _ensure_srs_table(conn)
        return conn.execute(
            "SELECT COUNT(*) as c FROM srs_cards WHERE user_id=? AND next_review<=?",
            (user_id, today)
        ).fetchone()["c"]

def update_srs(user_id, srs_id, quality):
    """Aktualizuje karte SRS po ocenie (0-5). Zwraca nowy next_review."""
    from datetime import date, timedelta
    with get_conn() as conn:
        _ensure_srs_table(conn)
        row = conn.execute("SELECT * FROM srs_cards WHERE id=? AND user_id=?", (srs_id, user_id)).fetchone()
        if not row:
            return None
        new_ef, new_interval, new_reps = _sm2(row["ef"], row["interval"], row["repetitions"], quality)
        # Przy jakosci >= 3 i powtorzeniu >= 1: interwal rosnie powyzej 1
        # Jesli quality < 3 (reset), zaplanuj na jutro
        next_rev = (date.today() + timedelta(days=new_interval)).isoformat()
        conn.execute("""
            UPDATE srs_cards SET ef=?, interval=?, repetitions=?, next_review=?, last_review=date('now')
            WHERE id=?
        """, (new_ef, new_interval, new_reps, next_rev, srs_id))
        review_info = _apply_word_review(conn, row["word_id"], user_id, int(quality) >= 3) if row["word_id"] else {}
        conn.commit()
        return {
            "next_review": next_rev,
            "interval": new_interval,
            "ef": round(new_ef, 2),
            "promotion_candidate": review_info.get("promotion_candidate") if review_info else None,
        }

def pin_word_to_srs(user_id, word, translation=""):
    """Dodaje lub przenosi kliknięte słówko do nauki (TROCHE) i kolejki SRS na dziś."""
    clean = (word or "").strip().lower()
    if not clean:
        return None
    with get_conn() as conn:
        _ensure_srs_table(conn)
        coca = conn.execute("SELECT translation, frequency_rank FROM coca_words WHERE word=?", (clean,)).fetchone()
        freq_rank = coca["frequency_rank"] if coca else 9999
        final_tr = (translation or "").strip() or (coca["translation"] if coca else "")
        row = conn.execute("SELECT id, status, translation FROM words WHERE user_id=? AND LOWER(word)=?", (user_id, clean)).fetchone()
        if row:
            word_id = row["id"]
            if not final_tr:
                final_tr = row["translation"] or ""
            if row["status"] == "ZNAM":
                conn.execute("UPDATE words SET status='TROCHE', translation=COALESCE(NULLIF(translation,''), ?) WHERE id=?", (final_tr, word_id))
        else:
            cur = conn.execute(
                "INSERT INTO words (word, translation, status, source, user_id, frequency_rank) VALUES (?,?,?,?,?,?)",
                (clean, final_tr, "TROCHE", "pinned", user_id, freq_rank)
            )
            word_id = cur.lastrowid
        srs_row = conn.execute("SELECT id, translation FROM srs_cards WHERE user_id=? AND word_id=?", (user_id, word_id)).fetchone()
        if srs_row:
            conn.execute(
                "UPDATE srs_cards SET translation=COALESCE(NULLIF(?, ''), translation), next_review=date('now') WHERE id=?",
                (final_tr, srs_row["id"])
            )
        else:
            conn.execute(
                "INSERT INTO srs_cards (user_id, word_id, word, translation, next_review) VALUES (?,?,?,?,date('now'))",
                (user_id, word_id, clean, final_tr)
            )
        conn.commit()
        return {"word_id": word_id, "word": clean, "translation": final_tr, "status": "TROCHE"}

def get_shop_state(user_id):
    with get_conn() as conn:
        conn.execute("INSERT OR IGNORE INTO user_inventory (user_id) VALUES (?)", (user_id,))
        inv = conn.execute("SELECT * FROM user_inventory WHERE user_id=?", (user_id,)).fetchone()
        u = conn.execute("SELECT xp FROM users WHERE id=?", (user_id,)).fetchone()
        today = date.today().isoformat()
        return {
            "xp": u["xp"] if u else 0,
            "streak_freezes": inv["streak_freezes"] if inv else 0,
            "combo_shields": inv["combo_shields"] if inv else 0,
            "pro_unlocked": bool(inv["pro_unlocked"]) if inv else False,
            "chest_claimed_today": (inv["last_chest_date"] == today) if inv else False
        }

def buy_shop_item(user_id, item):
    prices = {"streak_freeze": 500, "combo_shield": 200, "pro_pack": 400}
    if item not in prices:
        return {"error": "Nieznany przedmiot"}, 400
    cost = prices[item]
    with get_conn() as conn:
        conn.execute("INSERT OR IGNORE INTO user_inventory (user_id) VALUES (?)", (user_id,))
        u = conn.execute("SELECT xp FROM users WHERE id=?", (user_id,)).fetchone()
        inv = conn.execute("SELECT * FROM user_inventory WHERE user_id=?", (user_id,)).fetchone()
        xp = u["xp"] if u else 0
        if xp < cost:
            return {"error": f"Za mało XP (potrzebujesz {cost} XP)"}, 400
        if item == "streak_freeze":
            if (inv["streak_freezes"] or 0) >= 3:
                return {"error": "Masz już maksymalnie 3 Zamrożenia Serii"}, 400
            conn.execute("UPDATE user_inventory SET streak_freezes = streak_freezes + 1 WHERE user_id=?", (user_id,))
        elif item == "combo_shield":
            if (inv["combo_shields"] or 0) >= 3:
                return {"error": "Masz już maksymalnie 3 Tarcze Combo"}, 400
            conn.execute("UPDATE user_inventory SET combo_shields = combo_shields + 1 WHERE user_id=?", (user_id,))
        elif item == "pro_pack":
            if inv["pro_unlocked"]:
                return {"error": "Pakiet Pro jest już odblokowany"}, 400
            conn.execute("UPDATE user_inventory SET pro_unlocked = 1 WHERE user_id=?", (user_id,))
        conn.execute("UPDATE users SET xp = xp - ? WHERE id=?", (cost, user_id))
        conn.commit()
    return {"ok": True, **get_shop_state(user_id)}, 200

def use_combo_shield(user_id):
    with get_conn() as conn:
        conn.execute("INSERT OR IGNORE INTO user_inventory (user_id) VALUES (?)", (user_id,))
        inv = conn.execute("SELECT combo_shields FROM user_inventory WHERE user_id=?", (user_id,)).fetchone()
        if not inv or (inv["combo_shields"] or 0) <= 0:
            return {"ok": False, "combo_shields": 0}
        conn.execute("UPDATE user_inventory SET combo_shields = combo_shields - 1 WHERE user_id=?", (user_id,))
        conn.commit()
        return {"ok": True, "combo_shields": (inv["combo_shields"] or 1) - 1}

def claim_daily_chest(user_id):
    today = date.today().isoformat()
    with get_conn() as conn:
        conn.execute("INSERT OR IGNORE INTO user_inventory (user_id) VALUES (?)", (user_id,))
        inv = conn.execute("SELECT * FROM user_inventory WHERE user_id=?", (user_id,)).fetchone()
        if inv and inv["last_chest_date"] == today:
            return {"error": "Dzisiejsza skrzynka została już otwarta!"}, 400
        roll = random.random()
        if roll < 0.35 and (inv["streak_freezes"] or 0) < 3:
            reward = {"kind": "streak_freeze", "amount": 1, "label": "🧊 +1 Zamrożenie Serii!"}
            conn.execute("UPDATE user_inventory SET streak_freezes = streak_freezes + 1, last_chest_date=? WHERE user_id=?", (today, user_id))
        elif roll < 0.65:
            reward = {"kind": "xp", "amount": 100, "label": "💎 +100 XP ze Skrzynki Dnia!"}
            conn.execute("UPDATE users SET xp = xp + 100 WHERE id=?", (user_id,))
            conn.execute("UPDATE user_inventory SET last_chest_date=? WHERE user_id=?", (today, user_id))
        else:
            reward = {"kind": "xp", "amount": 50, "label": "🎁 +50 XP ze Skrzynki Dnia!"}
            conn.execute("UPDATE users SET xp = xp + 50 WHERE id=?", (user_id,))
            conn.execute("UPDATE user_inventory SET last_chest_date=? WHERE user_id=?", (today, user_id))
        conn.commit()
    return {"ok": True, "reward": reward, **get_shop_state(user_id)}, 200
