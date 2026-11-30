from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field

class ConversationState(BaseModel):
    session_id: str
    product_id: str
    history: List[Dict[str, str]] = []  # List of {"role": "user/assistant", "content": "..."}
    extracted_fields: Dict[str, Any] = {}
    missing_fields: List[str] = ["title", "category", "material", "production_time"]
    uncertain_fields: Dict[str, str] = {}
    current_question: Optional[str] = None
    status: str = "active"  # active, completed, failed

class ConversationStartRequest(BaseModel):
    """Request body for starting a new conversation session."""
    product_id: str = "new"
    artisan_id: str = "art-001"
    language: str = "hi"

class ConversationRequest(BaseModel):
    session_id: str
    transcript: str
    language: str = "hi"
