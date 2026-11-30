"""Scoped DOD reporting for the production API."""
from contextlib import closing
from datetime import date
import logging
import re

PREFIX = "/api/v1/dod"
LEVELS = ("operations", "local", "national", "global", "apostles")
NODE_FOR_ROLE = {"operations": "local", **{level: level for level in LEVELS[1:]}}
PARENTS = {"local": "national", "national": "global", "global": "apostles"}
SCOPE_COLUMN = {"local": "local_id", "national": "national_id", "global": "global_id", "apostles": "apostles_id"}
REPORT_FIELDS = """r.id, r.title, r.period_start, r.period_end, r.stage, r.closed,
    r.last_action, r.version, r.updated_at, n.name AS origin"""
SCHEMA = """
    CREATE TABLE IF NOT EXISTS dod_nodes (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        level TEXT NOT NULL CHECK (level IN ('local', 'national', 'global', 'apostles')),
        parent_id INTEGER REFERENCES dod_nodes(id),
        church_id INTEGER UNIQUE REFERENCES churches(id),
        CHECK ((level = 'local') = (church_id IS NOT NULL)),
        CHECK ((level = 'apostles') = (parent_id IS NULL))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS dod_nodes_name_scope
        ON dod_nodes (level, COALESCE(parent_id, 0), LOWER(name));
    CREATE TABLE IF NOT EXISTS dod_assignments (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        node_id INTEGER NOT NULL REFERENCES dod_nodes(id),
        role TEXT NOT NULL CHECK (role IN ('operations', 'local', 'national', 'global', 'apostles'))
    );
    CREATE TABLE IF NOT EXISTS dod_reports (
        id SERIAL PRIMARY KEY,
        author_id INTEGER NOT NULL REFERENCES users(id),
        local_id INTEGER NOT NULL REFERENCES dod_nodes(id),
        national_id INTEGER NOT NULL REFERENCES dod_nodes(id),
        global_id INTEGER NOT NULL REFERENCES dod_nodes(id),
        apostles_id INTEGER NOT NULL REFERENCES dod_nodes(id),
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        period_start DATE NOT NULL,
        period_end DATE NOT NULL CHECK (period_end >= period_start),
        stage INTEGER NOT NULL DEFAULT 0 CHECK (stage BETWEEN 0 AND 4),
        closed BOOLEAN NOT NULL DEFAULT FALSE CHECK (NOT closed OR stage = 4),
        last_action TEXT NOT NULL DEFAULT 'draft',
        version INTEGER NOT NULL DEFAULT 1,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS dod_reports_author ON dod_reports (author_id, local_id);
    CREATE INDEX IF NOT EXISTS dod_reports_local ON dod_reports (local_id, stage);
    CREATE INDEX IF NOT EXISTS dod_reports_national ON dod_reports (national_id, stage);
    CREATE INDEX IF NOT EXISTS dod_reports_global ON dod_reports (global_id, stage);
    CREATE INDEX IF NOT EXISTS dod_reports_apostles ON dod_reports (apostles_id, stage);
    CREATE TABLE IF NOT EXISTS dod_events (
        id SERIAL PRIMARY KEY,
        report_id INTEGER NOT NULL REFERENCES dod_reports(id),
        actor_id INTEGER NOT NULL,
        actor_name TEXT NOT NULL,
        from_stage INTEGER NOT NULL,
        to_stage INTEGER NOT NULL,
        action TEXT NOT NULL,
        note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS dod_events_report ON dod_events (report_id, id);
"""


class DODError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def _initialize(cur):
    cur.execute("SELECT to_regclass('dod_events') AS existing")
    if not cur.fetchone()["existing"]:
        cur.execute("SELECT pg_advisory_xact_lock(1331630097)")
        cur.execute(SCHEMA)


def _authenticate(cur, header):
    if not header.startswith("Bearer ") or not header[7:].strip():
        raise DODError("Sign in to open DOD.", 401)
    cur.execute("""
        SELECT u.id, u.role, u.church_id, u.first_name, u.last_name
        FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token = %s AND u.is_active IS TRUE
          AND (s.expires_at IS NULL OR s.expires_at > CURRENT_TIMESTAMP)
        FOR SHARE OF s, u
    """, (header[7:].strip(),))
    user = cur.fetchone()
    if not user:
        raise DODError("Sign in to open DOD.", 401)
    return user


