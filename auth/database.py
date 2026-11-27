import os
import sqlite3
import logging

def get_connection():
    db_url = os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL")
    if db_url:
        try:
            import psycopg2
            return psycopg2.connect(db_url), "postgres"
        except ImportError:
            logging.warning("psycopg2-binary not installed, falling back to SQLite for local session.")
    
    # SQLite fallback
    if os.environ.get("VERCEL") or os.environ.get("AWS_LAMBDA_FUNCTION_NAME") or os.environ.get("NOW_REGION"):
        db_path = "/tmp/database.db"
    else:
        db_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "database.db")
    return sqlite3.connect(db_path), "sqlite"

def init_auth_db():
    conn, engine = get_connection()
    try:
        cursor = conn.cursor()
        
        # User details table
        if engine == "postgres":
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS auth_users (
                    google_id VARCHAR(255) PRIMARY KEY,
                    email VARCHAR(255),
                    name VARCHAR(255),
                    picture VARCHAR(1000),
                    login_date VARCHAR(10),
                    login_time VARCHAR(8),
                    first_login VARCHAR(30),
                    last_login VARCHAR(30),
                    login_count INTEGER,
                    status VARCHAR(20)
                );
            """)
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS auth_analysis_stats (
                    google_id VARCHAR(255) PRIMARY KEY,
                    total_uploads INTEGER DEFAULT 0,
                    total_analyses INTEGER DEFAULT 0,
                    total_duration_seconds INTEGER DEFAULT 0
                );
            """)
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS auth_analysis_log (
                    id SERIAL PRIMARY KEY,
                    google_id VARCHAR(255),
                    analysis_date VARCHAR(10),
                    analysis_time VARCHAR(8)
                );
            """)
        else:
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS auth_users (
                    google_id TEXT PRIMARY KEY,
                    email TEXT,
                    name TEXT,
                    picture TEXT,
                    login_date TEXT,
                    login_time TEXT,
                    first_login TEXT,
                    last_login TEXT,
                    login_count INTEGER,
                    status TEXT
                );
            """)
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS auth_analysis_stats (
                    google_id TEXT PRIMARY KEY,
                    total_uploads INTEGER DEFAULT 0,
                    total_analyses INTEGER DEFAULT 0,
                    total_duration_seconds INTEGER DEFAULT 0
                );
            """)
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS auth_analysis_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    google_id TEXT,
                    analysis_date TEXT,
                    analysis_time TEXT
                );
            """)

        # Migration: ensure total_duration_seconds exists on older tables
        try:
            cursor.execute("ALTER TABLE auth_analysis_stats ADD COLUMN total_duration_seconds INTEGER DEFAULT 0")
        except Exception:
            pass  # Already exists

        conn.commit()
        logging.info(f"Auth database tables initialized successfully using {engine.upper()} engine.")
    except Exception as e:
        logging.error(f"Error initializing auth database: {str(e)}")
    finally:
        cursor.close()
        conn.close()
