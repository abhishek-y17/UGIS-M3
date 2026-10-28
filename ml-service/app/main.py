"""
UGIS ML Service - AI-assisted civic-issue classifier.

Takes a citizen's photo of a civic problem (pothole, garbage, sewage) and
uses an OpenAI vision model to:
  - classify the issue category and severity, rejecting anything else,
  - suggest the responsible municipal department,
  - draft an auto-filled complaint description.

The classification is done by an OpenAI vision model, called only from here.
Run it as a separate service the Spring Boot backend / Next.js frontend call.
Keep OPENAI_API_KEY server-side only - never expose it to the browser.
"""
import base64
import json
import logging
import os
import re
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from openai import OpenAI

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / "backend" / ".env", override=False)
load_dotenv(ROOT / "ml-service" / ".env", override=False)
load_dotenv("ml-service.env", override=True)

# Override with OPENAI_MODEL (env or .env). The default is the model the
# prompt and schema were tuned against.
MODEL = os.getenv("OPENAI_MODEL", "gpt-5.4-nano")

# Without a handler, logger.info() (e.g. the per-request token-usage line) is
# dropped — Python's default only surfaces WARNING+. basicConfig is a no-op if
# something upstream already configured the root logger.
logging.basicConfig(level=logging.INFO, format="%(levelname)s:%(name)s:%(message)s")
logger = logging.getLogger("ugis.ml")


def _is_reasoning_capable(model: str) -> bool:
    """GPT-5-family and o-series models accept a `reasoning` param; others 400 on it."""
    m = model.lower()
    return m.startswith("gpt-5") or m.startswith("o1") or m.startswith("o3") or m.startswith("o4")


def _reasoning_effort(model: str) -> str:
    """
    Lowest reasoning setting each family accepts, verified against the API:
      - gpt-5.4-nano (this build's default): 'none' (it 400s on 'minimal')
      - earlier gpt-5 / gpt-5.1 line: 'minimal' (they 400 on 'none')
      - o-series: 'low' (no 'minimal'/'none' at all)
    If a future model rejects the value we pick, the call site strips the
    `reasoning` param and retries — see classify().
    """
    m = model.lower()
    if m.startswith("o1") or m.startswith("o3") or m.startswith("o4"):
        return "low"
    if m.startswith("gpt-5.4") or m.startswith("gpt-5.5") or m.startswith("gpt-6"):
        return "none"
    return "minimal"


app = FastAPI(title="UGIS ML Service", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

ISSUE_TYPES = [
    "POTHOLE",
    "GARBAGE",
    "SEWAGE",
    "DRAINAGE",
    "FOOTPATH",
    "OTHER",
]
SEVERITIES = ["low", "medium", "high"]

CLASSIFY_PROMPT = """
You are an image classification assistant for UGIS, a civic issue reporting app in Indian cities.
UGIS currently accepts only three civic issues.

Classify the photo into exactly one of:
pothole, garbage, sewage, not_supported.

- pothole: a hole, crater, or broken patch in a road or street surface.
- garbage: dumped waste, litter piles, overflowing bins, or uncleared trash on a street or open plot.
- sewage: overflowing sewage, open or choked drains, or dirty waste water on a street.
- not_supported: anything else - people, rooms, objects, screenshots, documents, nature
  scenes, or a street photo where none of the three issues is clearly visible.

Return only structured JSON. If the photo is not_supported, return an empty "title" and an
empty "description", severity "unclear", and needs_manual_review=true.

For the three supported issues, describe ONLY the issue itself - its size, condition, and the
risk it poses. Never mention people, animals, vehicles, buildings, shops, signs, text,
weather, or anything else in the frame. Keep "title" under 8 words (e.g. "Deep pothole on
main road") and "description" to one concise sentence a citizen could submit as-is.
""".strip()

CLASSIFICATION_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "issue_type": {
            "type": "string",
            "enum": ["pothole", "garbage", "sewage", "not_supported"],
        },
        "title": {"type": "string", "maxLength": 60},
        "description": {"type": "string", "maxLength": 220},
        "severity": {
            "type": "string",
            "enum": ["low", "medium", "high", "unclear"],
        },
        "confidence": {
            "type": "number",
            "minimum": 0,
            "maximum": 1,
        },
        "needs_manual_review": {"type": "boolean"},
    },
    "required": [
        "issue_type",
        "title",
        "description",
        "severity",
        "confidence",
        "needs_manual_review",
    ],
}

