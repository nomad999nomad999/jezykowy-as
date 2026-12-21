"""
Flask backend – multi-user + XP + leaderboard
"""
import os, random, threading
from flask import Flask, jsonify, request, send_from_directory, session, make_response
from flask_cors import CORS
from dotenv import load_dotenv
import database as db
import gemini_tasks as gemini
from importer import load_all_to_db
from coca_words import COCA_WORDS, TOP_BASIC_WORDS

load_dotenv()
app = Flask(__name__, static_folder="static", static_url_path="")
app.secret_key = os.getenv("SECRET_KEY", "angielski-secret-2026")
CORS(app, supports_credentials=True)

# XP za jedno poprawne słowo w sesji ćwiczeń
# Sesja ~15 słów × XP_PER_CORRECT → typowe zarobki per sesja:
# fiszki: 15×3=45 XP, wybór: 15×4=60 XP, luka: 15×6=90 XP, AI: 15×8=120 XP
# Awans TROCHE→ZNAM: 150 XP → wyraźnie więcej niż 1 sesja fiszek
XP_TABLE = {
    "flashcards": 3,        # prosta weryfikacja
    "multiple_choice": 4,   # 4 opcje do wyboru
    "fill_blank": 6,        # wpisanie słowa z pamięci
    "match_pairs": 4,       # dopasowanie
    "speed_round": 5,       # czas gra rolę
    "context": 8,           # najtrudniejsze – AI + kontekst
    "hands_free": 2,        # bezdotykowa audionauka
    "quick_challenge": 5,   # tryb szybkich wyzwań (arcade)
    "srs": 4,               # powiórka SRS – XP przekazywane z frontendu
    "sentence_builder": 5,  # budowanie zdań z rozsypanych słów
    "daily_fact": 8,        # ciekawostka dnia – xp z frontendu
    "rpg_adventure": 10,    # interaktywna przygoda RPG
    "dialogue": 8,          # symulator rozmówek (głosowy) - xp per wypowiedź
    "smart_mix": 6,         # Trening Dnia (Smart Mix)
    "reader": 15,           # Czytnik własnych tekstów
}

def _uid():
    """Pobiera user_id z nagłówka lub sesji."""
    uid = request.headers.get("X-User-Id") or request.args.get("uid")
    try: return int(uid)
    except: return None

def _require_user():
    uid = _uid()
    if not uid: return None, jsonify({"error": "Nie zalogowany"}), 401
    user = db.get_user_by_id(uid)
    if not user: return None, jsonify({"error": "Użytkownik nie istnieje"}), 401
    return user, None, None

def _optional_user():
    uid = _uid()
    return db.get_user_by_id(uid) if uid else None

def _fallback_coca_pool(limit=30):
    with db.get_conn() as conn:
        rows = conn.execute(
            "SELECT word, translation, frequency_rank FROM coca_words WHERE translation != '' ORDER BY RANDOM() LIMIT ?",
            (limit,)
        ).fetchall()
        return [dict(r) for r in rows]

_setup_lock = threading.Lock()

@app.before_request
def setup():
    if request.path.endswith(('.css', '.js', '.png', '.ico', '.json')):
        return
    if not hasattr(app, "_initialized"):
        with _setup_lock:
            if not hasattr(app, "_initialized"):
                db.init_db()
                # Tylko jeśli tabela coca_words jest pusta/niepełna, ładujemy domyślny backup
                with db.get_conn() as conn:
                    coca_count = conn.execute("SELECT COUNT(*) FROM coca_words").fetchone()[0]
                if coca_count < 1000:
                    db.load_coca_words(COCA_WORDS)
                    db.load_basic_words(TOP_BASIC_WORDS)
                load_all_to_db(db)
                db.ensure_adrian()
                db.backfill_word_ranks()
                app._initialized = True

@app.route("/")
def index():
    resp = make_response(send_from_directory("static", "index.html"))
    resp.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
    resp.headers['Pragma'] = 'no-cache'
    resp.headers['Expires'] = '0'
    return resp

@app.route("/favicon.ico")
def favicon():
    from flask import Response
    svg = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">\xf0\x9f\x93\x96</text></svg>'
    return Response(svg, mimetype="image/svg+xml")

@app.route("/<path:filename>")
def static_files(filename):
    """Serwuje pliki statyczne z nagłówkami no-cache dla JS/CSS."""
    if filename.startswith("api/"):
        return jsonify({"error": "Endpoint not found"}), 404
    static_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "static"))
    file_path = os.path.join(static_dir, filename)
    if not os.path.exists(file_path):
        return jsonify({"error": f"File {filename} not found"}), 404

    from flask import make_response
    response = make_response(send_from_directory(static_dir, filename))
    # Wyłącz cache dla plików JS/CSS — zawsze świeże
    if filename.endswith(('.js', '.css', '.html')):
        response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        response.headers['Pragma'] = 'no-cache'
        response.headers['Expires'] = '0'
    if filename == 'manifest.json':
        response.headers['Content-Type'] = 'application/manifest+json; charset=utf-8'
    return response


# ─── Account Picker ────────────────────────────────────────────────────────────
@app.route("/api/auth/users")
def list_users():
    return jsonify(db.get_all_users())

