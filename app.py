import os
from hmac import compare_digest
from threading import Lock
from urllib.parse import urlsplit

from flask import Flask, Response, jsonify, request, send_from_directory

import crm_core as crm

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = 16000
initialization = Lock()
ready = False


@app.before_request
def authorize():
    if request.endpoint == "signature":
        return None
    password = os.getenv("CRM_OWNER_PASSWORD", "")
    if len(password) < 20:
        return jsonify(error="Configure CRM_OWNER_PASSWORD before opening the hosted CRM."), 503
    auth = request.authorization
    if (not auth or auth.type != "basic" or auth.username != "sajjad"
            or not compare_digest((auth.password or "").encode(), password.encode())):
        return Response("Sign in to Corvin Web CRM.", 401,
                        {"WWW-Authenticate": 'Basic realm="Corvin Web CRM", charset="UTF-8"'})
    if request.method == "POST":
        origin = urlsplit(request.headers.get("Origin", ""))
        if origin.scheme != "https" or origin.netloc != request.host:
            return jsonify(error="Request origin was rejected."), 403


@app.after_request
def headers(response):
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'; base-uri 'none'"
    return response


@app.get("/signature.png")
def signature():
    return send_from_directory(crm.ROOT, "signature.png")


@app.get("/")
@app.get("/<any(style.css,crm.js,inter.woff2):asset>")
def home(asset="index.html"):
    return send_from_directory(crm.ROOT, asset)


def ensure_database():
    global ready
    if not os.getenv("DATABASE_URL"):
        return jsonify(code="database_not_configured", error="Connect PostgreSQL to load and save leads."), 503
    with initialization:
        if not ready:
            crm.initialize()
            ready = True


@app.get("/api/state")
def state():
    try:
        unavailable = ensure_database()
        if unavailable:
            return unavailable
        try:
            crm.sync_sheet_if_due(request.headers.get("x-vercel-oidc-token"))
        except Exception:
            app.logger.warning("Automatic Google Sheets sync failed.")
        return jsonify(crm.get_state())
    except Exception:
        return jsonify(error="The CRM database is unavailable."), 503


@app.post("/api/<any(lead,new,sheets,inbox,lahore):action>")
def action(action):
    try:
        unavailable = ensure_database()
        if unavailable:
            return unavailable
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify(error="Send a JSON object."), 400
        return jsonify(message=crm.run_action(action, data, request.headers.get("x-vercel-oidc-token")))
    except ValueError as error:
        return jsonify(error=str(error)), 400
    except Exception:
        return jsonify(error="The request failed. Check the service credentials and availability."), 502