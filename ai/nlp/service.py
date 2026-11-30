"""
NLP Service Interface & Providers for TANTU (SIH PS 26090)
Provides provider abstraction (MockNLPService & RealNLPService) with safe fallbacks.
"""
import os
import json
import logging
from abc import ABC, abstractmethod
from typing import Dict, Any, Optional

import httpx
from dotenv import load_dotenv

# Load .env from project root
load_dotenv()
load_dotenv(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))

from ai.nlp.schemas import (
    ProductCatalogNLPOutput,
    VoiceTranscriptionResult,
    EnhancedCatalogueOutput,
    FieldProvenance,
)
from ai.nlp.demo_data import (
    DEMO_SCENARIOS,
    detect_language,
    extract_material_and_category,
    extract_production_time,
    extract_dimensions,
    extract_craft_title,
    extract_story_and_sentiment,
    generate_bilingual_descriptions,
)

logger = logging.getLogger(__name__)


# ==========================================================
# BASE NLP SERVICE INTERFACE
# ==========================================================
class NLPService(ABC):
    """
    Abstract interface for TANTU AI/NLP & Voice Processing.
    Enables zero-friction switching between deterministic mock mode and live LLM/STT APIs.
    """

    @abstractmethod
    def transcribe_audio(self, audio_bytes: bytes, language: Optional[str] = "hi") -> VoiceTranscriptionResult:
        """Transcribe raw audio bytes into text."""
        pass

    @abstractmethod
    def process_transcript(self, transcript: str, language: Optional[str] = None) -> ProductCatalogNLPOutput:
        """
        Extracts structured product JSON, storytelling, and sentiment from an artisan speech transcript.
        """
        pass

    @abstractmethod
    def process_voice(
        self,
        audio_bytes: Optional[bytes] = None,
        transcript: Optional[str] = None,
        language: Optional[str] = None
    ) -> ProductCatalogNLPOutput:
        """
        Unified pipeline endpoint: accepts either raw audio or pre-transcribed text.
        """
        pass

    @abstractmethod
    def generate_catalogue(self, product_info: Dict[str, Any]) -> Dict[str, Any]:
        """
        Generates enriched marketing narrative, tags, and bilingual descriptions for an existing product.
        """
        pass