@app.route("/api/auth/select", methods=["POST"])
def select_user():
    uid = request.json.get("user_id")
    user = db.get_user_by_id(uid)
    if not user:
        return jsonify({"error": "Nie znaleziono konta"}), 404
    return jsonify({"ok": True, "user_id": user["id"], "username": user["username"],
                    "xp": user["xp"], "level": user["level"]})

@app.route("/api/auth/create", methods=["POST"])
def create_account():
    name = (request.json.get("username") or "").strip()
    if not name:
        return jsonify({"error": "Podaj imię"}), 400
    uid = db.create_user(name)
    if uid is None:
        return jsonify({"error": "Ta nazwa jest już zajęta"}), 409
    return jsonify({"ok": True, "user_id": uid, "username": name, "xp": 0, "level": "Beginner"})

# ─── Stats ─────────────────────────────────────────────────────────────────────
@app.route("/api/stats")
def stats():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify({**db.get_stats(user["id"]), "streak": db.get_streak(user["id"])})

@app.route("/api/leaderboard")
def leaderboard():
    return jsonify(db.get_leaderboard())

@app.route("/api/stats/review")
def stats_review():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_words_to_review(user["id"]))

@app.route("/api/stats/hardest")
def stats_hardest():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_hardest_words(user["id"]))

@app.route("/api/stats/history")
def stats_history():
    user, err, code = _require_user()
    if err: return err, code
    days = int(request.args.get("days", 14))
    return jsonify(db.get_accuracy_history(user["id"], days))

@app.route("/api/stats/exercises")
def stats_exercises():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_exercise_accuracy(user["id"]))

@app.route("/api/stats/promotions")
def stats_promotions():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_promotion_stats(user["id"]))

# ─── Words ─────────────────────────────────────────────────────────────────────
@app.route("/api/words")
def words():
    user, err, code = _require_user()
    if err: return err, code
    status = request.args.get("status")
    return jsonify(db.get_all_words(user["id"], status=status))

@app.route("/api/admin/backfill-ranks", methods=["POST"])
def backfill_ranks():
    """Uzupełnia rangi COCA dla istniejących słów w listach."""
    user, err, code = _require_user()
    if err: return err, code
    count = db.backfill_word_ranks(user["id"])
    return jsonify({"ok": True, "updated": count})

@app.route("/api/words/search")
def search():
    user, err, code = _require_user()
    if err: return err, code
    status = request.args.get("status")  # opcjonalny filtr statusu
    return jsonify(db.search_words(request.args.get("q",""), user["id"], status=status))

@app.route("/api/words/learned")
def words_learned():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_learned_words(user["id"]))

@app.route("/api/words/<int:word_id>/status", methods=["POST"])
def update_status(word_id):
    user, err, code = _require_user()
    if err: return err, code
    result = db.update_status(word_id, request.json["status"], user["id"])
    return jsonify({"ok": True, **result})

@app.route("/api/words/promotion-suggestions")
def promotion_suggestions():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_promotion_suggestions(user["id"]))

@app.route("/api/words/<int:word_id>/snooze-promotion", methods=["POST"])
def snooze_promotion(word_id):
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.snooze_promotion(word_id, user["id"]))

@app.route("/api/words/<int:word_id>/delete", methods=["POST"])
def delete_word(word_id):
    user, err, code = _require_user()
    if err: return err, code
    db.delete_word(word_id, user["id"])
    return jsonify({"ok": True})

# ─── COCA classify ─────────────────────────────────────────────────────────────
@app.route("/api/classify/batch")
def classify_batch():
    user, err, code = _require_user()
    if err: return err, code
    n = int(request.args.get("n", 15))
    return jsonify(db.get_next_coca_batch(n, user["id"]))

@app.route("/api/classify/word", methods=["POST"])
def classify_word():
    user, err, code = _require_user()
    if err: return err, code
    data = request.json
    word = data["word"].strip().lower()
    translation = data.get("translation", "")
    status = data["status"]

    # Generowanie statycznego zdania dla słowa przy dodawaniu do list NIE_ZNAM / TROCHE
    ex_sent, ex_sent_pl, ex_sent_tip = None, None, None
    if status in ("NIE_ZNAM", "TROCHE"):
        try:
            sentence_obj = gemini.generate_example_sentence(word, translation)
            if sentence_obj and isinstance(sentence_obj, dict):
                ex_sent = sentence_obj.get("sentence")
                ex_sent_pl = sentence_obj.get("sentence_pl")
                ex_sent_tip = sentence_obj.get("tip")
        except Exception as e:
            print(f"[classify_word sentence error] {word}: {e}")

    db.add_word(word, translation, status, "coca", user["id"],
                example_sentence=ex_sent, example_sentence_pl=ex_sent_pl, example_sentence_tip=ex_sent_tip)
    xp, lvl, actual, mult = db.add_xp(user["id"], 2)
    with db.get_conn() as conn:
        conn.execute(
            "INSERT INTO sessions (user_id,exercise_type,words_practiced,correct,duration_sec,xp_earned) VALUES (?,?,?,?,?,?)",
            (user["id"], "classify", 1, 1, 0, actual)
        )
    db._update_streak(user["id"])
    total = db.get_classified_count(user["id"])
    milestone = None
    if total > 0 and total % 50 == 0:
        milestone = {"count": total}
    quests_done = db.update_quest_progress(user["id"], "classify", 1)
    # Aktualizuj wyzwania tygodniowe
    w_done1 = db.update_weekly_challenge_progress(user["id"], "classify_weekly", 1)
    w_done2 = db.update_weekly_challenge_progress(user["id"], "xp_weekly", actual)
    weekly_done = w_done1 + w_done2
    badges_earned = db.check_and_award_badges(user["id"])
    u_curr = db.get_user_by_id(user["id"])
    final_total_xp = u_curr["xp"] if u_curr else xp
    return jsonify({"ok": True, "xp": actual, "total_xp": final_total_xp, "milestone": milestone,
                    "quests_done": quests_done, "weekly_done": weekly_done, "badges_earned": badges_earned})

