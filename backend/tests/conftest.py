"""Fixture bersama: LLM dimatikan dan seluruh artefak diarahkan ke direktori sementara."""
import os

os.environ["LLM_ENABLED"] = "false"   # harus diset sebelum modul app diimpor

import shutil  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core import config  # noqa: E402
from app.main import create_app  # noqa: E402
from app.mlops import metadata_store, pipeline  # noqa: E402
from app.mlops.serving import model_server  # noqa: E402


def _point_artifacts_to(patch: pytest.MonkeyPatch, root) -> None:
    patch.setattr(config, "ARTIFACTS_DIR", root)
    patch.setattr(config, "REGISTRY_DIR", root / "registry")
    patch.setattr(config, "MODELS_DIR", root / "registry" / "models")
    patch.setattr(config, "REGISTRY_INDEX", root / "registry" / "registry.json")
    patch.setattr(config, "METADATA_DB", root / "metadata.db")
    patch.setattr(config, "INCOMING_DIR", root / "incoming")


@pytest.fixture(scope="session")
def trained_env(tmp_path_factory):
    """Lingkungan terisolasi dengan satu pipeline yang sudah dijalankan (model v001 production)."""
    patch = pytest.MonkeyPatch()
    _point_artifacts_to(patch, tmp_path_factory.mktemp("artifacts"))
    metadata_store.init_db()
    result = pipeline.run_pipeline(trigger="test", force=True)
    yield result
    patch.undo()


@pytest.fixture(scope="session")
def client(trained_env):
    with TestClient(create_app()) as c:
        yield c


@pytest.fixture
def retrain_env(trained_env, client, tmp_path):
    """Salinan artefak v001 untuk tes retraining, agar state production tes lain tidak berubah."""
    root = tmp_path / "artifacts"
    shutil.copytree(config.ARTIFACTS_DIR, root)
    patch = pytest.MonkeyPatch()
    _point_artifacts_to(patch, root)
    model_server.reload()
    yield root
    patch.undo()
    model_server.reload()   # kembali melayani v001 milik trained_env


@pytest.fixture
def project() -> dict:
    """Satu proyek valid pada gate (profil berisiko; tiga ordinal nullable diisi sebagian)."""
    return {
        "Project_Type": "IT", "Team_Size": 12, "Project_Budget_USD": 1_200_000.0,
        "Estimated_Timeline_Months": 18, "Complexity_Score": 8.0, "Stakeholder_Count": 12,
        "Methodology_Used": "Waterfall", "Team_Experience_Level": "Mixed", "Past_Similar_Projects": 2,
        "External_Dependencies_Count": 4, "Requirement_Stability": "Volatile",
        "Vendor_Reliability_Score": 0.6, "Regulatory_Compliance_Level": "High",
        "Technology_Familiarity": "New", "Geographical_Distribution": 3,
        "Stakeholder_Engagement_Level": "Low", "Executive_Sponsorship": "Weak",
        "Funding_Source": "Government", "Market_Volatility": 0.6, "Integration_Complexity": 7.0,
        "Resource_Availability": 0.6, "Priority_Level": "High", "Organizational_Change_Frequency": 2.0,
        "Cross_Functional_Dependencies": 3, "Previous_Delivery_Success_Rate": 0.5,
        "Project_Manager_Experience": "Junior PM", "Org_Process_Maturity": "Ad-hoc",
        "Data_Security_Requirements": "High", "Key_Stakeholder_Availability": "Limited",
        "Tech_Environment_Stability": None, "Contract_Type": "Fixed-Price",
        "Resource_Contention_Level": "High", "Industry_Volatility": "High",
        "Client_Experience_Level": "First-time", "Change_Control_Maturity": None,
        "Risk_Management_Maturity": "Basic", "Team_Colocation": "Hybrid", "Documentation_Quality": "Poor",
        "Project_Start_Month": 3, "Seasonal_Risk_Factor": 1.05,
    }
