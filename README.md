# Leukemia Assist (ALL-Vision)

**AI-Powered Diagnostic Support for Leukemia Stage Classification**

Leukemia Assist classifies a peripheral blood smear (PBS) image into one of four classes of acute lymphoblastic leukemia (ALL) and decides whether the prediction can stand or must be reviewed by a specialist. Every prediction comes with visual evidence (Grad-CAM) and a stability estimate (Monte Carlo Dropout), so the system shows *why* it predicted a class and *how sure* it is.

> **Research prototype.** This is decision support for research and education. It is not a validated diagnostic device and must not be used with real patient data.

---

## Classes

| Class | Meaning |
|---|---|
| Benign | Benign hematogone |
| Early Pre-B | Early Pre-B ALL |
| Pre-B | Pre-B ALL |
| Pro-B | Pro-B ALL |

## How it works

```
Smear image
   |
   v
Layer 1  Data handling      verify images, stratified 70/15/15 manifests, resize, train-only augmentation
Layer 2  Classification     EfficientNetB3 | MobileNetV3Large | Xception + BiGRU  (independent models)
Layer 3  Evidence           Grad-CAM (all models) + 50-pass MC Dropout
Layer 4  Clinical decision  agreement + confidence + uncertainty check
   |
   v
AUTO_CLASSIFIED   or   NEEDS_SPECIALIST_REVIEW (+ reason)
```

### Decision rule

A case is released as `AUTO_CLASSIFIED` only if **all** of these hold:

1. All three models predict the same class.
2. Every model's confidence is at least **0.85**.
3. The MC Dropout case uncertainty `u` is below **0.10**.

Otherwise it is marked `NEEDS_SPECIALIST_REVIEW` and the failed check is recorded. Agreement alone never overrides a failed uncertainty check. Both thresholds were set by hand and still need calibration on validation data.

## Models

| Model | Input | Backbone | Notes |
|---|---|---|---|
| EfficientNetB3 | 224x224 | Frozen | GAP, dropout 0.3, dense 128, dropout 0.3, softmax(4) |
| MobileNetV3Large | 224x224 | Frozen | Same head; also used for MC Dropout |
| Xception + BiGRU | 299x299 | Last 20 layers unfrozen | Patch sequence, LayerNorm, BiGRU (128/direction), dropout 0.4 |

All models start from ImageNet weights and are trained with Adam, sparse categorical cross-entropy, batch size 32 and early stopping on validation loss.

## Dataset

Public four-class PBS dataset (Kaggle, "Blood Cells Cancer (ALL) Dataset"), originally released by Ghaderzadeh et al.

- 3,242 images from 89 individuals (512 Benign, 979 Early Pre-B, 955 Pre-B, 796 Pro-B)
- Stratified 70/15/15 split, seed 42: 2,269 train / 486 val / 487 test
- File names carry no patient identifier, so the split is image-level (see Limitations)

## Results (held-out test set, 487 images)

| Model | Accuracy |
|---|---|
| MobileNetV3Large | 98.56% |
| EfficientNetB3 | 97.95% |
| Xception + BiGRU | 90.35% |

Errors concentrate on the Benign / Early Pre-B boundary. MC Dropout values and a full evaluation of the referral rule over the test set are not reported yet.

## Application

- **Backend:** FastAPI service. `POST /predict` (token required) saves the case and returns per-model predictions, the review flag and reason, the MC Dropout summary and Grad-CAM overlays as JSON.
- **Database:** SQLAlchemy with SQLite for development. Tables: `users`, `patients`, `cases`, `predictions`, `review_decisions`. Passwords are stored as salted hashes, sign-in returns a signed token, and only a specialist can close a flagged case.
- **Frontend:** React + Vite + TypeScript. Landing page, register/sign-in, multi-image upload, staged analysis animation, results panel with Grad-CAM, patient ID history, saved cases and the flagged-case queue. All scientific outputs come from the FastAPI backend.
- **Hosting:** the frontend runs as a static Hugging Face Space; the backend currently runs locally and is exposed through a Cloudflare quick tunnel. A Docker Space deployment is planned.

## Repository layout

```
leukemia-diagnostic-support/
|-- backend/      FastAPI service, SQLAlchemy models, inference + decision logic
|-- frontend/     React + Vite + TypeScript interface
`-- models/       saved model files (kept outside git, e.g. Google Drive)
```

## Getting started

Adjust file and module names to match your repository.

**Backend**

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # Windows  (Linux/macOS: source .venv/bin/activate)
pip install -r requirements.txt
# place the trained model files where the service expects them
uvicorn main:app --reload
```

Open `http://127.0.0.1:8000/docs` to try `/predict` in Swagger.

**Frontend**

```bash
cd frontend
npm install
npm run dev
```

Point the frontend's API base URL at the backend (local address or the tunnel URL).

## Tech stack

Python, TensorFlow/Keras, NumPy, pandas, scikit-learn, OpenCV, Matplotlib, FastAPI, SQLAlchemy, React, Vite, TypeScript, Google Colab (training), Hugging Face Spaces.



## Roadmap

- Report MC Dropout results and evaluate the referral rule on the full test set
- Calibrate thresholds on validation data (coverage vs. error trade-off)
- Test whether the heat maps depend on the scale label (masking and occlusion)
- Patient-level split where the data allow, and validation on images from other sources
- Docker Space deployment of the backend
- Evaluation of the referral workflow with specialists



## References

Main sources: Ghaderzadeh et al. (Int. J. Intell. Syst., 2022), Perveen et al. (IEEE Access, 2024), Selvaraju et al. (Grad-CAM, ICCV 2017), Gal and Ghahramani (MC Dropout, ICML 2016), Guo et al. (calibration, ICML 2017). The full list is in the paper.