ISSUE_TYPE_MAP = {
    "pothole": "POTHOLE",
    "garbage": "GARBAGE",
    "trash_dump": "GARBAGE",
    "sewage": "SEWAGE",
    "sewage_issue": "SEWAGE",
}

# The only categories a citizen can report today. Anything else is rejected
# so the report form can block submission.
ACCEPTED_ISSUE_TYPES = {"POTHOLE", "GARBAGE", "SEWAGE"}
MIN_CONFIDENCE = float(os.getenv("CLASSIFY_MIN_CONFIDENCE", "0.45"))

# Used when the model's description strays from the issue itself (mentions
# people, vehicles, surroundings...) or comes back too short.
DESCRIPTION_TEMPLATES = {
    "POTHOLE": {
        "low": "Small pothole forming on the road surface that needs patching.",
        "medium": "Pothole on the road surface, making it unsafe for two-wheelers.",
        "high": "Large, deep pothole on the road surface, posing a serious risk to two-wheelers.",
    },
    "GARBAGE": {
        "low": "Litter and loose waste left on the roadside.",
        "medium": "Garbage dumped on the roadside and not cleared.",
        "high": "Large garbage pile dumped on the street, spreading waste and smell.",
    },
    "SEWAGE": {
        "low": "Dirty waste water collecting on the street.",
        "medium": "Choked drain with sewage water spilling onto the street.",
        "high": "Sewage overflowing onto the street, creating a health hazard.",
    },
}

OFF_TOPIC_WORDS = re.compile(
    # Concrete things in the frame. Generic risk words ("vehicles",
    # "pedestrians", "two-wheelers") are fine and deliberately not listed.
    r"\b(person|people|man|men|woman|women|child|children|kid|boy|girl|crowd|"
    r"someone|sitting|standing|walking|dog|cow|cat|animal|car|bike|scooter|"
    r"auto|rickshaw|bus|truck|shop|store|sign|signboard|text|poster|sky|tree|"
    r"selfie|face|hand)s?\b",
    re.IGNORECASE,
)

DEPARTMENT_MAP = {
    "GARBAGE": "Solid Waste Management",
    "POTHOLE": "BBMP Roads",
    "SEWAGE": "Water Board",
    "DRAINAGE": "Storm Water Drains",
    "FOOTPATH": "Footpath Maintenance",
    "OTHER": "General Municipal Services",
}

DEFAULT_RESULT = {
    "status": "error",
    "issueType": "OTHER",
    "severity": "low",
    "confidence": 0.0,
    "title": "Photo not checked",
    "description": "Couldn't check this photo.",
    "suggestedDepartment": "General Municipal Services",
    "needsManualReview": True,
}


@app.get("/health")
def health():
    return {"status": "ok"}


def fallback_result(description: str = DEFAULT_RESULT["description"]) -> dict[str, Any]:
    """An `error` result: the photo could not be checked at all."""
    result = DEFAULT_RESULT.copy()
    result["description"] = (
        description if len(description) >= 10 else DEFAULT_RESULT["description"]
    )
    return result


def get_openai_client() -> OpenAI:
    return OpenAI()


def _classify_with_retry(request_kwargs: dict[str, Any]):
    """
    Call the Responses API, returning the response or None on failure.

    If the model rejects the `reasoning` effort we picked (unsupported value or
    param), the param is dropped and the call retried once at the model's own
    default rather than failing the whole classification.
    """
    try:
        return get_openai_client().responses.create(**request_kwargs)
    except Exception as exc:  # noqa: BLE001
        retry = "reasoning" in request_kwargs and "reasoning" in str(exc).lower()
        if not retry:
            logger.warning(
                "OpenAI classification failed: type=%s status=%s code=%s message=%s",
                type(exc).__name__,
                getattr(exc, "status_code", None),
                getattr(exc, "code", None),
                str(exc),
            )
            return None
        logger.warning(
            "reasoning param rejected by %s (code=%s) - retrying without it",
            request_kwargs.get("model"),
            getattr(exc, "code", None),
        )
        request_kwargs.pop("reasoning", None)

    try:
        return get_openai_client().responses.create(**request_kwargs)
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "OpenAI classification failed: type=%s status=%s code=%s message=%s",
            type(exc).__name__,
            getattr(exc, "status_code", None),
            getattr(exc, "code", None),
            str(exc),
        )
        return None


def normalize_issue_type(value: Any) -> str:
    raw = str(value or "").strip().lower()
    issue_type = ISSUE_TYPE_MAP.get(raw, str(value or "").strip().upper())
    return issue_type if issue_type in ISSUE_TYPES else "OTHER"


