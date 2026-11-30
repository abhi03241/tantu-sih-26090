"""
Conversation Service for TANTU Backend
Manages multi-turn artisan conversations with AI-powered follow-up questions.
"""
import uuid
import json
import logging
from typing import Dict, Any, List, Optional
from backend.app.config import settings
from ai.nlp.service import get_nlp_service
from backend.app.database import ProductRepository

logger = logging.getLogger("tantu.conversation")

# In-memory session store (replace with Redis/database in production)
_conversation_sessions: Dict[str, Dict[str, Any]] = {}

# Required fields for a complete product
REQUIRED_FIELDS = ["title", "category", "material", "production_time"]
OPTIONAL_FIELDS = ["dimensions", "story", "tags"]

# Multilingual predefined questions for artisan conversation
MULTILINGUAL_FIELD_QUESTIONS: Dict[str, Dict[str, str]] = {
    "hi": {
        "title": "आपके इस शिल्प / उत्पाद का क्या नाम है?",
        "category": "यह किस प्रकार का शिल्प है? (जैसे: बांस और बेंत, वस्त्र / हथकरघा, काष्ठ शिल्प, मिट्टी के बर्तन)",
        "material": "इसे बनाने में मुख्य सामग्री क्या इस्तेमाल हुई है? (जैसे: प्राकृतिक बांस, रेशम, शीशम की लकड़ी, मिट्टी)",
        "production_time": "एक पीस को तैयार करने में कितना समय लगता है? (जैसे: 2 दिन, 5 घंटे)",
        "dimensions": "इसका आकार या माप क्या है? (जैसे: 30 सेमी x 20 सेमी)",
        "story": "क्या इस शिल्प के पीछे कोई पारिवारिक परंपरा या विशेष कहानी है?",
    },
    "en": {
        "title": "What is the name of your handcrafted product?",
        "category": "What type of craft is this? (e.g., Bamboo & Cane, Textiles & Handloom, Woodcraft, Pottery)",
        "material": "What is the primary material used? (e.g., Natural Bamboo, Silk, Sheesham Wood, Clay)",
        "production_time": "How long does it take to make one piece? (e.g., 2 days, 5 hours)",
        "dimensions": "What are the dimensions of this piece? (e.g., 30cm x 20cm x 15cm)",
        "story": "Is there a story, cultural heritage, or tradition behind this craft?",
    },
    "bn": {
        "title": "আপনার এই হস্তশিল্পের নাম কি?",
        "category": "এটি কোন ধরনের শিল্প? (যেমন: বাঁশ ও বেত, তাঁত ও টেক্সটাইল, কাঠের কাজ, মৃৎশিল্প)",
        "material": "এটি তৈরিতে প্রধান উপকরণ কি ব্যবহার করা হয়েছে?",
        "production_time": "একটি তৈরি করতে কত সময় লাগে?",
        "dimensions": "এর মাপ বা আকার কি?",
        "story": "এই শিল্পের পেছনে কি কোন ঐতিহ্যবাহী গল্প আছে?",
    },
    "mr": {
        "title": "तुमच्या या हस्तकलेचे नाव काय आहे?",
        "category": "हा कोणत्या प्रकारचा हस्तकला प्रकार आहे? (उदा: बांबू व वेत, हातमाग, काष्ठकला, मातीकाम)",
        "material": "हे बनवण्यासाठी कोणते मुख्य साहित्य वापरले आहे?",
        "production_time": "एक वस्तू तयार करायला किती वेळ लागतो?",
        "dimensions": "याचा आकार किंवा माप काय आहे?",
        "story": "या हस्तकलेमागे काही कौटुंबिक परंपरा किंवा कथा आहे का?",
    },
    "as": {
        "title": "আপোনাৰ এই হস্তশিল্পৰ নাম কি?",
        "category": "এইটো কেনেকুৱা শিল্প? (যেনে: বাঁহ আৰু বেত, তাঁত শিল্প, কাঠৰ শিল্প, মৃৎশিল্প)",
        "material": "ই তৈয়াৰ কৰিবলৈ কি মূল সামগ্ৰী ব্যৱহাৰ কৰা হৈছে?",
        "production_time": "এটা বস্তু তৈয়াৰ কৰিবলৈ কিমান সময় লাগে?",
        "dimensions": "ইয়াৰ জোখ বা আকাৰ কি?",
        "story": "এই শিল্পৰ আঁৰত কিবা পৰম্পৰাগত কাহিনী আছে নেকি?",
    },
    "ta": {
        "title": "உங்கள் கைவினைப் பொருளின் பெயர் என்ன?",
        "category": "இது என்ன வகையான கைவினைப் பொருள்?",
        "material": "இதை செய்ய பயன்படுத்தப்பட்ட முக்கிய பொருள் என்ன?",
        "production_time": "ஒரு பொருளை உருவாக்க எவ்வளவு நேரம் ஆகும்?",
        "dimensions": "இதன் பரிமாணங்கள் என்ன?",
        "story": "இந்த கைவினைக்குப் பின்னால் ஏதேனும் பாரம்பரியக் கதை உள்ளதா?",
    },
    "te": {
        "title": "మీ హస్తకళ ఉత్పత్తి పేరు ఏమిటి?",
        "category": "ఇది ఏ రకమైన హస్తకళ?",
        "material": "దీనిని తయారు చేయడానికి ఉపయోగించిన ముఖ్యమైన పదార్థం ఏమిటి?",
        "production_time": "ఒక వస్తువును తయారు చేయడానికి ఎంత సమయం పడుతుంది?",
        "dimensions": "దీని కొలతలు ఏమిటి?",
        "story": "ఈ హస్తకళ వెనుక ఏదైనా సాంప్రదాయ కథ ఉందా?",
    },
}

