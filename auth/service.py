import logging
from auth.models import record_upload as db_record_upload, record_analysis as db_record_analysis

def record_upload(google_id):
    try:
        db_record_upload(google_id)
    except Exception as e:
        logging.error(f"Error in record_upload service hook: {str(e)}")

def record_analysis(google_id):
    try:
        db_record_analysis(google_id)
    except Exception as e:
        logging.error(f"Error in record_analysis service hook: {str(e)}")

def record_duration(google_id, seconds):
    try:
        from auth.models import record_usage_duration
        record_usage_duration(google_id, seconds)
    except Exception as e:
        logging.error(f"Error in record_duration service hook: {str(e)}")