def normalize_severity(value: Any) -> str:
    severity = str(value or "").strip().lower()
    return severity if severity in SEVERITIES else "low"


def normalize_confidence(value: Any) -> float:
    try:
        confidence = float(value)
    except (TypeError, ValueError):
        return 0.0
    return max(0.0, min(1.0, confidence))


def normalize_text(value: Any, fallback: str, min_length: int = 1) -> str:
    text = str(value or "").strip()
    return text if len(text) >= min_length else fallback


def issue_description(issue_type: str, severity: str, text: Any) -> str:
    """The model's sentence if it sticks to the issue, else a template."""
    description = str(text or "").strip()
    if len(description) < 10 or OFF_TOPIC_WORDS.search(description):
        return DESCRIPTION_TEMPLATES[issue_type][severity]
    return description


def normalize_result(result: dict[str, Any]) -> dict[str, Any]:
    issue_type = normalize_issue_type(result.get("issueType") or result.get("issue_type"))
    severity = normalize_severity(result.get("severity"))
    confidence = normalize_confidence(result.get("confidence"))

    if issue_type not in ACCEPTED_ISSUE_TYPES or confidence < MIN_CONFIDENCE:
        # Rejected photos never carry the model's text - it would describe
        # whatever is in the frame.
        return {
            "status": "rejected",
            "issueType": "OTHER",
            "severity": "low",
            "confidence": confidence,
            "title": "",
            "description": "",
            "suggestedDepartment": DEPARTMENT_MAP["OTHER"],
            "needsManualReview": True,
        }

    return {
        "status": "accepted",
        "issueType": issue_type,
        "severity": severity,
        "confidence": confidence,
        "title": normalize_text(result.get("title"), DEFAULT_RESULT["title"]),
        "description": issue_description(issue_type, severity, result.get("description")),
        "suggestedDepartment": DEPARTMENT_MAP[issue_type],
        "needsManualReview": False,
    }


@app.post("/classify")
async def classify(image: UploadFile | None = File(default=None)):
    if image is None:
        return fallback_result(
            "No image was received, so this report needs manual review."
        )

    if not image.content_type or not image.content_type.startswith("image/"):
        return fallback_result(
            "The uploaded file was not an image, so this report needs manual review."
        )

    try:
        raw = await image.read()
    except Exception:  # noqa: BLE001
        return fallback_result(
            "The image could not be read, so this report needs manual review."
        )

    if not raw:
        return fallback_result(
            "The uploaded image was empty, so this report needs manual review."
        )

    b64 = base64.b64encode(raw).decode("utf-8")
    data_url = f"data:{image.content_type};base64,{b64}"

    request_kwargs = dict(
        model=MODEL,
        input=[
            {
                "role": "system",
                "content": [
                    {
                        "type": "input_text",
                        "text": CLASSIFY_PROMPT,
                    },
                ],
            },
            {
                "role": "user",
                "content": [
                    {
                        "type": "input_text",
                        "text": "Analyze this image and classify the civic issue.",
                    },
                    {
                        "type": "input_image",
                        "image_url": data_url,
                        "detail": "low",
                    },
                ],
            },
        ],
        text={
            "format": {
                "type": "json_schema",
                "name": "civic_issue_classification",
                "strict": True,
                "schema": CLASSIFICATION_SCHEMA,
            },
        },
    )
    if _is_reasoning_capable(MODEL):
        request_kwargs["reasoning"] = {"effort": _reasoning_effort(MODEL)}

    response = _classify_with_retry(request_kwargs)
    if response is None:
        return fallback_result(
            "The image classifier is unavailable, but you can still submit this "
            "report for manual review."
        )

    try:
        usage = getattr(response, "usage", None)
        if usage is not None:
            reasoning_tokens = getattr(
                getattr(usage, "output_tokens_details", None), "reasoning_tokens", None
            )
            logger.info(
                "classify usage: input=%s output=%s reasoning=%s total=%s model=%s",
                getattr(usage, "input_tokens", None),
                getattr(usage, "output_tokens", None),
                reasoning_tokens,
                getattr(usage, "total_tokens", None),
                MODEL,
            )
    except Exception:  # noqa: BLE001
        pass  # usage logging must never break the actual response

    try:
        result = json.loads(response.output_text)
    except json.JSONDecodeError:
        return fallback_result(
            "The image classifier returned an unreadable result, so this report needs manual review."
        )
    if not isinstance(result, dict):
        return fallback_result(
            "The image classifier returned an unexpected result, so this report needs manual review."
        )
    return normalize_result(result)