def _assignment(cur, user):
    cur.execute("""
        SELECT a.role, n.id AS node_id, n.name, n.church_id, n.level
        FROM dod_assignments a JOIN dod_nodes n ON n.id = a.node_id
        WHERE a.user_id = %s FOR SHARE OF a
    """, (user["id"],))
    assignment = cur.fetchone()
    if not assignment or user["role"] == "super_admin":
        return None
    if NODE_FOR_ROLE.get(assignment["role"]) != assignment["level"]:
        return None
    if assignment["level"] == "local":
        if assignment["church_id"] != user["church_id"]:
            return None
    elif user["church_id"] is not None:
        return None
    return assignment


def _text(data, key, maximum):
    value = data.get(key)
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > maximum or "\x00" in value:
        raise DODError(f"{key.replace('_', ' ').capitalize()} is required (maximum {maximum} characters).")
    return value.strip()


def _id(data, key):
    value = data.get(key)
    if type(value) is not int or not 0 < value <= 2147483647:
        raise DODError(f"Choose a valid {key.replace('_id', '').replace('_', ' ')}.")
    return value


def _report_input(data):
    title = _text(data, "title", 150)
    body = _text(data, "body", 20000)
    try:
        start = date.fromisoformat(_text(data, "period_start", 10))
        end = date.fromisoformat(_text(data, "period_end", 10))
    except ValueError:
        raise DODError("Enter valid reporting dates.")
    if end < start:
        raise DODError("The reporting period ends before it starts.")
    return title, body, start, end


def _scope(assignment, user):
    role = assignment["role"]
    node = assignment["node_id"]
    if role == "operations":
        return "r.author_id = %s AND r.local_id = %s", (user["id"], node)
    return f"r.{SCOPE_COLUMN[role]} = %s AND r.stage >= %s", (node, LEVELS.index(role))


def _actions(report, assignment):
    if report["closed"] or report["stage"] != LEVELS.index(assignment["role"]):
        return []
    if report["stage"] == 0:
        return ["edit", "submit"]
    if report["stage"] == 4:
        return ["direction", "return"]
    return ["forward", "return"]


def _report(cur, report_id, scope, params, *, for_update=False):
    lock_sql = " FOR UPDATE OF r" if for_update else " FOR SHARE OF r"
    cur.execute(f"""
        SELECT {REPORT_FIELDS}, r.body
        FROM dod_reports r JOIN dod_nodes n ON n.id = r.local_id
        WHERE r.id = %s AND {scope}{lock_sql}
    """, (report_id, *params))
    report = cur.fetchone()
    if not report:
        raise DODError("Report not found.", 404)
    return dict(report)


def _event(cur, report_id, user, from_stage, to_stage, action, note=None):
    actor = " ".join(part for part in (user["first_name"], user["last_name"]) if part) or "Assigned user"
    cur.execute("""
        INSERT INTO dod_events (report_id, actor_id, actor_name, from_stage, to_stage, action, note)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
    """, (report_id, user["id"], actor, from_stage, to_stage, action, note))


def _create_report(cur, assignment, user, data):
    if assignment["role"] != "operations":
        raise DODError("Only Operations can start reports.", 403)
    fields = _report_input(data)
    cur.execute("""
        SELECT l.id AS local_id, n.id AS national_id, g.id AS global_id, a.id AS apostles_id
        FROM dod_nodes l JOIN dod_nodes n ON n.id = l.parent_id
        JOIN dod_nodes g ON g.id = n.parent_id JOIN dod_nodes a ON a.id = g.parent_id
        WHERE l.id = %s AND n.level = 'national' AND g.level = 'global' AND a.level = 'apostles'
    """, (assignment["node_id"],))
    chain = cur.fetchone()
    if not chain:
        raise DODError("The reporting branch is incomplete.", 409)
    cur.execute("""
        INSERT INTO dod_reports (author_id, local_id, national_id, global_id, apostles_id,
                                 title, body, period_start, period_end)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id
    """, (user["id"], *(chain[key] for key in SCOPE_COLUMN.values()), *fields))
    report_id = cur.fetchone()["id"]
    _event(cur, report_id, user, 0, 0, "draft")
    return {"id": report_id}, 201


