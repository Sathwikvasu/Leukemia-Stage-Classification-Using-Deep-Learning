import base64, hashlib, hmac, json, os, secrets, sqlite3, time
from contextlib import closing

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from ml_service import run_pipeline

app = FastAPI(
    title="Leukemia Diagnostic Support API",
    description="Research prototype for blood-cell image classification.",
    version="2.0.0",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png"}
MAX_FILE_SIZE = 10 * 1024 * 1024
SESSION_DAYS = 7
DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "leukemia.db")


# ---------------- database ----------------
def db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with closing(db()) as c:
        c.executescript(
            """
            CREATE TABLE IF NOT EXISTS users(
                id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
                pw_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS sessions(
                token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS cases(
                id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, patient_id TEXT NOT NULL,
                sample_date TEXT, filename TEXT, image BLOB, result TEXT NOT NULL,
                created_at REAL NOT NULL);
            CREATE INDEX IF NOT EXISTS idx_cases_user_patient ON cases(user_id, patient_id);
            """
        )
        c.commit()


init_db()


# ---------------- auth ----------------
def hash_pw(password: str, salt_hex: str) -> str:
    return hashlib.pbkdf2_hmac(
        "sha256", password.encode(), bytes.fromhex(salt_hex), 200_000
    ).hex()


def user_from_header(authorization: str):
    token = (authorization or "").removeprefix("Bearer ").strip()
    if not token:
        return None
    with closing(db()) as c:
        row = c.execute(
            "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id "
            "WHERE s.token = ? AND s.expires_at > ?",
            (token, time.time()),
        ).fetchone()
    return dict(row) if row else None


def optional_user(authorization: str = Header(default="")):
    return user_from_header(authorization)


def current_user(authorization: str = Header(default="")):
    user = user_from_header(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Please sign in again.")
    return user


class Register(BaseModel):
    email: str
    password: str
    name: str = ""


class Login(BaseModel):
    email: str
    password: str


def new_session(user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    with closing(db()) as c:
        c.execute(
            "INSERT INTO sessions(token, user_id, expires_at) VALUES (?,?,?)",
            (token, user_id, time.time() + SESSION_DAYS * 86400),
        )
        c.commit()
    return token


@app.post("/auth/register")
def register(body: Register):
    email = body.email.strip().lower()
    if "@" not in email:
        raise HTTPException(status_code=400, detail="Enter a valid email.")
    if len(body.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters.")
    salt = secrets.token_hex(16)
    name = body.name.strip() or email.split("@")[0]
    try:
        with closing(db()) as c:
            cur = c.execute(
                "INSERT INTO users(email, name, pw_hash, salt, created_at) VALUES (?,?,?,?,?)",
                (email, name, hash_pw(body.password, salt), salt, time.time()),
            )
            c.commit()
            user_id = cur.lastrowid
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="That email is already registered.")
    return {"token": new_session(user_id), "name": name}


@app.post("/auth/login")
def login(body: Login):
    email = body.email.strip().lower()
    with closing(db()) as c:
        row = c.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    ok = row and hmac.compare_digest(hash_pw(body.password, row["salt"]), row["pw_hash"])
    if not ok:
        raise HTTPException(status_code=401, detail="Wrong email or password.")
    return {"token": new_session(row["id"]), "name": row["name"]}


@app.get("/auth/me")
def me(user=Depends(current_user)):
    return {"name": user["name"], "email": user["email"]}


# ---------------- basic ----------------
@app.get("/")
def home():
    return {"message": "Leukemia Diagnostic Support API is running", "status": "ok"}


@app.get("/health")
def health():
    return {"status": "ok"}


# ---------------- prediction ----------------
@app.post("/predict")
async def predict(
    file: UploadFile = File(...),
    patient_id: str = Form(""),
    sample_date: str = Form(""),
    user=Depends(optional_user),
):
    if file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(status_code=415, detail="Upload a JPG or PNG image.")

    image_bytes = await file.read()
    if not image_bytes:
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")
    if len(image_bytes) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="Image must be 10 MB or smaller.")

    try:
        result = run_pipeline(image_bytes)
    except Exception as exc:
        print(f"Prediction pipeline error: {exc}")
        raise HTTPException(
            status_code=500, detail="Prediction failed. Check the backend terminal logs."
        ) from exc

    case_id = None
    # Save only when signed in and a patient ID was sent (keeps the old frontend working).
    if user and patient_id.strip():
        with closing(db()) as c:
            cur = c.execute(
                "INSERT INTO cases(user_id, patient_id, sample_date, filename, image, result, created_at) "
                "VALUES (?,?,?,?,?,?,?)",
                (user["id"], patient_id.strip(), sample_date, file.filename,
                 image_bytes, json.dumps(result), time.time()),
            )
            c.commit()
            case_id = cur.lastrowid

    return {
        "status": "success",
        "message": "Experimental model output generated. This is not a medical diagnosis.",
        "case_id": case_id,
        **result,
    }


# ---------------- patients and history ----------------
@app.get("/patients")
def list_patients(user=Depends(current_user)):
    with closing(db()) as c:
        rows = c.execute(
            "SELECT patient_id, COUNT(*) AS n, MAX(created_at) AS last_at "
            "FROM cases WHERE user_id = ? GROUP BY patient_id ORDER BY last_at DESC",
            (user["id"],),
        ).fetchall()
    return [{"patient_id": r["patient_id"], "visits": r["n"], "last_at": r["last_at"]} for r in rows]


@app.get("/patients/{patient_id}/cases")
def patient_cases(patient_id: str, user=Depends(current_user)):
    with closing(db()) as c:
        rows = c.execute(
            "SELECT id, sample_date, filename, result, created_at FROM cases "
            "WHERE user_id = ? AND patient_id = ? ORDER BY created_at DESC",
            (user["id"], patient_id),
        ).fetchall()
    out = []
    for r in rows:
        res = json.loads(r["result"])
        primary = res["model_results"]["MobileNetV3Large"]
        pc = primary["predicted_class"]
        out.append({
            "case_id": r["id"],
            "sample_date": r["sample_date"],
            "filename": r["filename"],
            "created_at": r["created_at"],
            "predicted_class": pc,
            "confidence": primary["confidence"],
            "sigma": res["mc_dropout"]["per_class_uncertainty"][pc],
            "flag": res["flag"],
            "all_agree": res["agreement"]["all_agree"],
        })
    return out


@app.get("/cases/{case_id}")
def get_case(case_id: int, user=Depends(current_user)):
    with closing(db()) as c:
        r = c.execute(
            "SELECT * FROM cases WHERE id = ? AND user_id = ?", (case_id, user["id"])
        ).fetchone()
    if not r:
        raise HTTPException(status_code=404, detail="Case not found.")
    img = r["image"] or b""
    return {
        "case_id": r["id"],
        "patient_id": r["patient_id"],
        "sample_date": r["sample_date"],
        "filename": r["filename"],
        "created_at": r["created_at"],
        "image_type": "image/png" if img[:4] == b"\x89PNG" else "image/jpeg",
        "image_b64": base64.b64encode(img).decode(),
        "result": json.loads(r["result"]),
    }


@app.delete("/cases/{case_id}")
def delete_case(case_id: int, user=Depends(current_user)):
    with closing(db()) as c:
        cur = c.execute("DELETE FROM cases WHERE id = ? AND user_id = ?", (case_id, user["id"]))
        c.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Case not found.")
    return {"deleted": case_id}