# ==========================================================
# MOCK NLP SERVICE (SIH Resilience Engine)
# ==========================================================
class MockNLPService(NLPService):
    """
    Deterministic & heuristic mock provider.
    Guarantees 100% uptime, zero external API costs, and predictable testable outputs for SIH judging.
    """

    def transcribe_audio(self, audio_bytes: bytes, language: Optional[str] = "hi") -> VoiceTranscriptionResult:
        """
        Mock STT: Returns a placeholder transcript for testing.
        In production, this would call the actual STT API.
        """
        return VoiceTranscriptionResult(
            transcript="Mock transcript for testing",
            detected_language=language or "hi",
            confidence=0.95,
            duration_seconds=1.0
        )

    def process_transcript(self, transcript: str, language: Optional[str] = None) -> ProductCatalogNLPOutput:
        """
        Processes transcript.
        IF no transcript exists, returns a response indicating that the assistant
        could not understand the artisan.
        """
        if not transcript or not transcript.strip():
            return ProductCatalogNLPOutput(
                title="शिल्प का नाम बताएं",
                description_english="Please describe your craft so we can catalogue it.",
                description_hindi="कृपया अपने उत्पाद का विवरण दें ताकि हम इसे कैटलॉग कर सकें।",
                category="Handicrafts & Decor",
                material="Unknown",
                dimensions=None,
                production_time=None,
                tags=[],
                story=None,
                sentiment="Neutral",
                narrative_type=None,
                detected_language=language or "hi",
                raw_transcript="",
                field_provenance={
                    "title": {"source": "ai_inferred", "confidence": 0.1},
                    "category": {"source": "ai_inferred", "confidence": 0.1},
                    "material": {"source": "ai_inferred", "confidence": 0.1},
                }
            )

        # Heuristic Extraction (no more keyword matching on hardcoded demos)
        clean_text = transcript.strip()
        detected_lang = language or detect_language(clean_text)

        material, category = extract_material_and_category(clean_text)
        prod_time = extract_production_time(clean_text)
        dimensions = extract_dimensions(clean_text)
        story, sentiment, narrative_type = extract_story_and_sentiment(clean_text)

        title = extract_craft_title(clean_text, material, category)

        desc_en, desc_hi = generate_bilingual_descriptions(
            clean_text=clean_text,
            material=material,
            category=category,
            title=title,
            detected_lang=detected_lang
        )

        # Determine craft type from title for better tagging
        craft_type_tag = None
        lower = clean_text.lower()
        known_items = [
            ("dupatta", "dupatta"),
            ("saree", "saree"),
            ("shawl", "shawl"),
            ("basket", "basket"),
            ("tokri", "basket"),
            ("elephant", "elephant"),
            ("हाथी", "elephant"),
            ("haathi", "elephant"),
            ("diya", "diya"),
            ("pot", "pot"),
            ("matka", "pot"),
            ("lamp", "lamp"),
            ("rug", "rug"),
            ("jhula", "jhula"),
            ("stool", "stool"),
        ]
        for kw, tag in known_items:
            if kw in lower:
                craft_type_tag = tag
                break

        tags = [
            category.lower().replace(" & ", "-").replace(" ", "-"),
            material.lower().replace(" ", "-"),
            "handcrafted"
        ]
        if craft_type_tag:
            tags.append(craft_type_tag)

        return ProductCatalogNLPOutput(
            title=title,
            description_english=desc_en,
            description_hindi=desc_hi,
            category=category,
            material=material,
            dimensions=dimensions,
            production_time=prod_time,
            tags=tags,
            story=story,
            sentiment=sentiment,
            narrative_type=narrative_type,
            detected_language=detected_lang,
            raw_transcript=clean_text,
            field_provenance={
                "title": {"source": "voice_transcript", "confidence": 0.9, "original_value": clean_text[:100]},
                "description_english": {"source": "ai_inferred", "confidence": 0.7, "original_value": clean_text},
                "description_hindi": {"source": "ai_inferred", "confidence": 0.7, "original_value": clean_text},
                "category": {"source": "voice_transcript", "confidence": 0.8},
                "material": {"source": "voice_transcript", "confidence": 0.85},
                "dimensions": {"source": "voice_transcript", "confidence": 0.7} if dimensions else {"source": "ai_inferred", "confidence": 0.3},
                "production_time": {"source": "voice_transcript", "confidence": 0.8} if prod_time else {"source": "ai_inferred", "confidence": 0.3},
                "tags": {"source": "ai_inferred", "confidence": 0.6},
                "story": {"source": "voice_transcript", "confidence": 0.85} if story else {"source": "ai_inferred", "confidence": 0.4},
                "sentiment": {"source": "voice_transcript", "confidence": 0.75},
                "narrative_type": {"source": "voice_transcript", "confidence": 0.7},
            }
        )

    def process_voice(
        self,
        audio_bytes: Optional[bytes] = None,
        transcript: Optional[str] = None,
        language: Optional[str] = None
    ) -> ProductCatalogNLPOutput:
        """
        Unified entrypoint: transcribes audio if needed, then processes text.
        """
        if audio_bytes and not transcript:
            stt_res = self.transcribe_audio(audio_bytes, language=language)
            transcript = stt_res.transcript
            language = stt_res.detected_language

        return self.process_transcript(transcript or "", language=language)

    def generate_catalogue(self, product_info: Dict[str, Any]) -> Dict[str, Any]:
        """
        Generates enriched marketing narrative and storytelling tags.
        Includes provenance tracking for each field.
        """
        title = product_info.get("title", "Handcrafted Artisan Item")
        category = product_info.get("category", "Handicrafts & Decor")
        material = product_info.get("material", "Natural Material")
        raw_notes = product_info.get("raw_notes") or product_info.get("description_english", "")
        story, sentiment, narrative_type = extract_story_and_sentiment(raw_notes)

        # Preserve original artisan description
        artisan_original = raw_notes

        # Check what fields are missing/uncertain
        uncertain_fields = []
        missing_fields = []

        # Build enhanced output
        result = {
            "title": title,
            "description_english": f"{title} made from {material}. {raw_notes}".strip(),
            "description_hindi": f"{material} से निर्मित {title}। {raw_notes}".strip(),
            "short_description_english": f"Handcrafted {title.lower()} from {material}.".strip(),
            "short_description_hindi": f"{material} से बना हस्तनिर्मित {title}।".strip(),
            "category": category,
            "material": material,
            "craft_technique": None,  # Could be inferred from category
            "dimensions": product_info.get("dimensions"),
            "weight": None,
            "color": None,
            "description": raw_notes,
            "origin": None,
            "care_instructions": None,
            "customization_options": None,
            "tags": [
                category.lower().replace(" & ", "-").replace(" ", "-"),
                material.lower().replace(" ", "-"),
                "handcrafted"
            ],
            "key_features": [
                "100% Handcrafted",
                f"Made from {material}",
                "Traditional artisan techniques"
            ],
            "story": story,
            "sentiment": sentiment or "Neutral",
            "narrative_type": narrative_type,
            "field_provenance": {
                "title": {"source": "artisan_provided", "confidence": 1.0},
                "description_english": {"source": "ai_inferred", "confidence": 0.7, "original_value": raw_notes},
                "description_hindi": {"source": "ai_inferred", "confidence": 0.7, "original_value": raw_notes},
                "category": {"source": "artisan_provided", "confidence": 0.9},
                "material": {"source": "artisan_provided", "confidence": 0.95},
                "tags": {"source": "ai_inferred", "confidence": 0.6},
                "story": {"source": "voice_transcript", "confidence": 0.8} if story else {"source": "ai_inferred", "confidence": 0.4},
                "sentiment": {"source": "voice_transcript", "confidence": 0.75},
                "narrative_type": {"source": "voice_transcript", "confidence": 0.7},
            },
            "uncertain_fields": uncertain_fields,
            "missing_fields": missing_fields,
            "artisan_original_description": artisan_original,
        }

        # Add missing fields based on what's not provided
        if not product_info.get("dimensions"):
            missing_fields.append("dimensions")
            result["field_provenance"]["dimensions"] = {"source": "ai_inferred", "confidence": 0.2}

        if not product_info.get("weight"):
            missing_fields.append("weight")
            result["field_provenance"]["weight"] = {"source": "ai_inferred", "confidence": 0.1}

        if not product_info.get("color"):
            missing_fields.append("color")
            result["field_provenance"]["color"] = {"source": "ai_inferred", "confidence": 0.1}

        if not product_info.get("care_instructions"):
            missing_fields.append("care_instructions")
            result["field_provenance"]["care_instructions"] = {"source": "ai_inferred", "confidence": 0.1}

        if not product_info.get("craft_technique"):
            missing_fields.append("craft_technique")
            result["field_provenance"]["craft_technique"] = {"source": "ai_inferred", "confidence": 0.3}

        return result


