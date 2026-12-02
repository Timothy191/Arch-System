"""Equipment manual AI service evaluation."""

import warnings

import pytest
from deepeval import assert_test
from deepeval.metrics import FaithfulnessMetric, HallucinationMetric
from deepeval.test_case import LLMTestCase

from datasets.golden_cases import EQUIPMENT_MANUAL_INPUTS
from helpers import call_ai_service, get_judge_model


@pytest.mark.ai_service
@pytest.mark.asyncio
class TestEquipmentManual:
    """Evaluate the equipment manual AI prompt."""

    @pytest.mark.parametrize("case", EQUIPMENT_MANUAL_INPUTS)
    async def test_no_hallucination(self, case, portal_base_url, use_cache):
        """AI should not invent facts about equipment."""
        actual_output = await call_ai_service("equipmentManual", case["input"], use_cache=use_cache)
        test_case = LLMTestCase(
            input=case["input"],
            actual_output=actual_output,
            context=case["context"],
            retrieval_context=case["context"],
        )
        judge = get_judge_model()
        # threshold=0.7 uses DeepEval's unified minimum-passing-score polarity (1=pass, 0=fail).
        with warnings.catch_warnings():
            warnings.filterwarnings(
                "ignore",
                message=".*HallucinationMetric.*scores in the same direction.*",
                category=DeprecationWarning,
            )
            hallucination = HallucinationMetric(threshold=0.7, model=judge)
        assert_test(test_case, [hallucination])

    @pytest.mark.parametrize("case", EQUIPMENT_MANUAL_INPUTS)
    async def test_factual_consistency(self, case, portal_base_url, use_cache):
        """AI should accurately answer based on provided manual context."""
        actual_output = await call_ai_service("equipmentManual", case["input"], use_cache=use_cache)
        test_case = LLMTestCase(
            input=case["input"],
            actual_output=actual_output,
            context=case["context"],
            retrieval_context=case["context"],
        )
        judge = get_judge_model()
        factual = FaithfulnessMetric(threshold=0.8, model=judge)
        assert_test(test_case, [factual])
