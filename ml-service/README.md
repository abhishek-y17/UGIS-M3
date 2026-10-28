# UGIS ML Service (AI-assisted classification)

Powers the "snap a photo -> auto-classified, auto-filled report" flow in
UGIS (final year project). The classification is done by an OpenAI vision
model, called only from this service.

## Run locally
    cd ml-service
    python -m venv .venv
    # Windows:      .venv\Scripts\activate
    # macOS/Linux:  source .venv/bin/activate
    pip install -r requirements.txt
    cp .env.example .env        # then put your OPENAI_API_KEY in .env
    uvicorn app.main:app --reload --port 8000

Configuration is through environment variables: `OPENAI_API_KEY` (required),
`OPENAI_MODEL` (optional, defaults to `gpt-5.4-nano`) and
`CLASSIFY_MIN_CONFIDENCE` (optional, defaults to `0.45`).

## Test
    curl -F "image=@sample.jpg" http://localhost:8000/classify

Returns JSON: status, issueType, severity, confidence, title, description,
suggestedDepartment, needsManualReview.

Only three issues are reportable: `POTHOLE`, `GARBAGE`, `SEWAGE`. `status` is:

- `accepted` — one of the three, at or above `CLASSIFY_MIN_CONFIDENCE`. The
  description covers only the issue; if the model mentions anything else in
  the frame (people, vehicles, signs …) it is swapped for a per-category template.
- `rejected` — anything else. `issueType` is `OTHER` and title and description
  are empty, so nothing about the photo's contents is returned.
- `error` — the photo could not be checked (no image, not an image, OpenAI
  unreachable, unreadable response).

`GET /health` returns `{"status":"ok"}`.

Unit tests for the result normalisation (no OpenAI call):

    python -m pytest tests

## Security
OPENAI_API_KEY stays here, server-side. Never call the model API from the
browser, and never commit .env.
