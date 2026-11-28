from django.urls import path
from .views import (
    CancerDiagnosisDetailView,
    CancerDiagnosisListCreateView,
    GeneticTestDetailView,
    GeneticTestListCreateView,
    MedicalHistoryDetailView,
    MedicalHistoryListCreateView,
    PatientMedicalRecordView,
)

urlpatterns = [
    # Medical history
    path("", MedicalHistoryListCreateView.as_view(), name="medical-history-list"),
    path("<int:pk>/", MedicalHistoryDetailView.as_view(), name="medical-history-detail"),

    # Cancer diagnoses
    path("cancer/", CancerDiagnosisListCreateView.as_view(), name="cancer-diagnosis-list"),
    path("cancer/<int:pk>/", CancerDiagnosisDetailView.as_view(), name="cancer-diagnosis-detail"),

    # Genetic tests
    path("genetic/", GeneticTestListCreateView.as_view(), name="genetic-test-list"),
    path("genetic/<int:pk>/", GeneticTestDetailView.as_view(), name="genetic-test-detail"),

    # Unified patient medical record view
    path("patient/<int:patient_id>/records/", PatientMedicalRecordView.as_view(), name="patient-medical-records"),
]