# Fallback English questions for backward compatibility
FIELD_QUESTIONS = MULTILINGUAL_FIELD_QUESTIONS["en"]


def get_field_question(field: str, language: str = "hi") -> str:
    """Retrieve localized question for a missing field."""
    lang_questions = MULTILINGUAL_FIELD_QUESTIONS.get(language, MULTILINGUAL_FIELD_QUESTIONS["hi"])
    return lang_questions.get(field) or MULTILINGUAL_FIELD_QUESTIONS["en"].get(field, f"Please provide {field}")


class ConversationService:
    """Manages multi-turn artisan conversations with stateful history and retry support."""

    @classmethod
    def start_conversation(cls, product_id: str, artisan_id: str = "art-001", language: str = "hi") -> Dict[str, Any]:
        """Start a new conversation session for a product."""
        session_id = f"conv-{uuid.uuid4().hex[:12]}"

        # Placeholder strings that indicate an unfilled initial draft field
        PLACEHOLDERS = {
            "title": {"", "draft", "draft product", "artisan product", "handcrafted artisan craft", "artisan craft product"},
            "category": {"", "handicraft", "handicrafts & decor", "general craft"},
            "material": {"", "natural fiber", "natural material", "natural artisan material"},
        }

        # Get existing product data if available
        product = ProductRepository.get_by_id(product_id)
        extracted = {}
        if product:
            for field in REQUIRED_FIELDS + OPTIONAL_FIELDS:
                val = product.get(field)
                if val:
                    str_val = str(val).strip()
                    if str_val.lower() not in PLACEHOLDERS.get(field, set()):
                        extracted[field] = str_val if not isinstance(val, (dict, list)) else (", ".join(str(v) for v in val) if isinstance(val, list) else "")

        # Determine missing fields (check against required fields)
        missing = [f for f in REQUIRED_FIELDS if f not in extracted or not extracted[f]]

        session = {
            "session_id": session_id,
            "product_id": product_id,
            "artisan_id": artisan_id,
            "history": [],
            "extracted_fields": extracted,
            "missing_fields": missing,
            "uncertain_fields": {},
            "current_question": None,
            "status": "active",
            "language": language or "hi"
        }

        # Generate first question in artisan's preferred language
        if missing:
            first_field = missing[0]
            session["current_question"] = get_field_question(first_field, language)
            session["history"].append({"role": "assistant", "content": session["current_question"]})

        _conversation_sessions[session_id] = session
        logger.info(f"Started conversation {session_id} for product {product_id} in language {language}")

        return {
            "session_id": session_id,
            "product_id": product_id,
            "question": session["current_question"],
            "extracted": extracted,
            "missing": missing,
            "history": session["history"],
            "status": "active"
        }

    @classmethod
    def continue_conversation(cls, session_id: str, transcript: str, language: str = "hi") -> Dict[str, Any]:
        """Continue an existing conversation with artisan's response."""
        session = _conversation_sessions.get(session_id)
        if not session:
            return {"error": "Session not found", "status": "failed"}

        if session["status"] != "active":
            return {"error": "Conversation already completed", "status": session["status"]}

        clean_transcript = (transcript or "").strip()
        if not clean_transcript:
            prompt_repeat = get_field_question(session["missing_fields"][0], language) if session["missing_fields"] else "कृपया अपने शिल्प का विवरण दें।"
            return {
                "session_id": session_id,
                "status": "active",
                "question": prompt_repeat,
                "message": "आवाज़ या विवरण प्राप्त नहीं हुआ। कृपया पुनः बोलें या लिखकर बताएं।",
                "extracted": session["extracted_fields"],
                "missing": session["missing_fields"],
                "uncertain": session["uncertain_fields"],
                "history": session["history"]
            }

        # Add user response to history
        session["history"].append({"role": "user", "content": clean_transcript})
        session["language"] = language or session.get("language", "hi")

        # Use NLP to extract information from the response
        nlp_service = get_nlp_service(mock=settings.MOCK_AI)

        try:
            # Extract structured data from the new response
            extraction_result = nlp_service.process_transcript(clean_transcript, language=session["language"])

            # Update extracted fields safely (prevent nested dicts from corrupting display fields)
            cls._merge_extracted_fields(session, extraction_result)

            # Recalculate missing fields
            session["missing_fields"] = [f for f in REQUIRED_FIELDS if f not in session["extracted_fields"] or not session["extracted_fields"][f]]

            # Check for corrections (if artisan says "no" or corrects previous info)
            if cls._is_correction(clean_transcript):
                cls._handle_correction(session, clean_transcript, language)

            # Determine next action
            if not session["missing_fields"]:
                session["status"] = "completed"
                session["current_question"] = None

                # Save final product data into database (keeps status as draft)
                cls._save_product(session)

                return {
                    "session_id": session_id,
                    "status": "completed",
                    "message": "सभी विवरण एकत्र हो गए हैं। कैटलॉग तैयार करने के लिए तैयार है।",
                    "extracted": session["extracted_fields"],
                    "history": session["history"],
                    "product_id": session["product_id"]
                }
            else:
                # Ask next question in artisan's preferred language
                next_field = session["missing_fields"][0]
                session["current_question"] = get_field_question(next_field, session["language"])
                session["history"].append({"role": "assistant", "content": session["current_question"]})

                return {
                    "session_id": session_id,
                    "status": "active",
                    "question": session["current_question"],
                    "extracted": session["extracted_fields"],
                    "missing": session["missing_fields"],
                    "uncertain": session["uncertain_fields"],
                    "history": session["history"]
                }

        except Exception as e:
            logger.error(f"Conversation processing failed: {e}")
            # Keep session active so artisan can retry instead of permanently failing!
            retry_question = session.get("current_question") or get_field_question("title", language)
            return {
                "session_id": session_id,
                "status": "active",
                "question": retry_question,
                "error": f"प्रसंस्करण में समस्या आई: {str(e)}. कृपया पुनः प्रयास करें।",
                "extracted": session["extracted_fields"],
                "missing": session["missing_fields"],
                "uncertain": session["uncertain_fields"],
                "history": session["history"]
            }

    @classmethod
    def _build_extraction_context(cls, session: Dict) -> str:
        """Build context prompt for NLP extraction."""
        extracted = session.get("extracted_fields", {})
        context_parts = ["Previous conversation context:"]
        for key, value in extracted.items():
            context_parts.append(f"- {key}: {value}")
        return "\n".join(context_parts)

    @classmethod
    def _merge_extracted_fields(cls, session: Dict, extraction: Any):
        """
        Merge newly extracted fields into session, strictly isolating non-primitive metadata.
        This prevents raw dictionaries (like field_provenance) from corrupting extracted_fields,
        which would cause React rendering crashes.
        """
        if hasattr(extraction, 'to_product_dict'):
            new_data = extraction.to_product_dict()
        else:
            new_data = extraction if isinstance(extraction, dict) else {}

        # Allowed product attributes to be displayed in extracted_fields
        ALLOWED_FIELDS = {"title", "category", "material", "production_time", "dimensions", "story", "tags"}

        for key, value in new_data.items():
            if key == "field_provenance" and isinstance(value, dict):
                session["uncertain_fields"].update(value)
            elif key in ALLOWED_FIELDS and value and value not in ("Unknown", "Null"):
                if isinstance(value, list):
                    session["extracted_fields"][key] = ", ".join(str(v) for v in value)
                elif isinstance(value, str) and value.strip():
                    session["extracted_fields"][key] = value.strip()
                elif isinstance(value, (int, float)):
                    session["extracted_fields"][key] = str(value)

    @classmethod
    def _is_correction(cls, transcript: str) -> bool:
        """Detect if artisan is correcting previous information."""
        correction_keywords = ["no", "nahi", "नहीं", "गलत", "wrong", "actually", "वास्तव में", "correct", "सही"]
        transcript_lower = transcript.lower()
        return any(kw in transcript_lower for kw in correction_keywords)

    @classmethod
    def _handle_correction(cls, session: Dict, transcript: str, language: str):
        """Handle correction by re-extracting with context."""
        # Add correction context and re-extract
        nlp_service = get_nlp_service(mock=settings.MOCK_AI)
        correction_prompt = f"Previous data: {json.dumps(session['extracted_fields'])}. Artisan correction: {transcript}. Update the fields accordingly."
        # For now, just log - in production would call NLP with correction context
        logger.info(f"Correction detected: {transcript}")

    @classmethod
    def _save_product(cls, session: Dict):
        """
        Save completed conversation data to the product record.
        Status remains 'draft' or 'processing' — do NOT advance to 'ready' here.
        The full AI pipeline (image enhancement + pricing + catalogue) is what
        transitions a product to 'ready'. Setting 'ready' here would cause the
        product to appear in the artisan's completed-products view before the
        pipeline has run.
        """
        product = ProductRepository.get_by_id(session["product_id"])
        if not product:
            logger.warning(f"[ConversationService] Cannot save: product {session['product_id']} not found in DB")
            return

        # Merge extracted conversation fields — preserve existing status
        for key, value in session["extracted_fields"].items():
            if value and value not in ("Unknown", "Null"):
                product[key] = value

        # Keep the existing status (should be 'draft' from product creation)
        # Do NOT advance to 'ready' — that is the pipeline's responsibility
        try:
            ProductRepository.save(product)
            logger.info(f"[ConversationService] Saved conversation data for product {session['product_id']} (status kept as '{product.get('status', 'draft')}') from session {session['session_id']}")
        except ValueError as e:
            logger.error(f"[ConversationService] Failed to save product {session['product_id']}: {e}")

    @classmethod
    def get_session(cls, session_id: str) -> Optional[Dict]:
        """Get conversation session by ID."""
        return _conversation_sessions.get(session_id)