@app.route("/api/classify/skip", methods=["POST"])
def skip_word():
    user, err, code = _require_user()
    if err: return err, code
    word = request.json.get("word","").strip().lower()
    if word:
        db.skip_coca_word(word, user["id"])
    return jsonify({"ok": True})

@app.route("/api/classify/skipped")
def skipped_words():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_skipped_words(user["id"]))

@app.route("/api/classify/unskip", methods=["POST"])
def unskip_word():
    user, err, code = _require_user()
    if err: return err, code
    word = request.json.get("word","").strip().lower()
    if word:
        db.unskip_coca_word(word, user["id"])
    return jsonify({"ok": True})

# ─── Exercises ─────────────────────────────────────────────────────────────────
@app.route("/api/exercise/flashcards")
def flashcards():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_words_for_review(("NIE_ZNAM","TROCHE"), 15, user["id"]))

@app.route("/api/exercise/multiple_choice")
def multiple_choice():
    user, err, code = _require_user()
    if err: return err, code
    words = db.get_words_for_review(("NIE_ZNAM","TROCHE"), 10, user["id"])
    pool = [w["translation"] for w in db.get_words_for_review(("NIE_ZNAM","TROCHE","ZNAM"), 60, user["id"], update_reviewed=False) if w["translation"]]
    result = []
    for w in words:
        # Jeśli słówko nie ma jeszcze zapisanego statycznego zdania przykładowego, wygeneruj je i zapisz na stałe w bazie
        if not w.get("example_sentence"):
            try:
                sentence_obj = gemini.generate_example_sentence(w["word"], w["translation"])
                if sentence_obj and isinstance(sentence_obj, dict) and sentence_obj.get("sentence"):
                    w["example_sentence"] = sentence_obj.get("sentence")
                    w["example_sentence_pl"] = sentence_obj.get("sentence_pl")
                    w["example_sentence_tip"] = sentence_obj.get("tip")
                    db.save_word_sentence(w["id"], w["example_sentence"], w["example_sentence_pl"], w["example_sentence_tip"], user["id"])
            except Exception as e:
                print(f"[multiple_choice sentence gen error] {w['word']}: {e}")

        wrong = [t for t in pool if t != w["translation"]]
        random.shuffle(wrong)
        opts = [w["translation"]] + wrong[:3]; random.shuffle(opts)
        result.append({**w, "options": opts})
    return jsonify(result)

@app.route("/api/exercise/match_pairs")
def match_pairs():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_words_for_review(("NIE_ZNAM","TROCHE"), 6, user["id"]))

@app.route("/api/exercise/speed_round")
def speed_round():
    user, err, code = _require_user()
    if err: return err, code
    words = db.get_words_for_review(("NIE_ZNAM","TROCHE"), 30, user["id"])
    pool = [w["translation"] for w in db.get_words_for_review(("NIE_ZNAM","TROCHE","ZNAM"), 60, user["id"], update_reviewed=False) if w["translation"]]
    result = []
    for w in words:
        wrong = [t for t in pool if t != w["translation"]]
        random.shuffle(wrong)
        opts = [w["translation"]] + wrong[:3]; random.shuffle(opts)
        result.append({**w, "options": opts})
    return jsonify(result)

# ─── Gemini ────────────────────────────────────────────────────────────────────
@app.route("/api/gemini/sentence", methods=["GET", "POST"])
def gemini_sentence():
    json_data = request.get_json(silent=True) or {}
    word = request.args.get("word") or json_data.get("word") or ""
    translation = request.args.get("translation") or json_data.get("translation") or ""
    return jsonify(gemini.generate_example_sentence(word, translation))

@app.route("/api/gemini/fill_blank")
def gemini_fill():
    return jsonify(gemini.generate_fill_blank(request.args.get("word",""), request.args.get("translation","")))

@app.route("/api/gemini/context")
def gemini_context():
    user = _optional_user()
    word = request.args.get("word",""); translation = request.args.get("translation","")
    pool = db.get_words_for_review(("NIE_ZNAM","TROCHE"), 10, user["id"]) if user else _fallback_coca_pool(10)
    distractors = [w["translation"] for w in pool if w["translation"] and w["word"] != word][:3]
    return jsonify(gemini.generate_context_challenge(word, translation, distractors))

