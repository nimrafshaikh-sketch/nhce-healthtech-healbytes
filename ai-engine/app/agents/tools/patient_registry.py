"""Tool registry for the Patient Care Assistant agent."""

from app.agents.tools.base import ToolRegistry
from app.agents.tools.patient_tools import (
    get_my_alerts,
    get_my_analytics,
    get_my_appointments,
    get_my_checkins,
    get_my_document_detail,
    get_my_documents,
    get_my_lab_results,
    get_my_medications,
    get_my_profile,
)


def build_patient_registry() -> ToolRegistry:
    registry = ToolRegistry()
    registry.register(get_my_profile)
    registry.register(get_my_appointments)
    registry.register(get_my_documents)
    registry.register(get_my_document_detail)
    registry.register(get_my_medications)
    registry.register(get_my_checkins)
    registry.register(get_my_alerts)
    registry.register(get_my_analytics)
    registry.register(get_my_lab_results)
    return registry
