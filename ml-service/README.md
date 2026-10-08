# Spotix ML Service (GPT-vision classifier)

Powers Spotix's "snap a photo -> auto-classified, auto-filled report" flow —
the OpenAI-model core of the hackathon build.

## Run locally
    cd ml-service
    python -m venv .venv
    # Windows:      .venv\Scripts\activate
    # macOS/Linux:  source .venv/bin/activate
    pip install -r requirements.txt
    cp .env.example .env        # then put your OPENAI_API_KEY in .env
    uvicorn app.main:app --reload --port 8000

## Test
    curl -F "image=@sample.jpg" http://localhost:8000/classify

Returns JSON: category, severity, confidence, title, description,
suggested_department — ready to pre-fill the complaint form.

## Security
OPENAI_API_KEY stays here, server-side. Never call OpenAI from the browser,
and never commit .env.
