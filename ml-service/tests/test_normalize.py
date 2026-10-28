from app.main import DEFAULT_RESULT, DESCRIPTION_TEMPLATES, fallback_result, normalize_result


def model_output(**overrides):
    result = {
        "issue_type": "pothole",
        "title": "Deep pothole on main road",
        "description": "Deep pothole about a foot wide in the middle of the lane.",
        "severity": "high",
        "confidence": 0.9,
        "needs_manual_review": False,
    }
    result.update(overrides)
    return result


def test_supported_issue_is_accepted_with_model_description():
    result = normalize_result(model_output())

    assert result["status"] == "accepted"
    assert result["issueType"] == "POTHOLE"
    assert result["description"] == "Deep pothole about a foot wide in the middle of the lane."
    assert result["needsManualReview"] is False


def test_garbage_and_sewage_are_accepted():
    assert normalize_result(model_output(issue_type="garbage"))["issueType"] == "GARBAGE"
    assert normalize_result(model_output(issue_type="sewage"))["issueType"] == "SEWAGE"


def test_not_supported_is_rejected_without_any_text():
    result = normalize_result(
        model_output(
            issue_type="not_supported",
            title="Plate of food",
            description="A plate of food with people sitting behind it.",
        )
    )

    assert result["status"] == "rejected"
    assert result["issueType"] == "OTHER"
    assert result["title"] == ""
    assert result["description"] == ""


def test_low_confidence_is_rejected():
    result = normalize_result(model_output(confidence=0.2))

    assert result["status"] == "rejected"
    assert result["description"] == ""


def test_legacy_categories_are_rejected():
    assert normalize_result(model_output(issue_type="drainage_issue"))["status"] == "rejected"
    assert normalize_result(model_output(issue_type="footpath_issue"))["status"] == "rejected"


def test_off_topic_description_falls_back_to_template():
    result = normalize_result(
        model_output(description="Pothole on the road with a man on a scooter beside it.")
    )

    assert result["status"] == "accepted"
    assert result["description"] == DESCRIPTION_TEMPLATES["POTHOLE"]["high"]


def test_unclear_severity_uses_low_template():
    result = normalize_result(
        model_output(issue_type="sewage", severity="unclear", description="")
    )

    assert result["severity"] == "low"
    assert result["description"] == DESCRIPTION_TEMPLATES["SEWAGE"]["low"]


def test_fallback_is_an_error_result():
    result = fallback_result()

    assert result["status"] == "error"
    assert result["description"] == DEFAULT_RESULT["description"]
