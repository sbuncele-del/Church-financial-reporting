"""
Vercel Serverless Function - Church SOLAR API with Neon PostgreSQL
Version: 2.5.0 - Added POST handlers for income and expense entries
"""
from http.server import BaseHTTPRequestHandler
import json
import os
import re
import hashlib
import hmac
import secrets
import urllib.request
from datetime import datetime, timedelta
from urllib.parse import parse_qs, urlparse

import church_dod as dod

# ── Resend email helper ────────────────────────────────────────────────────────
RESEND_API_KEY = os.environ.get('RESEND_API_KEY', '')
FROM_ADDRESS   = 'Church Excellence <noreply@sgbsgroup.co.za>'
APP_URL        = os.environ.get('APP_URL', 'https://churchexc.co.za')

def send_email(to: str, subject: str, html: str) -> bool:
    if not RESEND_API_KEY:
        print(f"[email] RESEND_API_KEY not set — skipping email to {to}")
        return False
    try:
        payload = json.dumps({"from": FROM_ADDRESS, "to": [to], "subject": subject, "html": html}).encode()
        req = urllib.request.Request(
            "https://api.resend.com/emails",
            data=payload,
            headers={"Authorization": f"Bearer {RESEND_API_KEY}", "Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=8) as r:
            return r.status < 300
    except Exception as e:
        print(f"[email] send failed to {to}: {e}")
        return False

# ── Email templates ────────────────────────────────────────────────────────────
def _email_wrapper(body_html: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{{margin:0;padding:0;background:#EDE9E3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;}}
  .wrap{{max-width:560px;margin:40px auto;background:#fff;border-radius:10px;overflow:hidden;box-shadow:0 2px 16px rgba(0,0,0,.08);border-top:3px solid #4f46e5;}}
  .hd{{padding:22px 36px 18px;border-bottom:1px solid #f0f0f0;display:flex;align-items:center;gap:14px;}}
  .hd-icon{{width:34px;height:34px;background:#4f46e5;border-radius:8px;display:flex;align-items:center;justify-content:center;flex-shrink:0;}}
  .hd-name{{font-size:16px;font-weight:700;color:#0f172a;letter-spacing:-.2px;}}
  .hd-sub{{font-size:12px;color:#94a3b8;margin-top:2px;}}
  .bd{{padding:30px 36px;}}
  .eyebrow{{font-size:10.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#4f46e5;margin-bottom:12px;}}
  .bd h2{{margin:0 0 18px;color:#0f172a;font-size:22px;font-weight:700;font-family:Georgia,'Times New Roman',serif;letter-spacing:-.3px;line-height:1.3;}}
  .bd p{{margin:0 0 15px;color:#334155;font-size:15px;line-height:1.65;}}
  .bd p:last-child{{margin:0;}}
  .cred{{background:#f8fafc;border:1px solid #eaecf0;border-radius:8px;padding:18px 22px;margin:18px 0;}}
  .cred-lbl{{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.09em;color:#94a3b8;margin-bottom:4px;}}
  .cred-val{{font-size:14px;color:#0f172a;font-weight:600;font-family:'Courier New',Courier,monospace;word-break:break-all;}}
  .cred-hr{{border:none;border-top:1px solid #eaecf0;margin:14px 0;}}
  .btn{{display:inline-block;margin:4px 0 18px;padding:13px 28px;background:#4f46e5;color:#fff !important;border-radius:8px;font-size:15px;font-weight:600;text-decoration:none;letter-spacing:-.2px;}}
  .hr{{border:none;border-top:1px solid #f0f0f0;margin:22px 0;}}
  .note{{font-size:13px;color:#64748b;line-height:1.65;}}
  .ft{{padding:14px 36px 18px;border-top:1px solid #f0f0f0;}}
  .ft p{{margin:0;font-size:12px;color:#94a3b8;line-height:1.75;}}
  .ft a{{color:#6366f1;text-decoration:none;}}
</style>
</head>
<body>
<div class="wrap">
  <div class="hd">
    <div class="hd-icon">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><rect x="7.5" y="1" width="3" height="16" rx="1.5" fill="white"/><rect x="1" y="7.5" width="16" height="3" rx="1.5" fill="white"/></svg>
    </div>
    <div>
      <div class="hd-name">Church Excellence</div>
      <div class="hd-sub">Financial Stewardship Platform</div>
    </div>
  </div>
  <div class="bd">{body_html}</div>
  <div class="ft">
    <p>Church Excellence &bull; <a href="{APP_URL}">{APP_URL}</a><br>
    If you did not request this email, you can safely ignore it.</p>
  </div>
</div>
</body></html>"""

def email_welcome_church(admin_email: str, admin_name: str, church_name: str, password: str) -> bool:
    body = f"""
<div class="eyebrow">New Church Registration</div>
<h2>Welcome to Church Excellence</h2>
<p>Hi {admin_name},</p>
<p>Your church has been registered on the <strong>Church Excellence</strong> financial stewardship platform.
You are set up as the <strong>Council Administrator</strong> for <strong>{church_name}</strong>.</p>
<p>Your login credentials are:</p>
<div class="cred">
  <div class="cred-lbl">Email address</div>
  <div class="cred-val">{admin_email}</div>
  <hr class="cred-hr">
  <div class="cred-lbl">Temporary password</div>
  <div class="cred-val">{password}</div>
</div>
<p><a href="{APP_URL}/login" class="btn">Sign in to Church Excellence</a></p>
<p>Once you sign in, please change your password immediately from <strong>Settings &rarr; Account</strong>.</p>
<hr class="hr">
<p class="note">From here you can capture income &amp; tithes, track expenses, generate reports, and manage your team.
If you need any help, visit the guide inside the platform.</p>"""
    return send_email(admin_email, f"Welcome to Church Excellence — {church_name}", _email_wrapper(body))

def email_user_invite(user_email: str, user_name: str, church_name: str, role: str, password: str) -> bool:
    role_labels = {
        'council_admin': 'Council Administrator', 'ops_finance': 'Finance Officer',
        'ops_leader': 'Ministry Leader', 'ops_member': 'Member',
        'admin': 'Administrator', 'finance': 'Finance Officer',
        'leader': 'Ministry Leader', 'member': 'Member',
        'national_admin': 'National Council Administrator', 'national_member': 'National Council Member',
        'global_admin': 'Global Council Administrator', 'global_member': 'Global Council Member',
        'apostle': "Apostles' Table", 'operator': 'Platform Operator',
    }
    role_label = role_labels.get(role, role.replace('_', ' ').title())
    body = f"""
<div class="eyebrow">You've been invited</div>
<h2>Your account is ready</h2>
<p>Hi {user_name},</p>
<p>An account has been created for you on <strong>Church Excellence</strong> for
<strong>{church_name}</strong>. Your role is <strong>{role_label}</strong>.</p>
<p>Your login credentials are:</p>
<div class="cred">
  <div class="cred-lbl">Email address</div>
  <div class="cred-val">{user_email}</div>
  <hr class="cred-hr">
  <div class="cred-lbl">Temporary password</div>
  <div class="cred-val">{password}</div>
</div>
<p><a href="{APP_URL}/login" class="btn">Sign in now</a></p>
<p>Please change your password after your first sign-in from <strong>Settings &rarr; Account</strong>.</p>"""
    return send_email(user_email, f"Your Church Excellence account — {church_name}", _email_wrapper(body))

def email_password_reset(user_email: str, user_name: str, reset_token: str) -> bool:
    reset_url = f"{APP_URL}/reset-password?token={reset_token}"
    body = f"""
<div class="eyebrow">Account Security</div>
<h2>Reset your password</h2>
<p>Hi {user_name},</p>
<p>We received a request to reset the password for your Church Excellence account.</p>
<p><a href="{reset_url}" class="btn">Reset my password</a></p>
<p>This link expires in <strong>1 hour</strong>. If you did not request a password reset,
you can safely ignore this email — your password will not change.</p>
<div class="cred">
  <div class="cred-lbl">Or copy this link into your browser</div>
  <div class="cred-val">{reset_url}</div>
</div>"""
    return send_email(user_email, "Reset your Church Excellence password", _email_wrapper(body))

# Password hashing using PBKDF2 (stdlib, no dependencies)
HASH_ITERATIONS = 260000
HASH_ALGO = 'sha256'

def hash_password(password: str, salt: str = None) -> str:
    """Hash a password with PBKDF2-SHA256. Returns 'salt$hash'."""
    if salt is None:
        salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac(HASH_ALGO, password.encode(), salt.encode(), HASH_ITERATIONS)
    return f"{salt}${dk.hex()}"

def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a stored 'salt$hash' string.
    Also accepts legacy SHA256 hashes for migration."""
    if '$' in stored_hash:
        salt, _ = stored_hash.split('$', 1)
        return hmac.compare_digest(hash_password(password, salt), stored_hash)
    else:
        # Legacy SHA256 fallback for existing accounts
        legacy = hashlib.sha256(password.encode()).hexdigest()
        return hmac.compare_digest(legacy, stored_hash)

def get_database_url():
    return os.environ.get('DATABASE_URL', os.environ.get('POSTGRES_URL', ''))

def is_demo_mode():
    db_url = get_database_url()
    allow_demo = os.environ.get('ALLOW_DEMO_DATA', 'false').lower() == 'true'
    return (not db_url) and allow_demo

def is_demo_disabled():
    db_url = get_database_url()
    allow_demo = os.environ.get('ALLOW_DEMO_DATA', 'false').lower() == 'true'
    return (not db_url) and (not allow_demo)

# Demo data
DEMO_DATA = {
    'churches': [
        {'id': 1, 'name': 'Grace Community Church', 'city': 'Johannesburg', 'country': 'South Africa'}
    ],
    'users': [
        {'id': 1, 'email': 'pastor@gracechurch.org', 'password_hash': hash_password(os.environ.get('DEMO_PASSWORD', 'ChangeMeBeforeProduction1!')),
         'first_name': 'John', 'last_name': 'Pastor', 'role': 'admin', 'church_id': 1, 'is_active': True}
    ],
    'sessions': {},  # token -> user_id
    'income_categories': [
        {'id': 1, 'name': 'Tithes', 'church_id': 1, 'is_tax_deductible': True, 'sort_order': 1},
        {'id': 2, 'name': 'First Fruits', 'church_id': 1, 'is_tax_deductible': True, 'sort_order': 2},
        {'id': 3, 'name': 'Regular Seed', 'church_id': 1, 'is_tax_deductible': True, 'sort_order': 3},
        {'id': 4, 'name': 'Alms', 'church_id': 1, 'is_tax_deductible': True, 'sort_order': 4},
        {'id': 5, 'name': 'Special Seed', 'church_id': 1, 'is_tax_deductible': True, 'sort_order': 5},
        {'id': 6, 'name': 'Offerings', 'church_id': 1, 'is_tax_deductible': True, 'sort_order': 6},
        {'id': 7, 'name': 'Building Fund', 'church_id': 1, 'is_tax_deductible': True, 'sort_order': 10},
        {'id': 8, 'name': 'Missions', 'church_id': 1, 'is_tax_deductible': True, 'sort_order': 11},
        {'id': 9, 'name': 'Youth Ministry', 'church_id': 1, 'is_tax_deductible': True, 'sort_order': 12},
        {'id': 10, 'name': 'Other Income', 'church_id': 1, 'is_tax_deductible': False, 'sort_order': 99},
    ],
    'expense_categories': [
        {'id': 1, 'name': 'Senior Pastor Salary', 'church_id': 1, 'parent_id': None, 'sort_order': 1},
        {'id': 2, 'name': 'Associate Pastor Salary', 'church_id': 1, 'parent_id': None, 'sort_order': 2},
        {'id': 3, 'name': 'Staff Salaries', 'church_id': 1, 'parent_id': None, 'sort_order': 3},
        {'id': 4, 'name': 'Payroll Taxes & UIF', 'church_id': 1, 'parent_id': None, 'sort_order': 4},
        {'id': 5, 'name': 'Staff Benefits', 'church_id': 1, 'parent_id': None, 'sort_order': 5},
        {'id': 6, 'name': 'Housing Allowance', 'church_id': 1, 'parent_id': None, 'sort_order': 6},
        {'id': 7, 'name': 'Transport Allowance', 'church_id': 1, 'parent_id': None, 'sort_order': 7},
        {'id': 8, 'name': 'Rent/Mortgage', 'church_id': 1, 'parent_id': None, 'sort_order': 10},
        {'id': 9, 'name': 'Electricity', 'church_id': 1, 'parent_id': None, 'sort_order': 11},
        {'id': 10, 'name': 'Water & Rates', 'church_id': 1, 'parent_id': None, 'sort_order': 12},
        {'id': 11, 'name': 'Security', 'church_id': 1, 'parent_id': None, 'sort_order': 13},
        {'id': 12, 'name': 'Cleaning & Maintenance', 'church_id': 1, 'parent_id': None, 'sort_order': 14},
        {'id': 13, 'name': 'Repairs & Renovations', 'church_id': 1, 'parent_id': None, 'sort_order': 15},
        {'id': 14, 'name': 'Insurance', 'church_id': 1, 'parent_id': None, 'sort_order': 16},
        {'id': 15, 'name': 'Garden & Grounds', 'church_id': 1, 'parent_id': None, 'sort_order': 17},
        {'id': 16, 'name': 'Office Supplies', 'church_id': 1, 'parent_id': None, 'sort_order': 20},
        {'id': 17, 'name': 'Printing & Stationery', 'church_id': 1, 'parent_id': None, 'sort_order': 21},
        {'id': 18, 'name': 'Telephone & Internet', 'church_id': 1, 'parent_id': None, 'sort_order': 22},
        {'id': 19, 'name': 'Postage & Courier', 'church_id': 1, 'parent_id': None, 'sort_order': 23},
        {'id': 20, 'name': 'Bank Charges', 'church_id': 1, 'parent_id': None, 'sort_order': 24},
        {'id': 21, 'name': 'Accounting & Audit', 'church_id': 1, 'parent_id': None, 'sort_order': 25},
        {'id': 22, 'name': 'Legal Fees', 'church_id': 1, 'parent_id': None, 'sort_order': 26},
        {'id': 23, 'name': 'Software & Subscriptions', 'church_id': 1, 'parent_id': None, 'sort_order': 27},
        {'id': 24, 'name': 'Youth Ministry Expenses', 'church_id': 1, 'parent_id': None, 'sort_order': 30},
        {'id': 25, 'name': 'Children Ministry Expenses', 'church_id': 1, 'parent_id': None, 'sort_order': 31},
        {'id': 26, 'name': 'Women Ministry Expenses', 'church_id': 1, 'parent_id': None, 'sort_order': 32},
        {'id': 27, 'name': 'Men Ministry Expenses', 'church_id': 1, 'parent_id': None, 'sort_order': 33},
        {'id': 28, 'name': 'Small Groups & Cell Ministry', 'church_id': 1, 'parent_id': None, 'sort_order': 34},
        {'id': 29, 'name': 'Discipleship & Training', 'church_id': 1, 'parent_id': None, 'sort_order': 35},
        {'id': 30, 'name': 'Worship Equipment', 'church_id': 1, 'parent_id': None, 'sort_order': 40},
        {'id': 31, 'name': 'Sound & AV Equipment', 'church_id': 1, 'parent_id': None, 'sort_order': 41},
        {'id': 32, 'name': 'Music Licensing (CCLI)', 'church_id': 1, 'parent_id': None, 'sort_order': 42},
        {'id': 33, 'name': 'Livestream & Media', 'church_id': 1, 'parent_id': None, 'sort_order': 43},
        {'id': 34, 'name': 'Website & Social Media', 'church_id': 1, 'parent_id': None, 'sort_order': 44},
        {'id': 35, 'name': 'Missions Support', 'church_id': 1, 'parent_id': None, 'sort_order': 50},
        {'id': 36, 'name': 'Outreach Programs', 'church_id': 1, 'parent_id': None, 'sort_order': 51},
        {'id': 37, 'name': 'Evangelism Materials', 'church_id': 1, 'parent_id': None, 'sort_order': 52},
        {'id': 38, 'name': 'Community Projects', 'church_id': 1, 'parent_id': None, 'sort_order': 53},
        {'id': 39, 'name': 'Benevolence - Members', 'church_id': 1, 'parent_id': None, 'sort_order': 60},
        {'id': 40, 'name': 'Benevolence - Community', 'church_id': 1, 'parent_id': None, 'sort_order': 61},
        {'id': 41, 'name': 'Funeral Assistance', 'church_id': 1, 'parent_id': None, 'sort_order': 62},
        {'id': 42, 'name': 'Food Parcels & Relief', 'church_id': 1, 'parent_id': None, 'sort_order': 63},
        {'id': 43, 'name': 'Church Events', 'church_id': 1, 'parent_id': None, 'sort_order': 70},
        {'id': 44, 'name': 'Conferences & Seminars', 'church_id': 1, 'parent_id': None, 'sort_order': 71},
        {'id': 45, 'name': 'Hospitality & Catering', 'church_id': 1, 'parent_id': None, 'sort_order': 72},
        {'id': 46, 'name': 'Guest Speakers', 'church_id': 1, 'parent_id': None, 'sort_order': 73},
        {'id': 47, 'name': 'Vehicle Expenses', 'church_id': 1, 'parent_id': None, 'sort_order': 80},
        {'id': 48, 'name': 'Fuel', 'church_id': 1, 'parent_id': None, 'sort_order': 81},
        {'id': 49, 'name': 'Travel & Accommodation', 'church_id': 1, 'parent_id': None, 'sort_order': 82},
        {'id': 50, 'name': 'Denominational Dues', 'church_id': 1, 'parent_id': None, 'sort_order': 90},
        {'id': 51, 'name': 'Books & Resources', 'church_id': 1, 'parent_id': None, 'sort_order': 91},
        {'id': 52, 'name': 'Miscellaneous Expenses', 'church_id': 1, 'parent_id': None, 'sort_order': 99},
    ],
    'incomes': [
        {'id': 1, 'church_id': 1, 'category_id': 1, 'amount': 6200.00, 'date': '2026-01-15', 'payment_method': 'eft', 'member_id': None, 'is_anonymous': True, 'description': 'Weekly tithes', 'category_name': 'Tithes'},
        {'id': 2, 'church_id': 1, 'category_id': 2, 'amount': 1800.00, 'date': '2026-01-08', 'payment_method': 'cash', 'member_id': None, 'is_anonymous': False, 'description': 'January first fruits', 'category_name': 'First Fruits'},
        {'id': 3, 'church_id': 1, 'category_id': 3, 'amount': 950.00, 'date': '2026-01-20', 'payment_method': 'eft', 'member_id': None, 'is_anonymous': False, 'description': 'Regular seed mid-month', 'category_name': 'Regular Seed'},
        {'id': 4, 'church_id': 1, 'category_id': 4, 'amount': 400.00, 'date': '2026-01-05', 'payment_method': 'cash', 'member_id': None, 'is_anonymous': True, 'description': 'Alms and relief', 'category_name': 'Alms'},
        {'id': 5, 'church_id': 1, 'category_id': 5, 'amount': 2200.00, 'date': '2026-01-28', 'payment_method': 'eft', 'member_id': None, 'is_anonymous': False, 'description': 'Special seed for building', 'category_name': 'Special Seed'},
    ],
    'expenses': [
        {'id': 1, 'church_id': 1, 'category_id': 1, 'amount': 8000.00, 'date': '2026-01-25', 'payment_method': 'eft', 'vendor': 'Staff', 'description': 'Pastor salary', 'category_name': 'Salaries & Wages'},
        {'id': 2, 'church_id': 1, 'category_id': 2, 'amount': 1500.00, 'date': '2026-01-20', 'payment_method': 'eft', 'vendor': 'Eskom', 'description': 'Electricity', 'category_name': 'Utilities'},
    ],
    'members': [
        {'id': 1, 'church_id': 1, 'first_name': 'Jane', 'last_name': 'Doe', 'email': 'jane@email.com', 'phone': '0821234567', 'member_status': 'active'},
        {'id': 2, 'church_id': 1, 'first_name': 'Peter', 'last_name': 'Smith', 'email': 'peter@email.com', 'phone': '0829876543', 'member_status': 'active'},
    ],
    'next_income_id': 6,
    'next_expense_id': 3,
}

# Database connection - NOTE: Serverless functions should use fresh connections
_db_error = None

def get_db():
    """Get a fresh database connection for each request"""
    global _db_error
    db_url = get_database_url()
    if not db_url:
        _db_error = "No DATABASE_URL"
        return None
    try:
        import psycopg2
        import psycopg2.extras
        
        # Create a fresh connection for each request (serverless best practice)
        conn = psycopg2.connect(db_url)
        _db_error = None
        return conn
    except Exception as e:
        _db_error = str(e)
        print(f"Database connection error: {e}")
        return None

def get_dict_cursor(conn):
    """Get a cursor that returns dictionaries"""
    import psycopg2.extras
    return conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)

def get_db_error():
    return _db_error


def init_db():
    """Initialize database tables if they don't exist"""
    conn = get_db()
    if not conn:
        return False
    try:
        cur = get_dict_cursor(conn)
        
        # ── Org-unit hierarchy (Operations → Local → National → Global → Apostles) ──
        cur.execute("""
            CREATE TABLE IF NOT EXISTS org_units (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                type VARCHAR(50) NOT NULL
                    CHECK (type IN ('local_church','national_council','global_council','apostles_table')),
                parent_id INTEGER REFERENCES org_units(id),
                country VARCHAR(100),
                city VARCHAR(100),
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)

        # Churches table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS churches (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                city VARCHAR(255),
                country VARCHAR(255) DEFAULT 'South Africa',
                org_unit_id INTEGER REFERENCES org_units(id),
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)
        cur.execute("ALTER TABLE churches ADD COLUMN IF NOT EXISTS org_unit_id INTEGER REFERENCES org_units(id)")
        
        # Users table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                email VARCHAR(255) UNIQUE NOT NULL,
                password_hash VARCHAR(255) NOT NULL,
                first_name VARCHAR(255),
                last_name VARCHAR(255),
                role VARCHAR(50) DEFAULT 'ops_member',
                church_id INTEGER REFERENCES churches(id),
                org_unit_id INTEGER REFERENCES org_units(id),
                is_active BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)
        cur.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS org_unit_id INTEGER REFERENCES org_units(id)")
        
        # Sessions table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS sessions (
                id SERIAL PRIMARY KEY,
                token VARCHAR(255) UNIQUE NOT NULL,
                user_id INTEGER REFERENCES users(id),
                created_at TIMESTAMP DEFAULT NOW(),
                expires_at TIMESTAMP
            )
        """)
        
        # Income categories table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS income_categories (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                church_id INTEGER REFERENCES churches(id),
                is_tax_deductible BOOLEAN DEFAULT TRUE,
                sort_order INTEGER DEFAULT 0
            )
        """)
        
        # Expense categories table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS expense_categories (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                church_id INTEGER REFERENCES churches(id),
                parent_id INTEGER,
                sort_order INTEGER DEFAULT 0
            )
        """)
        
        # Income entries table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS income_entries (
                id SERIAL PRIMARY KEY,
                church_id INTEGER REFERENCES churches(id),
                category_id INTEGER REFERENCES income_categories(id),
                amount DECIMAL(12,2) NOT NULL,
                description TEXT,
                date DATE NOT NULL,
                payment_method VARCHAR(50) DEFAULT 'cash',
                member_id INTEGER,
                is_anonymous BOOLEAN DEFAULT FALSE,
                reference_number VARCHAR(100),
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)
        for col, coltype in [
            ('payment_method', "VARCHAR(50) DEFAULT 'cash'"),
            ('member_id', 'INTEGER'),
            ('is_anonymous', 'BOOLEAN DEFAULT FALSE'),
            ('reference_number', 'VARCHAR(100)'),
        ]:
            cur.execute(f"ALTER TABLE income_entries ADD COLUMN IF NOT EXISTS {col} {coltype}")
        
        # Expense entries table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS expense_entries (
                id SERIAL PRIMARY KEY,
                church_id INTEGER REFERENCES churches(id),
                category_id INTEGER REFERENCES expense_categories(id),
                amount DECIMAL(12,2) NOT NULL,
                description TEXT,
                date DATE NOT NULL,
                payment_method VARCHAR(50) DEFAULT 'check',
                payee_name VARCHAR(255),
                payee_type VARCHAR(100),
                reference_number VARCHAR(100),
                invoice_number VARCHAR(100),
                vendor VARCHAR(255),
                is_approved BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)
        for col, coltype in [
            ('payment_method', "VARCHAR(50) DEFAULT 'check'"),
            ('payee_name', 'VARCHAR(255)'),
            ('payee_type', 'VARCHAR(100)'),
            ('reference_number', 'VARCHAR(100)'),
            ('invoice_number', 'VARCHAR(100)'),
            ('is_approved', 'BOOLEAN DEFAULT FALSE'),
        ]:
            cur.execute(f"ALTER TABLE expense_entries ADD COLUMN IF NOT EXISTS {col} {coltype}")
        
        # Budgets table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS budgets (
                id SERIAL PRIMARY KEY,
                church_id INTEGER REFERENCES churches(id),
                name VARCHAR(255),
                description TEXT,
                year INTEGER NOT NULL,
                start_date DATE,
                end_date DATE,
                is_active BOOLEAN DEFAULT TRUE,
                is_approved BOOLEAN DEFAULT FALSE,
                approved_by INTEGER,
                approved_at TIMESTAMP,
                created_by INTEGER,
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP
            )
        """)
        # Add columns that may be missing from older schema
        for col, coltype in [
            ('name', 'VARCHAR(255)'),
            ('description', 'TEXT'),
            ('start_date', 'DATE'),
            ('end_date', 'DATE'),
            ('is_active', 'BOOLEAN DEFAULT TRUE'),
            ('is_approved', 'BOOLEAN DEFAULT FALSE'),
            ('approved_by', 'INTEGER'),
            ('approved_at', 'TIMESTAMP'),
            ('created_by', 'INTEGER'),
            ('updated_at', 'TIMESTAMP'),
        ]:
            try:
                cur.execute(f"ALTER TABLE budgets ADD COLUMN IF NOT EXISTS {col} {coltype}")
            except Exception:
                pass

        # Budget items table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS budget_items (
                id SERIAL PRIMARY KEY,
                budget_id INTEGER REFERENCES budgets(id) ON DELETE CASCADE,
                income_category_id INTEGER,
                expense_category_id INTEGER,
                is_income BOOLEAN DEFAULT FALSE,
                annual_amount DECIMAL(12,2) DEFAULT 0,
                jan_amount DECIMAL(12,2) DEFAULT 0,
                feb_amount DECIMAL(12,2) DEFAULT 0,
                mar_amount DECIMAL(12,2) DEFAULT 0,
                apr_amount DECIMAL(12,2) DEFAULT 0,
                may_amount DECIMAL(12,2) DEFAULT 0,
                jun_amount DECIMAL(12,2) DEFAULT 0,
                jul_amount DECIMAL(12,2) DEFAULT 0,
                aug_amount DECIMAL(12,2) DEFAULT 0,
                sep_amount DECIMAL(12,2) DEFAULT 0,
                oct_amount DECIMAL(12,2) DEFAULT 0,
                nov_amount DECIMAL(12,2) DEFAULT 0,
                dec_amount DECIMAL(12,2) DEFAULT 0,
                notes TEXT
            )
        """)
        # Add columns that may be missing from older budget_items schema
        for col, coltype in [
            ('income_category_id', 'INTEGER'),
            ('expense_category_id', 'INTEGER'),
            ('is_income', 'BOOLEAN DEFAULT FALSE'),
            ('annual_amount', 'DECIMAL(12,2) DEFAULT 0'),
            ('jan_amount', 'DECIMAL(12,2) DEFAULT 0'),
            ('feb_amount', 'DECIMAL(12,2) DEFAULT 0'),
            ('mar_amount', 'DECIMAL(12,2) DEFAULT 0'),
            ('apr_amount', 'DECIMAL(12,2) DEFAULT 0'),
            ('may_amount', 'DECIMAL(12,2) DEFAULT 0'),
            ('jun_amount', 'DECIMAL(12,2) DEFAULT 0'),
            ('jul_amount', 'DECIMAL(12,2) DEFAULT 0'),
            ('aug_amount', 'DECIMAL(12,2) DEFAULT 0'),
            ('sep_amount', 'DECIMAL(12,2) DEFAULT 0'),
            ('oct_amount', 'DECIMAL(12,2) DEFAULT 0'),
            ('nov_amount', 'DECIMAL(12,2) DEFAULT 0'),
            ('dec_amount', 'DECIMAL(12,2) DEFAULT 0'),
            ('notes', 'TEXT'),
        ]:
            try:
                cur.execute(f"ALTER TABLE budget_items ADD COLUMN IF NOT EXISTS {col} {coltype}")
            except Exception:
                pass
        
        # SOLAR assessments table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS solar_assessments (
                id SERIAL PRIMARY KEY,
                church_id INTEGER REFERENCES churches(id),
                assessment_date DATE NOT NULL,
                spiritual_score DECIMAL(5,2),
                organisational_score DECIMAL(5,2),
                love_care_score DECIMAL(5,2),
                advancement_score DECIMAL(5,2),
                resources_score DECIMAL(5,2),
                overall_score DECIMAL(5,2),
                grade VARCHAR(2),
                notes TEXT,
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)
        
        # Password reset tokens
        cur.execute("""
            CREATE TABLE IF NOT EXISTS password_reset_tokens (
                id SERIAL PRIMARY KEY,
                user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                token VARCHAR(128) UNIQUE NOT NULL,
                expires_at TIMESTAMP NOT NULL,
                used BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)

        # Members table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS members (
                id SERIAL PRIMARY KEY,
                church_id INTEGER REFERENCES churches(id),
                first_name VARCHAR(255) NOT NULL,
                last_name VARCHAR(255) NOT NULL,
                email VARCHAR(255),
                phone VARCHAR(50),
                member_status VARCHAR(50) DEFAULT 'active',
                joined_date DATE,
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)
        
        # ── Hierarchy migration: seed org_units from churches ──────────────────
        # Insert any church that doesn't yet have an org_unit row
        cur.execute("""
            INSERT INTO org_units (name, type, country, city, created_at)
            SELECT c.name, 'local_church', COALESCE(c.country,'South Africa'), c.city, c.created_at
            FROM churches c
            WHERE NOT EXISTS (
                SELECT 1 FROM org_units ou
                WHERE ou.name = c.name AND ou.type = 'local_church'
            )
        """)
        # Link churches → org_units by name match
        cur.execute("""
            UPDATE churches c
            SET org_unit_id = ou.id
            FROM org_units ou
            WHERE ou.name = c.name AND ou.type = 'local_church'
              AND c.org_unit_id IS NULL
        """)
        # Migrate users: set org_unit_id from their church's org_unit
        cur.execute("""
            UPDATE users u
            SET org_unit_id = c.org_unit_id
            FROM churches c
            WHERE u.church_id = c.id
              AND c.org_unit_id IS NOT NULL
              AND u.org_unit_id IS NULL
        """)
        # Migrate legacy role names → new role names (non-destructive, skips if already new)
        cur.execute("""
            UPDATE users SET role = 'council_admin'   WHERE role = 'admin'
        """)
        cur.execute("""
            UPDATE users SET role = 'ops_finance'     WHERE role = 'finance'
        """)
        cur.execute("""
            UPDATE users SET role = 'ops_leader'      WHERE role = 'leader'
        """)
        cur.execute("""
            UPDATE users SET role = 'ops_member'      WHERE role = 'member'
        """)

        # ── Dual-control workflow columns ─────────────────────────────────────
        for col, coltype in [
            ('captured_by',  'INTEGER REFERENCES users(id)'),
            ('reviewed_by',  'INTEGER REFERENCES users(id)'),
            ('reviewed_at',  'TIMESTAMP'),
            ('review_note',  'TEXT'),
            ('status',       "VARCHAR(20) DEFAULT 'pending_review'"),
            ('recon_id',     'INTEGER'),
        ]:
            cur.execute(f"ALTER TABLE income_entries ADD COLUMN IF NOT EXISTS {col} {coltype}")
        for col, coltype in [
            ('captured_by',  'INTEGER REFERENCES users(id)'),
            ('reviewed_by',  'INTEGER REFERENCES users(id)'),
            ('reviewed_at',  'TIMESTAMP'),
            ('review_note',  'TEXT'),
            ('status',       "VARCHAR(20) DEFAULT 'confirmed'"),
        ]:
            cur.execute(f"ALTER TABLE expense_entries ADD COLUMN IF NOT EXISTS {col} {coltype}")

        # ── Bank entries table ─────────────────────────────────────────────────
        cur.execute("""
            CREATE TABLE IF NOT EXISTS bank_entries (
                id SERIAL PRIMARY KEY,
                church_id INTEGER REFERENCES churches(id),
                date DATE NOT NULL,
                description TEXT,
                amount DECIMAL(12,2) NOT NULL,
                reference VARCHAR(100),
                entry_type VARCHAR(20) DEFAULT 'deposit',
                recon_id INTEGER,
                created_by INTEGER REFERENCES users(id),
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)

        # ── Reconciliations table ──────────────────────────────────────────────
        cur.execute("""
            CREATE TABLE IF NOT EXISTS reconciliations (
                id SERIAL PRIMARY KEY,
                church_id INTEGER REFERENCES churches(id),
                period_start DATE NOT NULL,
                period_end DATE NOT NULL,
                total_captured DECIMAL(12,2) DEFAULT 0,
                total_bank DECIMAL(12,2) DEFAULT 0,
                difference DECIMAL(12,2) DEFAULT 0,
                status VARCHAR(30) DEFAULT 'draft',
                notes TEXT,
                created_by INTEGER REFERENCES users(id),
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)

        # ── Recon sign-offs table ──────────────────────────────────────────────
        cur.execute("""
            CREATE TABLE IF NOT EXISTS recon_sign_offs (
                id SERIAL PRIMARY KEY,
                recon_id INTEGER REFERENCES reconciliations(id) ON DELETE CASCADE,
                user_id INTEGER REFERENCES users(id),
                level VARCHAR(20) NOT NULL,
                note TEXT,
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)
        cur.execute("ALTER TABLE bank_entries ADD COLUMN IF NOT EXISTS recon_id INTEGER REFERENCES reconciliations(id)")
        cur.execute("ALTER TABLE income_entries ADD COLUMN IF NOT EXISTS recon_id INTEGER REFERENCES reconciliations(id)" )

        conn.commit()
        return True
    except Exception as e:
        print(f"Database init error: {e}")
        conn.rollback()
        return False

def calculate_grade(score):
    """Calculate letter grade from score"""
    if score >= 90: return 'A'
    if score >= 85: return 'A-'
    if score >= 80: return 'B+'
    if score >= 75: return 'B'
    if score >= 70: return 'B-'
    if score >= 65: return 'C+'
    if score >= 60: return 'C'
    if score >= 55: return 'C-'
    if score >= 50: return 'D'
    return 'F'

def get_allowed_origins():
    """Get allowed CORS origins from environment variable."""
    origins = os.environ.get('ALLOWED_ORIGINS', '')
    if origins:
        return [o.strip() for o in origins.split(',')]
    # Default: allow common Vercel and local origins
    return [
        'https://church-solar-app.vercel.app',
        'http://localhost:5173',
        'http://localhost:3000',
    ]

def get_cors_origin(request_origin):
    """Return the origin if it's allowed, otherwise the default origin."""
    allowed = get_allowed_origins()
    if not request_origin:
        # Same-origin request (no Origin header) - allow it
        return allowed[0] if allowed else '*'
    if request_origin in allowed:
        return request_origin
    # Also allow any *.vercel.app subdomain for preview deployments
    if request_origin.endswith('.vercel.app'):
        return request_origin
    return ''

class handler(BaseHTTPRequestHandler):
    def _send_cors_headers(self):
        request_origin = self.headers.get('Origin', '')
        origin = get_cors_origin(request_origin)
        if origin:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Access-Control-Allow-Credentials', 'true')
        else:
            # Fallback: allow without credentials
            self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Vary', 'Origin')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')

    def send_json(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-type', 'application/json')
        if urlparse(self.path).path.startswith((dod.PREFIX + '/', '/api/v1/finance/', '/api/v1/reports/')):
            self.send_header('Cache-Control', 'private, no-store')
        self._send_cors_headers()
        self.end_headers()
        self.wfile.write(json.dumps(data, default=str).encode())

    def do_OPTIONS(self):
        self.send_response(200)
        self._send_cors_headers()
        self.end_headers()

    def get_body(self):
        content_length = int(self.headers.get('Content-Length', 0))
        if content_length:
            try:
                return json.loads(self.rfile.read(content_length).decode())
            except (json.JSONDecodeError, UnicodeDecodeError):
                return None
        return {}

    def _require_church_id(self, query):
        """Extract church_id from query params. Returns (church_id, error_sent).
        If church_id is missing, sends a 400 error and returns (None, True)."""
        values = query.get('church_id', [])
        if not values or not values[0]:
            return None, True
        return values[0], False

    def get_auth_user(self):
        """Get authenticated user from token"""
        auth_header = self.headers.get('Authorization', '')
        if not auth_header.startswith('Bearer '):
            return None
        token = auth_header[7:]
        if is_demo_mode():
            user_id = DEMO_DATA['sessions'].get(token)
            if user_id:
                for user in DEMO_DATA['users']:
                    if user['id'] == user_id:
                        return user
            return None
        # DB mode: look up user from session token
        try:
            conn = get_db()
            cur = get_dict_cursor(conn)
            cur.execute("SELECT u.* FROM users u JOIN sessions s ON u.id = s.user_id WHERE s.token = %s", (token,))
            user = cur.fetchone()
            cur.close()
            conn.close()
            return dict(user) if user else None
        except Exception:
            return None

    def _finance_identity(self, cur):
        user, assignment = dod.finance_access(cur, self.headers.get('Authorization', ''))
        if not user['church_id']:
            raise dod.DODError("This account has no local finance register.", 403)
        return user, assignment

    def _finance_write_allowed(self, conn, path):
        if not path.startswith(('/api/v1/finance/', '/api/v1/reports/')):
            return True
        try:
            with get_dict_cursor(conn) as cur:
                user, assignment = self._finance_identity(cur)
                if dod.technical_account(assignment) or dod.centre_finance_only(assignment) or user['role'] not in ('admin', 'council_admin', 'ops_finance', 'finance'):
                    raise dod.DODError("This finance action requires church finance access.", 403)
        except dod.DODError as error:
            conn.rollback()
            conn.close()
            self.send_json({"error": str(error)}, error.status)
            return False
        return True

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip('/')
        query = parse_qs(parsed.query)
        if path == dod.PREFIX or path.startswith(dod.PREFIX + '/'):
            return dod.serve(self, 'GET', path, query, get_db, get_dict_cursor, hash_password)
        ledger = dod.LEDGER_PATH.fullmatch(path)
        if ledger and not is_demo_mode():
            return dod.serve_ledger(self, 'GET', ledger, query, get_db, get_dict_cursor)
        if is_demo_disabled():
            self.send_json({
                "error": "Demo data is disabled. Please configure DATABASE_URL to accept updates.",
                "path": path
            }, 503)
            return

        
        # If demo data is explicitly disabled and no database is configured, stop early
        if is_demo_disabled():
            self.send_json({
                "error": "Demo data is disabled. Please configure DATABASE_URL to use the API.",
                "path": path
            }, 503)
            return

        # Demo mode handlers
        if is_demo_mode():
            self.handle_demo_get(path, query)
            return
        
        # Initialize DB on first request
        init_db()
        
        conn = get_db()
        if not conn:
            db_url = get_database_url()
            self.send_json({
                "error": "Database connection failed",
                "has_db_url": bool(db_url),
                "db_url_len": len(db_url) if db_url else 0,
                "db_error": get_db_error()
            }, 500)
            return
        
        try:
            cur = get_dict_cursor(conn)
            if path.startswith(('/api/v1/finance/', '/api/v1/reports/')):
                try:
                    user, assignment = self._finance_identity(cur)
                    if not dod.can_read_finance(user, assignment):
                        raise dod.DODError("Finance access requires a finance assignment.", 403)
                    if dod.centre_finance_only(assignment) and path not in (
                        '/api/v1/finance/income-categories', '/api/v1/finance/expense-categories',
                    ):
                        raise dod.DODError("Open Reports to view reporting for your assigned centre.", 403)
                    query['church_id'] = [str(user['church_id'])]
                except dod.DODError as error:
                    self.send_json({"error": str(error)}, error.status)
                    cur.close()
                    conn.close()
                    return

            
            # Health/Root
            if path in ['', '/api', '/api/v1', '/api/v1/health']:
                self.send_json({"message": "Church SOLAR API", "version": "2.5.0", "status": "healthy", "database": "connected"})
            
            # SOLAR Dashboard
            elif path.startswith('/api/v1/solar/dashboard'):
                church_id = path.split('/')[-1] if path.split('/')[-1].isdigit() else '1'
                
                cur.execute("SELECT * FROM churches WHERE id = %s", (church_id,))
                church = cur.fetchone()
                
                cur.execute("""
                    SELECT * FROM solar_assessments 
                    WHERE church_id = %s 
                    ORDER BY created_at DESC LIMIT 1
                """, (church_id,))
                assessment = cur.fetchone()
                
                if assessment:
                    dimensions = [
                        {"dimension": "S", "name": "Spiritual Vitality", "score": float(assessment['spiritual_vitality_score'] or 0), "color": "#8B5CF6", "icon": "🙏"},
                        {"dimension": "O", "name": "Organisational Governance", "score": float(assessment['organisational_governance_score'] or 0), "color": "#3B82F6", "icon": "⚙️"},
                        {"dimension": "L", "name": "Love & Care", "score": float(assessment['love_care_score'] or 0), "color": "#EC4899", "icon": "❤️"},
                        {"dimension": "A", "name": "Advancement", "score": float(assessment['advancement_score'] or 0), "color": "#10B981", "icon": "🚀"},
                        {"dimension": "R", "name": "Resources", "score": float(assessment['resources_score'] or 0), "color": "#F59E0B", "icon": "💰"},
                    ]
                    for d in dimensions:
                        d['grade'] = calculate_grade(d['score'])
                    
                    self.send_json({
                        "church_id": int(church_id),
                        "church_name": church['name'] if church else "Unknown Church",
                        "assessment_period": assessment['assessment_period'],
                        "overall_score": float(assessment['overall_score'] or 0),
                        "overall_grade": assessment['overall_grade'] or calculate_grade(float(assessment['overall_score'] or 0)),
                        "dimensions": dimensions,
                        "strengths": ["Good spiritual foundation"],
                        "improvements": ["Continue developing all areas"],
                        "trend": "stable"
                    })
                else:
                    # Return empty assessment structure
                    self.send_json({
                        "church_id": int(church_id),
                        "church_name": church['name'] if church else "Unknown Church",
                        "assessment_period": "Q1 2026",
                        "overall_score": 0,
                        "overall_grade": "N/A",
                        "dimensions": [
                            {"dimension": "S", "name": "Spiritual Vitality", "score": 0, "grade": "N/A", "color": "#8B5CF6", "icon": "🙏"},
                            {"dimension": "O", "name": "Organisational Governance", "score": 0, "grade": "N/A", "color": "#3B82F6", "icon": "⚙️"},
                            {"dimension": "L", "name": "Love & Care", "score": 0, "grade": "N/A", "color": "#EC4899", "icon": "❤️"},
                            {"dimension": "A", "name": "Advancement", "score": 0, "grade": "N/A", "color": "#10B981", "icon": "🚀"},
                            {"dimension": "R", "name": "Resources", "score": 0, "grade": "N/A", "color": "#F59E0B", "icon": "💰"},
                        ],
                        "strengths": [],
                        "improvements": ["Create your first assessment"],
                        "trend": "new"
                    })
            
            # List Assessments
            elif path == '/api/v1/solar/assessments':
                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                    cur.close()
                    conn.close()
                    return
                cur.execute("""
                    SELECT * FROM solar_assessments 
                    WHERE church_id = %s 
                    ORDER BY created_at DESC
                """, (church_id,))
                assessments = cur.fetchall()
                self.send_json([dict(a) for a in assessments])
            
            # List Members
            elif path == '/api/v1/members':
                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                    cur.close()
                    conn.close()
                    return
                cur.execute("""
                    SELECT id, first_name, last_name, email, phone, member_status,
                           first_name || ' ' || last_name as full_name
                    FROM members 
                    WHERE church_id = %s
                    ORDER BY last_name, first_name
                """, (church_id,))
                members = cur.fetchall()
                self.send_json({"members": [dict(m) for m in members], "total": len(members)})
            
            # Members Summary (for dropdowns)
            elif path == '/api/v1/members/summary':
                # Always prefer query params (frontend sends them); fall back to auth user
                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    user = self.get_auth_user()
                    church_id = user.get('church_id') if user else None
                if not church_id:
                    self.send_json([], 200)  # Return empty list instead of 400
                    cur.close()
                    conn.close()
                    return
                cur.execute("""
                    SELECT id, first_name, last_name
                    FROM members 
                    WHERE church_id = %s AND member_status = 'active'
                    ORDER BY last_name, first_name
                """, (church_id,))
                members = cur.fetchall()
                self.send_json([dict(m) for m in members])
            
            # List users in church (admin only)
            elif path == '/api/v1/users':
                auth_user = self.get_auth_user()
                if not auth_user:
                    self.send_json({"error": "Authentication required"}, 401)
                elif auth_user['role'] not in ('admin', 'council_admin', 'national_admin', 'global_admin', 'apostle', 'operator', 'super_admin'):
                    self.send_json({"error": "Admin access required"}, 403)
                else:
                    cur.execute("""
                        SELECT id, email, first_name, last_name, role, is_active, created_at
                        FROM users WHERE church_id = %s ORDER BY first_name, last_name
                    """, (auth_user['church_id'],))
                    rows = cur.fetchall()
                    self.send_json([dict(r) for r in rows])

            # Current user profile
            elif path == '/api/v1/users/me':
                user = self.get_auth_user()
                if not user:
                    self.send_json({"error": "Authentication required"}, 401)
                else:
                    cur.execute("""
                        SELECT u.id, u.email, u.first_name, u.last_name, u.role,
                               u.church_id, u.is_active, u.created_at,
                               c.name AS church_name
                        FROM users u
                        LEFT JOIN churches c ON c.id = u.church_id
                        WHERE u.id = %s
                    """, (user['id'],))
                    u = cur.fetchone()
                    self.send_json(dict(u) if u else {"error": "User not found"}, 200 if u else 404)

            # ── PLATFORM / GOD'S EYE ENDPOINTS ──────────────────────────
            elif path == '/api/v1/platform/overview':
                user = self.get_auth_user()
                if not user or user.get('role') != 'super_admin':
                    self.send_json({"error": "Super admin access required"}, 403)
                else:
                    from datetime import date
                    today = date.today()
                    month_start = today.replace(day=1).isoformat()
                    year_start  = today.replace(month=1, day=1).isoformat()

                    cur.execute("SELECT COUNT(*) AS n FROM churches")
                    total_churches = cur.fetchone()['n']

                    cur.execute("SELECT COUNT(*) AS n FROM users WHERE role != 'super_admin'")
                    total_users = cur.fetchone()['n']

                    cur.execute("SELECT COUNT(*) AS n FROM members")
                    total_members = cur.fetchone()['n']

                    cur.execute("SELECT COALESCE(SUM(amount),0) AS t FROM income_entries WHERE date >= %s", (month_start,))
                    income_mtd = float(cur.fetchone()['t'])

                    cur.execute("SELECT COALESCE(SUM(amount),0) AS t FROM expense_entries WHERE date >= %s", (month_start,))
                    expenses_mtd = float(cur.fetchone()['t'])

                    cur.execute("SELECT COALESCE(SUM(amount),0) AS t FROM income_entries WHERE date >= %s", (year_start,))
                    income_ytd = float(cur.fetchone()['t'])

                    cur.execute("SELECT COALESCE(SUM(amount),0) AS t FROM expense_entries WHERE date >= %s", (year_start,))
                    expenses_ytd = float(cur.fetchone()['t'])

                    self.send_json({
                        "total_churches": total_churches,
                        "total_users": total_users,
                        "total_members": total_members,
                        "income_mtd": income_mtd,
                        "expenses_mtd": expenses_mtd,
                        "net_mtd": income_mtd - expenses_mtd,
                        "income_ytd": income_ytd,
                        "expenses_ytd": expenses_ytd,
                        "net_ytd": income_ytd - expenses_ytd,
                    })

            elif path == '/api/v1/platform/churches':
                user = self.get_auth_user()
                if not user or user.get('role') != 'super_admin':
                    self.send_json({"error": "Super admin access required"}, 403)
                else:
                    from datetime import date
                    today = date.today()
                    month_start = today.replace(day=1).isoformat()
                    year_start  = today.replace(month=1, day=1).isoformat()

                    cur.execute("SELECT id, name, city, country, created_at FROM churches ORDER BY name")
                    churches_raw = cur.fetchall()
                    result = []
                    for c in churches_raw:
                        ch = dict(c)
                        cid = ch['id']

                        cur.execute("SELECT COUNT(*) AS n FROM members WHERE church_id=%s", (cid,))
                        ch['member_count'] = cur.fetchone()['n']

                        cur.execute("SELECT COUNT(*) AS n FROM users WHERE church_id=%s AND role!='super_admin'", (cid,))
                        ch['user_count'] = cur.fetchone()['n']

                        cur.execute("SELECT COALESCE(SUM(amount),0) AS t FROM income_entries WHERE church_id=%s AND date>=%s", (cid, month_start))
                        ch['income_mtd'] = float(cur.fetchone()['t'])

                        cur.execute("SELECT COALESCE(SUM(amount),0) AS t FROM expense_entries WHERE church_id=%s AND date>=%s", (cid, month_start))
                        ch['expenses_mtd'] = float(cur.fetchone()['t'])

                        ch['net_mtd'] = ch['income_mtd'] - ch['expenses_mtd']

                        cur.execute("SELECT COALESCE(SUM(amount),0) AS t FROM income_entries WHERE church_id=%s AND date>=%s", (cid, year_start))
                        ch['income_ytd'] = float(cur.fetchone()['t'])

                        cur.execute("SELECT COALESCE(SUM(amount),0) AS t FROM expense_entries WHERE church_id=%s AND date>=%s", (cid, year_start))
                        ch['expenses_ytd'] = float(cur.fetchone()['t'])

                        ch['net_ytd'] = ch['income_ytd'] - ch['expenses_ytd']
                        result.append(ch)
                    self.send_json(result)

            elif path.startswith('/api/v1/platform/church/'):
                user = self.get_auth_user()
                if not user or user.get('role') != 'super_admin':
                    self.send_json({"error": "Super admin access required"}, 403)
                else:
                    parts = path.split('/')
                    # /api/v1/platform/church/{id}/summary|income|expenses|income-statement
                    church_id = parts[5] if len(parts) > 5 else None
                    sub = parts[6] if len(parts) > 6 else 'summary'

                    if not church_id:
                        self.send_json({"error": "church_id required"}, 400)
                    elif sub == 'summary':
                        from datetime import date
                        today = date.today()
                        month_start = today.replace(day=1).isoformat()
                        year_start  = today.replace(month=1, day=1).isoformat()

                        cur.execute("SELECT id, name, city, country, created_at FROM churches WHERE id=%s", (church_id,))
                        church = cur.fetchone()
                        if not church:
                            self.send_json({"error": "Church not found"}, 404)
                        else:
                            ch = dict(church)
                            cur.execute("SELECT COUNT(*) AS n FROM members WHERE church_id=%s", (church_id,))
                            ch['member_count'] = cur.fetchone()['n']
                            cur.execute("SELECT COUNT(*) AS n FROM users WHERE church_id=%s", (church_id,))
                            ch['user_count'] = cur.fetchone()['n']
                            cur.execute("SELECT COALESCE(SUM(amount),0) AS t FROM income_entries WHERE church_id=%s AND date>=%s", (church_id, month_start))
                            ch['income_mtd'] = float(cur.fetchone()['t'])
                            cur.execute("SELECT COALESCE(SUM(amount),0) AS t FROM expense_entries WHERE church_id=%s AND date>=%s", (church_id, month_start))
                            ch['expenses_mtd'] = float(cur.fetchone()['t'])
                            ch['net_mtd'] = ch['income_mtd'] - ch['expenses_mtd']
                            cur.execute("SELECT COALESCE(SUM(amount),0) AS t FROM income_entries WHERE church_id=%s AND date>=%s", (church_id, year_start))
                            ch['income_ytd'] = float(cur.fetchone()['t'])
                            cur.execute("SELECT COALESCE(SUM(amount),0) AS t FROM expense_entries WHERE church_id=%s AND date>=%s", (church_id, year_start))
                            ch['expenses_ytd'] = float(cur.fetchone()['t'])
                            ch['net_ytd'] = ch['income_ytd'] - ch['expenses_ytd']
                            self.send_json(ch)

                    elif sub == 'income':
                        start = query.get('start_date', [date.today().replace(day=1).isoformat() if True else ''])[0] if True else ''
                        end   = query.get('end_date', [date.today().isoformat()])[0]
                        from datetime import date as dt
                        if not start:
                            start = dt.today().replace(day=1).isoformat()
                        if not end:
                            end = dt.today().isoformat()
                        cur.execute("""
                            SELECT ie.id, ie.amount, ie.date, ie.payment_method, ie.description,
                                   ie.is_anonymous, ic.name AS category
                            FROM income_entries ie
                            LEFT JOIN income_categories ic ON ie.category_id = ic.id
                            WHERE ie.church_id=%s AND ie.date>=%s AND ie.date<=%s
                            ORDER BY ie.date DESC
                        """, (church_id, start, end))
                        rows = [dict(r) for r in cur.fetchall()]
                        self.send_json(rows)

                    elif sub == 'expenses':
                        start = query.get('start_date', [''])[0]
                        end   = query.get('end_date', [''])[0]
                        from datetime import date as dt
                        if not start:
                            start = dt.today().replace(day=1).isoformat()
                        if not end:
                            end = dt.today().isoformat()
                        cur.execute("""
                            SELECT ee.id, ee.amount, ee.date, ee.payment_method, ee.vendor, ee.description,
                                   ec.name AS category
                            FROM expense_entries ee
                            LEFT JOIN expense_categories ec ON ee.category_id = ec.id
                            WHERE ee.church_id=%s AND ee.date>=%s AND ee.date<=%s
                            ORDER BY ee.date DESC
                        """, (church_id, start, end))
                        rows = [dict(r) for r in cur.fetchall()]
                        self.send_json(rows)

                    elif sub == 'income-statement':
                        start = query.get('start_date', [''])[0]
                        end   = query.get('end_date', [''])[0]
                        from datetime import date as dt
                        if not start: start = dt.today().replace(month=1, day=1).isoformat()
                        if not end:   end   = dt.today().isoformat()

                        cur.execute("""
                            SELECT ic.name AS category, COALESCE(SUM(ie.amount),0) AS amount
                            FROM income_categories ic
                            LEFT JOIN income_entries ie ON ic.id=ie.category_id
                                AND ie.church_id=%s AND ie.date>=%s AND ie.date<=%s
                            WHERE ic.church_id=%s
                            GROUP BY ic.name HAVING COALESCE(SUM(ie.amount),0)>0
                            ORDER BY amount DESC
                        """, (church_id, start, end, church_id))
                        inc = cur.fetchall()
                        total_inc = sum(float(r['amount']) for r in inc)

                        cur.execute("""
                            SELECT ec.name AS category, COALESCE(SUM(ee.amount),0) AS amount
                            FROM expense_categories ec
                            LEFT JOIN expense_entries ee ON ec.id=ee.category_id
                                AND ee.church_id=%s AND ee.date>=%s AND ee.date<=%s
                            WHERE ec.church_id=%s
                            GROUP BY ec.name HAVING COALESCE(SUM(ee.amount),0)>0
                            ORDER BY amount DESC
                        """, (church_id, start, end, church_id))
                        exp = cur.fetchall()
                        total_exp = sum(float(r['amount']) for r in exp)

                        self.send_json({
                            "report_type": "Income Statement",
                            "period": {"start": start, "end": end},
                            "income": [{"category": r['category'], "amount": float(r['amount'])} for r in inc],
                            "expenses": [{"category": r['category'], "amount": float(r['amount'])} for r in exp],
                            "summary": {
                                "total_income": total_inc,
                                "total_expenses": total_exp,
                                "net_income": total_inc - total_exp,
                            }
                        })
                    else:
                        self.send_json({"error": "Unknown sub-resource"}, 404)
            # ── END PLATFORM ENDPOINTS ────────────────────────────────────

            # ── COUNCIL / ORG-UNIT HIERARCHY ENDPOINTS ────────────────────

            # GET /api/v1/councils — list all org_units (super_admin/apostle/global/national admins)
            elif path == '/api/v1/councils':
                user = self.get_auth_user()
                COUNCIL_ROLES = ('super_admin','apostle','operator','global_admin','global_member',
                                 'national_admin','national_member','council_admin')
                if not user or user.get('role') not in COUNCIL_ROLES:
                    self.send_json({"error": "Insufficient access"}, 403)
                else:
                    tier = query.get('type', [None])[0]
                    parent = query.get('parent_id', [None])[0]
                    sql = "SELECT ou.*, p.name AS parent_name FROM org_units ou LEFT JOIN org_units p ON p.id=ou.parent_id"
                    wheres, params = [], []
                    # Scope: national admins see only their own national council + its local children
                    if user['role'] == 'national_admin':
                        wheres.append("(ou.id=%s OR ou.parent_id=%s)")
                        params += [user['org_unit_id'], user['org_unit_id']]
                    elif user['role'] in ('national_member',):
                        wheres.append("ou.id=%s")
                        params.append(user['org_unit_id'])
                    if tier:
                        wheres.append("ou.type=%s"); params.append(tier)
                    if parent:
                        wheres.append("ou.parent_id=%s"); params.append(parent)
                    if wheres:
                        sql += " WHERE " + " AND ".join(wheres)
                    sql += " ORDER BY ou.type, ou.name"
                    cur.execute(sql, params)
                    self.send_json([dict(r) for r in cur.fetchall()])

            # GET /api/v1/councils/{id} — single org_unit detail + aggregated financials
            elif path.startswith('/api/v1/councils/'):
                user = self.get_auth_user()
                COUNCIL_ROLES = ('super_admin','apostle','operator','global_admin','global_member',
                                 'national_admin','national_member','council_admin')
                if not user or user.get('role') not in COUNCIL_ROLES:
                    self.send_json({"error": "Insufficient access"}, 403)
                else:
                    from datetime import date
                    today = date.today()
                    month_start = today.replace(day=1).isoformat()
                    year_start  = today.replace(month=1, day=1).isoformat()
                    ou_id = path.split('/')[-1]
                    cur.execute("SELECT * FROM org_units WHERE id=%s", (ou_id,))
                    ou = cur.fetchone()
                    if not ou:
                        self.send_json({"error": "Council not found"}, 404)
                    else:
                        result = dict(ou)
                        # Collect all descendant local_church ids
                        cur.execute("""
                            WITH RECURSIVE tree AS (
                                SELECT id, type FROM org_units WHERE id=%s
                                UNION ALL
                                SELECT o.id, o.type FROM org_units o JOIN tree t ON o.parent_id=t.id
                            )
                            SELECT c.id FROM churches c
                            JOIN tree t ON t.id=c.org_unit_id WHERE t.type='local_church'
                        """, (ou_id,))
                        church_ids = [r['id'] for r in cur.fetchall()]
                        if church_ids:
                            fmt = ','.join(['%s']*len(church_ids))
                            cur.execute(f"SELECT COUNT(*) AS n FROM members WHERE church_id IN ({fmt})", church_ids)
                            result['member_count'] = cur.fetchone()['n']
                            cur.execute(f"SELECT COUNT(DISTINCT id) AS n FROM churches WHERE id IN ({fmt})", church_ids)
                            result['church_count'] = cur.fetchone()['n']
                            cur.execute(f"SELECT COALESCE(SUM(amount),0) AS t FROM income_entries WHERE church_id IN ({fmt}) AND date>=%s", church_ids + [month_start])
                            result['income_mtd'] = float(cur.fetchone()['t'])
                            cur.execute(f"SELECT COALESCE(SUM(amount),0) AS t FROM expense_entries WHERE church_id IN ({fmt}) AND date>=%s", church_ids + [month_start])
                            result['expenses_mtd'] = float(cur.fetchone()['t'])
                            cur.execute(f"SELECT COALESCE(SUM(amount),0) AS t FROM income_entries WHERE church_id IN ({fmt}) AND date>=%s", church_ids + [year_start])
                            result['income_ytd'] = float(cur.fetchone()['t'])
                            cur.execute(f"SELECT COALESCE(SUM(amount),0) AS t FROM expense_entries WHERE church_id IN ({fmt}) AND date>=%s", church_ids + [year_start])
                            result['expenses_ytd'] = float(cur.fetchone()['t'])
                        else:
                            result.update({'member_count':0,'church_count':0,'income_mtd':0,'expenses_mtd':0,'income_ytd':0,'expenses_ytd':0})
                        result['net_mtd'] = result.get('income_mtd',0) - result.get('expenses_mtd',0)
                        result['net_ytd'] = result.get('income_ytd',0) - result.get('expenses_ytd',0)
                        # Child org_units
                        cur.execute("SELECT id,name,type FROM org_units WHERE parent_id=%s ORDER BY name", (ou_id,))
                        result['children'] = [dict(r) for r in cur.fetchall()]
                        self.send_json(result)

            # ── END COUNCIL ENDPOINTS ──────────────────────────────────────

            # List Churches
            elif path == '/api/v1/churches':
                cur.execute("SELECT * FROM churches ORDER BY name")
                churches = cur.fetchall()
                self.send_json([dict(c) for c in churches])
            
            # Finance Summary - Real database query
            elif path == '/api/v1/finance/summary':
                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                    cur.close()
                    conn.close()
                    return
                
                # Get total income for this church
                cur.execute("""
                    SELECT COALESCE(SUM(amount), 0) as total 
                    FROM income_entries ie
                    WHERE ie.church_id = %s AND (ie.dod_report_id IS NULL OR EXISTS (SELECT 1 FROM dod_reports dr JOIN dod_centres dc ON dc.id = dr.centre_id WHERE dr.id = ie.dod_report_id AND dr.reconciled_by IS NOT NULL AND dc.currency = 'ZAR'))
                """, (church_id,))
                total_income = float(cur.fetchone()['total'])
                
                # Get total expenses for this church
                cur.execute("""
                    SELECT COALESCE(SUM(amount), 0) as total 
                    FROM expense_entries ee
                    WHERE ee.church_id = %s AND (ee.dod_report_id IS NULL OR EXISTS (SELECT 1 FROM dod_reports dr JOIN dod_centres dc ON dc.id = dr.centre_id WHERE dr.id = ee.dod_report_id AND dr.reconciled_by IS NOT NULL AND dc.currency = 'ZAR'))
                """, (church_id,))
                total_expenses = float(cur.fetchone()['total'])
                
                # Get income by category
                cur.execute("""
                    SELECT ic.name, COALESCE(SUM(ie.amount), 0) as total
                    FROM income_categories ic
                    LEFT JOIN income_entries ie ON ic.id = ie.category_id AND ie.church_id = %s AND (ie.dod_report_id IS NULL OR EXISTS (SELECT 1 FROM dod_reports dr JOIN dod_centres dc ON dc.id = dr.centre_id WHERE dr.id = ie.dod_report_id AND dr.reconciled_by IS NOT NULL AND dc.currency = 'ZAR'))
                    WHERE ic.church_id = %s OR ic.church_id IS NULL
                    GROUP BY ic.name
                    HAVING COALESCE(SUM(ie.amount), 0) > 0
                """, (church_id, church_id))
                income_by_cat = {row['name']: float(row['total']) for row in cur.fetchall()}
                
                # Get expenses by category
                cur.execute("""
                    SELECT ec.name, COALESCE(SUM(ee.amount), 0) as total
                    FROM expense_categories ec
                    LEFT JOIN expense_entries ee ON ec.id = ee.category_id AND ee.church_id = %s AND (ee.dod_report_id IS NULL OR EXISTS (SELECT 1 FROM dod_reports dr JOIN dod_centres dc ON dc.id = dr.centre_id WHERE dr.id = ee.dod_report_id AND dr.reconciled_by IS NOT NULL AND dc.currency = 'ZAR'))
                    WHERE ec.church_id = %s OR ec.church_id IS NULL
                    GROUP BY ec.name
                    HAVING COALESCE(SUM(ee.amount), 0) > 0
                """, (church_id, church_id))
                expenses_by_cat = {row['name']: float(row['total']) for row in cur.fetchall()}
                
                self.send_json({
                    "total_income": total_income,
                    "total_expenses": total_expenses,
                    "net_balance": total_income - total_expenses,
                    "income_by_category": income_by_cat,
                    "expenses_by_category": expenses_by_cat,
                    "period": "Current",
                    "currency": "ZAR"
                })
            
            # Reports - Income Statement
            elif path == '/api/v1/reports/income-statement':
                start_date = query.get('start_date', ['2026-01-01'])[0]
                end_date = query.get('end_date', ['2026-01-31'])[0]
                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                    cur.close()
                    conn.close()
                    return

                # Get income by category from real data
                cur.execute("""
                    SELECT ic.name as category, COALESCE(SUM(ie.amount), 0) as amount
                    FROM income_categories ic
                    LEFT JOIN income_entries ie ON ic.id = ie.category_id
                        AND ie.church_id = %s AND (ie.dod_report_id IS NULL OR EXISTS (SELECT 1 FROM dod_reports dr JOIN dod_centres dc ON dc.id = dr.centre_id WHERE dr.id = ie.dod_report_id AND dr.reconciled_by IS NOT NULL AND dc.currency = 'ZAR'))
                        AND ie.date >= %s AND ie.date <= %s
                    WHERE ic.church_id = %s
                    GROUP BY ic.name
                    HAVING COALESCE(SUM(ie.amount), 0) > 0
                    ORDER BY amount DESC
                """, (church_id, start_date, end_date, church_id))
                income_rows = cur.fetchall()
                total_income = sum(float(r['amount']) for r in income_rows)

                # Get expenses by category from real data
                cur.execute("""
                    SELECT ec.name as category, COALESCE(SUM(ee.amount), 0) as amount
                    FROM expense_categories ec
                    LEFT JOIN expense_entries ee ON ec.id = ee.category_id
                        AND ee.church_id = %s AND (ee.dod_report_id IS NULL OR EXISTS (SELECT 1 FROM dod_reports dr JOIN dod_centres dc ON dc.id = dr.centre_id WHERE dr.id = ee.dod_report_id AND dr.reconciled_by IS NOT NULL AND dc.currency = 'ZAR'))
                        AND ee.date >= %s AND ee.date <= %s
                    WHERE ec.church_id = %s
                    GROUP BY ec.name
                    HAVING COALESCE(SUM(ee.amount), 0) > 0
                    ORDER BY amount DESC
                """, (church_id, start_date, end_date, church_id))
                expense_rows = cur.fetchall()
                total_expenses = sum(float(r['amount']) for r in expense_rows)

                income_list = [
                    {"category": r['category'], "amount": float(r['amount']),
                     "percentage": round(float(r['amount']) / total_income * 100) if total_income > 0 else 0}
                    for r in income_rows
                ]
                expense_list = [
                    {"category": r['category'], "amount": float(r['amount']),
                     "percentage": round(float(r['amount']) / total_expenses * 100) if total_expenses > 0 else 0}
                    for r in expense_rows
                ]
                net_income = total_income - total_expenses

                self.send_json({
                    "report_type": "Income Statement",
                    "generated_at": datetime.now().isoformat(),
                    "period": {
                        "start": start_date,
                        "end": end_date
                    },
                    "currency": "ZAR",
                    "income": income_list,
                    "expenses": expense_list,
                    "net_income": net_income,
                    "summary": {
                        "total_income": total_income,
                        "total_expenses": total_expenses,
                        "net_income": net_income,
                        "margin_percentage": round(net_income / total_income * 100) if total_income > 0 else 0
                    }
                })
            
            # Reports - Monthly Comparison
            elif path == '/api/v1/reports/monthly-comparison':
                year = int(query.get('year', ['2026'])[0])
                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                    cur.close()
                    conn.close()
                    return

                months = []
                month_names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                              'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

                for i in range(1, 13):
                    month_name = month_names[i-1]
                    # Calculate last day of month
                    if i == 12:
                        next_month_start = f"{year + 1}-01-01"
                    else:
                        next_month_start = f"{year}-{i+1:02d}-01"
                    month_start = f"{year}-{i:02d}-01"

                    # Get actual income for this month
                    cur.execute("""
                        SELECT COALESCE(SUM(amount), 0) as total
                        FROM income_entries ie
                        WHERE ie.church_id = %s AND (ie.dod_report_id IS NULL OR EXISTS (SELECT 1 FROM dod_reports dr JOIN dod_centres dc ON dc.id = dr.centre_id WHERE dr.id = ie.dod_report_id AND dr.reconciled_by IS NOT NULL AND dc.currency = 'ZAR')) AND date >= %s AND date < %s
                    """, (church_id, month_start, next_month_start))
                    month_income = float(cur.fetchone()['total'])

                    # Get actual expenses for this month
                    cur.execute("""
                        SELECT COALESCE(SUM(amount), 0) as total
                        FROM expense_entries ee
                        WHERE ee.church_id = %s AND (ee.dod_report_id IS NULL OR EXISTS (SELECT 1 FROM dod_reports dr JOIN dod_centres dc ON dc.id = dr.centre_id WHERE dr.id = ee.dod_report_id AND dr.reconciled_by IS NOT NULL AND dc.currency = 'ZAR')) AND date >= %s AND date < %s
                    """, (church_id, month_start, next_month_start))
                    month_expenses = float(cur.fetchone()['total'])

                    months.append({
                        "month": month_name,
                        "month_number": i,
                        "income": month_income,
                        "expenses": month_expenses,
                        "net": month_income - month_expenses
                    })

                self.send_json({
                    "report_type": "Monthly Comparison",
                    "year": year,
                    "generated_at": datetime.now().isoformat(),
                    "currency": "ZAR",
                    "api_version": "2.5.0",
                    "months": months,
                    "totals": {
                        "income": sum(m['income'] for m in months),
                        "expenses": sum(m['expenses'] for m in months),
                        "net": sum(m['net'] for m in months)
                    },
                    "averages": {
                        "income": sum(m['income'] for m in months) / 12,
                        "expenses": sum(m['expenses'] for m in months) / 12,
                        "net": sum(m['net'] for m in months) / 12
                    }
                })
            
            # Reports - Export Transactions (returns CSV)
            elif path == '/api/v1/reports/export/transactions':
                start_date = query.get('start_date', ['2026-01-01'])[0]
                end_date = query.get('end_date', ['2026-12-31'])[0]
                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                    cur.close()
                    conn.close()
                    return
                tx_type = query.get('transaction_type', ['all'])[0]

                self.send_response(200)
                self.send_header('Content-type', 'text/csv')
                self.send_header('Cache-Control', 'private, no-store')
                self.send_header('Content-Disposition', f'attachment; filename="transactions_{start_date}_{end_date}.csv"')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                csv_content = "Date,Type,Category,Description,Amount\n"

                if tx_type in ('all', 'income'):
                    cur.execute("""
                        SELECT ie.date, ic.name as category, ie.description, ie.amount
                        FROM income_entries ie
                        LEFT JOIN income_categories ic ON ie.category_id = ic.id
                        WHERE ie.church_id = %s AND (ie.dod_report_id IS NULL OR EXISTS (SELECT 1 FROM dod_reports dr JOIN dod_centres dc ON dc.id = dr.centre_id WHERE dr.id = ie.dod_report_id AND dr.reconciled_by IS NOT NULL AND dc.currency = 'ZAR')) AND ie.date >= %s AND ie.date <= %s
                        ORDER BY ie.date
                    """, (church_id, start_date, end_date))
                    for row in cur.fetchall():
                        desc = (row['description'] or '').replace(',', ' ')
                        csv_content += f"{row['date']},Income,{row['category']},{desc},{row['amount']}\n"

                if tx_type in ('all', 'expense'):
                    cur.execute("""
                        SELECT ee.date, ec.name as category, ee.description, ee.amount
                        FROM expense_entries ee
                        LEFT JOIN expense_categories ec ON ee.category_id = ec.id
                        WHERE ee.church_id = %s AND (ee.dod_report_id IS NULL OR EXISTS (SELECT 1 FROM dod_reports dr JOIN dod_centres dc ON dc.id = dr.centre_id WHERE dr.id = ee.dod_report_id AND dr.reconciled_by IS NOT NULL AND dc.currency = 'ZAR')) AND ee.date >= %s AND ee.date <= %s
                        ORDER BY ee.date
                    """, (church_id, start_date, end_date))
                    for row in cur.fetchall():
                        desc = (row['description'] or '').replace(',', ' ')
                        csv_content += f"{row['date']},Expense,{row['category']},{desc},{row['amount']}\n"

                self.wfile.write(csv_content.encode())
                return
            
            # Finance - Income Categories
            elif path == '/api/v1/finance/income-categories':
                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                    cur.close()
                    conn.close()
                    return
                cur.execute("SELECT * FROM income_categories WHERE church_id = %s ORDER BY sort_order", (church_id,))
                categories = cur.fetchall()
                if not categories:
                    # Auto-seed default income categories into the database
                    default_income = [
                        ('Tithes', True, 1), ('First Fruits', True, 2), ('Regular Seed', True, 3),
                        ('Alms', True, 4), ('Special Seed', True, 5), ('Offerings', True, 6),
                        ('Missions', True, 7), ('Building Fund', True, 8), ('Other Income', True, 99),
                    ]
                    for name, tax_ded, sort_order in default_income:
                        cur.execute(
                            "INSERT INTO income_categories (name, church_id, is_tax_deductible, sort_order) VALUES (%s, %s, %s, %s)",
                            (name, church_id, tax_ded, sort_order)
                        )
                    conn.commit()
                    cur.execute("SELECT * FROM income_categories WHERE church_id = %s ORDER BY sort_order", (church_id,))
                    categories = cur.fetchall()
                self.send_json([dict(c) for c in categories])
            
            # Finance - Expense Categories
            elif path == '/api/v1/finance/expense-categories':
                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                    cur.close()
                    conn.close()
                    return
                cur.execute("SELECT * FROM expense_categories WHERE church_id = %s ORDER BY sort_order", (church_id,))
                categories = cur.fetchall()
                # Seed only a new register; existing categories may be in use by transactions.
                if not categories:
                    comprehensive = [
                        ('Senior Pastor Salary', 1), ('Associate Pastor Salary', 2), ('Staff Salaries', 3),
                        ('Payroll Taxes & UIF', 4), ('Staff Benefits', 5), ('Housing Allowance', 6), ('Transport Allowance', 7),
                        ('Rent/Mortgage', 10), ('Electricity', 11), ('Water & Rates', 12), ('Security', 13),
                        ('Cleaning & Maintenance', 14), ('Repairs & Renovations', 15), ('Insurance', 16), ('Garden & Grounds', 17),
                        ('Office Supplies', 20), ('Printing & Stationery', 21), ('Telephone & Internet', 22),
                        ('Postage & Courier', 23), ('Bank Charges', 24), ('Accounting & Audit', 25),
                        ('Legal Fees', 26), ('Software & Subscriptions', 27),
                        ('Youth Ministry Expenses', 30), ('Children Ministry Expenses', 31), ('Women Ministry Expenses', 32),
                        ('Men Ministry Expenses', 33), ('Small Groups & Cell Ministry', 34), ('Discipleship & Training', 35),
                        ('Worship Equipment', 40), ('Sound & AV Equipment', 41), ('Music Licensing (CCLI)', 42),
                        ('Livestream & Media', 43), ('Website & Social Media', 44),
                        ('Missions Support', 50), ('Outreach Programs', 51), ('Evangelism Materials', 52), ('Community Projects', 53),
                        ('Benevolence - Members', 60), ('Benevolence - Community', 61), ('Funeral Assistance', 62), ('Food Parcels & Relief', 63),
                        ('Church Events', 70), ('Conferences & Seminars', 71), ('Hospitality & Catering', 72), ('Guest Speakers', 73),
                        ('Vehicle Expenses', 80), ('Fuel', 81), ('Travel & Accommodation', 82),
                        ('Denominational Dues', 90), ('Books & Resources', 91), ('Miscellaneous Expenses', 99),
                    ]
                    for name, sort_order in comprehensive:
                        cur.execute(
                            "INSERT INTO expense_categories (name, church_id, sort_order) VALUES (%s, %s, %s)",
                            (name, church_id, sort_order)
                        )
                    conn.commit()
                    cur.execute("SELECT * FROM expense_categories WHERE church_id = %s ORDER BY sort_order", (church_id,))
                    categories = cur.fetchall()
                self.send_json([dict(c) for c in categories])
            
            # Admin: Seed comprehensive expense categories (GET for easy testing)
            elif path == '/api/v1/admin/seed-categories':
                # Require admin authentication
                auth_header = self.headers.get('Authorization', '')
                if not auth_header.startswith('Bearer '):
                    self.send_json({"error": "Authentication required"}, 401)
                    cur.close()
                    conn.close()
                    return

                # Verify user is admin
                token = auth_header[7:]
                cur.execute("SELECT role FROM users WHERE id = (SELECT user_id FROM sessions WHERE token = %s)", (token,))
                auth_user = cur.fetchone()
                if not auth_user or auth_user['role'] not in ('admin','council_admin','super_admin'):
                    self.send_json({"error": "Admin access required"}, 403)
                    cur.close()
                    conn.close()
                    return

                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                    cur.close()
                    conn.close()
                    return

                # Comprehensive expense categories
                comprehensive_categories = [
                    ('Senior Pastor Salary', 1), ('Associate Pastor Salary', 2), ('Staff Salaries', 3),
                    ('Payroll Taxes & UIF', 4), ('Staff Benefits', 5), ('Housing Allowance', 6), ('Transport Allowance', 7),
                    ('Rent/Mortgage', 10), ('Electricity', 11), ('Water & Rates', 12), ('Security', 13),
                    ('Cleaning & Maintenance', 14), ('Repairs & Renovations', 15), ('Insurance', 16), ('Garden & Grounds', 17),
                    ('Office Supplies', 20), ('Printing & Stationery', 21), ('Telephone & Internet', 22),
                    ('Postage & Courier', 23), ('Bank Charges', 24), ('Accounting & Audit', 25),
                    ('Legal Fees', 26), ('Software & Subscriptions', 27),
                    ('Youth Ministry Expenses', 30), ('Children Ministry Expenses', 31), ('Women Ministry Expenses', 32),
                    ('Men Ministry Expenses', 33), ('Small Groups & Cell Ministry', 34), ('Discipleship & Training', 35),
                    ('Worship Equipment', 40), ('Sound & AV Equipment', 41), ('Music Licensing (CCLI)', 42),
                    ('Livestream & Media', 43), ('Website & Social Media', 44),
                    ('Missions Support', 50), ('Outreach Programs', 51), ('Evangelism Materials', 52), ('Community Projects', 53),
                    ('Benevolence - Members', 60), ('Benevolence - Community', 61), ('Funeral Assistance', 62), ('Food Parcels & Relief', 63),
                    ('Church Events', 70), ('Conferences & Seminars', 71), ('Hospitality & Catering', 72), ('Guest Speakers', 73),
                    ('Vehicle Expenses', 80), ('Fuel', 81), ('Travel & Accommodation', 82),
                    ('Denominational Dues', 90), ('Books & Resources', 91), ('Miscellaneous Expenses', 99),
                ]

                # Clear existing and insert new
                cur.execute("DELETE FROM expense_categories WHERE church_id = %s", (church_id,))
                for name, sort_order in comprehensive_categories:
                    cur.execute("INSERT INTO expense_categories (name, church_id, sort_order) VALUES (%s, %s, %s)", (name, church_id, sort_order))
                conn.commit()

                self.send_json({"message": f"Seeded {len(comprehensive_categories)} categories for church {church_id}", "count": len(comprehensive_categories)})

            # Finance - Budget list
            elif path == '/api/v1/finance/budgets':
                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                    cur.close()
                    conn.close()
                    return
                year = query.get('year', [None])[0]

                if year:
                    cur.execute("""
                        SELECT * FROM budgets
                        WHERE church_id = %s AND year = %s
                        ORDER BY year DESC
                    """, (church_id, year))
                else:
                    cur.execute("""
                        SELECT * FROM budgets
                        WHERE church_id = %s
                        ORDER BY year DESC
                    """, (church_id,))

                budgets_raw = cur.fetchall()
                result = []
                for b in budgets_raw:
                    budget = dict(b)
                    # Get items for this budget
                    cur.execute("SELECT * FROM budget_items WHERE budget_id = %s", (budget['id'],))
                    items = [dict(item) for item in cur.fetchall()]
                    # Resolve category names
                    for item in items:
                        if item.get('income_category_id'):
                            cur.execute("SELECT name FROM income_categories WHERE id = %s", (item['income_category_id'],))
                            cat = cur.fetchone()
                            item['category_name'] = cat['name'] if cat else None
                        elif item.get('expense_category_id'):
                            cur.execute("SELECT name FROM expense_categories WHERE id = %s", (item['expense_category_id'],))
                            cat = cur.fetchone()
                            item['category_name'] = cat['name'] if cat else None
                    budget['items'] = items
                    result.append(budget)
                self.send_json(result)

            # Finance - Income list (real DB)
            elif path == '/api/v1/finance/income':
                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                else:
                    from datetime import date as dt
                    start_date = query.get('start_date', [None])[0] or dt.today().replace(day=1).isoformat()
                    end_date   = query.get('end_date',   [None])[0] or dt.today().isoformat()
                    status_f   = query.get('status',     [None])[0]
                    sql = """
                        SELECT ie.id, ie.amount, ie.date, ie.payment_method, ie.description,
                               ie.is_anonymous, ie.reference_number, ie.category_id,
                               ie.status, ie.captured_by, ie.reviewed_by, ie.reviewed_at, ie.review_note,
                               ie.recon_id,
                               ic.name AS category_name,
                               u1.first_name || ' ' || u1.last_name AS captured_by_name,
                               u2.first_name || ' ' || u2.last_name AS reviewed_by_name,
                               ie.created_at
                        FROM income_entries ie
                        LEFT JOIN income_categories ic ON ie.category_id = ic.id
                        LEFT JOIN users u1 ON ie.captured_by = u1.id
                        LEFT JOIN users u2 ON ie.reviewed_by = u2.id
                        WHERE ie.church_id=%s AND ie.date>=%s AND ie.date<=%s
                    """
                    params = [church_id, start_date, end_date]
                    if status_f:
                        sql += " AND ie.status=%s"; params.append(status_f)
                    sql += " ORDER BY ie.date DESC, ie.created_at DESC"
                    cur.execute(sql, params)
                    rows = [dict(r) for r in cur.fetchall()]
                    total_amount = sum(float(r['amount']) for r in rows)
                    self.send_json({
                        "incomes": rows, "total": len(rows),
                        "total_amount": total_amount, "page": 1, "per_page": 50
                    })

            # Finance - Income pending review queue
            elif path == '/api/v1/finance/income/pending-review':
                auth_user = self.get_auth_user()
                if not auth_user or not auth_user.get('church_id'):
                    self.send_json({"error": "Authentication required"}, 401)
                else:
                    cur.execute("""
                        SELECT ie.id, ie.amount, ie.date, ie.payment_method,
                               ie.description, ie.reference_number, ie.status,
                               ie.captured_by, ie.created_at,
                               ic.name AS category_name,
                               u1.first_name || ' ' || u1.last_name AS captured_by_name
                        FROM income_entries ie
                        LEFT JOIN income_categories ic ON ie.category_id = ic.id
                        LEFT JOIN users u1 ON ie.captured_by = u1.id
                        WHERE ie.church_id=%s AND ie.status='pending_review'
                        ORDER BY ie.date DESC, ie.created_at DESC
                    """, (auth_user['church_id'],))
                    self.send_json([dict(r) for r in cur.fetchall()])

            # Finance - Expenses list (real DB)
            elif path == '/api/v1/finance/expenses':
                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                else:
                    from datetime import date as dt
                    start_date = query.get('start_date', [None])[0] or dt.today().replace(day=1).isoformat()
                    end_date   = query.get('end_date',   [None])[0] or dt.today().isoformat()
                    cur.execute("""
                        SELECT ee.id, ee.amount, ee.date, ee.payment_method, ee.vendor,
                               ee.description, ee.reference_number, ee.invoice_number, ee.category_id,
                               ee.status, ee.captured_by, ee.reviewed_by, ee.reviewed_at,
                               ec.name AS category_name,
                               u1.first_name || ' ' || u1.last_name AS captured_by_name,
                               u2.first_name || ' ' || u2.last_name AS reviewed_by_name,
                               ee.created_at
                        FROM expense_entries ee
                        LEFT JOIN expense_categories ec ON ee.category_id = ec.id
                        LEFT JOIN users u1 ON ee.captured_by = u1.id
                        LEFT JOIN users u2 ON ee.reviewed_by = u2.id
                        WHERE ee.church_id=%s AND ee.date>=%s AND ee.date<=%s
                        ORDER BY ee.date DESC, ee.created_at DESC
                    """, (church_id, start_date, end_date))
                    rows = [dict(r) for r in cur.fetchall()]
                    total_amount = sum(float(r['amount']) for r in rows)
                    self.send_json({
                        "expenses": rows, "total": len(rows),
                        "total_amount": total_amount, "page": 1, "per_page": 50
                    })

            # Finance - Bank entries list
            elif path == '/api/v1/finance/bank-entries':
                church_id = query.get('church_id', [None])[0]
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                else:
                    from datetime import date as dt
                    start_date = query.get('start_date', [None])[0] or dt.today().replace(day=1).isoformat()
                    end_date   = query.get('end_date',   [None])[0] or dt.today().isoformat()
                    cur.execute("""
                        SELECT * FROM bank_entries
                        WHERE church_id=%s AND date>=%s AND date<=%s
                        ORDER BY date DESC
                    """, (church_id, start_date, end_date))
                    self.send_json([dict(r) for r in cur.fetchall()])

            # Finance - Reconciliations list
            elif path == '/api/v1/finance/reconciliations':
                auth_user = self.get_auth_user()
                if not auth_user:
                    self.send_json({"error": "Authentication required"}, 401)
                else:
                    role = auth_user.get('role', '')
                    if role in ('apostle', 'global_admin', 'global_member', 'operator', 'super_admin'):
                        cur.execute("""
                            SELECT r.*, c.name AS church_name
                            FROM reconciliations r JOIN churches c ON r.church_id=c.id
                            ORDER BY r.period_end DESC
                        """)
                    elif role in ('national_admin', 'national_member'):
                        ou_id = auth_user.get('org_unit_id')
                        cur.execute("""
                            SELECT r.*, c.name AS church_name
                            FROM reconciliations r
                            JOIN churches c ON r.church_id=c.id
                            JOIN org_units ou ON c.org_unit_id=ou.id
                            WHERE ou.parent_id=%s OR ou.id=%s
                            ORDER BY r.period_end DESC
                        """, (ou_id, ou_id))
                    else:
                        cur.execute("""
                            SELECT r.*, c.name AS church_name
                            FROM reconciliations r JOIN churches c ON r.church_id=c.id
                            WHERE r.church_id=%s
                            ORDER BY r.period_end DESC
                        """, (auth_user.get('church_id'),))
                    self.send_json([dict(r) for r in cur.fetchall()])

            # Finance - Single reconciliation detail
            elif re.match(r'^/api/v1/finance/reconciliations/\d+$', path):
                recon_id = path.split('/')[-1]
                cur.execute("""
                    SELECT r.*, c.name AS church_name
                    FROM reconciliations r JOIN churches c ON r.church_id=c.id
                    WHERE r.id=%s
                """, (recon_id,))
                recon = cur.fetchone()
                if not recon:
                    self.send_json({"error": "Reconciliation not found"}, 404)
                else:
                    rd = dict(recon)
                    cur.execute("""
                        SELECT rs.*, u.first_name || ' ' || u.last_name AS signed_by_name
                        FROM recon_sign_offs rs JOIN users u ON rs.user_id=u.id
                        WHERE rs.recon_id=%s ORDER BY rs.created_at
                    """, (recon_id,))
                    rd['sign_offs'] = [dict(r) for r in cur.fetchall()]
                    cur.execute("""
                        SELECT ie.id, ie.amount, ie.date, ie.description, ie.payment_method,
                               ie.status, ic.name AS category_name
                        FROM income_entries ie
                        LEFT JOIN income_categories ic ON ie.category_id=ic.id
                        WHERE ie.recon_id=%s ORDER BY ie.date
                    """, (recon_id,))
                    rd['income_entries'] = [dict(r) for r in cur.fetchall()]
                    cur.execute("""
                        SELECT * FROM bank_entries
                        WHERE church_id=%s AND date>=%s AND date<=%s
                        ORDER BY date
                    """, (rd['church_id'], rd['period_start'], rd['period_end']))
                    rd['bank_entries'] = [dict(r) for r in cur.fetchall()]
                    self.send_json(rd)

            # Finance - Single budget
            elif '/api/v1/finance/budgets/' in path and path.split('/')[-1].isdigit():
                budget_id = path.split('/')[-1]
                cur.execute("SELECT * FROM budgets WHERE id = %s", (budget_id,))
                budget = cur.fetchone()
                if not budget:
                    self.send_json({"error": "Budget not found"}, 404)
                else:
                    budget = dict(budget)
                    cur.execute("SELECT * FROM budget_items WHERE budget_id = %s", (budget_id,))
                    items = [dict(item) for item in cur.fetchall()]
                    for item in items:
                        if item.get('income_category_id'):
                            cur.execute("SELECT name FROM income_categories WHERE id = %s", (item['income_category_id'],))
                            cat = cur.fetchone()
                            item['category_name'] = cat['name'] if cat else None
                        elif item.get('expense_category_id'):
                            cur.execute("SELECT name FROM expense_categories WHERE id = %s", (item['expense_category_id'],))
                            cat = cur.fetchone()
                            item['category_name'] = cat['name'] if cat else None
                    budget['items'] = items
                    self.send_json(budget)
            
            else:
                self.send_json({"error": "Not found", "path": path}, 404)
            
            cur.close()
            conn.close()
            
        except Exception as e:
            import traceback
            error_trace = traceback.format_exc()
            print(f"GET Error: {str(e)}\n{error_trace}")
            self.send_json({"error": "An internal server error occurred"}, 500)
            try:
                if conn:
                    conn.close()
            except:
                pass
    
    def do_POST(self):
        path = self.path.split('?')[0].rstrip('/')
        ledger = dod.LEDGER_PATH.fullmatch(path)
        if ledger and not is_demo_mode():
            return dod.serve_ledger(self, 'POST', ledger, {}, get_db, get_dict_cursor)
        if path == dod.PREFIX or path.startswith(dod.PREFIX + '/'):
            return dod.serve(self, 'POST', path, {}, get_db, get_dict_cursor, hash_password)
        data = self.get_body()

        if data is None:
            self.send_json({"error": "Invalid JSON in request body"}, 400)
            return
        
        if is_demo_disabled():
            self.send_json({
                "error": "Demo data is disabled. Please configure DATABASE_URL to accept writes.",
                "path": path
            }, 503)
            return

        # Demo mode handlers
        if is_demo_mode():
            self.handle_demo_post(path, data)
            return
        
        init_db()
        conn = get_db()
        if not conn:
            self.send_json({"error": "Database not configured"}, 500)
            return
        
        if not self._finance_write_allowed(conn, path):
            return
        try:
            cur = get_dict_cursor(conn)

            # Admin: create a new user in the church
            if path == '/api/v1/users':
                auth_user = self.get_auth_user()
                if not auth_user:
                    self.send_json({"error": "Authentication required"}, 401)
                elif auth_user['role'] not in ('admin', 'council_admin', 'national_admin', 'global_admin', 'apostle', 'operator', 'super_admin'):
                    self.send_json({"error": "Admin access required"}, 403)
                else:
                    email = data.get('email', '').strip().lower()
                    password = data.get('password', '')
                    first_name = data.get('first_name', '').strip()
                    last_name = data.get('last_name', '').strip()
                    role = data.get('role', 'member')
                    if not all([email, password, first_name, last_name]):
                        self.send_json({"error": "Email, password, first name and last name are required"}, 400)
                    elif role not in ('council_admin','ops_finance','ops_leader','ops_member',
                                       'national_admin','national_member',
                                       'global_admin','global_member','apostle','operator',
                                       'admin','finance','leader','member'):
                        self.send_json({"error": "Invalid role"}, 400)
                    elif len(password) < 6:
                        self.send_json({"error": "Password must be at least 6 characters"}, 400)
                    else:
                        try:
                            password_hash = hash_password(password)
                            cur.execute("""
                                INSERT INTO users (email, password_hash, first_name, last_name, role, church_id, org_unit_id)
                                VALUES (%s, %s, %s, %s, %s, %s,
                                    (SELECT org_unit_id FROM churches WHERE id=%s))
                                RETURNING id, email, first_name, last_name, role, church_id, org_unit_id, is_active, created_at
                            """, (email, password_hash, first_name, last_name, role, auth_user['church_id'], auth_user['church_id']))
                            conn.commit()
                            new_user = cur.fetchone()
                            # Invite email (non-blocking)
                            invite_name = f"{first_name} {last_name}".strip() or email
                            cur.execute("SELECT name FROM churches WHERE id=%s", (auth_user['church_id'],))
                            ch_row = cur.fetchone()
                            ch_label = ch_row['name'] if ch_row else 'your church'
                            email_user_invite(email, invite_name, ch_label, role, password)
                            self.send_json(dict(new_user), 201)
                        except Exception as e:
                            conn.rollback()
                            if 'duplicate key' in str(e) and 'email' in str(e):
                                self.send_json({"error": "A user with this email already exists"}, 409)
                            else:
                                self.send_json({"error": str(e)}, 500)

            # Login
            elif path == '/api/v1/auth/login':
                email = data.get('email', '').strip().lower()
                password = data.get('password', '')

                cur.execute("""
                    SELECT u.id, u.email, u.password_hash, u.first_name, u.last_name,
                           u.role, u.church_id, u.org_unit_id, u.is_active,
                           c.name AS church_name,
                           ou.type AS org_unit_type, ou.parent_id AS org_unit_parent_id
                    FROM users u
                    LEFT JOIN churches c ON c.id = u.church_id
                    LEFT JOIN org_units ou ON ou.id = u.org_unit_id
                    WHERE LOWER(u.email) = %s
                """, (email,))
                user = cur.fetchone()

                if user and user['is_active'] and verify_password(password, user['password_hash']):
                    token = secrets.token_hex(32)
                    refresh = secrets.token_hex(32)
                    cur.execute(
                        "INSERT INTO sessions (token, user_id) VALUES (%s, %s)",
                        (token, user['id'])
                    )
                    conn.commit()
                    user_data = dict(user)
                    del user_data['password_hash']
                    self.send_json({
                        "access_token": token,
                        "refresh_token": refresh,
                        "token_type": "bearer",
                        "user": user_data
                    })
                else:
                    self.send_json({"error": "Invalid email or password"}, 401)
            
            # Register
            elif path == '/api/v1/auth/register':
                email = data.get('email', '')
                password = data.get('password', '')
                if not email or not password:
                    self.send_json({"error": "Email and password are required"}, 400)
                    cur.close()
                    conn.close()
                    return
                if len(password) < 8:
                    self.send_json({"error": "Password must be at least 8 characters"}, 400)
                    cur.close()
                    conn.close()
                    return
                password_hashed = hash_password(password)
                church_name = data.get('church_name', 'My Church')
                
                # Create org_unit first (local_church tier)
                cur.execute("""
                    INSERT INTO org_units (name, type, country)
                    VALUES (%s, 'local_church', 'South Africa')
                    RETURNING id
                """, (church_name,))
                org_unit_id = cur.fetchone()['id']

                # Create church linked to org_unit
                cur.execute("""
                    INSERT INTO churches (name, city, country, org_unit_id)
                    VALUES (%s, %s, %s, %s)
                    RETURNING id, name, city, country, org_unit_id
                """, (church_name, '', 'South Africa', org_unit_id))
                church = cur.fetchone()
                church_id = church['id']
                
                # Seed default income categories for the new church
                income_categories = [
                    ('Tithes', True, 1), ('First Fruits', True, 2), ('Regular Seed', True, 3),
                    ('Alms', True, 4), ('Special Seed', True, 5), ('Offerings', True, 6),
                    ('Missions', True, 7), ('Building Fund', True, 8), ('Other Income', True, 99),
                ]
                for name, tax_ded, sort_order in income_categories:
                    cur.execute("""
                        INSERT INTO income_categories (name, church_id, is_tax_deductible, sort_order)
                        VALUES (%s, %s, %s, %s)
                    """, (name, church_id, tax_ded, sort_order))
                
                # Seed comprehensive expense categories for the new church
                expense_categories = [
                    ('Senior Pastor Salary', 1), ('Associate Pastor Salary', 2), ('Staff Salaries', 3),
                    ('Payroll Taxes & UIF', 4), ('Staff Benefits', 5), ('Housing Allowance', 6), ('Transport Allowance', 7),
                    ('Rent/Mortgage', 10), ('Electricity', 11), ('Water & Rates', 12), ('Security', 13),
                    ('Cleaning & Maintenance', 14), ('Repairs & Renovations', 15), ('Insurance', 16), ('Garden & Grounds', 17),
                    ('Office Supplies', 20), ('Printing & Stationery', 21), ('Telephone & Internet', 22),
                    ('Postage & Courier', 23), ('Bank Charges', 24), ('Accounting & Audit', 25),
                    ('Legal Fees', 26), ('Software & Subscriptions', 27),
                    ('Youth Ministry Expenses', 30), ('Children Ministry Expenses', 31), ('Women Ministry Expenses', 32),
                    ('Men Ministry Expenses', 33), ('Small Groups & Cell Ministry', 34), ('Discipleship & Training', 35),
                    ('Worship Equipment', 40), ('Sound & AV Equipment', 41), ('Music Licensing (CCLI)', 42),
                    ('Livestream & Media', 43), ('Website & Social Media', 44),
                    ('Missions Support', 50), ('Outreach Programs', 51), ('Evangelism Materials', 52), ('Community Projects', 53),
                    ('Benevolence - Members', 60), ('Benevolence - Community', 61), ('Funeral Assistance', 62), ('Food Parcels & Relief', 63),
                    ('Church Events', 70), ('Conferences & Seminars', 71), ('Hospitality & Catering', 72), ('Guest Speakers', 73),
                    ('Vehicle Expenses', 80), ('Fuel', 81), ('Travel & Accommodation', 82),
                    ('Denominational Dues', 90), ('Books & Resources', 91), ('Miscellaneous Expenses', 99),
                ]
                for name, sort_order in expense_categories:
                    cur.execute("""
                        INSERT INTO expense_categories (name, church_id, sort_order)
                        VALUES (%s, %s, %s)
                    """, (name, church_id, sort_order))
                
                # Create user (council_admin = local church admin role in new hierarchy)
                cur.execute("""
                    INSERT INTO users (email, password_hash, first_name, last_name, role, church_id, org_unit_id)
                    VALUES (%s, %s, %s, %s, 'council_admin', %s, %s)
                    RETURNING id, email, first_name, last_name, role, church_id, org_unit_id, is_active
                """, (email, password_hashed, data.get('first_name', ''), data.get('last_name', ''), church_id, org_unit_id))
                user = cur.fetchone()
                conn.commit()

                # Generate token, persist session, and return
                token = secrets.token_urlsafe(32)
                cur.execute(
                    "INSERT INTO sessions (token, user_id) VALUES (%s, %s)",
                    (token, user['id'])
                )
                conn.commit()

                # Send welcome email (non-blocking — failure doesn't break registration)
                plain_password = data.get('password', '')
                admin_name = f"{data.get('first_name', '')} {data.get('last_name', '')}".strip() or email
                email_welcome_church(email, admin_name, church_name, plain_password)

                self.send_json({
                    "access_token": token,
                    "token_type": "bearer",
                    "user": dict(user),
                    "church": dict(church)
                })
            
            # Create a new council / org_unit
            elif path == '/api/v1/councils':
                auth_user = self.get_auth_user()
                COUNCIL_ADMIN_ROLES = ('super_admin','apostle','operator','global_admin','national_admin')
                if not auth_user or auth_user.get('role') not in COUNCIL_ADMIN_ROLES:
                    self.send_json({"error": "Insufficient access to create councils"}, 403)
                else:
                    name = (data.get('name') or '').strip()
                    ou_type = data.get('type', '')
                    parent_id = data.get('parent_id')
                    country = data.get('country', 'South Africa')
                    city = data.get('city', '')
                    VALID_TYPES = ('local_church','national_council','global_council','apostles_table')
                    if not name or ou_type not in VALID_TYPES:
                        self.send_json({"error": "name and valid type are required"}, 400)
                    else:
                        cur.execute("""
                            INSERT INTO org_units (name, type, parent_id, country, city)
                            VALUES (%s, %s, %s, %s, %s)
                            RETURNING *
                        """, (name, ou_type, parent_id or None, country, city))
                        conn.commit()
                        self.send_json(dict(cur.fetchone()), 201)

            # Forgot password — generate reset token and email it
            elif path == '/api/v1/auth/forgot-password':
                req_email = (data.get('email') or '').strip().lower()
                if not req_email:
                    self.send_json({"error": "Email is required"}, 400)
                else:
                    cur.execute("SELECT id, first_name, last_name FROM users WHERE LOWER(email)=%s AND is_active=TRUE", (req_email,))
                    u = cur.fetchone()
                    # Always return 200 to prevent user enumeration
                    if u:
                        reset_tok = secrets.token_urlsafe(48)
                        expires = datetime.utcnow() + timedelta(hours=1)
                        cur.execute(
                            "INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES (%s,%s,%s)",
                            (u['id'], reset_tok, expires)
                        )
                        conn.commit()
                        uname = f"{u['first_name'] or ''} {u['last_name'] or ''}".strip() or req_email
                        email_password_reset(req_email, uname, reset_tok)
                    self.send_json({"message": "If that email exists, a reset link has been sent."})

            # Reset password — consume token and set new password
            elif path == '/api/v1/auth/reset-password':
                token_val = (data.get('token') or '').strip()
                new_pw    = (data.get('password') or '')
                if not token_val or len(new_pw) < 8:
                    self.send_json({"error": "Token and a password of at least 8 characters are required"}, 400)
                else:
                    cur.execute("""
                        SELECT prt.id, prt.user_id, prt.expires_at, prt.used
                        FROM password_reset_tokens prt
                        WHERE prt.token=%s
                    """, (token_val,))
                    row = cur.fetchone()
                    if not row or row['used'] or row['expires_at'] < datetime.utcnow():
                        self.send_json({"error": "This reset link is invalid or has expired."}, 400)
                    else:
                        new_hash = hash_password(new_pw)
                        cur.execute("UPDATE users SET password_hash=%s WHERE id=%s", (new_hash, row['user_id']))
                        cur.execute("UPDATE password_reset_tokens SET used=TRUE WHERE id=%s", (row['id'],))
                        cur.execute("DELETE FROM sessions WHERE user_id=%s", (row['user_id'],))
                        conn.commit()
                        self.send_json({"message": "Password updated. Please sign in with your new password."})

            # Create Assessment
            elif path == '/api/v1/solar/assessments':
                church_id = data.get('church_id')
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                    cur.close()
                    conn.close()
                    return
                period = data.get('assessment_period', 'Q1 2026')
                
                cur.execute("""
                    INSERT INTO solar_assessments (church_id, assessment_period, status)
                    VALUES (%s, %s, 'draft')
                    RETURNING *
                """, (church_id, period))
                assessment = cur.fetchone()
                conn.commit()
                self.send_json(dict(assessment))
            
            # Create Member
            elif path == '/api/v1/members':
                cur.execute("""
                    INSERT INTO members (church_id, first_name, last_name, email, phone, member_status)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    RETURNING *
                """, (
                    data.get('church_id', 1),
                    data.get('first_name', ''),
                    data.get('last_name', ''),
                    data.get('email'),
                    data.get('phone'),
                    data.get('member_status', 'active')
                ))
                member = cur.fetchone()
                conn.commit()
                self.send_json(dict(member))
            
            # Create Church
            elif path == '/api/v1/churches':
                cur.execute("""
                    INSERT INTO churches (name, city, country)
                    VALUES (%s, %s, %s)
                    RETURNING *
                """, (data.get('name', ''), data.get('city', ''), data.get('country', '')))
                church = cur.fetchone()
                conn.commit()
                self.send_json(dict(church))
            

            # Seed comprehensive expense categories for a church
            elif path == '/api/v1/admin/seed-expense-categories':
                # Require admin authentication
                auth_header = self.headers.get('Authorization', '')
                if not auth_header.startswith('Bearer '):
                    self.send_json({"error": "Authentication required"}, 401)
                    cur.close()
                    conn.close()
                    return

                # Verify user is admin
                token = auth_header[7:]
                cur.execute("SELECT role FROM users WHERE id = (SELECT user_id FROM sessions WHERE token = %s)", (token,))
                auth_user = cur.fetchone()
                if not auth_user or auth_user['role'] not in ('admin','council_admin','super_admin'):
                    self.send_json({"error": "Admin access required"}, 403)
                    cur.close()
                    conn.close()
                    return

                church_id = data.get('church_id')
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                    cur.close()
                    conn.close()
                    return

                # Comprehensive expense categories for churches
                comprehensive_categories = [
                    ('Senior Pastor Salary', 1), ('Associate Pastor Salary', 2), ('Staff Salaries', 3),
                    ('Payroll Taxes & UIF', 4), ('Staff Benefits', 5), ('Housing Allowance', 6), ('Transport Allowance', 7),
                    ('Rent/Mortgage', 10), ('Electricity', 11), ('Water & Rates', 12), ('Security', 13),
                    ('Cleaning & Maintenance', 14), ('Repairs & Renovations', 15), ('Insurance', 16), ('Garden & Grounds', 17),
                    ('Office Supplies', 20), ('Printing & Stationery', 21), ('Telephone & Internet', 22),
                    ('Postage & Courier', 23), ('Bank Charges', 24), ('Accounting & Audit', 25),
                    ('Legal Fees', 26), ('Software & Subscriptions', 27),
                    ('Youth Ministry Expenses', 30), ('Children Ministry Expenses', 31), ('Women Ministry Expenses', 32),
                    ('Men Ministry Expenses', 33), ('Small Groups & Cell Ministry', 34), ('Discipleship & Training', 35),
                    ('Worship Equipment', 40), ('Sound & AV Equipment', 41), ('Music Licensing (CCLI)', 42),
                    ('Livestream & Media', 43), ('Website & Social Media', 44),
                    ('Missions Support', 50), ('Outreach Programs', 51), ('Evangelism Materials', 52), ('Community Projects', 53),
                    ('Benevolence - Members', 60), ('Benevolence - Community', 61), ('Funeral Assistance', 62), ('Food Parcels & Relief', 63),
                    ('Church Events', 70), ('Conferences & Seminars', 71), ('Hospitality & Catering', 72), ('Guest Speakers', 73),
                    ('Vehicle Expenses', 80), ('Fuel', 81), ('Travel & Accommodation', 82),
                    ('Denominational Dues', 90), ('Books & Resources', 91), ('Miscellaneous Expenses', 99),
                ]

                cur.execute("DELETE FROM expense_categories WHERE church_id = %s", (church_id,))
                for name, sort_order in comprehensive_categories:
                    cur.execute("""
                        INSERT INTO expense_categories (name, church_id, sort_order)
                        VALUES (%s, %s, %s)
                    """, (name, church_id, sort_order))

                conn.commit()
                self.send_json({
                    "message": f"Seeded {len(comprehensive_categories)} expense categories for church {church_id}",
                    "count": len(comprehensive_categories)
                })

            # Create Budget
            elif path == '/api/v1/finance/budgets':
                church_id = data.get('church_id')
                if not church_id:
                    self.send_json({"error": "church_id is required"}, 400)
                    cur.close()
                    conn.close()
                    return
                cur.execute("""
                    INSERT INTO budgets (church_id, name, description, year, start_date, end_date, is_active, created_at)
                    VALUES (%s, %s, %s, %s, %s, %s, TRUE, NOW())
                    RETURNING *
                """, (
                    church_id,
                    data.get('name', f"{data.get('year', 2026)} Annual Budget"),
                    data.get('description', ''),
                    data.get('year', 2026),
                    data.get('start_date'),
                    data.get('end_date'),
                ))
                budget = dict(cur.fetchone())

                # Create budget items
                items = data.get('items', [])
                budget_items = []
                for item in items:
                    cur.execute("""
                        INSERT INTO budget_items (budget_id, income_category_id, expense_category_id, is_income, annual_amount)
                        VALUES (%s, %s, %s, %s, %s)
                        RETURNING *
                    """, (
                        budget['id'],
                        item.get('income_category_id'),
                        item.get('expense_category_id'),
                        item.get('is_income', False),
                        item.get('annual_amount', 0),
                    ))
                    bi = dict(cur.fetchone())
                    # Resolve category name
                    if bi.get('income_category_id'):
                        cur.execute("SELECT name FROM income_categories WHERE id = %s", (bi['income_category_id'],))
                        cat = cur.fetchone()
                        bi['category_name'] = cat['name'] if cat else None
                    elif bi.get('expense_category_id'):
                        cur.execute("SELECT name FROM expense_categories WHERE id = %s", (bi['expense_category_id'],))
                        cat = cur.fetchone()
                        bi['category_name'] = cat['name'] if cat else None
                    budget_items.append(bi)

                conn.commit()
                budget['items'] = budget_items
                self.send_json(budget, 201)

            # Create income entry with dual-control workflow
            elif path == '/api/v1/finance/income':
                auth_user = self.get_auth_user()
                if not auth_user:
                    self.send_json({"error": "Authentication required"}, 401)
                elif auth_user.get('role') not in ('admin', 'council_admin', 'ops_finance', 'finance'):
                    self.send_json({"error": "Finance access required"}, 403)
                else:
                    church_id = data.get('church_id') or auth_user.get('church_id')
                    amount    = data.get('amount')
                    date_val  = data.get('date')
                    if not all([church_id, amount, date_val]):
                        self.send_json({"error": "church_id, amount, and date are required"}, 400)
                    else:
                        cur.execute("""
                            INSERT INTO income_entries
                                (church_id, category_id, amount, date, payment_method,
                                 description, reference_number, is_anonymous, member_id,
                                 captured_by, status)
                            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'pending_review')
                            RETURNING *
                        """, (
                            church_id, data.get('category_id'), float(amount), date_val,
                            data.get('payment_method', 'cash'),
                            data.get('description', ''), data.get('reference_number', ''),
                            data.get('is_anonymous', False), data.get('member_id'),
                            auth_user['id'],
                        ))
                        entry = dict(cur.fetchone())
                        if entry.get('category_id'):
                            cur.execute("SELECT name FROM income_categories WHERE id=%s", (entry['category_id'],))
                            cat = cur.fetchone()
                            entry['category_name'] = cat['name'] if cat else None
                        entry['captured_by_name'] = f"{auth_user.get('first_name','')} {auth_user.get('last_name','')}".strip()
                        conn.commit()
                        self.send_json(entry, 201)

            # Review income entry (confirm or dispute)
            elif re.match(r'^/api/v1/finance/income/\d+/review$', path):
                income_id = path.split('/')[-2]
                auth_user = self.get_auth_user()
                if not auth_user:
                    self.send_json({"error": "Authentication required"}, 401)
                elif auth_user.get('role') not in ('admin', 'council_admin', 'ops_finance', 'finance'):
                    self.send_json({"error": "Finance access required"}, 403)
                else:
                    cur.execute("SELECT * FROM income_entries WHERE id=%s", (income_id,))
                    entry = cur.fetchone()
                    if not entry:
                        self.send_json({"error": "Entry not found"}, 404)
                    elif entry['status'] != 'pending_review':
                        self.send_json({"error": f"Entry is already {entry['status']}"}, 400)
                    elif entry['captured_by'] == auth_user['id']:
                        self.send_json({"error": "You cannot review your own entry"}, 403)
                    else:
                        action = data.get('action', 'confirm')
                        new_status = 'confirmed' if action == 'confirm' else 'disputed'
                        cur.execute("""
                            UPDATE income_entries
                            SET reviewed_by=%s, reviewed_at=NOW(), status=%s, review_note=%s
                            WHERE id=%s RETURNING *
                        """, (auth_user['id'], new_status, data.get('note', ''), income_id))
                        updated = dict(cur.fetchone())
                        conn.commit()
                        self.send_json(updated)

            # Create expense entry with workflow
            elif path == '/api/v1/finance/expenses':
                auth_user = self.get_auth_user()
                if not auth_user:
                    self.send_json({"error": "Authentication required"}, 401)
                elif auth_user.get('role') not in ('admin', 'council_admin', 'ops_finance', 'finance'):
                    self.send_json({"error": "Finance access required"}, 403)
                else:
                    church_id = data.get('church_id') or auth_user.get('church_id')
                    amount    = data.get('amount')
                    date_val  = data.get('date')
                    if not all([church_id, amount, date_val]):
                        self.send_json({"error": "church_id, amount, and date are required"}, 400)
                    else:
                        cur.execute("""
                            INSERT INTO expense_entries
                                (church_id, category_id, amount, date, payment_method,
                                 payee_name, vendor, description, reference_number, invoice_number,
                                 captured_by, status)
                            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'pending_review')
                            RETURNING *
                        """, (
                            church_id, data.get('category_id'), float(amount), date_val,
                            data.get('payment_method', 'cash'),
                            data.get('payee_name', ''), data.get('vendor', ''),
                            data.get('description', ''), data.get('reference_number', ''),
                            data.get('invoice_number', ''), auth_user['id'],
                        ))
                        entry = dict(cur.fetchone())
                        if entry.get('category_id'):
                            cur.execute("SELECT name FROM expense_categories WHERE id=%s", (entry['category_id'],))
                            cat = cur.fetchone()
                            entry['category_name'] = cat['name'] if cat else None
                        conn.commit()
                        self.send_json(entry, 201)

            # Add bank statement entry
            elif path == '/api/v1/finance/bank-entries':
                auth_user = self.get_auth_user()
                if not auth_user:
                    self.send_json({"error": "Authentication required"}, 401)
                elif auth_user.get('role') not in ('admin', 'council_admin', 'ops_finance', 'finance'):
                    self.send_json({"error": "Finance access required"}, 403)
                else:
                    church_id = data.get('church_id') or auth_user.get('church_id')
                    amount    = data.get('amount')
                    date_val  = data.get('date')
                    if not all([church_id, amount, date_val]):
                        self.send_json({"error": "church_id, amount, and date are required"}, 400)
                    else:
                        cur.execute("""
                            INSERT INTO bank_entries
                                (church_id, date, description, amount, reference, entry_type, created_by)
                            VALUES (%s,%s,%s,%s,%s,%s,%s)
                            RETURNING *
                        """, (
                            church_id, date_val,
                            data.get('description', ''), float(amount),
                            data.get('reference', ''),
                            data.get('entry_type', 'deposit'),
                            auth_user['id'],
                        ))
                        entry = dict(cur.fetchone())
                        conn.commit()
                        self.send_json(entry, 201)

            # Create reconciliation for a period
            elif path == '/api/v1/finance/reconciliations':
                auth_user = self.get_auth_user()
                if not auth_user:
                    self.send_json({"error": "Authentication required"}, 401)
                elif auth_user.get('role') not in ('admin', 'council_admin', 'ops_finance', 'finance'):
                    self.send_json({"error": "Finance access required"}, 403)
                else:
                    church_id    = data.get('church_id') or auth_user.get('church_id')
                    period_start = data.get('period_start')
                    period_end   = data.get('period_end')
                    if not all([church_id, period_start, period_end]):
                        self.send_json({"error": "church_id, period_start, and period_end are required"}, 400)
                    else:
                        cur.execute("""
                            SELECT COALESCE(SUM(amount),0) AS total FROM income_entries
                            WHERE church_id=%s AND date>=%s AND date<=%s AND status='confirmed'
                        """, (church_id, period_start, period_end))
                        total_captured = float(cur.fetchone()['total'])
                        cur.execute("""
                            SELECT COALESCE(SUM(amount),0) AS total FROM bank_entries
                            WHERE church_id=%s AND date>=%s AND date<=%s AND entry_type='deposit'
                        """, (church_id, period_start, period_end))
                        total_bank = float(cur.fetchone()['total'])
                        difference = total_captured - total_bank
                        cur.execute("""
                            INSERT INTO reconciliations
                                (church_id, period_start, period_end, total_captured, total_bank,
                                 difference, status, notes, created_by)
                            VALUES (%s,%s,%s,%s,%s,%s,'draft',%s,%s)
                            RETURNING *
                        """, (church_id, period_start, period_end, total_captured, total_bank,
                              difference, data.get('notes', ''), auth_user['id']))
                        recon = dict(cur.fetchone())
                        cur.execute("""
                            UPDATE income_entries SET recon_id=%s
                            WHERE church_id=%s AND date>=%s AND date<=%s
                              AND status='confirmed' AND recon_id IS NULL
                        """, (recon['id'], church_id, period_start, period_end))
                        conn.commit()
                        self.send_json(recon, 201)

            # Sign off on a reconciliation
            elif re.match(r'^/api/v1/finance/reconciliations/\d+/sign$', path):
                recon_id  = path.split('/')[-2]
                auth_user = self.get_auth_user()
                if not auth_user:
                    self.send_json({"error": "Authentication required"}, 401)
                else:
                    SIGN_LEVELS = {
                        'council_admin': 'branch', 'admin': 'branch',
                        'national_admin': 'national',
                        'global_admin': 'global',
                        'apostle': 'apostle',
                    }
                    sign_level = SIGN_LEVELS.get(auth_user.get('role', ''))
                    if not sign_level:
                        self.send_json({"error": "Your role cannot sign off reconciliations"}, 403)
                    else:
                        cur.execute("SELECT * FROM reconciliations WHERE id=%s", (recon_id,))
                        recon = cur.fetchone()
                        if not recon:
                            self.send_json({"error": "Reconciliation not found"}, 404)
                        else:
                            cur.execute(
                                "SELECT id FROM recon_sign_offs WHERE recon_id=%s AND level=%s",
                                (recon_id, sign_level)
                            )
                            if cur.fetchone():
                                self.send_json({"error": f"Already signed off at {sign_level} level"}, 400)
                            else:
                                cur.execute("""
                                    INSERT INTO recon_sign_offs (recon_id, user_id, level, note)
                                    VALUES (%s,%s,%s,%s) RETURNING *
                                """, (recon_id, auth_user['id'], sign_level, data.get('note', '')))
                                sign_off = dict(cur.fetchone())
                                STATUS_MAP = {
                                    'branch': 'branch_signed', 'national': 'national_signed',
                                    'global': 'global_signed',  'apostle': 'apostle_signed',
                                }
                                cur.execute(
                                    "UPDATE reconciliations SET status=%s WHERE id=%s",
                                    (STATUS_MAP[sign_level], recon_id)
                                )
                                conn.commit()
                                self.send_json(sign_off, 201)

            # Add budget item
            elif '/api/v1/finance/budgets/' in path and path.endswith('/items'):
                budget_id = path.split('/')[-2]
                cur.execute("""
                    INSERT INTO budget_items (budget_id, income_category_id, expense_category_id, is_income, annual_amount)
                    VALUES (%s, %s, %s, %s, %s)
                    RETURNING *
                """, (
                    budget_id,
                    data.get('income_category_id'),
                    data.get('expense_category_id'),
                    data.get('is_income', False),
                    data.get('annual_amount', 0),
                ))
                item = dict(cur.fetchone())
                if item.get('income_category_id'):
                    cur.execute("SELECT name FROM income_categories WHERE id = %s", (item['income_category_id'],))
                    cat = cur.fetchone()
                    item['category_name'] = cat['name'] if cat else None
                elif item.get('expense_category_id'):
                    cur.execute("SELECT name FROM expense_categories WHERE id = %s", (item['expense_category_id'],))
                    cat = cur.fetchone()
                    item['category_name'] = cat['name'] if cat else None
                conn.commit()
                self.send_json(item, 201)
            
            else:
                self.send_json({"error": "Not found", "path": path}, 404)
            
            cur.close()
            conn.close()
            
        except Exception as e:
            import traceback
            error_trace = traceback.format_exc()
            print(f"POST Error: {str(e)}\n{error_trace}")
            self.send_json({"error": "An internal server error occurred", "detail": str(e)}, 500)
            if conn:
                conn.rollback()
                conn.close()

    def do_PUT(self):
        path = self.path.split('?')[0].rstrip('/')
        ledger = dod.LEDGER_PATH.fullmatch(path)
        if ledger and not is_demo_mode():
            return dod.serve_ledger(self, 'PUT', ledger, {}, get_db, get_dict_cursor)
        if path == dod.PREFIX or path.startswith(dod.PREFIX + '/'):
            return dod.serve(self, 'PUT', path, {}, get_db, get_dict_cursor, hash_password)
        data = self.get_body()

        if data is None:
            self.send_json({"error": "Invalid JSON in request body"}, 400)
            return
        
        conn = get_db()
        if not conn:
            self.send_json({"error": "Database not configured"}, 500)
            return
        
        if not self._finance_write_allowed(conn, path):
            return
        try:
            cur = get_dict_cursor(conn)
            
            # Admin: update a user (role, active status, password reset)
            if re.match(r'^/api/v1/users/\d+$', path):
                user_id = int(path.split('/')[-1])
                auth_user = self.get_auth_user()
                if not auth_user:
                    self.send_json({"error": "Authentication required"}, 401)
                elif auth_user['role'] not in ('admin', 'council_admin', 'national_admin', 'global_admin', 'apostle', 'operator', 'super_admin'):
                    self.send_json({"error": "Admin access required"}, 403)
                else:
                    cur.execute("SELECT id, church_id FROM users WHERE id = %s", (user_id,))
                    target = cur.fetchone()
                    if not target or (auth_user['role'] != 'super_admin' and (target['church_id'] is None or target['church_id'] != auth_user['church_id'])):
                        self.send_json({"error": "User not found"}, 404)
                    else:
                        updates, values = [], []
                        if 'first_name' in data:
                            updates.append("first_name = %s"); values.append(data['first_name'])
                        if 'last_name' in data:
                            updates.append("last_name = %s"); values.append(data['last_name'])
                        if 'role' in data and data['role'] in ('council_admin','ops_finance','ops_leader','ops_member',
                                                                   'national_admin','national_member',
                                                                   'global_admin','global_member','apostle','operator',
                                                                   'admin','finance','leader','member'):
                            updates.append("role = %s"); values.append(data['role'])
                        if 'is_active' in data:
                            updates.append("is_active = %s"); values.append(bool(data['is_active']))
                        if 'password' in data and data['password']:
                            updates.append("password_hash = %s"); values.append(hash_password(data['password']))
                        if not updates:
                            self.send_json({"error": "No fields to update"}, 400)
                        else:
                            values.append(user_id)
                            cur.execute(
                                f"UPDATE users SET {', '.join(updates)} WHERE id = %s RETURNING id, email, first_name, last_name, role, is_active",
                                tuple(values)
                            )
                            conn.commit()
                            updated = cur.fetchone()
                            self.send_json(dict(updated) if updated else {"error": "Update failed"})

            # Update Assessment Scores
            elif '/api/v1/solar/assessments/' in path and '/scores' in path:
                assessment_id = path.split('/')[-2]

                # Calculate overall score
                scores = [
                    float(data.get('spiritual_vitality_score', 0)),
                    float(data.get('organisational_governance_score', 0)),
                    float(data.get('love_care_score', 0)),
                    float(data.get('advancement_score', 0)),
                    float(data.get('resources_score', 0))
                ]
                overall = sum(scores) / len(scores) if scores else 0
                grade = calculate_grade(overall)

                cur.execute("""
                    UPDATE solar_assessments SET
                        spiritual_vitality_score = %s,
                        organisational_governance_score = %s,
                        love_care_score = %s,
                        advancement_score = %s,
                        resources_score = %s,
                        overall_score = %s,
                        overall_grade = %s,
                        status = 'completed',
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = %s
                    RETURNING *
                """, (
                    data.get('spiritual_vitality_score', 0),
                    data.get('organisational_governance_score', 0),
                    data.get('love_care_score', 0),
                    data.get('advancement_score', 0),
                    data.get('resources_score', 0),
                    overall,
                    grade,
                    assessment_id
                ))
                assessment = cur.fetchone()
                conn.commit()
                self.send_json(dict(assessment) if assessment else {"error": "Not found"})

            # Update budget item
            elif '/api/v1/finance/budgets/' in path and '/items/' in path:
                parts = path.split('/')
                item_id = parts[-1]
                cur.execute("""
                    UPDATE budget_items SET
                        income_category_id = %s,
                        expense_category_id = %s,
                        is_income = %s,
                        annual_amount = %s,
                        notes = %s
                    WHERE id = %s
                    RETURNING *
                """, (
                    data.get('income_category_id'),
                    data.get('expense_category_id'),
                    data.get('is_income', False),
                    data.get('annual_amount', 0),
                    data.get('notes'),
                    item_id,
                ))
                item = cur.fetchone()
                if not item:
                    self.send_json({"error": "Budget item not found"}, 404)
                else:
                    item = dict(item)
                    if item.get('income_category_id'):
                        cur.execute("SELECT name FROM income_categories WHERE id = %s", (item['income_category_id'],))
                        cat = cur.fetchone()
                        item['category_name'] = cat['name'] if cat else None
                    elif item.get('expense_category_id'):
                        cur.execute("SELECT name FROM expense_categories WHERE id = %s", (item['expense_category_id'],))
                        cat = cur.fetchone()
                        item['category_name'] = cat['name'] if cat else None
                    conn.commit()
                    self.send_json(item)

            # Update budget
            elif '/api/v1/finance/budgets/' in path:
                budget_id = path.split('/')[-1]
                fields = []
                values = []
                for key in ('name', 'description', 'is_active', 'is_approved'):
                    if key in data:
                        fields.append(f"{key} = %s")
                        values.append(data[key])
                if fields:
                    fields.append("updated_at = NOW()")
                    values.append(budget_id)
                    cur.execute(f"UPDATE budgets SET {', '.join(fields)} WHERE id = %s RETURNING *", values)
                    budget = cur.fetchone()
                    conn.commit()
                    self.send_json(dict(budget) if budget else {"error": "Not found"})
                else:
                    self.send_json({"error": "No fields to update"}, 400)
            
            else:
                self.send_json({"error": "Not found", "path": path}, 404)
            
            cur.close()
            conn.close()
            
        except Exception as e:
            import traceback
            print(f"PUT Error: {str(e)}\n{traceback.format_exc()}")
            self.send_json({"error": "An internal server error occurred"}, 500)
            if conn:
                conn.rollback()
                conn.close()

    def do_DELETE(self):
        path = self.path.split('?')[0].rstrip('/')
        ledger = dod.LEDGER_PATH.fullmatch(path)
        if ledger and not is_demo_mode():
            return dod.serve_ledger(self, 'DELETE', ledger, {}, get_db, get_dict_cursor)

        if is_demo_disabled():
            self.send_json({
                "error": "Demo data is disabled. Please configure DATABASE_URL to delete records.",
                "path": path
            }, 503)
            return

        if is_demo_mode():
            self.send_json({"error": "Delete not supported in demo mode"}, 400)
            return
        
        conn = get_db()
        if not conn:
            self.send_json({"error": "Database not configured"}, 500)
            return
        
        if not self._finance_write_allowed(conn, path):
            return
        try:
            cur = get_dict_cursor(conn)
            
            # Delete Member
            if '/api/v1/members/' in path:
                member_id = path.split('/')[-1]
                cur.execute("DELETE FROM members WHERE id = %s", (member_id,))
                conn.commit()
                self.send_json({"message": "Deleted"})

            # Delete Assessment
            elif '/api/v1/solar/assessments/' in path:
                assessment_id = path.split('/')[-1]
                cur.execute("DELETE FROM solar_assessments WHERE id = %s", (assessment_id,))
                conn.commit()
                self.send_json({"message": "Deleted"})

            # Delete budget item
            elif '/api/v1/finance/budgets/' in path and '/items/' in path:
                item_id = path.split('/')[-1]
                cur.execute("DELETE FROM budget_items WHERE id = %s", (item_id,))
                conn.commit()
                self.send_json({"message": "Deleted"})

            # Delete budget (cascade deletes items)
            elif '/api/v1/finance/budgets/' in path:
                budget_id = path.split('/')[-1]
                cur.execute("DELETE FROM budget_items WHERE budget_id = %s", (budget_id,))
                cur.execute("DELETE FROM budgets WHERE id = %s", (budget_id,))
                conn.commit()
                self.send_json({"message": "Deleted"})
            
            else:
                self.send_json({"error": "Not found", "path": path}, 404)
            
            cur.close()
            conn.close()
            
        except Exception as e:
            import traceback
            print(f"DELETE Error: {str(e)}\n{traceback.format_exc()}")
            self.send_json({"error": "An internal server error occurred"}, 500)
            if conn:
                conn.rollback()
                conn.close()

    # ========== DEMO MODE HANDLERS ==========
    
    def handle_demo_get(self, path, query):
        """Handle GET requests in demo mode"""
        
        # Health/Root
        if path in ['', '/api', '/api/v1', '/api/v1/health']:
            self.send_json({"message": "Church SOLAR API", "version": "1.0.0", "status": "healthy", "mode": "demo"})
        
        # Current user
        elif path == '/api/v1/auth/me':
            user = self.get_auth_user()
            if user:
                self.send_json({
                    'id': user['id'],
                    'email': user['email'],
                    'first_name': user['first_name'],
                    'last_name': user['last_name'],
                    'role': user['role'],
                    'church_id': user['church_id']
                })
            else:
                self.send_json({"detail": "Not authenticated"}, 401)
        
        # Income categories - no auth required (categories are not sensitive)
        elif path == '/api/v1/finance/income-categories':
            categories = DEMO_DATA['income_categories']
            self.send_json(categories)
        
        # Expense categories - no auth required
        elif path == '/api/v1/finance/expense-categories':
            categories = DEMO_DATA['expense_categories']
            self.send_json(categories)
        
        # Budget data - returns budgeted vs actual amounts per category
        elif path == '/api/v1/finance/budget' or path == '/api/v1/finance/budgets':
            year = query.get('year', ['2026'])[0]
            period = query.get('period', ['annual'])[0]
            
            # Generate budget data from categories with actual spend from transactions
            income_cats = DEMO_DATA['income_categories']
            expense_cats = DEMO_DATA['expense_categories']
            incomes = DEMO_DATA['incomes']
            expenses = DEMO_DATA['expenses']
            
            # Calculate actual amounts per income category
            income_actuals = {}
            for inc in incomes:
                cat_id = inc['category_id']
                income_actuals[cat_id] = income_actuals.get(cat_id, 0) + inc['amount']
            
            # Calculate actual amounts per expense category
            expense_actuals = {}
            for exp in expenses:
                cat_id = exp['category_id']
                expense_actuals[cat_id] = expense_actuals.get(cat_id, 0) + exp['amount']
            
            # Build budget items with realistic budgeted amounts
            budget_items = []
            
            # Income budget items
            income_budgets = {
                'Tithes': 180000, 'First Fruits': 25000, 'Regular Seed': 30000,
                'Alms': 15000, 'Special Seed': 40000, 'Offerings': 85000,
                'Building Fund': 45000, 'Missions': 20000, 'Youth Ministry': 8000,
                'Other Income': 5000
            }
            for cat in income_cats:
                budgeted = income_budgets.get(cat['name'], 5000)
                actual = income_actuals.get(cat['id'], 0)
                variance = actual - budgeted
                budget_items.append({
                    'id': f"income-{cat['id']}",
                    'category_id': cat['id'],
                    'category_name': cat['name'],
                    'type': 'income',
                    'budgeted': budgeted,
                    'actual': actual,
                    'variance': variance,
                    'variance_percent': round((variance / budgeted * 100) if budgeted > 0 else 0, 1)
                })
            
            # Expense budget items
            expense_budgets = {
                'Senior Pastor Salary': 96000, 'Associate Pastor Salary': 72000,
                'Staff Salaries': 120000, 'Rent/Mortgage': 48000, 'Electricity': 24000,
                'Security': 18000, 'Insurance': 12000, 'Missions Support': 24000,
            }
            for cat in expense_cats:
                budgeted = expense_budgets.get(cat['name'], 6000)
                actual = expense_actuals.get(cat['id'], 0)
                variance = budgeted - actual  # For expenses, under budget is positive
                budget_items.append({
                    'id': f"expense-{cat['id']}",
                    'category_id': cat['id'],
                    'category_name': cat['name'],
                    'type': 'expense',
                    'budgeted': budgeted,
                    'actual': actual,
                    'variance': variance,
                    'variance_percent': round((variance / budgeted * 100) if budgeted > 0 else 0, 1)
                })
            
            total_income_budgeted = sum(b['budgeted'] for b in budget_items if b['type'] == 'income')
            total_income_actual = sum(b['actual'] for b in budget_items if b['type'] == 'income')
            total_expense_budgeted = sum(b['budgeted'] for b in budget_items if b['type'] == 'expense')
            total_expense_actual = sum(b['actual'] for b in budget_items if b['type'] == 'expense')
            
            self.send_json({
                'year': year,
                'period': period,
                'items': budget_items,
                'summary': {
                    'total_income_budgeted': total_income_budgeted,
                    'total_income_actual': total_income_actual,
                    'total_expense_budgeted': total_expense_budgeted,
                    'total_expense_actual': total_expense_actual,
                    'net_budgeted': total_income_budgeted - total_expense_budgeted,
                    'net_actual': total_income_actual - total_expense_actual,
                }
            })
        
        # Finance summary
        elif path == '/api/v1/finance/summary':
            incomes = DEMO_DATA['incomes']
            expenses = DEMO_DATA['expenses']
            total_income = sum(i['amount'] for i in incomes)
            total_expenses = sum(e['amount'] for e in expenses)
            
            self.send_json({
                'total_income': total_income,
                'total_expenses': total_expenses,
                'net_balance': total_income - total_expenses,
                'period': 'January 2026',
                'currency': 'ZAR'
            })
        
        # Income list - no auth for demo (serverless doesn't persist sessions)
        elif path == '/api/v1/finance/income':
            incomes = DEMO_DATA['incomes']
            total = sum(i['amount'] for i in incomes)
            self.send_json({
                'incomes': incomes,
                'total': len(incomes),
                'total_amount': total,
                'page': 1,
                'per_page': 50
            })
        
        # Expenses list - no auth for demo
        elif path == '/api/v1/finance/expenses':
            expenses = DEMO_DATA['expenses']
            total = sum(e['amount'] for e in expenses)
            self.send_json({
                'expenses': expenses,
                'total': len(expenses),
                'total_amount': total,
                'page': 1,
                'per_page': 50
            })
        
        # Members list - no auth for demo
        elif path == '/api/v1/members':
            members = DEMO_DATA['members']
            self.send_json({
                'members': members,
                'total': len(members),
                'page': 1,
                'per_page': 50
            })
        
        # Members summary - no auth for demo
        elif path == '/api/v1/members/summary':
            members = [{'id': m['id'], 'first_name': m['first_name'], 'last_name': m['last_name']} 
                       for m in DEMO_DATA['members']]
            self.send_json(members)
        
        # SOLAR Dashboard
        elif path.startswith('/api/v1/solar/dashboard'):
            user = self.get_auth_user()
            church_id = user['church_id'] if user else 1
            church = DEMO_DATA['churches'][0]
            self.send_json({
                'church_id': church_id,
                'church_name': church['name'],
                'assessment_period': 'Q1 2026',
                'overall_score': 72.5,
                'overall_grade': 'B-',
                'status': 'completed',
                'dimensions': [
                    {"dimension": "S", "name": "Spiritual Vitality", "score": 78, "color": "#8B5CF6"},
                    {"dimension": "O", "name": "Organisational Governance", "score": 65, "color": "#3B82F6"},
                    {"dimension": "L", "name": "Love & Care", "score": 82, "color": "#EC4899"},
                    {"dimension": "A", "name": "Advancement", "score": 68, "color": "#10B981"},
                    {"dimension": "R", "name": "Resources", "score": 70, "color": "#F59E0B"},
                ],
                'strengths': ['Strong prayer culture', 'Active small groups'],
                'improvements': ['Financial systems need updating'],
                'trend': 'improving'
            })
        
        # Reports - Income Statement
        elif path == '/api/v1/reports/income-statement':
            incomes = DEMO_DATA['incomes']
            expenses = DEMO_DATA['expenses']
            
            # Group by category
            income_by_cat = {}
            for inc in incomes:
                cat = inc.get('category_name', 'Other')
                income_by_cat[cat] = income_by_cat.get(cat, 0) + inc['amount']
            
            expense_by_cat = {}
            for exp in expenses:
                cat = exp.get('category_name', 'Other')
                expense_by_cat[cat] = expense_by_cat.get(cat, 0) + exp['amount']
            
            total_income = sum(income_by_cat.values())
            total_expenses = sum(expense_by_cat.values())
            
            income_list = [{"category": k, "amount": v, "percentage": round(v/total_income*100) if total_income else 0} 
                           for k, v in income_by_cat.items()]
            expense_list = [{"category": k, "amount": v, "percentage": round(v/total_expenses*100) if total_expenses else 0} 
                            for k, v in expense_by_cat.items()]
            
            self.send_json({
                "report_type": "Income Statement",
                "generated_at": datetime.now().isoformat(),
                "period": {"start": "2026-01-01", "end": "2026-01-31"},
                "currency": "ZAR",
                "income": income_list,
                "expenses": expense_list,
                "net_income": total_income - total_expenses,
                "summary": {
                    "total_income": total_income,
                    "total_expenses": total_expenses,
                    "net_income": total_income - total_expenses,
                    "margin_percentage": round((total_income - total_expenses) / total_income * 100) if total_income else 0
                }
            })
        
        # Reports - Monthly Comparison
        elif path == '/api/v1/reports/monthly-comparison':
            year = int(query.get('year', ['2026'])[0])
            
            # Generate monthly data
            months = []
            month_names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 
                          'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
            
            for i in range(1, 13):
                month_name = month_names[i-1]
                month_str = f"{year}-{i:02d}"
                
                # Sum income for this month from DEMO_DATA
                month_income = sum(
                    inc['amount'] for inc in DEMO_DATA.get('incomes', [])
                    if inc['date'].startswith(month_str)
                )
                
                # Sum expenses for this month from DEMO_DATA
                month_expenses = sum(
                    exp['amount'] for exp in DEMO_DATA.get('expenses', [])
                    if exp['date'].startswith(month_str)
                )
                
                # If no actual data, generate realistic demo data for past months
                if month_income == 0 and month_expenses == 0:
                    # Generate data for months up to current (Feb 2026)
                    if year < 2026 or (year == 2026 and i <= 2):
                        base_income = 45000 + (i * 2000) + ((i * 7) % 5000)
                        base_expense = 32000 + (i * 1500) + ((i * 13) % 3000)
                        month_income = base_income
                        month_expenses = base_expense
                
                months.append({
                    "month": month_name,
                    "month_number": i,
                    "income": month_income,
                    "expenses": month_expenses,
                    "net": month_income - month_expenses
                })
            
            total_income = sum(m['income'] for m in months)
            total_expenses = sum(m['expenses'] for m in months)
            
            self.send_json({
                "report_type": "Monthly Comparison",
                "year": year,
                "generated_at": datetime.now().isoformat(),
                "currency": "ZAR",
                "months": months,
                "totals": {
                    "income": total_income,
                    "expenses": total_expenses,
                    "net": total_income - total_expenses
                },
                "averages": {
                    "income": total_income / 12,
                    "expenses": total_expenses / 12,
                    "net": (total_income - total_expenses) / 12
                }
            })
        
        # Reports - Export Transactions
        elif path == '/api/v1/reports/export/transactions':
            incomes = DEMO_DATA['incomes']
            expenses = DEMO_DATA['expenses']
            
            transactions = []
            for inc in incomes:
                transactions.append({
                    "date": inc['date'],
                    "type": "Income",
                    "category": inc.get('category_name', 'Other'),
                    "amount": inc['amount'],
                    "description": inc.get('description', '')
                })
            for exp in expenses:
                transactions.append({
                    "date": exp['date'],
                    "type": "Expense",
                    "category": exp.get('category_name', 'Other'),
                    "amount": exp['amount'],
                    "description": exp.get('description', '')
                })
            
            self.send_json({
                "transactions": transactions,
                "total": len(transactions)
            })
        
        else:
            self.send_json({"error": "Not found", "path": path}, 404)
    
    def handle_demo_post(self, path, data):
        """Handle POST requests in demo mode"""
        
        # Login
        if path == '/api/v1/auth/login':
            email = data.get('email', '')
            password = data.get('password', '')

            for user in DEMO_DATA['users']:
                if user['email'] == email and verify_password(password, user['password_hash']):
                    token = secrets.token_urlsafe(32)
                    DEMO_DATA['sessions'][token] = user['id']
                    self.send_json({
                        'access_token': token,
                        'token_type': 'bearer',
                        'user': {
                            'id': user['id'],
                            'email': user['email'],
                            'first_name': user['first_name'],
                            'last_name': user['last_name'],
                            'role': user['role'],
                            'church_id': user['church_id']
                        }
                    })
                    return
            
            self.send_json({"detail": "Invalid email or password"}, 401)
        
        # Register new user
        elif path == '/api/v1/auth/register':
            email = data.get('email', '')
            password = data.get('password', '')
            first_name = data.get('first_name', '')
            last_name = data.get('last_name', '')
            church_name = data.get('church_name', 'My Church')
            
            # Check if email already exists
            for user in DEMO_DATA['users']:
                if user['email'] == email:
                    self.send_json({"detail": "Email already registered"}, 400)
                    return
            
            # Create new church
            new_church_id = max(c['id'] for c in DEMO_DATA['churches']) + 1
            new_church = {
                'id': new_church_id,
                'name': church_name,
                'city': '',
                'country': 'South Africa'
            }
            DEMO_DATA['churches'].append(new_church)
            
            # Create new user
            new_user_id = max(u['id'] for u in DEMO_DATA['users']) + 1
            password_hash = hash_password(password)
            new_user = {
                'id': new_user_id,
                'email': email,
                'password_hash': password_hash,
                'first_name': first_name,
                'last_name': last_name,
                'role': 'admin',
                'church_id': new_church_id,
                'is_active': True
            }
            DEMO_DATA['users'].append(new_user)
            
            # Auto-login the new user
            token = secrets.token_urlsafe(32)
            DEMO_DATA['sessions'][token] = new_user_id
            
            self.send_json({
                'access_token': token,
                'token_type': 'bearer',
                'user': {
                    'id': new_user['id'],
                    'email': new_user['email'],
                    'first_name': new_user['first_name'],
                    'last_name': new_user['last_name'],
                    'role': new_user['role'],
                    'church_id': new_user['church_id']
                },
                'church': new_church
            }, 201)
        
        # Create income - allow without auth in demo mode
        elif path == '/api/v1/finance/income':
            user = self.get_auth_user()
            church_id = user['church_id'] if user else 1  # Default to church 1 in demo
            
            category = next((c for c in DEMO_DATA['income_categories'] if c['id'] == data.get('category_id')), None)
            income = {
                'id': DEMO_DATA['next_income_id'],
                'church_id': church_id,
                'category_id': data.get('category_id'),
                'amount': float(data.get('amount', 0)),
                'date': data.get('date', datetime.now().strftime('%Y-%m-%d')),
                'payment_method': data.get('payment_method', 'cash'),
                'member_id': data.get('member_id'),
                'is_anonymous': data.get('is_anonymous', False),
                'description': data.get('description', ''),
                'reference_number': data.get('reference_number', ''),
                'category_name': category['name'] if category else 'Unknown'
            }
            DEMO_DATA['incomes'].append(income)
            DEMO_DATA['next_income_id'] += 1
            self.send_json(income, 201)
        
        # Create expense - allow without auth in demo mode
        elif path == '/api/v1/finance/expenses':
            user = self.get_auth_user()
            church_id = user['church_id'] if user else 1  # Default to church 1 in demo
            
            category = next((c for c in DEMO_DATA['expense_categories'] if c['id'] == data.get('category_id')), None)
            expense = {
                'id': DEMO_DATA['next_expense_id'],
                'church_id': church_id,
                'category_id': data.get('category_id'),
                'amount': float(data.get('amount', 0)),
                'date': data.get('date', datetime.now().strftime('%Y-%m-%d')),
                'payment_method': data.get('payment_method', 'cash'),
                'vendor': data.get('vendor', ''),
                'description': data.get('description', ''),
                'reference_number': data.get('reference_number', ''),
                'category_name': category['name'] if category else 'Unknown'
            }
            DEMO_DATA['expenses'].append(expense)
            DEMO_DATA['next_expense_id'] += 1
            self.send_json(expense, 201)
        
        # Reports
        elif path == '/api/v1/reports/generate':
            user = self.get_auth_user()
            if not user:
                self.send_json({"detail": "Not authenticated"}, 401)
                return
            
            report_type = data.get('report_type', 'income_statement')
            incomes = [i for i in DEMO_DATA['incomes'] if i['church_id'] == user['church_id']]
            expenses = [e for e in DEMO_DATA['expenses'] if e['church_id'] == user['church_id']]
            
            total_income = sum(i['amount'] for i in incomes)
            total_expenses = sum(e['amount'] for e in expenses)
            
            self.send_json({
                'report_type': report_type,
                'generated_at': datetime.now().isoformat(),
                'period': {'start_date': data.get('start_date'), 'end_date': data.get('end_date')},
                'summary': {
                    'total_income': total_income,
                    'total_expenses': total_expenses,
                    'net_position': total_income - total_expenses
                },
                'income_by_category': [
                    {'category': 'Tithes', 'amount': 5000.00},
                    {'category': 'Offerings', 'amount': 2500.00},
                    {'category': 'First Fruits', 'amount': 1000.00},
                ],
                'expense_by_category': [
                    {'category': 'Salaries & Wages', 'amount': 8000.00},
                    {'category': 'Utilities', 'amount': 1500.00},
                ]
            })
        
        else:
            self.send_json({"error": "Not found", "path": path}, 404)
