from app.main import (
    DEFAULT_RESULT,
    DESCRIPTION_TEMPLATES,
    MAX_DETECTIONS,
    fallback_result,
    normalize_detections,
    normalize_result,
)


def box(label="pothole", confidence=0.8, x_min=100, y_min=200, x_max=400, y_max=600):
    return {
        "label": label,
        "confidence": confidence,
        "x_min": x_min,
        "y_min": y_min,
        "x_max": x_max,
        "y_max": y_max,
    }


def model_output(**overrides):
    result = {
        "issue_type": "pothole",
        "title": "Deep pothole on main road",
        "description": "Deep pothole about a foot wide in the middle of the lane.",
        "severity": "high",
        "confidence": 0.9,
        "needs_manual_review": False,
        "detections": [box()],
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

    assert result["detections"] == []
    assert result["reason"] == "unavailable"


def test_bad_upload_fallback_carries_its_reason():
    assert fallback_result("The uploaded image was empty.", reason="bad_image")["reason"] == "bad_image"


def test_fallback_never_shares_the_detections_list():
    fallback_result()["detections"].append("leak")

    assert fallback_result()["detections"] == []
    assert DEFAULT_RESULT["detections"] == []


def test_accepted_result_carries_boxes_as_fractions():
    result = normalize_result(model_output())

    assert result["reason"] is None
    assert result["detections"] == [
        {
            "issueType": "POTHOLE",
            "confidence": 0.8,
            "box": {"x": 0.1, "y": 0.2, "width": 0.3, "height": 0.4},
        }
    ]


def test_accepted_result_without_boxes_is_still_accepted():
    result = normalize_result(model_output(detections=[]))

    assert result["status"] == "accepted"
    assert result["detections"] == []


def test_rejected_results_drop_boxes_and_say_why():
    not_supported = normalize_result(model_output(issue_type="not_supported"))
    low = normalize_result(model_output(confidence=0.2))

    assert not_supported["detections"] == [] and not_supported["reason"] == "not_supported"
    assert low["detections"] == [] and low["reason"] == "low_confidence"


def test_box_coordinates_are_clamped_and_corners_swapped():
    [detection] = normalize_detections(
        [box(x_min=1200, y_min=-50, x_max=600, y_max=500)]
    )

    assert detection["box"] == {"x": 0.6, "y": 0.0, "width": 0.4, "height": 0.5}


def test_slivers_bad_numbers_and_unsupported_labels_are_dropped():
    detections = normalize_detections(
        [
            box(x_min=100, x_max=105),  # under 1% wide
            box(x_min="left"),
            box(x_min=None),
            box(x_min=float("nan")),
            box(x_min=True),
            box(label="drainage"),
            box(label="person"),
            "not a box",
        ]
    )

    assert detections == []


def test_low_confidence_boxes_are_dropped_and_rest_sorted():
    detections = normalize_detections(
        [
            box(label="garbage", confidence=0.5),
            box(label="sewage", confidence=0.1),
            box(label="pothole", confidence=0.95),
        ]
    )

    assert [d["issueType"] for d in detections] == ["POTHOLE", "GARBAGE"]


def test_boxes_are_capped():
    detections = normalize_detections([box() for _ in range(MAX_DETECTIONS + 5)])

    assert len(detections) == MAX_DETECTIONS


def test_detections_that_are_not_a_list_are_ignored():
    assert normalize_detections(None) == []
    assert normalize_detections({"x_min": 1}) == []
