# UGIS ML Service (AI-assisted classification)

Powers the "snap a photo -> auto-classified, auto-filled report" flow in
UGIS (final year project). The classification is done by an OpenAI vision
model, called only from this service. The same call also returns a bounding
box around each visible issue, which the report page draws over the photo.

## Run locally
    cd ml-service
    python -m venv .venv
    # Windows:      .venv\Scripts\activate
    # macOS/Linux:  source .venv/bin/activate
    pip install -r requirements.txt
    cp .env.example .env        # then put your OPENAI_API_KEY in .env
    uvicorn app.main:app --reload --port 8000

Configuration is through environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `OPENAI_API_KEY` | required | OpenAI key, server-side only |
| `OPENAI_MODEL` | `gpt-6.1-terra` | vision model |
| `OPENAI_IMAGE_DETAIL` | `high` | image detail sent to the model; `low` is too coarse for boxes |
| `OPENAI_REASONING_EFFORT` | `low` | reasoning effort; higher was not more accurate, only slower |
| `CLASSIFY_MIN_CONFIDENCE` | `0.45` | below this the photo is rejected |
| `DETECTION_MIN_CONFIDENCE` | `0.3` | below this a box is not returned |

### Why `gpt-6.1-terra` + `low`

Measured against hand-drawn boxes from the detector's test split. A box counts
as correct when it overlaps the hand-drawn box by IoU >= 0.5.

Screening set: 20 photos, 33 boxes (6 pothole, 6 garbage, 4 sewage, 4 clean road).

| Model | reasoning | correct boxes | mean best IoU | median latency |
|---|---|---|---|---|
| gpt-5.4-nano | none | 6/33 | 0.21 | 12.2 s |
| gpt-5.4 | none | 11/33 | 0.30 | 5.9 s |
| gpt-5.5 | low | 15/33 | 0.49 | 7.2 s |
| gpt-5.5 | high | 16/33 | 0.49 | 9.7 s |
| gpt-5.6-terra | low | 17/33 | 0.46 | 5.6 s |
| gpt-6-sol | low | 18/33 | 0.44 | 6.1 s |
| gpt-6.1-sol | low | 21/33 | 0.55 | 6.9 s |
| gpt-6-astra | low | 23/33 | 0.55 | 8.9 s |
| gpt-6-astra | medium | 23/33 | 0.58 | 17.2 s |
| **gpt-6.1-terra** | **low** | **23/33** | **0.56** | **5.7 s** |
| gpt-6.1-terra | high | 20/33 | 0.54 | 12.4 s |

Confirmation set: 36 different photos, 47 boxes (12 pothole, 12 garbage,
6 sewage, 6 clean road).

| Model | correct boxes | pothole | garbage | sewage | label | median latency |
|---|---|---|---|---|---|---|
| gpt-6-astra (low) | 31/47 | 15/25 | 12/14 | 4/8 | 33/36 | 20.9 s |
| **gpt-6.1-terra (low)** | **30/47** | 15/25 | 11/14 | 4/8 | 33/36 | **6.7 s** |
| gpt-5.5 (low) | 22/47 | 5/25 | 12/14 | 5/8 | 36/36 | 4.9 s |

Limits: overall about 2 of 3 boxes are correct. The misses are mostly small
potholes in crowded scenes (two neighbours merged into one box, or the
smallest ones skipped) and sewage, where the hand labels themselves are
inconsistent. Treat the boxes as "where to look", not as measurements.

## Test
    curl -F "image=@sample.jpg" http://localhost:8000/classify

Returns JSON: status, reason, issueType, severity, confidence, title,
description, suggestedDepartment, needsManualReview, detections.

`detections` is a list (at most 10, highest confidence first) of

    {"issueType": "POTHOLE", "confidence": 0.86,
     "box": {"x": 0.12, "y": 0.40, "width": 0.35, "height": 0.22}}

where the box is a fraction (0..1) of the image's width and height from the
top-left corner, so it can be drawn with CSS percentages at any size. It is
empty for anything but an `accepted` photo, and may be empty for an accepted
one when the model could not mark the exact area.

Only three issues are reportable: `POTHOLE`, `GARBAGE`, `SEWAGE`. `status` is:

- `accepted` — one of the three, at or above `CLASSIFY_MIN_CONFIDENCE`. `reason` is null. The
  description covers only the issue; if the model mentions anything else in
  the frame (people, vehicles, signs …) it is swapped for a per-category template.
- `rejected` — anything else. `issueType` is `OTHER`, and title, description
  and detections are empty, so nothing about the photo's contents is returned.
  `reason` is `not_supported` (not one of the three) or `low_confidence`.
- `error` — the photo could not be checked. `reason` is `bad_image` (no image,
  not an image, empty) or `unavailable` (OpenAI unreachable, unreadable response).

`GET /health` returns `{"status":"ok","model":"gpt-6.1-terra"}`, with the
model actually in use, so a deployment can be checked at a glance.

Unit tests for the result normalisation (no OpenAI call):

    python -m pytest tests

## Security
OPENAI_API_KEY stays here, server-side. Never call the model API from the
browser, and never commit .env.
