# UGIS-M3 ML Service (AI-assisted classification)

Powers the "snap a photo -> auto-classified, auto-filled report" flow in
UGIS-M3 (final year project). The classification is done by an OpenAI vision
model, called only from this service.

## Run locally
    cd ml-service
    python -m venv .venv
    # Windows:      .venv\Scripts\activate
    # macOS/Linux:  source .venv/bin/activate
    pip install -r requirements.txt
    cp .env.example .env        # then put your OPENAI_API_KEY in .env
    uvicorn app.main:app --reload --port 8000

Configuration is through environment variables: `OPENAI_API_KEY` (required)
and `OPENAI_MODEL` (optional, defaults to `gpt-5.4-nano`).

## Test
    curl -F "image=@sample.jpg" http://localhost:8000/classify

Returns JSON: issueType, severity, confidence, title, description,
suggestedDepartment, needsManualReview — ready to pre-fill the complaint form.

## Security
OPENAI_API_KEY stays here, server-side. Never call the model API from the
browser, and never commit .env.