def _change_report(cur, scope, params, assignment, user, report_id, data, edit=False):
    report = _report(cur, report_id, scope, params, for_update=True)
    if _id(data, "version") != report["version"]:
        raise DODError("This report has changed. Refresh it before continuing.", 409)
    action = "edit" if edit else _text(data, "action", 15)
    if action not in _actions(report, assignment):
        raise DODError("This action is unavailable at the current reporting level.", 403)
    stage = report["stage"]
    if edit:
        cur.execute("""
            UPDATE dod_reports SET title = %s, body = %s, period_start = %s, period_end = %s,
                version = version + 1, updated_at = NOW() WHERE id = %s
        """, (*_report_input(data), report_id))
        _event(cur, report_id, user, stage, stage, action)
    else:
        note = _text(data, "note", 4000) if action != "submit" else None
        next_stage = stage if action == "direction" else stage + (-1 if action == "return" else 1)
        cur.execute("""
            UPDATE dod_reports SET stage = %s, closed = %s, last_action = %s,
                version = version + 1, updated_at = NOW() WHERE id = %s
        """, (next_stage, action == "direction", action, report_id))
        _event(cur, report_id, user, stage, next_stage, action, note)
    return {"id": report_id, "version": report["version"] + 1}, 200


def _admin(cur, method, route, data, hash_password):
    if method == "GET" and route == "/setup":
        cur.execute("SELECT id, name, level, parent_id, church_id FROM dod_nodes ORDER BY id")
        nodes = cur.fetchall()
        cur.execute("SELECT id, name FROM churches ORDER BY name, id")
        churches = cur.fetchall()
        cur.execute("""
            SELECT a.user_id, a.node_id, a.role, u.email, u.is_active
            FROM dod_assignments a JOIN users u ON u.id = a.user_id ORDER BY u.email
        """)
        return {"nodes": nodes, "churches": churches, "assignments": cur.fetchall()}, 200
    if method == "POST" and route == "/nodes":
        name, level = _text(data, "name", 150), _text(data, "level", 16)
        if level not in SCOPE_COLUMN:
            raise DODError("Choose a valid council level.")
        parent_id = _id(data, "parent_id") if level != "apostles" else None
        church_id = _id(data, "church_id") if level == "local" else None
        if parent_id:
            cur.execute("SELECT level FROM dod_nodes WHERE id = %s", (parent_id,))
            parent = cur.fetchone()
            if not parent or parent["level"] != PARENTS[level]:
                raise DODError("Choose a parent council at the next level.")
        if church_id:
            cur.execute("SELECT id FROM churches WHERE id = %s", (church_id,))
            if not cur.fetchone():
                raise DODError("Choose an existing church.")
        cur.execute("""
            INSERT INTO dod_nodes (name, level, parent_id, church_id) VALUES (%s, %s, %s, %s) RETURNING id
        """, (name, level, parent_id, church_id))
        return {"id": cur.fetchone()["id"]}, 201
    if method == "POST" and route in ("/assignments", "/accounts"):
        role, email = _text(data, "role", 16), _text(data, "email", 255).lower()
        node_id = _id(data, "node_id")
        cur.execute("SELECT level, church_id FROM dod_nodes WHERE id = %s", (node_id,))
        node = cur.fetchone()
        if not node or NODE_FOR_ROLE.get(role) != node["level"]:
            raise DODError("This role requires a scope at its own reporting level.")
        if route == "/accounts":
            if node["level"] == "local":
                raise DODError("Use an existing church account for Operations or Local Council.")
            if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
                raise DODError("Enter a valid email address.")
            password = data.get("password")
            if not isinstance(password, str) or not 12 <= len(password) <= 128 or "\x00" in password:
                raise DODError("Set an initial password of 12 to 128 characters.")
            cur.execute("""
                INSERT INTO users (email, password_hash, first_name, last_name, role, church_id)
                VALUES (%s, %s, %s, %s, 'member', NULL) RETURNING id
            """, (email, hash_password(password), _text(data, "first_name", 100), _text(data, "last_name", 100)))
        cur.execute("""
            SELECT id, church_id, role FROM users WHERE LOWER(email) = %s AND is_active IS TRUE FOR SHARE
        """, (email,))
        matches = cur.fetchall()
        if len(matches) != 1 or matches[0]["role"] == "super_admin":
            raise DODError("Choose an existing active church user account.")
        account = matches[0]
        if node["level"] == "local" and account["church_id"] != node["church_id"]:
            raise DODError("Operations and Local Council assignments must belong to the user's church.")
        if node["level"] != "local" and account["church_id"] is not None:
            raise DODError("National, Global, and Apostles roles require a dedicated council account.")
        cur.execute("INSERT INTO dod_assignments (user_id, node_id, role) VALUES (%s, %s, %s)",
                    (account["id"], node_id, role))
        return {"user_id": account["id"]}, 201
    match = re.fullmatch(r"/assignments/([1-9][0-9]{0,9})/revoke", route)
    if method == "POST" and match:
        cur.execute("DELETE FROM dod_assignments WHERE user_id = %s", (int(match[1]),))
        return {"revoked": bool(cur.rowcount)}, 200
    raise DODError("DOD route not found.", 404)


