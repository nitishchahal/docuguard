from typing import Literal
from pydantic import BaseModel, Field

Severity = Literal["low", "medium", "high", "critical"]


class Finding(BaseModel):
    category: str = Field(description="Risk, compliance, clause, privacy, or document quality category")
    severity: Severity
    title: str
    explanation: str
    evidence: str = Field(description="Exact quote from the submitted document, or empty if no evidence")
    recommendation: str


class AnalyzeRequest(BaseModel):
    document_text: str = Field(min_length=1)
    document_name: str | None = None
    analysis_type: Literal["general", "contract_review", "compliance", "privacy", "risk"] = "general"
    tenant_id: str | None = Field(default=None, description="Trusted tenant scope supplied by gateway; never use for authorization")


class AnalyzeResponse(BaseModel):
    document_name: str | None = None
    analysis_type: str
    summary: str
    findings: list[Finding] = Field(default_factory=list)
    requires_human_review: bool = True
    provider: str