@app.route("/api/gemini/sentence_builder")
def gemini_sentence_builder():
    word = request.args.get("word", "")
    translation = request.args.get("translation", "")
    return jsonify(gemini.generate_sentence_builder(word, translation))

@app.route("/api/gemini/sentence_translation", methods=["GET", "POST"])
def gemini_sentence_translation():
    user = _optional_user()
    json_data = request.get_json(silent=True) or {}
    word = request.args.get("word") or json_data.get("word") or ""
    translation = request.args.get("translation") or json_data.get("translation") or ""
    difficulty = request.args.get("difficulty") or json_data.get("difficulty") or "medium"
    num_sentences = int(request.args.get("num_sentences") or json_data.get("num_sentences") or 1)
    seen_words = request.args.get("seen_words") or json_data.get("seen_words") or ""
    
    seen_list = [w.strip().lower() for w in seen_words.split(",") if w.strip()]

    if not word:
        pool = db.get_words_for_review(("NIE_ZNAM","TROCHE"), 40, user["id"]) if user else _fallback_coca_pool(40)
        fresh_pool = [w for w in pool if w["word"].lower() not in seen_list]
        if not fresh_pool and pool and user:
            with db.get_conn() as conn:
                extra = conn.execute(
                    "SELECT * FROM words WHERE user_id = ? AND translation != '' ORDER BY RANDOM() LIMIT 40",
                    (user["id"],)
                ).fetchall()
                extra_pool = [dict(r) for r in extra]
                fresh_pool = [w for w in extra_pool if w["word"].lower() not in seen_list]

        if fresh_pool:
            w_obj = random.choice(fresh_pool)
            word = w_obj["word"]
            translation = w_obj["translation"]
            rank = w_obj.get("frequency_rank", 9999)
        elif pool:
            w_obj = random.choice(pool)
            word = w_obj["word"]
            translation = w_obj["translation"]
            rank = w_obj.get("frequency_rank", 9999)
        else:
            word = "achieve"
            translation = "osiągnąć"
            rank = 9999
    else:
        rank = request.args.get("rank") or json_data.get("rank") or 9999
            
    res = gemini.generate_sentence_translation_task(word, translation, difficulty, num_sentences)
    res["frequency_rank"] = int(rank) if rank else 9999
    return jsonify(res)

@app.route("/api/gemini/evaluate_sentence_translation", methods=["POST"])
def gemini_evaluate_sentence_translation():
    user = _optional_user()
    data = request.json or {}
    sentence_pl = data.get("sentence_pl", "")
    expected_en = data.get("expected_en", "")
    user_translation = data.get("user_translation", "")
    word = data.get("word", "")
    
    eval_res = gemini.evaluate_sentence_translation(sentence_pl, expected_en, user_translation, word)
    
    # Award XP if score >= 60
    score = eval_res.get("score", 0)
    xp_earned = 0
    if score >= 60:
        base_xp = 15 if score >= 85 else 10
        if user:
            new_xp, lvl, actual_xp, mult = db.add_xp(user["id"], base_xp)
            xp_earned = actual_xp
            with db.get_conn() as conn:
                conn.execute(
                    "INSERT INTO sessions (user_id,exercise_type,words_practiced,correct,duration_sec,xp_earned) VALUES (?,?,?,?,?,?)",
                    (user["id"], "sentence_translation", 1, 1 if score >= 75 else 0, 0, actual_xp)
                )
            db._update_streak(user["id"])
        else:
            xp_earned = base_xp
        
    eval_res["xp_earned"] = xp_earned
    return jsonify(eval_res)


@app.route("/api/word/translate")
def word_translate():
    uid = _uid()
    w_str = request.args.get("word", "").strip().lower()
    if not w_str:
        return jsonify({"word": "", "translation": "Brak słowa"})
    
    with db.get_conn() as conn:
        if uid:
            row = conn.execute("SELECT translation FROM words WHERE user_id = ? AND LOWER(word) = ?", (uid, w_str)).fetchone()
            if row and row["translation"]:
                return jsonify({"word": w_str, "translation": row["translation"]})
        
        coca_row = conn.execute("SELECT translation FROM coca_words WHERE LOWER(word) = ? AND translation != '' LIMIT 1", (w_str,)).fetchone()
        if coca_row and coca_row["translation"]:
            return jsonify({"word": w_str, "translation": coca_row["translation"]})

        row_any = conn.execute("SELECT translation FROM words WHERE LOWER(word) = ? AND translation != '' LIMIT 1", (w_str,)).fetchone()
        if row_any and row_any["translation"]:
            return jsonify({"word": w_str, "translation": row_any["translation"]})

    try:
        prompt = f"Translate the single English word '{w_str}' to Polish. Respond ONLY with the concise Polish translation, no extra punctuation."
        tr = gemini._ask(prompt).strip()
        return jsonify({"word": w_str, "translation": tr})
    except Exception:
        return jsonify({"word": w_str, "translation": "Brak tłumaczenia"})