# ==========================================================
# REAL NLP SERVICE (Live LLM & API Integration with Fallback)
# ==========================================================
class RealNLPService(NLPService):
    """
    Live AI service integration (Gemini for LLM, Groq for Whisper STT).
    Calls external APIs via lightweight HTTP requests.
    Automatically and safely falls back to MockNLPService on network error or missing keys.
    """

    def __init__(self, fallback_service: Optional[NLPService] = None):
        self.gemini_api_key = os.getenv("GEMINI_API_KEY", "")
        self.groq_api_key = os.getenv("GROQ_API_KEY", "")
        self.gemini_model = os.getenv("GEMINI_MODEL", "gemini-3-flash-preview")
        self.groq_stt_model = os.getenv("GROQ_STT_MODEL", "whisper-large-v3")
        self.fallback = fallback_service or MockNLPService()

    def transcribe_audio(self, audio_bytes: bytes, language: Optional[str] = "hi") -> VoiceTranscriptionResult:
        """
        Calls Groq Whisper API (free tier) or falls back safely to mock STT.
        """
        if not audio_bytes or len(audio_bytes) == 0:
            return self.fallback.transcribe_audio(audio_bytes, language=language)

        if self.groq_api_key:
            try:
                headers = {"Authorization": f"Bearer {self.groq_api_key}"}
                files = {"file": ("audio.wav", audio_bytes, "audio/wav")}
                data = {"model": self.groq_stt_model, "language": language or "hi"}
                with httpx.Client(timeout=15.0) as client:
                    resp = client.post(
                        "https://api.groq.com/openai/v1/audio/transcriptions",
                        headers=headers,
                        files=files,
                        data=data
                    )
                    if resp.status_code == 200:
                        text = resp.json().get("text", "")
                        return VoiceTranscriptionResult(
                            transcript=text,
                            detected_language=language or "hi",
                            confidence=0.95
                        )
                    else:
                        logger.warning(f"Groq Whisper API error: {resp.status_code} - {resp.text}")
            except Exception as e:
                logger.warning(f"Groq Whisper API call failed, falling back to mock: {e}")

        # Safe fallback
        return self.fallback.transcribe_audio(audio_bytes, language=language)

    def process_transcript(self, transcript: str, language: Optional[str] = None) -> ProductCatalogNLPOutput:
        """
        Uses Gemini API to extract structured product JSON.
        Falls back to MockNLPService on any failure or missing credentials.
        """
        if not transcript or not transcript.strip():
            return self.fallback.process_transcript(transcript, language=language)

        # 1. Try Gemini API if key is present
        if self.gemini_api_key:
            try:
                result = self._call_gemini_extract(transcript, language)
                if result:
                    return result
            except Exception as e:
                logger.warning(f"Gemini API extraction failed, attempting fallback: {e}")

        # 2. Graceful fallback to deterministic mock engine
        return self.fallback.process_transcript(transcript, language=language)

    def process_voice(
        self,
        audio_bytes: Optional[bytes] = None,
        transcript: Optional[str] = None,
        language: Optional[str] = None
    ) -> ProductCatalogNLPOutput:
        if audio_bytes and not transcript:
            stt_res = self.transcribe_audio(audio_bytes, language=language)
            transcript = stt_res.transcript
            language = stt_res.detected_language

        return self.process_transcript(transcript or "", language=language)

    def generate_catalogue(self, product_info: Dict[str, Any]) -> Dict[str, Any]:
        """Enriches existing product catalogue using Gemini."""
        if not self.gemini_api_key:
            return self.fallback.generate_catalogue(product_info)

        try:
            result = self._call_gemini_catalogue(product_info)
            if result:
                return result
        except Exception as e:
            logger.warning(f"Gemini catalogue generation failed, attempting fallback: {e}")

        return self.fallback.generate_catalogue(product_info)

    # ------------------------------------------------------
    # Internal LLM API Helpers
    # ------------------------------------------------------
    def _get_system_prompt(self) -> str:
        return (
            "You are an AI assistant for TANTU (SIH 26090), an app empowering rural Indian artisans. "
            "Convert raw artisan voice speech or transcript into structured JSON conforming to this schema:\n"
            "{\n"
            '  "title": "Concise product title",\n'
            '  "description_english": "Professional product description",\n'
            '  "description_hindi": "Natural Hindi description",\n'
            '  "category": "Craft category e.g. Bamboo & Cane Craft, Textiles & Handloom, Woodcraft",\n'
            '  "material": "Primary craft material",\n'
            '  "dimensions": null or string,\n'
            '  "production_time": "Production duration e.g. 2 days",\n'
            '  "tags": ["list", "of", "tags"],\n'
            '  "story": "Artisan story or family craft tradition",\n'
            '  "sentiment": "one of: positive, neutral, heritage, family_tradition, craftsmanship_pride, cultural_significance",\n'
            '  "narrative_type": "one of: family_tradition, cultural_heritage, craftsmanship_pride, community_empowerment, standard_narrative",\n'
            '  "detected_language": "hi or en"\n'
            "}\n"
            "Return ONLY raw JSON, no markdown formatting or commentary."
        )

    def _call_gemini_extract(self, transcript: str, language: Optional[str]) -> Optional[ProductCatalogNLPOutput]:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.gemini_model}:generateContent?key={self.gemini_api_key}"
        prompt = f"{self._get_system_prompt()}\n\nArtisan Input: {transcript}"
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json"}
        }
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(url, json=payload)
            if resp.status_code == 200:
                data = resp.json()
                text_content = data["candidates"][0]["content"]["parts"][0]["text"]
                parsed = json.loads(text_content)
                parsed["raw_transcript"] = transcript
                return ProductCatalogNLPOutput(**parsed)
            else:
                logger.warning(f"[Gemini] Extraction API returned status {resp.status_code}: {resp.text[:200]}")
        return None

    def _call_gemini_catalogue(self, product_info: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Generates enriched catalogue using Gemini with provenance tracking."""
        title = product_info.get("title", "Handcrafted Artisan Item")
        category = product_info.get("category", "Handicrafts & Decor")
        material = product_info.get("material", "Natural Material")
        raw_notes = product_info.get("raw_notes") or product_info.get("description_english", "")

        prompt = f"""You are an AI assistant for TANTU (SIH 26090), an app empowering rural Indian artisans.
Generate an enriched product catalogue in JSON format with the following structure:
{{
  "description_english": "Rich English marketing description",
  "description_hindi": "Natural Hindi description for regional buyers",
  "short_description_english": "Short 1-2 sentence English summary",
  "short_description_hindi": "Short 1-2 sentence Hindi summary",
  "category": "{category}",
  "material": "{material}",
  "craft_technique": "Traditional technique name (optional)",
  "dimensions": "Dimensions if known (optional)",
  "weight": "Weight if known (optional)",
  "color": "Primary color(s) (optional)",
  "description": "Raw artisan description",
  "origin": "Geographic/cultural origin (optional)",
  "care_instructions": "Care instructions (optional)",
  "customization_options": "Customization options (optional)",
  "tags": ["list", "of", "tags"],
  "key_features": ["list", "of", "key", "features"],
  "field_provenance": {{
    "title": {{"source": "artisan_provided", "confidence": 1.0}},
    "description_english": {{"source": "ai_inferred", "confidence": 0.7}},
    "description_hindi": {{"source": "ai_inferred", "confidence": 0.7}},
    "category": {{"source": "artisan_provided", "confidence": 0.9}},
    "material": {{"source": "artisan_provided", "confidence": 0.95}},
    "tags": {{"source": "ai_inferred", "confidence": 0.6}},
    "key_features": {{"source": "ai_inferred", "confidence": 0.6}}
  }},
  "uncertain_fields": [],
  "missing_fields": [],
  "artisan_original_description": "{raw_notes}"
}}

Product: {title}
Raw notes from artisan: {raw_notes}

Return ONLY raw JSON, no markdown formatting or commentary."""

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.gemini_model}:generateContent?key={self.gemini_api_key}"
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.3, "responseMimeType": "application/json"}
        }
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(url, json=payload)
            if resp.status_code == 200:
                data = resp.json()
                text_content = data["candidates"][0]["content"]["parts"][0]["text"]
                parsed = json.loads(text_content)
                return parsed
            else:
                logger.warning(f"[Gemini] Catalogue generation API returned status {resp.status_code}: {resp.text[:200]}")
        return None


# ==========================================================
# SERVICE FACTORY
# ==========================================================
def get_nlp_service(mock: Optional[bool] = None) -> NLPService:
    """
    Factory function providing singleton/configured NLPService instance.
    Defaults to MOCK_AI=True for robust SIH demo uptime.
    """
    if mock is None:
        # Check environment variable
        mock_env = os.getenv("MOCK_AI", "true").lower() == "true"
        mock = mock_env

    if mock:
        return MockNLPService()
    else:
        return RealNLPService()
