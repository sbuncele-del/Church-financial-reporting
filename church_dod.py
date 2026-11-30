"""Scoped DOD reporting for the production API."""
from contextlib import closing
from calendar import monthrange
from datetime import date
from decimal import Decimal, InvalidOperation
import logging
import re

PREFIX = "/api/v1/dod"
COUNTRIES = frozenset("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split())
LEVELS = ("operations", "local", "national", "global", "apostles")
CENTRE_ROLES = ("operations", "approver", "reconciler")
REVIEW_WAIT = ("send_review", "bank_return")
LOCKED_ACTIONS = (*REVIEW_WAIT, "approve_amounts")
NODE_FOR_ROLE = {**dict.fromkeys((*CENTRE_ROLES, "system_admin"), "local"), **{level: level for level in LEVELS[1:]}}
PARENTS = {"local": "national", "national": "global", "global": "apostles"}
SCOPE_COLUMN = {"local": "local_id", "national": "national_id", "global": "global_id", "apostles": "apostles_id"}
REPORT_FIELDS = """r.id, r.title, r.period_start, r.period_end, r.stage, r.closed,
    r.last_action, r.version, r.updated_at, n.name AS origin, r.centre_id,
    r.local_id, r.national_id, r.global_id, r.apostles_id, r.income, r.expenses, r.ledger_backed, r.author_id, r.approved_by,
    c.name AS centre, c.responsibility, c.currency"""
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


SCHEMA_V2 = """
    ALTER TABLE dod_nodes ADD COLUMN IF NOT EXISTS country_code CHAR(2);
    CREATE UNIQUE INDEX IF NOT EXISTS dod_national_country ON dod_nodes (country_code) WHERE level = 'national';
    CREATE TABLE IF NOT EXISTS dod_centres (
        id SERIAL PRIMARY KEY,
        local_id INTEGER NOT NULL REFERENCES dod_nodes(id),
        name TEXT NOT NULL,
        responsibility TEXT NOT NULL,
        currency CHAR(3) NOT NULL,
        starts_on DATE NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS dod_centre_responsibility ON dod_centres (local_id, LOWER(name), LOWER(responsibility));
    ALTER TABLE dod_assignments ADD COLUMN IF NOT EXISTS centre_id INTEGER REFERENCES dod_centres(id);
    ALTER TABLE dod_assignments DROP CONSTRAINT IF EXISTS dod_assignments_role_check;
    ALTER TABLE dod_assignments ADD CONSTRAINT dod_assignments_role_check
        CHECK (role IN ('operations', 'reconciler', 'local', 'national', 'global', 'apostles'));
    CREATE TABLE IF NOT EXISTS dod_national_assignments (
        user_id INTEGER NOT NULL REFERENCES dod_assignments(user_id) ON DELETE CASCADE,
        node_id INTEGER NOT NULL REFERENCES dod_nodes(id),
        PRIMARY KEY (user_id, node_id)
    );
    ALTER TABLE dod_reports ADD COLUMN IF NOT EXISTS centre_id INTEGER REFERENCES dod_centres(id);
    ALTER TABLE dod_reports ADD COLUMN IF NOT EXISTS income NUMERIC(21,4);
    ALTER TABLE dod_reports ADD COLUMN IF NOT EXISTS expenses NUMERIC(21,4);
    ALTER TABLE dod_reports ADD COLUMN IF NOT EXISTS bank_reference TEXT;
    ALTER TABLE dod_reports ADD COLUMN IF NOT EXISTS bank_movement NUMERIC(21,4);
    ALTER TABLE dod_reports ADD COLUMN IF NOT EXISTS reconciling_items NUMERIC(21,4);
    ALTER TABLE dod_reports ADD COLUMN IF NOT EXISTS reconciled_by INTEGER;
    CREATE UNIQUE INDEX IF NOT EXISTS dod_report_centre_month ON dod_reports (centre_id, period_start);
    CREATE TABLE IF NOT EXISTS dod_nudges (
        id SERIAL PRIMARY KEY,
        centre_id INTEGER NOT NULL REFERENCES dod_centres(id),
        period_start DATE NOT NULL,
        sender_id INTEGER NOT NULL REFERENCES users(id),
        sender_role TEXT NOT NULL,
        recipient_role TEXT NOT NULL,
        recipient_scope INTEGER NOT NULL,
        note TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        acknowledged_at TIMESTAMPTZ,
        acknowledged_by INTEGER REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS dod_nudge_inbox ON dod_nudges (recipient_role, recipient_scope);
    CREATE UNIQUE INDEX IF NOT EXISTS dod_open_nudge
        ON dod_nudges (centre_id, period_start, recipient_role, recipient_scope) WHERE acknowledged_at IS NULL;
"""

BRANCH = """
    dod_centres c JOIN dod_nodes l ON l.id = c.local_id
    JOIN churches ch ON ch.id = l.church_id
    JOIN dod_nodes n ON n.id = l.parent_id
    JOIN dod_nodes g ON g.id = n.parent_id
    JOIN dod_nodes a ON a.id = g.parent_id
"""

class DODError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def _initialize(cur):
    cur.execute("SELECT to_regclass('dod_report_duty_history') AS existing")
    if cur.fetchone()["existing"]:
        return
    cur.execute("SELECT pg_advisory_xact_lock(1331630097)")
    cur.execute("SELECT to_regclass('dod_report_duty_history') AS existing")
    if cur.fetchone()["existing"]:
        return
    cur.execute("SELECT to_regclass('dod_nudges') AS existing")
    if not cur.fetchone()["existing"]:
        cur.execute(SCHEMA)
        cur.execute(SCHEMA_V2)
    cur.execute("""
        ALTER TABLE dod_reports ADD COLUMN IF NOT EXISTS ledger_backed BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE income_entries ADD COLUMN IF NOT EXISTS dod_report_id INTEGER REFERENCES dod_reports(id);
        ALTER TABLE income_entries ADD COLUMN IF NOT EXISTS captured_by INTEGER;
        ALTER TABLE expense_entries ADD COLUMN IF NOT EXISTS dod_report_id INTEGER REFERENCES dod_reports(id);
        ALTER TABLE expense_entries ADD COLUMN IF NOT EXISTS captured_by INTEGER;
        CREATE INDEX IF NOT EXISTS dod_linked_income_report ON income_entries (dod_report_id);
        CREATE INDEX IF NOT EXISTS dod_linked_expense_report ON expense_entries (dod_report_id);
        ALTER TABLE dod_assignments DROP CONSTRAINT IF EXISTS dod_assignments_role_check;
        ALTER TABLE dod_assignments ADD CONSTRAINT dod_assignments_role_check
            CHECK (role IN ('operations', 'approver', 'reconciler', 'system_admin', 'local', 'national', 'global', 'apostles'));
        ALTER TABLE dod_reports ADD COLUMN IF NOT EXISTS approved_by INTEGER REFERENCES users(id);
        CREATE TABLE IF NOT EXISTS dod_profile_changes (
            id SERIAL PRIMARY KEY,
            actor_id INTEGER NOT NULL REFERENCES users(id),
            user_id INTEGER NOT NULL REFERENCES users(id),
            previous_email TEXT NOT NULL,
            new_email TEXT NOT NULL,
            changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS dod_report_duty_history ON dod_events (report_id, actor_id, action);
    """)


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
        SELECT a.role, n.id AS node_id, n.name, n.church_id, n.level, a.centre_id, n.country_code,
               c.name AS centre, c.responsibility, c.currency
        FROM dod_assignments a JOIN dod_nodes n ON n.id = a.node_id
        LEFT JOIN dod_centres c ON c.id = a.centre_id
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
    assignment = dict(assignment, node_ids=[assignment["node_id"]])
    if assignment["role"] in CENTRE_ROLES and not assignment["centre_id"]:
        return None
    if assignment["role"] == "national":
        cur.execute("SELECT node_id FROM dod_national_assignments WHERE user_id = %s", (user["id"],))
        assignment["node_ids"].extend(row["node_id"] for row in cur.fetchall())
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


def _month(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", value):
        raise DODError("Choose a reporting month.")
    try:
        return date.fromisoformat(value + "-01")
    except ValueError:
        raise DODError("Choose a reporting month.")


def _money(data, key, *, signed=False):
    value = data.get(key)
    if not isinstance(value, str) or not re.fullmatch(r"-?[0-9]{1,16}(\.[0-9]{1,4})?", value):
        raise DODError(f"Enter a valid amount for {key.replace('_', ' ')}.")
    try:
        amount = Decimal(value).quantize(Decimal("0.0001"))
    except InvalidOperation:
        raise DODError("Invalid monetary amount.")
    if not signed and amount < 0:
        raise DODError("Income and expenses must be entered as positive amounts.")
    return amount


def _scope(assignment, user):
    role = assignment["role"]
    node = assignment["node_id"]
    if role == "operations":
        return "r.author_id = %s AND r.centre_id = %s", (user["id"], assignment["centre_id"])
    if role in ("approver", "reconciler"):
        visible = LOCKED_ACTIONS if role == "approver" else ("approve_amounts",)
        return "r.centre_id = %s AND (r.stage >= 1 OR r.last_action = ANY(%s))", (assignment["centre_id"], list(visible))
    if role == "national":
        return "r.national_id = ANY(%s) AND r.stage >= 2", (assignment["node_ids"],)
    if role in ("global", "apostles"):
        return "r.stage >= %s", (LEVELS.index(role),)
    return "r.local_id = %s AND r.stage >= 1", (node,)


def _actions(report, assignment):
    role, stage = assignment["role"], report["stage"]
    if report["closed"]:
        return []
    if role == "operations" and stage == 0 and report["last_action"] not in LOCKED_ACTIONS:
        return ["edit", "send_review"]
    if role == "approver" and stage == 0 and report["last_action"] in REVIEW_WAIT:
        return ["approve_amounts", "review_return"]
    if role == "reconciler" and stage == 0 and report["last_action"] == "approve_amounts" and report["approved_by"] is not None:
        return ["reconcile", "bank_return"]
    if role not in LEVELS or stage == 0 or stage != LEVELS.index(role):
        return []
    if report[SCOPE_COLUMN[role]] not in assignment["node_ids"]:
        return []
    return ["direction", "return"] if stage == 4 else ["forward", "return"]


def _report(cur, report_id, scope, params, *, for_update=False):
    lock_sql = " FOR UPDATE OF r" if for_update else " FOR SHARE OF r"
    cur.execute(f"""
        SELECT {REPORT_FIELDS}, r.body, r.bank_reference, r.bank_movement, r.reconciling_items
        FROM dod_reports r JOIN dod_nodes n ON n.id = r.local_id JOIN dod_centres c ON c.id = r.centre_id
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


def _monthly_report(cur, assignment, user, start, title=None, body=None):
    if assignment["role"] != "operations":
        raise DODError("Only the assigned capturer can prepare a centre report.", 403)
    cur.execute(f"""
        SELECT l.id AS local_id, n.id AS national_id, g.id AS global_id, a.id AS apostles_id, c.starts_on
        FROM {BRANCH}
        WHERE c.id = %s AND l.id = %s AND n.country_code IS NOT NULL
    """, (assignment["centre_id"], assignment["node_id"]))
    chain = cur.fetchone()
    if not chain:
        raise DODError("The reporting branch is incomplete.", 409)
    if start < chain["starts_on"]:
        raise DODError("This reporting month precedes the centre’s reporting start.")
    end = start.replace(day=monthrange(start.year, start.month)[1])
    cur.execute("""
        INSERT INTO dod_reports (author_id, local_id, national_id, global_id, apostles_id,
                                 centre_id, title, body, period_start, period_end, income, expenses, ledger_backed)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 0, 0, TRUE)
        ON CONFLICT (centre_id, period_start) DO NOTHING RETURNING id
    """, (user["id"], *(chain[key] for key in SCOPE_COLUMN.values()), assignment["centre_id"],
          title or start.strftime('%B %Y financial report'), body or "Monthly totals from centre Income and Expenses.", start, end))
    created = cur.fetchone()
    if created:
        _event(cur, created["id"], user, 0, 0, "draft")
    cur.execute("""
        SELECT id, stage, last_action, closed, ledger_backed, author_id, period_start
        FROM dod_reports WHERE centre_id = %s AND period_start = %s FOR UPDATE
    """, (assignment["centre_id"], start))
    return cur.fetchone(), bool(created)


def _create_report(cur, assignment, user, data):
    month = _month(data.get("month"))
    report, created = _monthly_report(cur, assignment, user, month, _text(data, "title", 150), _text(data, "body", 20000))
    if not created:
        raise DODError("This centre already has a report for that month. Open it from your reports list.", 409)
    return {"id": report["id"]}, 201


def _ledger_editable(report):
    return report["ledger_backed"] and report["stage"] == 0 and report["last_action"] not in LOCKED_ACTIONS and not report["closed"]


def _refresh_totals(cur, report_id):
    cur.execute("""
        UPDATE dod_reports SET
            income = (SELECT COALESCE(SUM(amount), 0) FROM income_entries WHERE dod_report_id = %s),
            expenses = (SELECT COALESCE(SUM(amount), 0) FROM expense_entries WHERE dod_report_id = %s),
            version = version + 1, updated_at = NOW()
        WHERE id = %s
    """, (report_id, report_id, report_id))


def _report_entries(cur, report_id):
    cur.execute("""
        SELECT ie.id, ie.date, ie.amount, ie.description, ic.name AS category, 'Income' AS kind
        FROM income_entries ie LEFT JOIN income_categories ic ON ic.id = ie.category_id WHERE ie.dod_report_id = %s
        UNION ALL
        SELECT ee.id, ee.date, ee.amount, ee.description, ec.name AS category, 'Expense' AS kind
        FROM expense_entries ee LEFT JOIN expense_categories ec ON ec.id = ee.category_id WHERE ee.dod_report_id = %s
        ORDER BY date, kind, id
    """, (report_id, report_id))
    return cur.fetchall()


def _ensure_separate_duty(cur, report_id, user_id, role):
    cur.execute("""
        SELECT
            EXISTS (SELECT 1 FROM dod_reports WHERE id = %(report)s AND author_id = %(actor)s)
            OR EXISTS (SELECT 1 FROM income_entries WHERE dod_report_id = %(report)s AND captured_by = %(actor)s)
            OR EXISTS (SELECT 1 FROM expense_entries WHERE dod_report_id = %(report)s AND captured_by = %(actor)s)
            OR EXISTS (SELECT 1 FROM dod_events WHERE report_id = %(report)s AND actor_id = %(actor)s
                       AND action IN ('capture_entry', 'send_review')) AS captured,
            EXISTS (SELECT 1 FROM dod_events WHERE report_id = %(report)s AND actor_id = %(actor)s
                    AND action IN ('approve_amounts', 'review_return')) AS reviewed,
            EXISTS (SELECT 1 FROM dod_events WHERE report_id = %(report)s AND actor_id = %(actor)s
                    AND action IN ('reconcile', 'bank_return')) AS reconciled
    """, {"report": report_id, "actor": user_id})
    used = cur.fetchone()
    by_role = {"operations": "captured", "approver": "reviewed", "reconciler": "reconciled"}
    if any(used[field] for duty, field in by_role.items() if duty != role):
        raise DODError("Capture, approval and reconciliation must be performed by different people on this report.", 403)


def _change_report(cur, scope, params, assignment, user, report_id, data, edit=False):
    report = _report(cur, report_id, scope, params, for_update=True)
    if _id(data, "version") != report["version"]:
        raise DODError("This report has changed. Refresh it before continuing.", 409)
    action = "edit" if edit else _text(data, "action", 15)
    if (action == "edit" and not edit) or action not in _actions(report, assignment):
        raise DODError("This action is unavailable at the current reporting level.", 403)
    stage = report["stage"]
    if stage == 0:
        _ensure_separate_duty(cur, report_id, user["id"], assignment["role"])
    if edit:
        cur.execute("""
            UPDATE dod_reports SET title = %s, body = %s,
                version = version + 1, updated_at = NOW() WHERE id = %s
        """, (_text(data, "title", 150), _text(data, "body", 20000), report_id))
        _event(cur, report_id, user, stage, stage, action)
    else:
        if action == "send_review":
            cur.execute("""
                SELECT a.role FROM dod_assignments a JOIN users u ON u.id = a.user_id
                WHERE u.is_active IS TRUE AND u.church_id = %s AND u.role <> 'super_admin' AND a.user_id <> %s
                  AND ((a.centre_id = %s AND a.role IN ('approver', 'reconciler'))
                       OR (a.node_id = %s AND a.role = 'system_admin'))
            """, (user["church_id"], user["id"], report["centre_id"], report["local_id"]))
            assigned = {row["role"] for row in cur.fetchall()}
            if not {"approver", "reconciler", "system_admin"} <= assigned:
                raise DODError("Before submitting, assign an active approver, bank reconciler and system administrator to support this centre.", 409)
        if action == "approve_amounts":
            cur.execute("UPDATE dod_reports SET approved_by = %s WHERE id = %s", (user["id"], report_id))
        if action == "reconcile":
            if report["approved_by"] == user["id"]:
                raise DODError("A different person must reconcile the approved amounts.", 403)
            reference = _text(data, "bank_reference", 160)
            bank = _money(data, "bank_movement", signed=True)
            adjustments = _money(data, "reconciling_items", signed=True)
            if report["income"] is None or report["expenses"] is None:
                raise DODError("This report is missing captured amounts.", 409)
            if report["income"] - report["expenses"] != bank + adjustments:
                raise DODError("The approved net amount must match bank movement plus signed reconciling items.")
            cur.execute("""
                UPDATE dod_reports SET bank_reference = %s, bank_movement = %s, reconciling_items = %s,
                    reconciled_by = %s WHERE id = %s
            """, (reference, bank, adjustments, user["id"], report_id))
        note = None if action == "send_review" else _text(data, "note", 4000)
        next_stage = stage + (1 if action in ("reconcile", "forward") else -1 if action == "return" else 0)
        cur.execute("""
            UPDATE dod_reports SET stage = %s, closed = %s, last_action = %s,
              bank_reference = CASE WHEN %s = 0 THEN NULL ELSE bank_reference END,
              bank_movement = CASE WHEN %s = 0 THEN NULL ELSE bank_movement END,
              reconciling_items = CASE WHEN %s = 0 THEN NULL ELSE reconciling_items END,
              reconciled_by = CASE WHEN %s = 0 THEN NULL ELSE reconciled_by END,
              approved_by = CASE WHEN %s = 0 AND %s <> 'approve_amounts' THEN NULL ELSE approved_by END,
              version = version + 1, updated_at = NOW() WHERE id = %s
        """, (next_stage, action == "direction", action, next_stage, next_stage, next_stage, next_stage,
              next_stage, action, report_id))
        if stage == 1 and action in ("forward", "return"):
            cur.execute("UPDATE expense_entries SET is_approved = %s WHERE dod_report_id = %s", (action == "forward", report_id))
        _event(cur, report_id, user, stage, next_stage, action, note)
    return {"id": report_id, "version": report["version"] + 1}, 200


LEDGER_PATH = re.compile(r"^/api/v1/finance/(income|expenses)(?:/([1-9][0-9]{0,9}))?$")
_FIELDS = {
    "income": {"category_id", "amount", "description", "date", "payment_method", "member_id", "is_anonymous", "reference_number"},
    "expenses": {"category_id", "amount", "description", "date", "payment_method", "payee_name", "payee_type",
                 "reference_number", "invoice_number", "is_approved"},
}
_TEXT_LIMITS = {"description": 10000, "payment_method": 50, "reference_number": 100,
                "invoice_number": 100, "payee_name": 255, "payee_type": 100}


def finance_access(cur, authorization):
    user = _authenticate(cur, authorization)
    _initialize(cur)
    return user, _assignment(cur, user)


def centre_finance_only(assignment):
    return bool(assignment and assignment["role"] in CENTRE_ROLES)


def technical_account(assignment):
    return bool(assignment and assignment["role"] == "system_admin")


def can_read_finance(user, assignment):
    if assignment:
        return assignment["role"] in (*CENTRE_ROLES, "local")
    return user["role"] in ("admin", "finance", "super_admin")


def _ledger_values(cur, kind, data, church_id, create):
    fields = {key: data[key] for key in _FIELDS[kind] if key in data}
    if create:
        fields.setdefault("date", date.today().isoformat())
        fields.setdefault("payment_method", "cash" if kind == "income" else "check")
        if "amount" not in fields or "category_id" not in fields:
            raise DODError("Amount and category are required.")
    if "date" in fields:
        try:
            fields["date"] = date.fromisoformat(fields["date"])
        except (ValueError, TypeError):
            raise DODError("Enter a valid transaction date.")
    if "amount" in fields:
        amount = _money({"amount": str(fields["amount"])}, "amount")
        if not 0 < amount <= Decimal("999999999.99") or amount != amount.quantize(Decimal("0.01")):
            raise DODError("Enter a positive amount with up to two decimal places.")
        fields["amount"] = amount
    if "category_id" in fields:
        category = _id(fields, "category_id")
        categories = "income_categories" if kind == "income" else "expense_categories"
        cur.execute(f"SELECT id FROM {categories} WHERE id = %s AND church_id = %s", (category, church_id))
        if not cur.fetchone():
            raise DODError("Choose a category belonging to this church.")
    if fields.get("member_id") is not None:
        cur.execute("SELECT id FROM members WHERE id = %s AND church_id = %s", (_id(fields, "member_id"), church_id))
        if not cur.fetchone():
            raise DODError("Choose a donor belonging to this church.")
    for key, maximum in _TEXT_LIMITS.items():
        if key in fields and fields[key] is not None:
            if not isinstance(fields[key], str) or len(fields[key]) > maximum or "\x00" in fields[key]:
                raise DODError(f"Enter a valid {key.replace('_', ' ')}.")
    for key in ("is_anonymous", "is_approved"):
        if key in fields and type(fields[key]) is not bool:
            raise DODError(f"Invalid {key.replace('_', ' ')} setting.")
    return fields


def _ledger(cur, method, route, query, data, user, assignment):
    kind, raw_id = route.groups()
    table, categories = ("income_entries", "income_categories") if kind == "income" else ("expense_entries", "expense_categories")
    church_id = user["church_id"]
    if church_id is None:
        raise DODError("Transaction access requires a local church account.", 403)
    role = assignment["role"] if assignment else None
    if not can_read_finance(user, assignment):
        raise DODError("Finance access requires a finance assignment.", 403)
    if method == "GET":
        filters = ["e.church_id = %s"]
        params = [church_id]
        if role == "operations":
            filters += ["r.centre_id = %s", "e.captured_by = %s"]
            params += [assignment["centre_id"], user["id"]]
        elif role in ("approver", "reconciler"):
            scope, scope_params = _scope(assignment, user)
            filters.append(scope)
            params.extend(scope_params)
        else:
            filters += ["(e.dod_report_id IS NULL OR r.reconciled_by IS NOT NULL)"]
        if raw_id:
            filters += ["e.id = %s"]
            params += [int(raw_id)]
        for key, column, comparison in (("start_date", "date", ">="), ("end_date", "date", "<="),
                                         ("category_id", "category_id", "="), ("member_id", "member_id", "="),
                                         ("is_approved", "is_approved", "=")):
            if key in query and (key in ("start_date", "end_date", "category_id") or column in _FIELDS[kind]):
                filters.append(f"e.{column} {comparison} %s")
                params.append(query[key][0])
        cur.execute(f"""
            SELECT e.*, category.name AS category_name, c.currency AS reporting_currency,
                   CASE WHEN e.dod_report_id IS NULL THEN %s
                        WHEN %s AND e.captured_by = %s THEN r.stage = 0 AND NOT (r.last_action = ANY(%s)) AND NOT r.closed
                        ELSE FALSE END AS can_edit
            FROM {table} e LEFT JOIN {categories} category ON category.id = e.category_id
            LEFT JOIN dod_reports r ON r.id = e.dod_report_id
            LEFT JOIN dod_centres c ON c.id = r.centre_id
            WHERE {" AND ".join(filters)} ORDER BY e.date DESC, e.id DESC
        """, (user["role"] in ("admin", "finance"), role == "operations", user["id"], list(LOCKED_ACTIONS), *params))
        records = cur.fetchall()
        if raw_id and not records:
            raise DODError("Transaction not found.", 404)
        return (records[0] if raw_id else records), 200

    if role in ("approver", "reconciler") or (role != "operations" and user["role"] not in ("admin", "finance")):
        raise DODError("This account cannot change transactions.", 403)
    if role == "operations" and "is_approved" in data:
        raise DODError("The capturer cannot approve a centre transaction.", 403)
    if method == "POST" and raw_id is None:
        fields = _ledger_values(cur, kind, data, church_id, create=True)
        report = None
        if role == "operations":
            report, _ = _monthly_report(cur, assignment, user, fields["date"].replace(day=1))
            if not report["ledger_backed"]:
                raise DODError("This month has an earlier manually prepared report. Record linked transactions in the next reporting month.", 409)
            if not _ledger_editable(report):
                raise DODError("This month is in review or closed. Entries can change once it is returned.", 409)
            _ensure_separate_duty(cur, report["id"], user["id"], role)
            fields.update(dod_report_id=report["id"], captured_by=user["id"])
        if kind == "expenses":
            fields["is_approved"] = role != "operations"
        fields["church_id"] = church_id
        cur.execute(f"INSERT INTO {table} ({', '.join(fields)}) VALUES ({', '.join(['%s'] * len(fields))}) RETURNING *",
                    tuple(fields.values()))
        entry = cur.fetchone()
        if report:
            cur.execute("""
                SELECT 1 FROM dod_events
                WHERE report_id = %s AND actor_id = %s AND action = 'capture_entry' LIMIT 1
            """, (report["id"], user["id"]))
            if not cur.fetchone():
                _event(cur, report["id"], user, 0, 0, "capture_entry")
            _refresh_totals(cur, report["id"])
        return entry, 201

    if method not in ("PUT", "DELETE") or not raw_id:
        raise DODError("Transaction route not found.", 404)
    row_id = int(raw_id)
    cur.execute(f"SELECT dod_report_id, captured_by FROM {table} WHERE id = %s AND church_id = %s", (row_id, church_id))
    entry = cur.fetchone()
    if not entry:
        raise DODError("Transaction not found.", 404)
    report = None
    if role == "operations":
        if entry["captured_by"] != user["id"] or entry["dod_report_id"] is None:
            raise DODError("Transaction not found.", 404)
        cur.execute("""
            SELECT id, period_start, stage, last_action, closed, ledger_backed
            FROM dod_reports WHERE id = %s AND centre_id = %s FOR UPDATE
        """, (entry["dod_report_id"], assignment["centre_id"]))
        report = cur.fetchone()
        if not report:
            raise DODError("Transaction not found.", 404)
        if not _ledger_editable(report):
            raise DODError("This month is in review or closed. Entries can change once it is returned.", 409)
        _ensure_separate_duty(cur, report["id"], user["id"], role)
    elif entry["dod_report_id"] is not None:
        raise DODError("This entry is governed by its centre reporting workflow.", 403)

    if method == "DELETE":
        cur.execute(f"DELETE FROM {table} WHERE id = %s AND church_id = %s RETURNING id", (row_id, church_id))
        changed = cur.fetchone()
    else:
        fields = _ledger_values(cur, kind, data, church_id, create=False)
        if not fields:
            raise DODError("No transaction fields to update.")
        if report and "date" in fields and fields["date"].replace(day=1) != report["period_start"]:
            raise DODError("A linked entry must stay in its reporting month. Record it in the correct month after removing the original.")
        cur.execute(f"UPDATE {table} SET {', '.join(field + ' = %s' for field in fields)} WHERE id = %s AND church_id = %s RETURNING *",
                    (*fields.values(), row_id, church_id))
        changed = cur.fetchone()
    if not changed:
        raise DODError("Transaction not found.", 404)
    if report:
        _refresh_totals(cur, report["id"])
    return (changed if method == "PUT" else {"deleted": True}), 200


def serve_ledger(handler, method, route, query, get_db, get_cursor):
    from psycopg2 import DataError, IntegrityError

    authorization = handler.headers.get("Authorization", "")
    if not authorization.startswith("Bearer ") or not authorization[7:].strip():
        handler.send_json({"error": "Sign in to open the transaction register."}, 401)
        return
    if method in ("POST", "PUT"):
        length = handler.headers.get("Content-Length", "")
        if not length.isdigit() or int(length) > 100000:
            handler.send_json({"error": "Invalid transaction request size."}, 400)
            return
    conn = get_db()
    if not conn:
        handler.send_json({"error": "The transaction register is unavailable."}, 503)
        return
    try:
        with closing(conn), conn, get_cursor(conn) as cur:
            user, assignment = finance_access(cur, authorization)
            data = handler.get_body() if method in ("POST", "PUT") else {}
            if not isinstance(data, dict):
                raise DODError("Invalid transaction body.")
            payload, status = _ledger(cur, method, route, query, data, user, assignment)
    except DODError as error:
        payload, status = {"error": str(error)}, error.status
    except (DataError, IntegrityError):
        payload, status = {"error": "Invalid transaction fields or references."}, 400
    except Exception as error:
        logging.error("Transaction register request failed (%s)", type(error).__name__)
        payload, status = {"error": "The transaction could not be processed."}, 500
    handler.send_json(payload, status)


NUDGE_TARGETS = {
    "approver": ("operations", "c.id"), "reconciler": ("approver", "c.id"), "local": ("reconciler", "c.id"),
    "national": ("local", "l.id"), "global": ("national", "n.id"), "apostles": ("global", "g.id"),
}


def _progress_scope(assignment):
    role = assignment["role"]
    if role in CENTRE_ROLES:
        return "c.id = %s", (assignment["centre_id"],)
    if role == "local":
        return "l.id = %s", (assignment["node_id"],)
    if role == "national":
        return "n.id = ANY(%s)", (assignment["node_ids"],)
    return "TRUE", ()


def _hold(row):
    if row["closed"]:
        return "complete"
    stage = row["stage"]
    if stage is None:
        return "missing"
    if stage == 0:
        if row["last_action"] in REVIEW_WAIT:
            return "approver"
        return "reconciler" if row["last_action"] == "approve_amounts" else "operations"
    return LEVELS[stage]


def _can_nudge(row, assignment):
    role = assignment["role"]
    if role not in NUDGE_TARGETS or row["closed"]:
        return False
    if role == "approver":
        return _hold(row) in ("missing", "operations")
    if role == "reconciler":
        return _hold(row) in ("missing", "operations", "approver")
    if role in ("global", "apostles") and row[role + "_id"] not in assignment["node_ids"]:
        return False
    return (row["stage"] or 0) < LEVELS.index(role)


def _board(cur, query, assignment):
    month = _month(query.get("month", [date.today().strftime("%Y-%m")])[0])
    country = query.get("country", [""])[0]
    if country and country not in COUNTRIES:
        raise DODError("Choose a valid country.")
    raw_church = query.get("church", [""])[0]
    if raw_church and not re.fullmatch(r"[1-9][0-9]{0,9}", raw_church):
        raise DODError("Choose a valid local church.")
    church = int(raw_church) if raw_church else None
    scope, params = _progress_scope(assignment)
    cur.execute(f"""
        SELECT c.id AS centre_id, c.name AS centre, c.responsibility, c.currency,
               l.id AS church_id, ch.name AS church, n.country_code AS country,
               n.id AS national_id, g.id AS global_id, a.id AS apostles_id
        FROM {BRANCH}
        WHERE {scope}
        ORDER BY n.country_code, ch.name, c.name, c.responsibility
    """, params)
    branches = cur.fetchall()
    role = assignment["role"]
    if role in ("national", "global", "apostles"):
        cur.execute("""
            SELECT country_code FROM dod_nodes
            WHERE level = 'national' AND country_code IS NOT NULL AND (%s OR id = ANY(%s))
            ORDER BY country_code
        """, (role != "national", assignment["node_ids"]))
        countries = [row["country_code"] for row in cur.fetchall()]
    else:
        countries = sorted({row["country"] for row in branches if row["country"]})
    churches = {row["church_id"]: {"id": row["church_id"], "name": row["church"], "country": row["country"]}
                for row in branches if not country or row["country"] == country}
    setup_gaps = []
    if role not in CENTRE_ROLES:
        cur.execute("""
            SELECT l.id, ch.name AS name, n.country_code AS country
            FROM dod_nodes l JOIN churches ch ON ch.id = l.church_id JOIN dod_nodes n ON n.id = l.parent_id
            WHERE l.level = 'local' AND n.country_code IS NOT NULL
            AND (%s <> 'local' OR l.id = %s)
            AND (%s <> 'national' OR n.id = ANY(%s))
            AND (%s = '' OR n.country_code = %s)
            AND NOT EXISTS (SELECT 1 FROM dod_centres c WHERE c.local_id = l.id)
            ORDER BY ch.name
        """, (role, assignment["node_id"], role, assignment["node_ids"], country, country))
        for gap in cur.fetchall():
            churches[gap["id"]] = gap
            if church is None or gap["id"] == church:
                setup_gaps.append(gap)
    cur.execute(f"""
        SELECT c.id AS centre_id, c.name AS centre, c.responsibility, c.currency,
               l.id AS church_id, ch.name AS church, n.country_code AS country,
               n.id AS national_id, g.id AS global_id, a.id AS apostles_id,
               r.stage, r.closed, r.last_action,
               EXISTS (SELECT 1 FROM dod_nudges m WHERE m.centre_id = c.id AND m.period_start = %s
                   AND m.sender_role = %s AND m.acknowledged_at IS NULL) AS nudge_pending,
               CASE WHEN r.reconciled_by IS NOT NULL THEN r.income END AS income,
               CASE WHEN r.reconciled_by IS NOT NULL THEN r.expenses END AS expenses
        FROM {BRANCH}
        LEFT JOIN dod_reports r ON r.centre_id = c.id AND r.period_start = %s
        WHERE c.starts_on <= %s AND {scope}
          AND (%s = '' OR n.country_code = %s)
          AND (%s::integer IS NULL OR l.id = %s)
        ORDER BY n.country_code, ch.name, c.name, c.responsibility
    """, (month, role, month, month, *params, country, country, church, church))
    rows = [dict(row, hold=_hold(row), can_nudge=_can_nudge(row, assignment)) for row in cur.fetchall()]
    totals = {}
    for row in rows:
        values = totals.setdefault((row["church_id"], row["currency"]), {
            "church": row["church"], "country": row["country"], "currency": row["currency"],
            "expected": 0, "received": 0, "closed": 0, "income": Decimal(0), "expenses": Decimal(0),
        })
        values["expected"] += 1
        values["closed"] += int(bool(row["closed"]))
        if row["income"] is not None:
            values["received"] += 1
            values["income"] += row["income"]
            values["expenses"] += row["expenses"]
    summary = {}
    for values in totals.values():
        values["net"] = values["income"] - values["expenses"]
        if values["received"]:
            aggregate = summary.setdefault(values["currency"], {
                "currency": values["currency"], "income": Decimal(0), "expenses": Decimal(0), "net": Decimal(0),
            })
            for field in ("income", "expenses", "net"):
                aggregate[field] += values[field]
    inbox_scope = [assignment["centre_id"]] if role in CENTRE_ROLES else assignment["node_ids"]
    cur.execute("""
        SELECT m.id, m.sender_role, m.note, m.period_start, m.created_at,
               c.name AS centre, c.responsibility, l.name AS church, n.country_code AS country
        FROM dod_nudges m JOIN dod_centres c ON c.id = m.centre_id
        JOIN dod_nodes l ON l.id = c.local_id JOIN dod_nodes n ON n.id = l.parent_id
        WHERE m.recipient_role = %s AND m.recipient_scope = ANY(%s)
          AND m.acknowledged_at IS NULL
        ORDER BY m.created_at DESC LIMIT 100
    """, (role, inbox_scope))
    inbox = cur.fetchall()
    return {"rows": rows, "countries": countries, "churches": list(churches.values()),
            "performance": list(totals.values()), "summary": list(summary.values()), "inbox": inbox, "setup_gaps": setup_gaps}, 200


def _nudge(cur, assignment, user, data):
    role = assignment["role"]
    if role not in NUDGE_TARGETS:
        raise DODError("This role cannot nudge another reporting level.", 403)
    month = _month(data.get("month"))
    centre_id = _id(data, "centre_id")
    note = _text(data, "note", 2000)
    recipient, column = NUDGE_TARGETS[role]
    scope, params = _progress_scope(assignment)
    cur.execute(f"""
        SELECT {column} AS destination, g.id AS global_id, a.id AS apostles_id,
               r.stage, r.closed, r.last_action
        FROM {BRANCH}
        LEFT JOIN dod_reports r ON r.centre_id = c.id AND r.period_start = %s
        WHERE c.id = %s AND c.starts_on <= %s AND {scope}
    """, (month, centre_id, month, *params))
    row = cur.fetchone()
    if not row:
        raise DODError("Centre not found for this reporting month.", 404)
    if not _can_nudge(row, assignment):
        raise DODError("This report is outside your follow-up responsibility.", 403)
    cur.execute("""
        INSERT INTO dod_nudges (centre_id, period_start, sender_id, sender_role, recipient_role, recipient_scope, note)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (centre_id, period_start, recipient_role, recipient_scope)
        WHERE acknowledged_at IS NULL DO NOTHING RETURNING id
    """, (centre_id, month, user["id"], role, recipient, row["destination"], note))
    result = cur.fetchone()
    if not result:
        raise DODError("An unacknowledged nudge is already with the next level.", 409)
    return {"id": result["id"], "recipient_role": recipient}, 201


def _acknowledge(cur, assignment, user, nudge_id):
    role = assignment["role"]
    scopes = [assignment["centre_id"]] if role in CENTRE_ROLES else assignment["node_ids"]
    cur.execute("""
        UPDATE dod_nudges SET acknowledged_at = NOW(), acknowledged_by = %s
        WHERE id = %s AND recipient_role = %s AND recipient_scope = ANY(%s) AND acknowledged_at IS NULL
    """, (user["id"], nudge_id, role, scopes))
    if not cur.rowcount:
        raise DODError("Open nudge not found.", 404)
    return {"acknowledged": True}, 200


def _admin(cur, method, route, data, hash_password):
    if method == "GET" and route == "/setup":
        cur.execute("SELECT id, name, level, parent_id, church_id, country_code FROM dod_nodes ORDER BY id")
        nodes = cur.fetchall()
        cur.execute("SELECT id, name FROM churches ORDER BY name, id")
        churches = cur.fetchall()
        cur.execute("SELECT id, local_id, name, responsibility, currency, starts_on FROM dod_centres ORDER BY id")
        centres = cur.fetchall()
        cur.execute("""
            SELECT a.user_id, a.node_id, a.role, a.centre_id, u.email, u.is_active,
                ARRAY(SELECT extra.node_id FROM dod_national_assignments extra WHERE extra.user_id = a.user_id) AS extra_nodes
            FROM dod_assignments a JOIN users u ON u.id = a.user_id ORDER BY u.email
        """)
        return {"nodes": nodes, "churches": churches, "centres": centres, "assignments": cur.fetchall()}, 200
    if method == "POST" and route == "/nodes":
        name, level = _text(data, "name", 150), _text(data, "level", 16)
        if level not in SCOPE_COLUMN:
            raise DODError("Choose a valid council level.")
        parent_id = _id(data, "parent_id") if level != "apostles" else None
        church_id = _id(data, "church_id") if level == "local" else None
        country = _text(data, "country_code", 2) if level == "national" else None
        if country and country not in COUNTRIES:
            raise DODError("Choose a valid country for the National Church Council.")
        if level in ("global", "apostles"):
            cur.execute("SELECT pg_advisory_xact_lock(1331630098)")
            cur.execute("SELECT id FROM dod_nodes WHERE level = %s", (level,))
            if cur.fetchone():
                raise DODError("Use the existing shared council at this level.", 409)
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
            INSERT INTO dod_nodes (name, level, parent_id, church_id, country_code)
            VALUES (%s, %s, %s, %s, %s) RETURNING id
        """, (name, level, parent_id, church_id, country))
        return {"id": cur.fetchone()["id"]}, 201
    if method == "POST" and route == "/centres":
        local_id = _id(data, "local_id")
        name = _text(data, "name", 150)
        responsibility = _text(data, "responsibility", 150)
        currency = _text(data, "currency", 3).upper()
        starts_on = _month(data.get("month"))
        if not re.fullmatch(r"[A-Z]{3}", currency):
            raise DODError("Enter a three-letter currency code.")
        cur.execute("SELECT id FROM dod_nodes WHERE id = %s AND level = 'local'", (local_id,))
        if not cur.fetchone():
            raise DODError("Choose an existing Local Church Council.")
        cur.execute("""
            INSERT INTO dod_centres (local_id, name, responsibility, currency, starts_on)
            VALUES (%s, %s, %s, %s, %s) RETURNING id
        """, (local_id, name, responsibility, currency, starts_on))
        return {"id": cur.fetchone()["id"]}, 201
    if method == "POST" and route in ("/assignments", "/accounts"):
        role, email = _text(data, "role", 16), _text(data, "email", 255).lower()
        node_id = _id(data, "node_id")
        cur.execute("SELECT level, church_id FROM dod_nodes WHERE id = %s", (node_id,))
        node = cur.fetchone()
        if not node or NODE_FOR_ROLE.get(role) != node["level"]:
            raise DODError("This role requires a scope at its own reporting level.")
        centre_id = _id(data, "centre_id") if role in CENTRE_ROLES else None
        if centre_id:
            cur.execute("SELECT id FROM dod_centres WHERE id = %s AND local_id = %s", (centre_id, node_id))
            if not cur.fetchone():
                raise DODError("Choose a centre responsibility under this Local Church Council.")
        extra_nodes = data.get("extra_nodes", [])
        if not isinstance(extra_nodes, list) or len(extra_nodes) > 250:
            raise DODError("Choose valid additional country councils.")
        extra_nodes = sorted({_id({"node_id": value}, "node_id") for value in extra_nodes} - {node_id})
        if extra_nodes:
            if role != "national":
                raise DODError("Additional country scopes are only for a National Council role.")
            cur.execute("SELECT id FROM dod_nodes WHERE id = ANY(%s) AND level = 'national' AND country_code IS NOT NULL", (extra_nodes,))
            if len(cur.fetchall()) != len(extra_nodes):
                raise DODError("Choose valid additional country councils.")
        if route == "/accounts":
            if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
                raise DODError("Enter a valid email address.")
            password = data.get("password")
            if not isinstance(password, str) or not 12 <= len(password) <= 128 or "\x00" in password:
                raise DODError("Set an initial password of 12 to 128 characters.")
            cur.execute("""
                INSERT INTO users (email, password_hash, first_name, last_name, role, church_id)
                VALUES (%s, %s, %s, %s, 'member', %s) RETURNING id
            """, (email, hash_password(password), _text(data, "first_name", 100), _text(data, "last_name", 100), node["church_id"]))
        cur.execute("""
            SELECT id, church_id, role FROM users WHERE LOWER(email) = %s AND is_active IS TRUE FOR SHARE
        """, (email,))
        matches = cur.fetchall()
        if len(matches) != 1 or matches[0]["role"] == "super_admin":
            raise DODError("Choose an existing active church user account.")
        account = matches[0]
        if role == "system_admin" and account["role"] != "member":
            raise DODError("Create a dedicated System administrator account or use an existing member account.")
        if node["level"] == "local" and account["church_id"] != node["church_id"]:
            raise DODError("Operations and Local Council assignments must belong to the user's church.")
        if node["level"] != "local" and account["church_id"] is not None:
            raise DODError("National, Global, and Apostles roles require a dedicated council account.")
        cur.execute("INSERT INTO dod_assignments (user_id, node_id, role, centre_id) VALUES (%s, %s, %s, %s)",
                    (account["id"], node_id, role, centre_id))
        if extra_nodes:
            cur.execute("INSERT INTO dod_national_assignments (user_id, node_id) SELECT %s, UNNEST(%s::integer[])",
                        (account["id"], extra_nodes))
        return {"user_id": account["id"]}, 201
    match = re.fullmatch(r"/assignments/([1-9][0-9]{0,9})/revoke", route)
    if method == "POST" and match:
        cur.execute("DELETE FROM dod_assignments WHERE user_id = %s", (int(match[1]),))
        return {"revoked": bool(cur.rowcount)}, 200
    raise DODError("DOD route not found.", 404)


def _profiles(cur, method, route, data, user):
    if method == "GET" and route == "/profiles":
        cur.execute("""
            SELECT u.id, u.email, u.first_name, u.last_name, u.is_active, a.role
            FROM users u LEFT JOIN dod_assignments a ON a.user_id = u.id
            WHERE u.church_id = %s AND u.role <> 'super_admin'
              AND a.role IS DISTINCT FROM 'system_admin'
            ORDER BY u.last_name, u.first_name, u.id
        """, (user["church_id"],))
        return cur.fetchall(), 200
    match = re.fullmatch(r"/profiles/([1-9][0-9]{0,9})", route)
    if method != "PUT" or not match:
        raise DODError("Account maintenance route not found.", 404)
    if set(data) != {"email", "first_name", "last_name"}:
        raise DODError("System administrators can update name and email fields only.", 403)
    email = _text(data, "email", 255).lower()
    first = _text(data, "first_name", 100)
    last = _text(data, "last_name", 100)
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise DODError("Enter a valid email address.")
    user_id = int(match[1])
    cur.execute("""
        SELECT email FROM users WHERE id = %s AND church_id = %s AND role <> 'super_admin' FOR UPDATE
    """, (user_id, user["church_id"]))
    target = cur.fetchone()
    if not target:
        raise DODError("Account not found.", 404)
    cur.execute("SELECT 1 FROM dod_assignments WHERE user_id = %s AND role = 'system_admin'", (user_id,))
    if cur.fetchone():
        raise DODError("Account not found.", 404)
    cur.execute("UPDATE users SET email = %s, first_name = %s, last_name = %s WHERE id = %s",
                (email, first, last, user_id))
    if email != target["email"]:
        cur.execute("""
            INSERT INTO dod_profile_changes (actor_id, user_id, previous_email, new_email)
            VALUES (%s, %s, %s, %s)
        """, (user["id"], user_id, target["email"], email))
    return {"id": user_id}, 200


def _dispatch(cur, method, route, query, data, user, hash_password):
    is_admin = user["role"] == "super_admin"
    assignment = _assignment(cur, user)
    if method == "GET" and route == "/context":
        return {"assignment": dict(assignment) if assignment else None, "can_configure": is_admin}, 200
    if route in ("/setup", "/nodes", "/centres", "/assignments", "/accounts") or route.startswith("/assignments/"):
        if not is_admin:
            raise DODError("Platform administration access required.", 403)
        return _admin(cur, method, route, data, hash_password)
    if route == "/profiles" or route.startswith("/profiles/"):
        if not technical_account(assignment):
            raise DODError("System administration access required.", 403)
        return _profiles(cur, method, route, data, user)
    if not assignment or technical_account(assignment):
        raise DODError("Your account has no financial reporting assignment.", 403)
    if method == "GET" and route == "/progress":
        return _board(cur, query, assignment)
    if method == "POST" and route == "/nudges":
        return _nudge(cur, assignment, user, data)
    nudge = re.fullmatch(r"/nudges/([1-9][0-9]{0,9})/acknowledge", route)
    if method == "POST" and nudge:
        return _acknowledge(cur, assignment, user, int(nudge[1]))
    scope, params = _scope(assignment, user)
    if method == "GET" and route == "/reports":
        raw_page = query.get("page", ["1"])[0]
        if not re.fullmatch(r"[1-9][0-9]{0,4}", raw_page):
            raise DODError("Invalid report page.")
        page = int(raw_page)
        cur.execute(f"""
            SELECT {REPORT_FIELDS} FROM dod_reports r JOIN dod_nodes n ON n.id = r.local_id JOIN dod_centres c ON c.id = r.centre_id
            WHERE {scope}
            ORDER BY (r.stage = %s AND NOT r.closed) DESC, r.updated_at DESC, r.id DESC
            LIMIT 26 OFFSET %s
        """, (*params, (0 if assignment["role"] in CENTRE_ROLES else LEVELS.index(assignment["role"])), (page - 1) * 25))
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
            history = cur.fetchall()
            if report["ledger_backed"] and assignment["role"] in ("approver", "reconciler", "local"):
                report["entries"] = _report_entries(cur, report_id)
            if assignment["role"] not in ("operations", "reconciler", "local"):
                for field in ("bank_reference", "bank_movement", "reconciling_items"):
                    report.pop(field, None)
            return dict(report, history=history, actions=_actions(report, assignment)), 200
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