@app.route("/api/words/pin-srs", methods=["POST"])
def pin_word_srs():
    user, err, code = _require_user()
    if err: return err, code
    data = request.json or {}
    w_str = (data.get("word") or "").strip().lower()
    tr = (data.get("translation") or "").strip()
    if not w_str:
        return jsonify({"error": "Brak słowa"}), 400
    if not tr:
        try:
            tr = gemini._ask(f"Translate the single English word '{w_str}' to Polish. Respond ONLY with the concise Polish translation, no extra punctuation.").strip()
        except Exception:
            tr = ""
    res = db.pin_word_to_srs(user["id"], w_str, tr)
    return jsonify({"ok": True, **(res or {})})

@app.route("/api/gemini/rpg_adventure", methods=["POST"])
def gemini_rpg_adventure():
    data = request.json or {}
    theme = data.get("theme", "Space Odyssey")
    stage = int(data.get("stage", 1))
    previous_story = data.get("previous_story", "")
    target_word = data.get("word", "")
    target_translation = data.get("translation", "")
    return jsonify(gemini.generate_rpg_step(theme, stage, previous_story, target_word, target_translation))

@app.route("/api/exercise/daily_fact")
def daily_fact():
    user = _optional_user()
    category = request.args.get("category", "biology")
    seen = request.args.get("seen", "")
    cats = {
        "primitive_human": ("Primitive Humans & Archaeology", "Człowiek pierwotny i Archeologia"),
        "polish_business": ("Polish Business & Economy", "Polski biznes i Gospodarka"),
        "biology": ("Biology", "Biologia"),
        "evolutionary_biology": ("Evolutionary Biology", "Biologia ewolucyjna"),
        "nature": ("Nature & Wildlife", "Przyroda i Świat zwierząt"),
        "physics": ("Physics & Quantum Realm", "Fizyka i Kosmos"),
        "technology": ("Technology & Innovation", "Technika i AI"),
        "history": ("World History & Civilizations", "Historia świata"),
        "psychology": ("Psychology & Mind", "Psychologia i Mózg"),
        "culture": ("Culture & Pop Culture", "Popkultura i Sztuka"),
    }
    cat_en, cat_pl = cats.get(category, ("Biology", "Biologia"))
    import random
    pool = []
    if user:
        with db.get_conn() as conn:
            rows = conn.execute(
                """SELECT * FROM words
                   WHERE user_id = ? AND translation != ''
                     AND status IN ('NIE_ZNAM', 'TROCHE')
                   ORDER BY RANDOM()
                   LIMIT 60""",
                (user["id"],)
            ).fetchall()
            pool = [dict(r) for r in rows]

        if len(pool) < 15:
            needed = 30 - len(pool)
            with db.get_conn() as conn:
                extra = conn.execute(
                    """SELECT * FROM words
                       WHERE user_id = ? AND translation != ''
                         AND status = 'ZNAM'
                       ORDER BY RANDOM()
                       LIMIT ?""",
                    (user["id"], needed)
                ).fetchall()
                pool.extend([dict(r) for r in extra])
    if len(pool) < 15:
        pool.extend(_fallback_coca_pool(30 - len(pool)))

    random.shuffle(pool)
    return jsonify(gemini.generate_daily_fact(cat_en, cat_pl, pool, seen_topics=seen))

@app.route("/api/exercise/dialogue/init")
def dialogue_init():
    user = _optional_user()
    topic = request.args.get("topic", "Restaurant")
    pool = []
    srs_cards = []
    if user:
        srs_cards = db.get_srs_due(user["id"], limit=3)
        with db.get_conn() as conn:
            rows = conn.execute(
                """SELECT * FROM words
                   WHERE user_id = ? AND translation != ''
                     AND status IN ('NIE_ZNAM', 'TROCHE')
                   ORDER BY COALESCE(last_reviewed, '2000-01-01') ASC, RANDOM()
                   LIMIT 15""",
                (user["id"],)
            ).fetchall()
            pool = [dict(r) for r in rows]
    if not pool:
        pool = _fallback_coca_pool(15)
    # Wstrzyknij do 2 słówek SRS na początek puli, żeby rozmowa zaliczała powtórki SRS
    srs_map = {c["word"].lower(): c for c in srs_cards}
    merged_pool = []
    for c in srs_cards[:2]:
        merged_pool.append({**c, "from_srs": True})
    for p in pool:
        if (p.get("word") or "").lower() not in srs_map:
            merged_pool.append(p)
    res = gemini.generate_dialogue_init(topic, merged_pool)
    if isinstance(res, dict) and "target_words" in res:
        for tw in res["target_words"]:
            key = (tw.get("word") or "").lower()
            if key in srs_map:
                tw["from_srs"] = True
                tw["srs_id"] = srs_map[key].get("srs_id")
        # Jeśli Gemini nie wybrał żadnego słowa z SRS, dopnij max 2 na listę celów
        if srs_cards and not any(t.get("from_srs") for t in res["target_words"]):
            for c in srs_cards[:2]:
                res["target_words"].insert(0, {
                    "word": c["word"],
                    "translation": c["translation"],
                    "from_srs": True,
                    "srs_id": c.get("srs_id")
                })
            res["target_words"] = res["target_words"][:5]
    return jsonify(res)