def _dispatch(cur, method, route, query, data, user, hash_password):
    is_admin = user["role"] == "super_admin"
    assignment = _assignment(cur, user)
    if method == "GET" and route == "/context":
        return {"assignment": dict(assignment) if assignment else None, "can_configure": is_admin}, 200
    if route in ("/setup", "/nodes", "/assignments", "/accounts") or route.startswith("/assignments/"):
        if not is_admin:
            raise DODError("Platform administration access required.", 403)
        return _admin(cur, method, route, data, hash_password)
    if not assignment:
        raise DODError("Your account has no DOD reporting assignment.", 403)
    scope, params = _scope(assignment, user)
    if method == "GET" and route == "/reports":
        raw_page = query.get("page", ["1"])[0]
        if not re.fullmatch(r"[1-9][0-9]{0,4}", raw_page):
            raise DODError("Invalid report page.")
        page = int(raw_page)
        cur.execute(f"""
            SELECT {REPORT_FIELDS} FROM dod_reports r JOIN dod_nodes n ON n.id = r.local_id
            WHERE {scope}
            ORDER BY (r.stage = %s AND NOT r.closed) DESC, r.updated_at DESC, r.id DESC
            LIMIT 26 OFFSET %s
        """, (*params, LEVELS.index(assignment["role"]), (page - 1) * 25))
        rows = cur.fetchall()
        return {"items": [dict(row, actions=_actions(row, assignment)) for row in rows[:25]],
                "has_more": len(rows) > 25}, 200
    if method == "POST" and route == "/reports":
        return _create_report(cur, assignment, user, data)
    match = re.fullmatch(r"/reports/([1-9][0-9]{0,9})(/action)?", route)
    if match:
        report_id = int(match[1])
        if method == "GET" and not match[2]:
            report = _report(cur, report_id, scope, params)
            cur.execute("""
                SELECT id, actor_name, from_stage, to_stage, action, note, created_at
                FROM dod_events WHERE report_id = %s ORDER BY id DESC
            """, (report_id,))
            return dict(report, history=cur.fetchall(), actions=_actions(report, assignment)), 200
        if (method == "POST" and match[2]) or (method == "PUT" and not match[2]):
            return _change_report(cur, scope, params, assignment, user, report_id, data, edit=method == "PUT")
    raise DODError("DOD route not found.", 404)


def serve(handler, method, path, query, get_db, get_cursor, hash_password):
    """Handle DOD before demo or legacy routes, using the production account session."""
    from psycopg2 import IntegrityError

    if method in ("POST", "PUT"):
        length = handler.headers.get("Content-Length", "")
        if not length.isdigit() or int(length) > 150000:
            handler.send_json({"error": "Invalid report request size."}, 400)
            return
        data = handler.get_body()
        if not isinstance(data, dict):
            handler.send_json({"error": "Invalid DOD request body."}, 400)
            return
    else:
        data = {}
    authorization = handler.headers.get("Authorization", "")
    if not authorization.startswith("Bearer ") or not authorization[7:].strip():
        handler.send_json({"error": "Sign in to open DOD."}, 401)
        return
    conn = get_db()
    if not conn:
        handler.send_json({"error": "DOD reporting requires the configured database."}, 503)
        return
    try:
        with closing(conn), conn, get_cursor(conn) as cur:
            user = _authenticate(cur, authorization)
            _initialize(cur)
            payload, status = _dispatch(cur, method, path[len(PREFIX):], query, data, user, hash_password)
    except DODError as error:
        payload, status = {"error": str(error)}, error.status
    except IntegrityError:
        payload, status = {"error": "That church, council, or user already has a conflicting assignment."}, 409
    except Exception as error:
        logging.error("DOD request failed (%s)", type(error).__name__)
        payload, status = {"error": "The DOD workspace could not complete this request."}, 500
    handler.send_json(payload, status)
