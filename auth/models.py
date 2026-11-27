import datetime
import logging
from auth.database import get_connection

def get_param_char(engine):
    return "%s" if engine == "postgres" else "?"

def get_user(google_id):
    conn, engine = get_connection()
    p = get_param_char(engine)
    try:
        cursor = conn.cursor()
        cursor.execute(f"SELECT google_id, email, name, picture, login_date, login_time, first_login, last_login, login_count, status FROM auth_users WHERE google_id = {p}", (google_id,))
        row = cursor.fetchone()
        if row:
            return {
                "google_id": row[0],
                "email": row[1],
                "name": row[2],
                "picture": row[3],
                "login_date": row[4],
                "login_time": row[5],
                "first_login": row[6],
                "last_login": row[7],
                "login_count": row[8],
                "status": row[9]
            }
        return None
    except Exception as e:
        logging.error(f"Error getting user: {str(e)}")
        return None
    finally:
        cursor.close()
        conn.close()

def create_or_update_user(google_id, email, name, picture):
    conn, engine = get_connection()
    p = get_param_char(engine)
    now = datetime.datetime.utcnow()
    login_date = now.strftime("%Y-%m-%d")
    login_time = now.strftime("%H:%M:%S")
    iso_now = now.isoformat()
    
    existing = get_user(google_id)
    try:
        cursor = conn.cursor()
        if not existing:
            # Create new user
            cursor.execute(f"""
                INSERT INTO auth_users (google_id, email, name, picture, login_date, login_time, first_login, last_login, login_count, status)
                VALUES ({p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, 1, 'active')
            """, (google_id, email, name, picture, login_date, login_time, iso_now, iso_now))
            # Create stats record
            cursor.execute(f"INSERT INTO auth_analysis_stats (google_id, total_uploads, total_analyses) VALUES ({p}, 0, 0)", (google_id,))
        else:
            # Update existing user
            new_count = (existing.get("login_count") or 0) + 1
            cursor.execute(f"""
                UPDATE auth_users 
                SET email = {p}, name = {p}, picture = {p}, login_date = {p}, login_time = {p}, last_login = {p}, login_count = {p}
                WHERE google_id = {p}
            """, (email, name, picture, login_date, login_time, iso_now, new_count, google_id))
            
        conn.commit()
        return get_user(google_id)
    except Exception as e:
        logging.error(f"Error creating or updating user: {str(e)}")
        return None
    finally:
        cursor.close()
        conn.close()

def record_upload(google_id):
    conn, engine = get_connection()
    p = get_param_char(engine)
    try:
        cursor = conn.cursor()
        # Verify stats record exists
        cursor.execute(f"SELECT google_id FROM auth_analysis_stats WHERE google_id = {p}", (google_id,))
        if not cursor.fetchone():
            cursor.execute(f"INSERT INTO auth_analysis_stats (google_id, total_uploads, total_analyses) VALUES ({p}, 1, 0)", (google_id,))
        else:
            cursor.execute(f"UPDATE auth_analysis_stats SET total_uploads = total_uploads + 1 WHERE google_id = {p}", (google_id,))
        conn.commit()
    except Exception as e:
        logging.error(f"Error recording upload stats: {str(e)}")
    finally:
        cursor.close()
        conn.close()

def record_analysis(google_id):
    conn, engine = get_connection()
    p = get_param_char(engine)
    now = datetime.datetime.utcnow()
    log_date = now.strftime("%Y-%m-%d")
    log_time = now.strftime("%H:%M:%S")
    try:
        cursor = conn.cursor()
        # Verify stats record exists
        cursor.execute(f"SELECT google_id FROM auth_analysis_stats WHERE google_id = {p}", (google_id,))
        if not cursor.fetchone():
            cursor.execute(f"INSERT INTO auth_analysis_stats (google_id, total_uploads, total_analyses) VALUES ({p}, 0, 1)", (google_id,))
        else:
            cursor.execute(f"UPDATE auth_analysis_stats SET total_analyses = total_analyses + 1 WHERE google_id = {p}", (google_id,))
        
        # Insert analysis date/time log
        cursor.execute(f"INSERT INTO auth_analysis_log (google_id, analysis_date, analysis_time) VALUES ({p}, {p}, {p})", (google_id, log_date, log_time))
        conn.commit()
    except Exception as e:
        logging.error(f"Error recording analysis stats: {str(e)}")
    finally:
        cursor.close()
        conn.close()

def format_duration_str(seconds):
    if not seconds or seconds < 60:
        return "1 min" if seconds and seconds >= 30 else "< 1 min"
    minutes = int(seconds // 60)
    if minutes < 60:
        return f"{minutes} min" if minutes == 1 else f"{minutes} mins"
    hours = minutes // 60
    rem_min = minutes % 60
    if rem_min == 0:
        return f"{hours} hr" if hours == 1 else f"{hours} hrs"
    return f"{hours}h {rem_min}m"

def record_usage_duration(google_id, seconds):
    if not google_id or seconds <= 0:
        return
    # Cap single increment to 300 seconds to prevent abuse
    sec = min(int(seconds), 300)
    conn, engine = get_connection()
    p = get_param_char(engine)
    try:
        cursor = conn.cursor()
        cursor.execute(f"SELECT google_id FROM auth_analysis_stats WHERE google_id = {p}", (google_id,))
        if not cursor.fetchone():
            cursor.execute(f"INSERT INTO auth_analysis_stats (google_id, total_uploads, total_analyses, total_duration_seconds) VALUES ({p}, 0, 0, {p})", (google_id, sec))
        else:
            cursor.execute(f"UPDATE auth_analysis_stats SET total_duration_seconds = COALESCE(total_duration_seconds, 0) + {p} WHERE google_id = {p}", (sec, google_id))
        conn.commit()
    except Exception as e:
        logging.error(f"Error recording usage duration: {str(e)}")
    finally:
        cursor.close()
        conn.close()

def get_analysis_stats(google_id):
    conn, engine = get_connection()
    p = get_param_char(engine)
    try:
        cursor = conn.cursor()
        cursor.execute(f"SELECT total_uploads, total_analyses, total_duration_seconds FROM auth_analysis_stats WHERE google_id = {p}", (google_id,))
        row = cursor.fetchone()
        if row:
            duration_sec = row[2] if (len(row) > 2 and row[2] is not None) else 0
            return {
                "total_uploads": row[0] or 0,
                "total_analyses": row[1] or 0,
                "total_duration_seconds": duration_sec,
                "formatted_duration": format_duration_str(duration_sec)
            }
        return {
            "total_uploads": 0,
            "total_analyses": 0,
            "total_duration_seconds": 0,
            "formatted_duration": "0 min"
        }
    except Exception as e:
        logging.error(f"Error getting analysis stats: {str(e)}")
        return {
            "total_uploads": 0,
            "total_analyses": 0,
            "total_duration_seconds": 0,
            "formatted_duration": "0 min"
        }
    finally:
        cursor.close()
        conn.close()