@app.route("/api/exercise/dialogue/reply", methods=["POST"])
def dialogue_reply():
    data = request.json or {}
    chat_history = data.get("chat_history", [])
    user_input = data.get("user_input", "")
    expected_phrases = data.get("expected_phrases", [])
    goal = data.get("goal", "")
    return jsonify(gemini.evaluate_dialogue_turn(chat_history, user_input, expected_phrases, goal))

@app.route("/api/exercise/debate/init")
def debate_init():
    user = _optional_user()
    topic = request.args.get("topic", "Is Remote Work Better Than Office Work?")
    stance = request.args.get("stance", "FOR")
    res = gemini.generate_debate_init(topic, stance)
    if user and isinstance(res, dict):
        srs_cards = db.get_srs_due(user["id"], limit=2)
        if srs_cards:
            vocab = res.get("key_vocab") or []
            existing = {(v.get("word") or "").lower() for v in vocab}
            for c in srs_cards:
                wl = (c.get("word") or "").lower()
                if wl and wl not in existing:
                    vocab.insert(0, {
                        "word": c["word"],
                        "translation": c["translation"],
                        "from_srs": True,
                        "srs_id": c.get("srs_id")
                    })
                    existing.add(wl)
                elif wl in existing:
                    for v in vocab:
                        if (v.get("word") or "").lower() == wl:
                            v["from_srs"] = True
                            v["srs_id"] = c.get("srs_id")
            res["key_vocab"] = vocab[:5]
    return jsonify(res)

@app.route("/api/exercise/debate/reply", methods=["POST"])
def debate_reply():
    data = request.json or {}
    topic = data.get("topic", "")
    chat_history = data.get("chat_history", [])
    user_input = data.get("user_input", "")
    turn_number = data.get("turn_number", 1)
    return jsonify(gemini.evaluate_debate_turn(topic, chat_history, user_input, turn_number))


# ─── Session & XP ──────────────────────────────────────────────────────────────
@app.route("/api/session", methods=["POST"])
def save_session():
    user, err, code = _require_user()
    if err: return err, code
    data = request.json
    ex_type = data.get("type","")
    correct = data.get("correct",0)
    words_cnt = data.get("words",0)
    duration = data.get("duration",0)
    # Jesli frontend przekaze xp_earned (np. SRS z akumulowanym XP per-karta), uzyj go
    frontend_xp = data.get("xp_earned")
    combo_bonus = min(50, max(0, int(data.get("combo_bonus") or 0)))
    if frontend_xp is not None:
        xp_earned = int(frontend_xp) + combo_bonus
    else:
        xp_per = XP_TABLE.get(ex_type, 3)
        xp_earned = correct * xp_per
        if words_cnt > 0 and correct > 0 and (correct / words_cnt) >= 0.8:
            xp_earned = round(xp_earned * 1.2)
        xp_earned += combo_bonus
    skip_xp = (ex_type == "srs")
    new_xp, new_lvl, actual_xp, mult = db.add_session(
        ex_type, words_cnt, correct, duration, xp_earned, user["id"], skip_xp=skip_xp
    )
    new_streak = db.get_streak(user["id"])
    is_completed = bool(data.get("completed", True))
    quests_done = []
    if is_completed:
        quests_done = db.update_quest_progress(user["id"], "session", 1)
        if ex_type == "speed_round":
            q_amt = max(1, correct)
            quests_done += db.update_quest_progress(user["id"], ex_type, q_amt)
        else:
            quests_done += db.update_quest_progress(user["id"], ex_type, 1)
        if ex_type == "flashcards" and words_cnt > 0:
            quests_done += db.update_quest_progress(user["id"], "flashcards", words_cnt)
        if ex_type == "smart_mix" and int(data.get("srs_done") or 0) > 0:
            quests_done += db.update_quest_progress(user["id"], "srs", int(data.get("srs_done") or 0))
    badges_earned = db.check_and_award_badges(user["id"],
        session_correct=correct, session_words=words_cnt, session_type=ex_type)
    # Aktualizuj wyzwania tygodniowe
    w_done1 = db.update_weekly_challenge_progress(user["id"], "session_weekly", 1) if is_completed else []
    w_done2 = []
    if actual_xp > 0:
        w_done2 = db.update_weekly_challenge_progress(user["id"], "xp_weekly", actual_xp)
    weekly_done = w_done1 + w_done2
    u_curr = db.get_user_by_id(user["id"])
    final_total_xp = u_curr["xp"] if u_curr else new_xp
    return jsonify({"ok": True, "xp_earned": actual_xp, "total_xp": final_total_xp,
                    "multiplier": mult, "streak": new_streak,
                    "quests_done": quests_done, "weekly_done": weekly_done, "badges_earned": badges_earned})

@app.route("/api/review_result", methods=["POST"])
def review_result():
    user, err, code = _require_user()
    if err: return err, code
    data = request.json
    res = db.update_review_result(data["word_id"], data["correct"], user["id"])
    return jsonify(res or {"ok": True})

@app.route("/api/stats/vocab-chart")
def vocab_chart():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_vocabulary_chart(user["id"]))

@app.route("/api/word-of-day")
def word_of_day():
    user, err, code = _require_user()
    if err: return err, code
    wod = db.get_word_of_day()
    return jsonify(wod) if wod else jsonify({"error": "brak"}), (200 if wod else 404)

@app.route("/api/word/translate")
def translate_word_api():
    user, err, code = _require_user()
    if err: return err, code
    word = request.args.get("word", "").strip()
    if not word:
        return jsonify({"error": "Brak słowa"}), 400
    
    with db.get_conn() as conn:
        row = conn.execute(
            "SELECT translation FROM words WHERE LOWER(word) = LOWER(?) AND translation != '' LIMIT 1",
            (word,)
        ).fetchone()
        if row and row["translation"]:
            return jsonify({"word": word, "translation": row["translation"]})
    
    tr = gemini._ask(f"Przetłumacz jedno słowo z angielskiego na polski: '{word}'. Podaj TYLKO krótkie tłumaczenie (1-3 słowa po polsku), bez komentarzy.")
    tr = tr.strip().strip('"').strip("'") if tr else "—"
    return jsonify({"word": word, "translation": tr})


@app.route("/api/quests")
def get_quests():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_daily_quests(user["id"]))

@app.route("/api/weekly_challenges")
def get_weekly_challenges():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_weekly_challenges(user["id"]))

@app.route("/api/achievements")
def get_achievements():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_achievements(user["id"]))

@app.route("/api/exercise/srs")
def srs_exercise():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.get_srs_due(user["id"]))

@app.route("/api/srs/result", methods=["POST"])
def srs_result():
    user, err, code = _require_user()
    if err: return err, code
    data = request.json
    result = db.update_srs(user["id"], data["srs_id"], data["quality"])
    xp_map = {5: 5, 4: 4, 3: 3, 2: 1, 1: 0, 0: 0}
    xp = xp_map.get(data["quality"], 2)
    if xp > 0:
        db.add_xp(user["id"], xp)
    return jsonify({"ok": True, **(result or {})})

@app.route("/api/stats/srs-count")
def srs_count():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify({"count": db.get_srs_due_count(user["id"])})

@app.route("/api/gemini/voice_coach", methods=["POST"])
def gemini_voice_coach():
    data = request.json or {}
    target_sentence = data.get("target_sentence", "")
    spoken_text = data.get("spoken_text", "")
    target_word = data.get("target_word", "")
    
    import gemini_tasks
    result = gemini_tasks.evaluate_pronunciation(target_sentence, spoken_text, target_word)
    return jsonify(result)


# ─── Adi Shop & Daily Chest ───────────────────────────────────────────────────
@app.route("/api/shop/state")
def shop_state():
    user = _optional_user()
    if not user:
        return jsonify({"xp": 0, "streak_freezes": 0, "combo_shields": 0, "pro_unlocked": False, "chest_claimed_today": False})
    return jsonify(db.get_shop_state(user["id"]))

@app.route("/api/shop/buy", methods=["POST"])
def shop_buy():
    user, err, code = _require_user()
    if err: return err, code
    item = (request.json or {}).get("item", "")
    res, status = db.buy_shop_item(user["id"], item)
    return jsonify(res), status

@app.route("/api/shop/use-shield", methods=["POST"])
def shop_use_shield():
    user, err, code = _require_user()
    if err: return err, code
    return jsonify(db.use_combo_shield(user["id"]))

@app.route("/api/shop/claim-chest", methods=["POST"])
def shop_claim_chest():
    user, err, code = _require_user()
    if err: return err, code
    res, status = db.claim_daily_chest(user["id"])
    return jsonify(res), status


# ─── Neural TTS (edge-tts) ────────────────────────────────────────────────────
_TTS_CACHE = {}
_ALLOWED_TTS_VOICES = {
    "en-US-AriaNeural", "en-US-GuyNeural", "en-US-JennyNeural",
    "en-GB-SoniaNeural", "en-GB-RyanNeural",
    "pl-PL-ZofiaNeural", "pl-PL-MarekNeural",
}

@app.route("/api/tts")
def neural_tts():
    import asyncio, edge_tts
    from flask import Response
    text = (request.args.get("text") or "").strip()
    if not text:
        return jsonify({"error": "Brak tekstu"}), 400
    text = text[:2500]
    lang = request.args.get("lang", "en").lower()
    default_voice = "pl-PL-ZofiaNeural" if lang.startswith("pl") else "en-US-AriaNeural"
    voice = request.args.get("voice") or default_voice
    if voice not in _ALLOWED_TTS_VOICES:
        voice = default_voice
    try:
        rate_float = float(request.args.get("rate", "0.95"))
    except ValueError:
        rate_float = 0.95
    pct = max(-40, min(40, round((rate_float - 1.0) * 100)))
    rate_str = f"{pct:+d}%"

    cache_key = (voice, rate_str, text)
    if cache_key in _TTS_CACHE:
        resp = Response(_TTS_CACHE[cache_key], mimetype="audio/mpeg")
        resp.headers["Cache-Control"] = "public, max-age=86400"
        return resp

    async def _synth():
        comm = edge_tts.Communicate(text, voice, rate=rate_str)
        buf = bytearray()
        async for chunk in comm.stream():
            if chunk.get("type") == "audio":
                buf.extend(chunk["data"])
        return bytes(buf)

    try:
        audio_bytes = asyncio.run(_synth())
        if not audio_bytes:
            return jsonify({"error": "TTS empty"}), 502
        if len(_TTS_CACHE) > 300:
            _TTS_CACHE.pop(next(iter(_TTS_CACHE)))
        _TTS_CACHE[cache_key] = audio_bytes
        resp = Response(audio_bytes, mimetype="audio/mpeg")
        resp.headers["Cache-Control"] = "public, max-age=86400"
        return resp
    except Exception as e:
        return jsonify({"error": str(e)}), 502


if __name__ == "__main__":
    import socket, os, subprocess, shutil

    # Pobierz aktualny adres IP
    ip = socket.gethostbyname(socket.gethostname())

    cert_dir = os.path.join(os.path.dirname(__file__), "data")
    os.makedirs(cert_dir, exist_ok=True)
    cert_path = os.path.join(cert_dir, "cert.pem")
    key_path  = os.path.join(cert_dir, "key.pem")

    ssl_context = None
    mkcert_exe  = shutil.which("mkcert")

    # Jeśli certyfikat nie istnieje, wygeneruj przez mkcert (jeśli dostępny)
    if not (os.path.exists(cert_path) and os.path.exists(key_path)):
        if mkcert_exe:
            print("Generowanie certyfikatu SSL przez mkcert...")
            try:
                subprocess.run(
                    [mkcert_exe, "-cert-file", cert_path, "-key-file", key_path,
                     "localhost", "127.0.0.1", ip],
                    check=True
                )
                print("Certyfikat SSL (mkcert) wygenerowany pomyślnie.")
            except Exception as e:
                print(f"Błąd mkcert: {e}")
                mkcert_exe = None  # fallback poniżej

        if not mkcert_exe:
            # Fallback: samopodpisany certyfikat przez cryptography
            print("Generowanie samopodpisanego certyfikatu SSL (fallback)...")
            try:
                import ipaddress
                from datetime import datetime, timedelta, timezone
                from cryptography import x509
                from cryptography.x509.oid import NameOID
                from cryptography.hazmat.primitives import hashes
                from cryptography.hazmat.primitives.asymmetric import rsa
                from cryptography.hazmat.primitives import serialization

                key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
                subject = issuer = x509.Name([
                    x509.NameAttribute(NameOID.COUNTRY_NAME, "PL"),
                    x509.NameAttribute(NameOID.COMMON_NAME, "localhost"),
                ])
                san_list = [
                    x509.DNSName("localhost"),
                    x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
                ]
                try:
                    san_list.append(x509.IPAddress(ipaddress.ip_address(ip)))
                except Exception:
                    pass
                now = datetime.now(timezone.utc)
                cert_obj = x509.CertificateBuilder().subject_name(subject).issuer_name(issuer)\
                    .public_key(key.public_key()).serial_number(x509.random_serial_number())\
                    .not_valid_before(now - timedelta(days=1))\
                    .not_valid_after(now + timedelta(days=365))\
                    .add_extension(x509.SubjectAlternativeName(san_list), critical=False)\
                    .sign(key, hashes.SHA256())
                with open(key_path, "wb") as f:
                    f.write(key.private_bytes(serialization.Encoding.PEM,
                        serialization.PrivateFormat.TraditionalOpenSSL,
                        serialization.NoEncryption()))
                with open(cert_path, "wb") as f:
                    f.write(cert_obj.public_bytes(serialization.Encoding.PEM))
                print("Samopodpisany certyfikat wygenerowany.")
            except Exception as ssl_err:
                print(f"Nie udało się wygenerować certyfikatu: {ssl_err}")
                cert_path = None

    if cert_path and os.path.exists(cert_path) and os.path.exists(key_path):
        ssl_context = (cert_path, key_path)
        is_mkcert = bool(mkcert_exe)

        ca_path = os.path.join(os.path.dirname(__file__), "static", "rootCA.pem")
        ca_available = os.path.exists(ca_path)

        print("\n=== Jezykowy AS - Serwer HTTPS uruchomiony ===")
        print(f"  Ten komputer: https://localhost:5000")
        print(f"  Smartfon:     https://{ip}:5000")
        print("")
        print("MIKROFON NA TELEFONIE - INSTRUKCJA (jednorazowo):")
        print(f"  1. Wejdz na telefonie: https://{ip}:5000")
        print("  2. Kliknij [Zaawansowane] -> [Przejdz do strony]")
        print("  3. Kliknij klopke strony -> Zezwol na mikrofon")
        if ca_available:
            print("")
            print("  Aby na stale usunac ostrzezenie o certyfikacie:")
            print(f"  Pobierz plik CA: https://{ip}:5000/rootCA.pem")
            print("  Zainstaluj na Androidzie: Ustawienia -> Certyfikaty")
        print("="*47 + "\n")
    else:
        print(f"\nAplikacja: http://localhost:5000")
        print(f"Smartfon:  http://{ip}:5000  (uwaga: mikrofon może być zablokowany!)\n")

    app.run(host="0.0.0.0", port=5000, debug=False, ssl_context=ssl_context, threaded=True)

